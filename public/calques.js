'use strict';
// Onglet « Calques » : analyses du relief (pentes, courbes de niveau, ensoleillement, visibilité) recalculées pour la zone
// visible, et calques métier importés (SHP, DXF, KML, GPX, GeoJSON). Chargé après app.js.

(() => {
  const el = document.getElementById('ongletCalques');
  el.innerHTML = `
    <div class="bloc">
      <h2>Carte IGN</h2>
      <select id="fondChoix" style="width:100%;margin-bottom:7px">
        <option value="">Aucune (photo aérienne seule)</option>
        <option value="GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2">Plan IGN</option>
        <option value="CADASTRALPARCELS.PARCELLAIRE_EXPRESS">Parcelles cadastrales</option>
        <option value="GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2,CADASTRALPARCELS.PARCELLAIRE_EXPRESS">Plan IGN + cadastre</option>
      </select>
      <label class="rang">Opacité <input type="range" id="fondOpacite" min="0.1" max="1" step="0.05" value="0.6"></label>
      <div class="info">Chargée en direct depuis la Géoplateforme de l'IGN (connexion internet nécessaire). © IGN</div>
    </div>
    <div class="bloc">
      <h2>Analyse du relief</h2>
      <select id="anaChoix">
        <option value="">Aucune</option>
        <option value="pentes">Pentes</option>
        <option value="courbes">Courbes de niveau</option>
        <option value="heures">Durée d'ensoleillement (jour)</option>
        <option value="energie">Énergie solaire reçue (jour)</option>
        <option value="instant">Puissance solaire à l'instant</option>
        <option value="visi">Visibilité depuis un point</option>
      </select>
      <div id="anaOptions"></div>
      <label class="rang">Opacité <input type="range" id="anaOpacite" min="0.2" max="1" step="0.05" value="0.7"></label>
      <div id="anaEtat" class="info"></div>
      <div id="anaLegende"></div>
    </div>
    <div class="bloc">
      <h2>Calques métier</h2>
      <div class="info">Pistes, remontées, réseaux… Formats : SHP (avec son .prj si possible), DXF, KML, GPX, GeoJSON. Systèmes reconnus : Lambert 93, CC45, CC46, WGS84.</div>
      <div class="actions"><button id="calImporter">Importer des fichiers…</button></div>
      <input type="file" id="calFichiers" multiple accept=".shp,.prj,.dbf,.dxf,.kml,.gpx,.geojson,.json" hidden>
      <div id="calMessage" class="info" style="display:none;white-space:pre-line;margin:6px 0"></div>
      <div id="calListe"></div>
    </div>`;
  const style = document.createElement('style');
  style.textContent = `
    #ongletCalques { overflow-y: auto; }
    #ongletCalques .bloc { padding: 10px 12px; border-bottom: 1px solid var(--bord); }
    #ongletCalques h2 { margin: 0 0 7px; font-size: 13.5px; }
    #ongletCalques select, #ongletCalques input[type=date], #ongletCalques input[type=number] { font: inherit; padding: 4px 6px; border: 1px solid var(--bord); border-radius: 5px; }
    #anaChoix { width: 100%; margin-bottom: 7px; }
    #ongletCalques .rang { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--doux); margin: 5px 0; }
    #ongletCalques .info { color: var(--doux); font-size: 12px; margin: 4px 0; }
    #anaLegende table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    #anaLegende td { padding: 1px 0; font-variant-numeric: tabular-nums; }
    #anaLegende td.c { width: 30px; } #anaLegende td.c i { display: block; width: 22px; height: 13px; border: 1px solid rgba(0,0,0,.25); border-radius: 2px; }
    #anaLegende td:last-child { text-align: right; color: var(--doux); }
    #anaLegende .degrade { height: 14px; border: 1px solid rgba(0,0,0,.25); border-radius: 3px; margin-top: 6px; }
    #anaLegende .bornes { display: flex; justify-content: space-between; font-size: 12px; font-variant-numeric: tabular-nums; }
    .calque { display: flex; align-items: center; gap: 7px; padding: 5px 0; border-top: 1px solid #eef1f4; }
    .calque input[type=color] { width: 26px; height: 22px; padding: 0; border: 1px solid var(--bord); border-radius: 4px; background: none; }
    .calque span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .calque small { color: var(--doux); }
    .calque button { border: 0; background: none; color: var(--doux); cursor: pointer; padding: 2px 6px; border-radius: 4px; font: inherit; }
    .calque button:hover { background: #e7ebef; color: var(--texte); }`;
  document.head.appendChild(style);

  const elChoix = document.getElementById('anaChoix'), elOptions = document.getElementById('anaOptions'), elOpacite = document.getElementById('anaOpacite');
  const elEtat = document.getElementById('anaEtat'), elLegende = document.getElementById('anaLegende');
  const A = { cle: '', couche: null, jeton: 0, minuterie: null, observateur: null, hauteurObs: 1.7, marqueur: null, legende: '', titre: '' };

  // ---------- Palettes ----------
  const degrade = (stops, t) => {
    const f = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1), i = Math.floor(f), u = f - i;
    return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * u));
  };
  const SOLEIL = [[36, 18, 82], [58, 82, 160], [38, 150, 150], [130, 200, 90], [250, 220, 60], [255, 250, 210]];
  const cssDegrade = stops => 'linear-gradient(90deg,' + stops.map(c => `rgb(${c})`).join(',') + ')';
  const CLASSES_PENTE = [[10, [200, 235, 190]], [20, [150, 215, 120]], [25, [250, 240, 110]], [30, [250, 190, 80]], [35, [240, 120, 50]], [40, [215, 40, 40]], [45, [150, 30, 140]], [91, [50, 20, 60]]];

  async function relief(b, n) {
    const rep = await fetch(`api/relief?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=${n}`);
    if (!rep.ok) throw new Error('serveur ' + rep.status);
    return { cols: +rep.headers.get('X-Cols'), rows: +rep.headers.get('X-Rows'), pas: +rep.headers.get('X-Pas'), xmin: b.xmin, ymax: b.ymax, z: new Float32Array(await rep.arrayBuffer()) };
  }
  // image dont chaque pixel est un nœud de la grille (le navigateur lisse à l'agrandissement)
  function imageNoeuds(G, couleur) {
    const cv = document.createElement('canvas'); cv.width = G.cols; cv.height = G.rows;
    const g = cv.getContext('2d'), img = g.createImageData(G.cols, G.rows);
    for (let i = 0; i < G.cols * G.rows; i++) { const c = couleur(i); if (c) { img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = c[3] === undefined ? 255 : c[3]; } }
    g.putImageData(img, 0, 0);
    return { canvas: cv, bornes: [G.xmin - G.pas / 2, G.ymax - (G.rows - 0.5) * G.pas, G.xmin + (G.cols - 0.5) * G.pas, G.ymax + G.pas / 2] };
  }

  // ---------- Analyses : chacune renvoie { canvas, bornes [xmin, ymin, xmax, ymax], legende (html), titre } ----------
  const ANALYSES = {
    async pentes(b, n) {
      const G = await relief(b, n), { cols, rows, pas, z } = G;
      const r = imageNoeuds(G, i => {
        const c = i % cols, l = (i - c) / cols;
        if (c === 0 || l === 0 || c === cols - 1 || l === rows - 1) return null;
        const gx = (z[i + 1] - z[i - 1]) / (2 * pas), gy = (z[i - cols] - z[i + cols]) / (2 * pas);
        if (Number.isNaN(gx + gy)) return null;
        const p = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI;
        return CLASSES_PENTE.find(k => p < k[0])[1];
      });
      let bas = 0;
      r.legende = '<table>' + CLASSES_PENTE.map(k => { const t = `<tr><td class="c"><i style="background:rgb(${k[1]})"></i></td><td>${k[0] > 90 ? 'plus de ' + bas + '°' : bas + ' – ' + k[0] + '°'}</td><td>${k[0] > 90 ? '> ' + Math.round(Math.tan(bas * Math.PI / 180) * 100) : Math.round(Math.tan(bas * Math.PI / 180) * 100) + ' – ' + Math.round(Math.tan(k[0] * Math.PI / 180) * 100)} %</td></tr>`; bas = k[0]; return t; }).join('') +
        `</table><div class="info">Pente calculée sur une maille de ${nf(pas, pas % 1 ? 1 : 0)} m (plus fine en zoomant).</div>`;
      r.titre = 'Pentes';
      return r;
    },

    async courbes(b, n) {
      const G = await relief(b, n), { cols, rows, pas, z } = G;
      const eq = [1, 2, 5, 10, 20, 50, 100].find(e => e >= pas * 2) || 100;
      const k = Math.max(1, Math.min(6, Math.round(1600 / Math.max(cols, rows))));
      const cv = document.createElement('canvas'); cv.width = (cols - 1) * k; cv.height = (rows - 1) * k;
      const g = cv.getContext('2d'), segs = new Map(), coupe = (a, c, niv) => (niv - a) / (c - a);
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const o = r * cols + c, a = z[o], bb = z[o + 1], d = z[o + cols + 1], e = z[o + cols];
        if (Number.isNaN(a + bb + d + e)) continue;
        const lo = Math.min(a, bb, d, e), hi = Math.max(a, bb, d, e);
        for (let m = Math.ceil(lo / eq); m * eq <= hi; m++) {
          const niv = m * eq, pts = [];
          if ((a < niv) !== (bb < niv)) pts.push(c + coupe(a, bb, niv), r);
          if ((bb < niv) !== (d < niv)) pts.push(c + 1, r + coupe(bb, d, niv));
          if ((e < niv) !== (d < niv)) pts.push(c + coupe(e, d, niv), r + 1);
          if ((a < niv) !== (e < niv)) pts.push(c, r + coupe(a, e, niv));
          if (pts.length < 4) continue;
          if (!segs.has(m)) segs.set(m, []);
          segs.get(m).push(...pts);
        }
      }
      const corps = Math.max(11, Math.round(cv.width / 95));
      g.font = `600 ${corps}px system-ui, "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const [m, l] of segs) {
        const maitresse = m % 5 === 0;
        g.beginPath();
        for (let s = 0; s + 3 < l.length; s += 4) { g.moveTo(l[s] * k, l[s + 1] * k); g.lineTo(l[s + 2] * k, l[s + 3] * k); }
        g.strokeStyle = maitresse ? 'rgba(120,60,10,1)' : 'rgba(150,85,25,.85)'; g.lineWidth = (maitresse ? 2 : 1) * Math.max(1, cv.width / 1100); g.stroke();
      }
      for (const [m, l] of segs) {                          // cotes des courbes maîtresses, espacées le long de la courbe
        if (m % 5 !== 0 || l.length < 160) continue;
        const txt = nf(m * eq, 0), nb = Math.min(4, Math.floor(l.length / 600) + 1);
        for (let q = 0; q < nb; q++) {
          const s = Math.floor((q + 0.5) / nb * (l.length / 4)) * 4, x = (l[s] + l[s + 2]) / 2 * k, y = (l[s + 1] + l[s + 3]) / 2 * k;
          g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = corps / 3; g.strokeText(txt, x, y);
          g.fillStyle = '#5a2c06'; g.fillText(txt, x, y);
        }
      }
      return { canvas: cv, bornes: [G.xmin, G.ymax - (rows - 1) * pas, G.xmin + (cols - 1) * pas, G.ymax], titre: 'Courbes de niveau',
        legende: `<div class="info">Équidistance ${eq} m, courbes maîtresses tous les ${eq * 5} m (adaptée au zoom).</div>` };
    },

    heures: (b, n) => solaire(b, n, 'heures'),
    energie: (b, n) => solaire(b, n, 'energie'),
    instant: (b, n) => solaire(b, n, 'instant'),

    async visi(b, n) {
      if (!A.observateur) throw new Error('choisissez l\'outil « Visibilité » puis cliquez sur la carte pour placer l\'observateur');
      const o = A.observateur;
      const rep = await fetch(`api/visibilite?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=${Math.min(n, 400)}&ox=${o[0]}&oy=${o[1]}&oh=${A.hauteurObs}`);
      if (!rep.ok) throw new Error('observateur hors du MNT');
      const G = { cols: +rep.headers.get('X-Cols'), rows: +rep.headers.get('X-Rows'), pas: +rep.headers.get('X-Pas'), xmin: b.xmin, ymax: b.ymax };
      const v = new Uint8Array(await rep.arrayBuffer());
      let vus = 0, tot = 0;
      for (const x of v) if (x !== 2) { tot++; if (x === 1) vus++; }
      const r = imageNoeuds(G, i => v[i] === 1 ? [40, 210, 90, 170] : v[i] === 0 ? [25, 20, 45, 150] : null);
      r.titre = 'Visibilité';
      r.legende = `<table><tr><td class="c"><i style="background:rgb(40,210,90)"></i></td><td>Visible depuis l'observateur</td><td></td></tr>
        <tr><td class="c"><i style="background:rgb(25,20,45)"></i></td><td>Masqué par le relief</td><td></td></tr></table>
        <div class="info">Observateur à ${nf(o[0], 0)} · ${nf(o[1], 0)}, altitude ${nf(+rep.headers.get('X-Zobs'), 0)} m + ${nf(A.hauteurObs, 1)} m. ${tot ? Math.round(100 * vus / tot) : 0} % de la zone affichée est visible. Relief seul : ni arbres ni bâtiments.</div>`;
      return r;
    }
  };

  // Ensoleillement : durée, énergie (pondérée par l'angle d'incidence des rayons sur le terrain) ou coefficient instantané
  async function solaire(b, n, quoi) {
    const date = document.getElementById('soleilDate').value, pasMin = 20;
    let soleils, pasMinutes = pasMin;
    if (quoi === 'instant') { soleils = [[window.soleil.azGrille, window.soleil.hauteur]]; pasMinutes = 60; }
    else {
      soleils = [];
      for (let t = pasMin / 2; t < 1440; t += pasMin) { const p = positionSoleil(instant(date, t)); if (p.hauteur > 0) soleils.push([p.azimut - CONVERGENCE, p.hauteur]); }
    }
    const rep = await fetch('api/ensoleillement', { method: 'POST', body: JSON.stringify({ xmin: b.xmin, ymin: b.ymin, xmax: b.xmax, ymax: b.ymax, n: Math.min(n, 320), soleils, pasMinutes }) });
    if (!rep.ok) throw new Error('serveur ' + rep.status);
    const G = { cols: +rep.headers.get('X-Cols'), rows: +rep.headers.get('X-Rows'), pas: +rep.headers.get('X-Pas'), xmin: b.xmin, ymax: b.ymax };
    const tout = new Float32Array(await rep.arrayBuffer()), N = G.cols * G.rows;
    const v = quoi === 'heures' ? tout.subarray(0, N) : tout.subarray(N, 2 * N);
    const jour = soleils.length * pasMinutes / 60;
    let maxi = 0, somme = 0, nb = 0;
    for (const x of v) if (!Number.isNaN(x)) { if (x > maxi) maxi = x; somme += x; nb++; }
    const echelle = quoi === 'instant' ? 1 : quoi === 'heures' ? Math.max(jour, 0.1) : Math.max(maxi, 0.1);
    const r = imageNoeuds(G, i => Number.isNaN(v[i]) ? null : degrade(SOLEIL, v[i] / echelle));
    const jj = date.split('-').reverse().join('/'), moy = nb ? somme / nb : 0;
    if (quoi === 'heures') { r.titre = 'Durée d\'ensoleillement le ' + jj;
      r.legende = `<div class="degrade" style="background:${cssDegrade(SOLEIL)}"></div><div class="bornes"><span>0 h</span><span>${nf(jour / 2, 1)} h</span><span>${nf(jour, 1)} h</span></div>
        <div class="info">Heures de soleil direct le ${jj} (jour théorique : ${nf(jour, 1)} h, moyenne de la zone : ${nf(moy, 1)} h). Pas de calcul : ${pasMin} min.</div>`; }
    else if (quoi === 'energie') { r.titre = 'Énergie solaire le ' + jj;
      r.legende = `<div class="degrade" style="background:${cssDegrade(SOLEIL)}"></div><div class="bornes"><span>0</span><span>${nf(echelle / 2, 1)}</span><span>${nf(echelle, 1)} h éq.</span></div>
        <div class="info">Heures équivalentes de plein soleil le ${jj} : chaque instant ensoleillé compte pour le coefficient cos(angle entre les rayons et la perpendiculaire au terrain), de 0 (rayons rasants) à 1 (rayons perpendiculaires). Moyenne de la zone : ${nf(moy, 1)} h éq. L'atténuation par l'atmosphère n'est pas prise en compte.</div>`; }
    else { r.titre = 'Puissance solaire le ' + jj + ' à ' + document.getElementById('soleilHeureVal').textContent;
      r.legende = `<div class="degrade" style="background:${cssDegrade(SOLEIL)}"></div><div class="bornes"><span>0</span><span>0,5</span><span>1</span></div>
        <div class="info">Coefficient de puissance reçue par le terrain le ${jj} à ${document.getElementById('soleilHeureVal').textContent} : cos(angle d'incidence), 0 à l'ombre. Soleil à ${nf(window.soleil.hauteur, 1)}° ; moyenne de la zone : ${nf(moy, 2)}. Changez la date et l'heure dans le panneau « Ombres ».</div>`; }
    return r;
  }

  // ---------- Affichage sur la carte ----------
  async function rafraichir() {
    const moi = ++A.jeton, cle = A.cle;
    if (!cle) { if (A.couche) carte.removeLayer(A.couche); A.couche = null; elEtat.textContent = ''; elLegende.innerHTML = ''; A.legende = ''; A.titre = ''; return document.dispatchEvent(new Event('calques')); }
    elEtat.textContent = 'Calcul en cours…';
    try {
      const b = window.empriseVisible();
      if (b.xmax - b.xmin < 2 || b.ymax - b.ymin < 2) return;
      const r = await ANALYSES[cle](b, 420);
      if (moi !== A.jeton) return;
      const neuve = L.Proj.imageOverlay(r.canvas.toDataURL('image/png'), L.bounds([r.bornes[0], r.bornes[1]], [r.bornes[2], r.bornes[3]]), { opacity: +elOpacite.value, interactive: false }).addTo(carte);
      if (A.couche) carte.removeLayer(A.couche);
      A.couche = neuve; A.legende = r.legende; A.titre = r.titre;
      elLegende.innerHTML = r.legende; elEtat.textContent = '';
    } catch (e) {
      if (moi !== A.jeton) return;
      if (A.couche) carte.removeLayer(A.couche); A.couche = null;
      elEtat.textContent = e.message.charAt(0).toUpperCase() + e.message.slice(1) + '.'; elLegende.innerHTML = '';
    }
    document.dispatchEvent(new Event('calques'));
  }
  const planifier = ms => { clearTimeout(A.minuterie); A.minuterie = setTimeout(rafraichir, ms); };

  function options() {
    const c = A.cle;
    if (c === 'heures' || c === 'energie') {
      elOptions.innerHTML = '<label class="rang">Date <input type="date" id="anaDate"></label>';
      const d = document.getElementById('anaDate'), src = document.getElementById('soleilDate');
      d.value = src.value;
      d.onchange = () => { if (d.value) { src.value = d.value; src.dispatchEvent(new Event('change')); } };
    } else if (c === 'visi') {
      elOptions.innerHTML = `<label class="rang">Hauteur de l'observateur (m) <input type="number" id="anaHauteur" min="0" max="100" step="0.1" value="${A.hauteurObs}" style="width:70px"></label>
        <div class="info">Outil « Visibilité » de la barre : chaque clic déplace l'observateur.</div>`;
      document.getElementById('anaHauteur').onchange = e => { A.hauteurObs = Math.max(0, +e.target.value || 0); planifier(0); };
    } else elOptions.innerHTML = '';
  }
  // le repère de l'observateur n'est affiché que pendant l'analyse de visibilité
  const repereObs = () => { if (!A.marqueur) return; if (A.cle === 'visi') A.marqueur.addTo(carte); else carte.removeLayer(A.marqueur); };
  elChoix.onchange = () => { A.cle = elChoix.value; repereObs(); options(); planifier(0); document.dispatchEvent(new Event('mesures')); };
  elOpacite.oninput = () => { if (A.couche) A.couche.setOpacity(+elOpacite.value); document.dispatchEvent(new Event('calques')); };
  carte.on('moveend', () => { if (A.cle) planifier(250); });
  document.addEventListener('soleil', () => { if (A.cle === 'instant' || A.cle === 'heures' || A.cle === 'energie') planifier(A.cle === 'instant' ? 200 : 500); });

  // ---------- Carte IGN en surimpression (service WMS de la Géoplateforme, demandé directement en Lambert 93) ----------
  const WMS_IGN = 'https://data.geopf.fr/wms-r';
  const F = { cle: '', opacite: 0.6, couche: null };
  const elFond = document.getElementById('fondChoix'), elFondOp = document.getElementById('fondOpacite');
  carte.createPane('fond', carte._rotatePane || undefined).style.zIndex = 250;            // au-dessus de la photo, sous les analyses et les tracés
  function poserFond() {
    if (F.couche) { carte.removeLayer(F.couche); F.couche = null; }
    if (F.cle) F.couche = L.tileLayer.wms(WMS_IGN, { layers: F.cle, styles: F.cle.split(',').map(() => '').join(','), format: 'image/png', transparent: true, version: '1.3.0',
      tileSize: 256, pane: 'fond', opacity: F.opacite, maxZoom: carte.getMaxZoom(), crossOrigin: 'anonymous' }).addTo(carte);
    document.dispatchEvent(new Event('calques'));
  }
  elFond.onchange = () => { F.cle = elFond.value; poserFond(); window.sauvegarder(); };
  elFondOp.oninput = () => { F.opacite = +elFondOp.value; if (F.couche) F.couche.setOpacity(F.opacite); document.dispatchEvent(new Event('calques')); };
  elFondOp.onchange = () => window.sauvegarder();
  const imageFond = (b, w, h) => new Promise(ok => {       // une seule image pour la vue 3D
    const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => ok(img); img.onerror = () => ok(null);
    img.src = `${WMS_IGN}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${F.cle}&STYLES=${F.cle.split(',').map(() => '').join(',')}&CRS=EPSG:2154&BBOX=${b.xmin},${b.ymin},${b.xmax},${b.ymax}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/png&TRANSPARENT=true`;
  });
  window.fondCarte = { etat: F, donnees: () => ({ cle: F.cle, opacite: F.opacite }) };
  const relireFond = () => { const f = window.projet && window.projet.fond; if (f && [...elFond.options].some(o => o.value === f.cle)) { F.cle = f.cle; F.opacite = f.opacite || 0.6; elFond.value = F.cle; elFondOp.value = F.opacite; poserFond(); } };
  if (window.projet) relireFond(); else document.addEventListener('projet', relireFond);

  window.analyses = {
    etat: A,
    observateur(p) {
      A.observateur = p;
      const ll = versLL(p[0], p[1]);
      if (!A.marqueur) A.marqueur = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 2.5, fillColor: '#12b886', fillOpacity: 1, interactive: false }).bindTooltip('Observateur', { permanent: true, direction: 'top', offset: [0, -8], className: 'etiquette' }).addTo(carte);
      else A.marqueur.setLatLng(ll);
      if (A.cle !== 'visi') { elChoix.value = 'visi'; A.cle = 'visi'; options(); }
      repereObs();
      document.querySelector('#onglets button[data-onglet="Calques"]').click();
      planifier(0);
    },
    // Arrête l'analyse de visibilité : retire le calque, l'observateur et son repère
    arreterVisibilite() {
      A.observateur = null;
      if (A.marqueur) { carte.removeLayer(A.marqueur); A.marqueur = null; }
      if (A.cle === 'visi') { elChoix.value = ''; A.cle = ''; options(); planifier(0); }
      document.dispatchEvent(new Event('mesures'));
    },
    // Pour la vue 3D : image des analyses actives (calque d'analyse + plans des altitudes) sur l'emprise b
    async composer(b) {
      const M = window.outils.etat().mesures, plans = M.filter(m => m.plan && m.plan.canvas), terrs = M.filter(m => m.terr && m.terr.canvas);
      if (!A.cle && !plans.length && !terrs.length && !F.cle) return null;
      const L3 = b.xmax - b.xmin, H3 = b.ymax - b.ymin, ech = Math.min(2048 / L3, 2048 / H3);
      const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(L3 * ech)); cv.height = Math.max(2, Math.round(H3 * ech));
      const g = cv.getContext('2d');
      const poser = (img, bn, op) => { g.globalAlpha = op; g.drawImage(img, (bn[0] - b.xmin) * ech, (b.ymax - bn[3]) * ech, (bn[2] - bn[0]) * ech, (bn[3] - bn[1]) * ech); };
      if (F.cle) { const img = await imageFond(b, cv.width, cv.height); if (img) poser(img, [b.xmin, b.ymin, b.xmax, b.ymax], F.opacite); }
      if (A.cle) { try { const r = await ANALYSES[A.cle](b, 500); poser(r.canvas, r.bornes, +elOpacite.value); } catch (_) {} }
      for (const m of plans) poser(m.plan.canvas, m.plan.bornes, m.plan.opacite);
      g.imageSmoothingEnabled = false;
      for (const m of terrs) poser(m.terr.canvas, m.terr.bornes, m.terr.opacite);
      return cv;
    }
  };

  // =====================================================================
  // Calques métier importés
  // =====================================================================
  proj4.defs('EPSG:3945', '+proj=lcc +lat_0=45 +lon_0=3 +lat_1=44.25 +lat_2=45.75 +x_0=1700000 +y_0=4200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
  proj4.defs('EPSG:3946', '+proj=lcc +lat_0=46 +lon_0=3 +lat_1=45.25 +lat_2=46.75 +x_0=1700000 +y_0=5200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
  const SYSTEMES = { l93: null, wgs: 'EPSG:4326', cc45: 'EPSG:3945', cc46: 'EPSG:3946' };
  const NOMS_SYS = { l93: 'Lambert 93', wgs: 'WGS84', cc45: 'CC45', cc46: 'CC46', inconnu: 'système non reconnu (lu comme Lambert 93)' };
  function detecter(x, y) {
    if (Math.abs(x) <= 180 && Math.abs(y) <= 90) return 'wgs';
    if (x > 0 && x < 1.3e6 && y > 6e6 && y < 7.2e6) return 'l93';
    if (x > 1.1e6 && x < 2.3e6 && y > 3.9e6 && y < 4.5e6) return 'cc45';
    if (x > 1.1e6 && x < 2.3e6 && y > 4.9e6 && y < 5.5e6) return 'cc46';
    return 'inconnu';
  }
  const COULEURS = ['#1c7ed6', '#f08c00', '#2f9e44', '#ae3ec9', '#e03131', '#0c8599', '#5f3dc4'];
  const liste = [];
  let numero = 0;

  // ----- Lecteurs : renvoient { objets: [{ t: 'l' | 's' | 'p', c: [[x, y], …], n }], sys } en coordonnées du fichier -----
  function lireGeoJSON(texte) {
    const o = [], j = JSON.parse(texte);
    const geom = (g, n) => {
      if (!g) return;
      const t = g.type, c = g.coordinates;
      if (t === 'Point') o.push({ t: 'p', c: [c], n });
      else if (t === 'MultiPoint') c.forEach(p => o.push({ t: 'p', c: [p], n }));
      else if (t === 'LineString') o.push({ t: 'l', c, n });
      else if (t === 'MultiLineString') c.forEach(l => o.push({ t: 'l', c: l, n }));
      else if (t === 'Polygon') c.forEach(a => o.push({ t: 's', c: a, n }));
      else if (t === 'MultiPolygon') c.forEach(p => p.forEach(a => o.push({ t: 's', c: a, n })));
      else if (t === 'GeometryCollection') g.geometries.forEach(x => geom(x, n));
    };
    const feat = f => f.type === 'FeatureCollection' ? f.features.forEach(feat) : f.type === 'Feature' ? geom(f.geometry, f.properties && (f.properties.name || f.properties.nom || f.properties.NOM || '')) : geom(f, '');
    feat(j);
    return { objets: o };
  }
  function lireKML(texte) {
    const d = new DOMParser().parseFromString(texte, 'text/xml'), o = [];
    const coords = e => e.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1]));
    for (const pm of d.getElementsByTagName('Placemark')) {
      const n = (pm.getElementsByTagName('name')[0] || {}).textContent || '';
      for (const e of pm.getElementsByTagName('Point')) o.push({ t: 'p', c: coords(e.getElementsByTagName('coordinates')[0]), n });
      for (const e of pm.getElementsByTagName('LineString')) o.push({ t: 'l', c: coords(e.getElementsByTagName('coordinates')[0]), n });
      for (const e of pm.getElementsByTagName('Polygon')) { const ext = e.getElementsByTagName('outerBoundaryIs')[0]; if (ext) o.push({ t: 's', c: coords(ext.getElementsByTagName('coordinates')[0]), n }); }
    }
    return { objets: o, sys: 'wgs' };
  }
  function lireGPX(texte) {
    const d = new DOMParser().parseFromString(texte, 'text/xml'), o = [];
    const pt = e => [+e.getAttribute('lon'), +e.getAttribute('lat')], nom = e => { const n = [...e.children].find(c => c.tagName === 'name'); return n ? n.textContent : ''; };
    for (const w of d.getElementsByTagName('wpt')) o.push({ t: 'p', c: [pt(w)], n: nom(w) });
    for (const t of d.getElementsByTagName('trk')) for (const s of t.getElementsByTagName('trkseg')) o.push({ t: 'l', c: [...s.getElementsByTagName('trkpt')].map(pt), n: nom(t) });
    for (const r of d.getElementsByTagName('rte')) o.push({ t: 'l', c: [...r.getElementsByTagName('rtept')].map(pt), n: nom(r) });
    return { objets: o, sys: 'wgs' };
  }
  function lireDXF(texte) {
    const L = texte.split(/\r?\n/), o = [];
    let section = '', ent = null, poly = null, attendSection = false;
    const finir = () => {
      if (!ent) return;
      const e = ent, T = e.type; ent = null;
      const pts = e.x.map((x, i) => [x, e.y[i]]).filter(p => isFinite(p[0]) && isFinite(p[1]));
      if (T === 'LINE' && pts.length && isFinite(e.x2) && isFinite(e.y2)) o.push({ t: 'l', c: [pts[0], [e.x2, e.y2]], n: e.calque });
      else if (T === 'LWPOLYLINE' && pts.length > 1) o.push({ t: 'l', c: (e.f & 1) ? pts.concat([pts[0]]) : pts, n: e.calque });
      else if (T === 'POLYLINE') poly = { c: [], f: e.f, n: e.calque };
      else if (T === 'VERTEX' && poly && pts.length) poly.c.push(pts[0]);
      else if (T === 'SEQEND' && poly) { if (poly.c.length > 1) o.push({ t: 'l', c: (poly.f & 1) ? poly.c.concat([poly.c[0]]) : poly.c, n: poly.n }); poly = null; }
      else if ((T === 'POINT' || T === 'INSERT') && pts.length) o.push({ t: 'p', c: [pts[0]], n: e.calque });
      else if ((T === 'TEXT' || T === 'MTEXT') && pts.length && e.texte) o.push({ t: 'p', c: [pts[0]], n: e.texte.replace(/\\[A-Za-z][^;]*;|[{}]/g, '').slice(0, 80) });
      else if ((T === 'CIRCLE' || T === 'ARC') && pts.length && e.r > 0) {
        const a0 = T === 'ARC' ? e.a0 * Math.PI / 180 : 0; let a1 = T === 'ARC' ? e.a1 * Math.PI / 180 : 2 * Math.PI; if (a1 <= a0) a1 += 2 * Math.PI;
        const n = Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 24))), c = [];
        for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; c.push([pts[0][0] + e.r * Math.cos(a), pts[0][1] + e.r * Math.sin(a)]); }
        o.push({ t: 'l', c, n: e.calque });
      }
    };
    for (let i = 0; i + 1 < L.length; i += 2) {
      const code = parseInt(L[i], 10), v = L[i + 1].trim();
      if (code === 0) {
        finir();
        if (v === 'SECTION') attendSection = true; else if (v === 'ENDSEC') section = '';
        else if (section === 'ENTITIES') ent = { type: v, x: [], y: [], f: 0, calque: '' };
      } else if (code === 2 && attendSection) { section = v; attendSection = false; }
      else if (ent) {
        if (code === 10) ent.x.push(parseFloat(v)); else if (code === 20) ent.y.push(parseFloat(v));
        else if (code === 11) ent.x2 = parseFloat(v); else if (code === 21) ent.y2 = parseFloat(v);
        else if (code === 70) ent.f = parseInt(v, 10) || 0; else if (code === 8) ent.calque = v;
        else if (code === 40) ent.r = parseFloat(v); else if (code === 50) ent.a0 = parseFloat(v); else if (code === 51) ent.a1 = parseFloat(v);
        else if (code === 1) ent.texte = v;
      }
    }
    finir();
    return { objets: o };
  }
  function lireSHP(tampon) {
    const d = new DataView(tampon), o = [];
    let pos = 100;
    while (pos + 12 <= d.byteLength) {
      const lg = d.getInt32(pos + 4, false) * 2, type = d.getInt32(pos + 8, true) % 10, deb = pos + 8;
      if (type === 1) o.push({ t: 'p', c: [[d.getFloat64(deb + 4, true), d.getFloat64(deb + 12, true)]] });
      else if (type === 8) { const n = d.getInt32(deb + 36, true); for (let i = 0; i < n; i++) o.push({ t: 'p', c: [[d.getFloat64(deb + 40 + i * 16, true), d.getFloat64(deb + 48 + i * 16, true)]] }); }
      else if (type === 3 || type === 5) {
        const np = d.getInt32(deb + 36, true), nt = d.getInt32(deb + 40, true), parts = [];
        for (let i = 0; i < np; i++) parts.push(d.getInt32(deb + 44 + i * 4, true));
        parts.push(nt);
        const p0 = deb + 44 + np * 4;
        for (let i = 0; i < np; i++) { const c = []; for (let k = parts[i]; k < parts[i + 1]; k++) c.push([d.getFloat64(p0 + k * 16, true), d.getFloat64(p0 + k * 16 + 8, true)]); o.push({ t: type === 5 ? 's' : 'l', c }); }
      }
      pos += 8 + lg;
    }
    return { objets: o };
  }

  async function importer(fichiers) {
    const parNom = {}, messages = [];
    for (const f of fichiers) parNom[f.name.toLowerCase()] = f;
    for (const f of fichiers) {
      const m = f.name.match(/^(.*)\.([^.]+)$/); if (!m) continue;
      const base = m[1], ext = m[2].toLowerCase();
      if (ext === 'prj' || ext === 'dbf' || ext === 'shx') continue;
      try {
        let r;
        if (ext === 'shp') {
          r = lireSHP(await f.arrayBuffer());
          const prj = parNom[base.toLowerCase() + '.prj'];
          if (prj) { const t = await prj.text(); r.sys = /^\s*GEOGCS/i.test(t) ? 'wgs' : /Lambert[_ ]93/i.test(t) ? 'l93' : /CC45/i.test(t) ? 'cc45' : /CC46/i.test(t) ? 'cc46' : undefined; }
        } else if (ext === 'dxf') r = lireDXF(new TextDecoder('windows-1252').decode(await f.arrayBuffer()));
        else if (ext === 'kml') r = lireKML(await f.text());
        else if (ext === 'gpx') r = lireGPX(await f.text());
        else if (ext === 'geojson' || ext === 'json') r = lireGeoJSON(await f.text());
        else { messages.push(f.name + ' : format non pris en charge'); continue; }
        r.objets = r.objets.filter(x => x.c && x.c.length && (x.t === 'p' || x.c.length > 1));
        if (!r.objets.length) { messages.push(f.name + ' : aucun objet lisible'); continue; }
        const sys = r.sys || detecter(r.objets[0].c[0][0], r.objets[0].c[0][1]), def = SYSTEMES[sys];
        const conv = def ? proj4(def, 'EPSG:2154') : null;
        let dedans = false;
        for (const x of r.objets) x.c = x.c.map(p => { const q = conv ? conv.forward([p[0], p[1]]) : p; const a = [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
          if (a[0] > ORTHO.xOuest - 2000 && a[0] < ORTHO.xOuest + 5800 && a[1] > ORTHO.yNord - 6500 && a[1] < ORTHO.yNord + 2000) dedans = true; return a; });
        ajouter({ id: ++numero, nom: base, couleur: COULEURS[liste.length % COULEURS.length], visible: true, objets: r.objets });
        messages.push(`${f.name} : ${r.objets.length} objet(s), ${NOMS_SYS[sys]}` + (dedans ? '' : ' — ATTENTION : hors de la zone des Karellis, le système de coordonnées est probablement différent'));
      } catch (e) { messages.push(f.name + ' : lecture impossible (' + e.message + ')'); }
    }
    dessinerListe(); window.sauvegarder(); document.dispatchEvent(new Event('calques'));
    const elMsg = document.getElementById('calMessage'); elMsg.textContent = messages.join('\n'); elMsg.style.display = messages.length ? '' : 'none';
  }

  function ajouter(c) {
    numero = Math.max(numero, c.id);
    c.groupe = L.layerGroup();
    const st = { color: c.couleur, weight: 2.5, interactive: false };
    const lignes = c.objets.filter(o => o.t === 'l').map(o => o.c.map(p => versLL(p[0], p[1])));
    const surfaces = c.objets.filter(o => o.t === 's').map(o => [o.c.map(p => versLL(p[0], p[1]))]);
    if (lignes.length) c.groupe.addLayer(L.polyline(lignes, st));
    if (surfaces.length) c.groupe.addLayer(L.polygon(surfaces, Object.assign({ fillOpacity: 0.12 }, st)));
    c.objets.filter(o => o.t === 'p').slice(0, 4000).forEach(o => {
      const m = L.circleMarker(versLL(o.c[0][0], o.c[0][1]), { radius: 4, color: '#fff', weight: 1.2, fillColor: c.couleur, fillOpacity: 1 });
      if (o.n) m.bindTooltip(o.n, { className: 'etiquette' });
      c.groupe.addLayer(m);
    });
    if (c.visible) c.groupe.addTo(carte);
    liste.push(c);
  }
  function dessinerListe() {
    const elL = document.getElementById('calListe');
    elL.innerHTML = '';
    for (const c of liste) {
      const d = document.createElement('div');
      d.className = 'calque';
      d.innerHTML = `<input type="checkbox" title="Afficher ou masquer" ${c.visible ? 'checked' : ''}><input type="color" value="${c.couleur}" title="Couleur"><span></span><small>${c.objets.length}</small><button title="Centrer sur ce calque">Voir</button><button title="Supprimer ce calque">✕</button>`;
      d.querySelector('span').textContent = c.nom; d.querySelector('span').title = c.nom;
      const [vis, coul] = d.querySelectorAll('input'), [voir, suppr] = d.querySelectorAll('button');
      vis.onchange = () => { c.visible = vis.checked; c.visible ? c.groupe.addTo(carte) : carte.removeLayer(c.groupe); window.sauvegarder(); document.dispatchEvent(new Event('calques')); };
      coul.onchange = () => { c.couleur = coul.value; c.groupe.eachLayer(l => l.setStyle(l instanceof L.CircleMarker ? { fillColor: c.couleur } : { color: c.couleur })); window.sauvegarder(); document.dispatchEvent(new Event('calques')); };
      voir.onclick = () => { let b = L.latLngBounds([]); c.objets.forEach(o => o.c.forEach(p => b.extend(versLL(p[0], p[1])))); if (b.isValid()) carte.fitBounds(b.pad(0.1)); };
      suppr.onclick = () => { if (!confirm('Supprimer le calque « ' + c.nom + ' » ?')) return; carte.removeLayer(c.groupe); liste.splice(liste.indexOf(c), 1); dessinerListe(); window.sauvegarder(); document.dispatchEvent(new Event('calques')); };
      elL.appendChild(d);
    }
  }
  document.getElementById('calImporter').onclick = () => document.getElementById('calFichiers').click();
  document.getElementById('calFichiers').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importer(f); };

  window.calquesMetier = { liste, donnees: () => liste.map(c => ({ id: c.id, nom: c.nom, couleur: c.couleur, visible: c.visible, objets: c.objets })) };
  const relire = () => { (window.projet.calques || []).forEach(ajouter); dessinerListe(); document.dispatchEvent(new Event('calques')); };
  if (window.projet) relire(); else document.addEventListener('projet', relire, { once: true });
})();
