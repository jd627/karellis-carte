'use strict';
// Terrassement : volumes de déblai et de remblai d'un projet comparé au terrain (MNT).
//  - tracé « distance »  -> projet de piste : axe, largeur de plateforme, altitude du projet à chaque sommet (pente régulière entre deux)
//  - tracé « surface »   -> plateforme horizontale à une altitude donnée
// Des talus raccordent le bord de la plateforme au terrain. Le calcul est fait par le serveur (/api/terrassement).
// m.terrP : paramètres (enregistrés avec la mesure) ; m.terr : affichage en cours { el, couche, canvas, bornes, opacite, res }.

function fermerTerr(m) {
  if (!m.terr) return;
  carte.removeLayer(m.terr.couche); m.terr = null;
  document.dispatchEvent(new Event('calques'));
}

async function basculerTerr(m) {
  if (m.terr) { fermerTerr(m); return afficher(); }
  const piste = m.type === 'distance';
  const el = document.createElement('div');
  el.className = 'plan terr';
  el.innerHTML = '<div class="info">Préparation…</div>';
  const T = m.terr = { el, couche: L.layerGroup().addTo(carte), opacite: 0.75, canvas: null, bornes: null, res: null, jeton: 0, minuterie: null };
  afficher();
  // altitudes du terrain aux sommets (déjà calculées par la mesure, sinon demandées)
  let s = m.stats;
  if (!s || !s.altitudes || s.altitudes.length !== m.pts.length) { try { s = m.stats = await api('api/mesure', { points: m.pts, ferme: !piste }); } catch (_) {} }
  if (m.terr !== T) return;
  if (!s || s.altitudes.some(z => z === null)) { el.innerHTML = '<div class="note">Le tracé sort du MNT : terrassement impossible.</div>'; return; }
  const terrain = s.altitudes;
  const P = m.terrP = Object.assign({ largeur: 20, talusDeblai: 1, talusRemblai: 1.5, foisonnement: 1.25 }, m.terrP || {});
  if (piste && (!P.altitudes || P.altitudes.length !== m.pts.length)) P.altitudes = terrain.map(z => Math.round(z * 10) / 10);
  if (!piste && !isFinite(P.altitude)) P.altitude = Math.round((s.altMoy !== undefined ? s.altMoy : terrain.reduce((a, b) => a + b, 0) / terrain.length) * 10) / 10;

  // distances cumulées le long de l'axe
  const cumul = [0];
  for (let i = 1; i < m.pts.length; i++) cumul.push(cumul[i - 1] + Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1]));

  const champ = (cle, lib, pas, min, max, titre) => `<label title="${titre || ''}">${lib} <input type="number" data-p="${cle}" value="${P[cle]}" step="${pas}" min="${min}" max="${max}"></label>`;
  el.innerHTML = `
    ${piste ? champ('largeur', 'Largeur de la piste (m)', 1, 1, 200, 'Largeur de la plateforme terrassée, centrée sur le tracé') : champ('altitude', 'Altitude de la plateforme (m)', 0.1, 0, 5000)}
    ${champ('talusDeblai', 'Talus de déblai (H pour 1 V)', 0.1, 0, 10, 'Mètres horizontaux par mètre de hauteur. 1 = 45°. 0 = pas de talus (mur ou bord vertical)')}
    ${champ('talusRemblai', 'Talus de remblai (H pour 1 V)', 0.1, 0, 10, '1,5 = 3 pour 2, pente habituelle d\'un remblai. 0 = pas de talus')}
    ${champ('foisonnement', 'Foisonnement des déblais', 0.05, 0.5, 3, 'Volume occupé par 1 m³ de terrain une fois extrait (1,25 = +25 %)')}
    ${piste ? `<div class="info" style="margin-top:6px">Altitude du projet à chaque sommet (pente régulière entre deux sommets) :</div>
      <table class="som"><tr><td>Sommet</td><td>Terrain</td><td>Projet</td></tr>${m.pts.map((p, i) =>
        `<tr><td>${i + 1} · ${nf(cumul[i], 0)} m</td><td>${nf(terrain[i], 1)}</td><td><input type="number" data-a="${i}" value="${P.altitudes[i]}" step="0.1"></td></tr>`).join('')}</table>` : ''}
    <div class="boutons">
      ${piste ? '<button data-b="terrain" title="Remettre le projet au niveau du terrain à chaque sommet">Suivre le terrain</button><button data-b="regulier" title="Pente constante du premier au dernier sommet">Pente régulière</button>'
              : '<button data-b="moyenne" title="Altitude moyenne du terrain dans le contour">Altitude moyenne</button>'}
      <button data-b="equilibre" title="Monte ou descend tout le projet pour que les déblais foisonnés compensent les remblais">Équilibrer déblai / remblai</button>
    </div>
    <div class="resultat"><div class="info">Calcul…</div></div>
    <label>Opacité <input type="range" min="0.2" max="1" step="0.05" value="${T.opacite}"></label>
    <div class="degrade"></div><div class="bornes"><span class="bR">remblai</span><span>0</span><span class="bD">déblai</span></div>`;
  const elRes = el.querySelector('.resultat');
  const ecrire = () => {                                   // remet les valeurs de P dans les champs
    el.querySelectorAll('input[data-p]').forEach(i => { i.value = P[i.dataset.p]; });
    el.querySelectorAll('input[data-a]').forEach(i => { i.value = P.altitudes[+i.dataset.a]; });
  };

  async function calculer(equilibre) {
    const moi = ++T.jeton;
    try {
      const rep = await fetch('api/terrassement', { method: 'POST', body: JSON.stringify({ type: piste ? 'piste' : 'plateforme', pts: m.pts, largeur: P.largeur,
        altitudes: P.altitudes, altitude: P.altitude, talusDeblai: P.talusDeblai, talusRemblai: P.talusRemblai, foisonnement: P.foisonnement, equilibre: !!equilibre }) });
      if (!rep.ok) throw new Error((await rep.json()).erreur || 'serveur ' + rep.status);
      const R = JSON.parse(rep.headers.get('X-Resultat')), g = new Float32Array(await rep.arrayBuffer());
      if (moi !== T.jeton || m.terr !== T) return;
      if (equilibre && R.decalage) {                       // le serveur a décalé le projet : on reporte le décalage dans les altitudes
        if (piste) P.altitudes = P.altitudes.map(z => Math.round((z + R.decalage) * 100) / 100); else P.altitude = Math.round((P.altitude + R.decalage) * 100) / 100;
        ecrire();
      }
      T.res = R;
      // carte des épaisseurs : rouge = déblai, bleu = remblai, d'autant plus soutenu que la hauteur est grande
      const hmax = Math.max(R.hauteurDeblai, R.hauteurRemblai, 0.5);
      const cv = document.createElement('canvas'); cv.width = R.cols; cv.height = R.rows;
      const c2 = cv.getContext('2d'), img = c2.createImageData(R.cols, R.rows);
      for (let i = 0; i < g.length; i++) {
        const e = g[i]; if (Number.isNaN(e) || e === 0) continue;
        const a = 0.25 + 0.75 * Math.min(1, Math.abs(e) / hmax);
        img.data[i * 4] = e > 0 ? 220 : 30; img.data[i * 4 + 1] = e > 0 ? 40 : 80; img.data[i * 4 + 2] = e > 0 ? 30 : 220; img.data[i * 4 + 3] = Math.round(a * 255);
      }
      c2.putImageData(img, 0, 0);
      T.canvas = cv; T.bornes = [R.xmin, R.ymax - R.rows * R.pas, R.xmin + R.cols * R.pas, R.ymax];
      const neuve = L.Proj.imageOverlay(cv.toDataURL('image/png'), L.bounds([T.bornes[0], T.bornes[1]], [T.bornes[2], T.bornes[3]]), { opacity: T.opacite, interactive: false });
      T.couche.clearLayers(); T.couche.addLayer(neuve); T.image = neuve;
      m.couche.setStyle({ fillOpacity: 0 });
      const fois = R.deblai * P.foisonnement, bilan = fois - R.remblai, m3 = v => nf(v, v < 100 ? 1 : 0) + ' m³';
      const rang = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
      elRes.innerHTML = `<table class="res">
        ${rang('Déblai (en place)', m3(R.deblai))}
        ${rang('Déblai foisonné', m3(fois))}
        ${rang('Remblai', m3(R.remblai))}
        ${rang(bilan >= 0 ? 'Excédent à évacuer' : 'Déficit à apporter', m3(Math.abs(bilan)))}
        ${rang('Hauteur max déblai / remblai', nf(R.hauteurDeblai, 1) + ' / ' + nf(R.hauteurRemblai, 1) + ' m')}
        ${rang('Plateforme', fmtSurf(R.surfacePlateforme))}
        ${rang('Emprise terrassée (avec talus)', fmtSurf(R.surfaceDeblai + R.surfaceRemblai))}
        ${piste ? rang('Pente en long max', nf(Math.max(...P.altitudes.slice(1).map((z, i) => Math.abs(z - P.altitudes[i]) / Math.max(0.01, cumul[i + 1] - cumul[i]))) * 100, 1) + ' %') : ''}
        </table>` +
        (R.tronque ? '<div class="note">Des talus dépassent 80 m de large : ils sont coupés, les volumes sont sous-estimés. Rapprochez le projet du terrain.</div>' : '') +
        (R.horsMnt ? `<div class="note">${fmtSurf(R.horsMnt)} de plateforme hors du MNT, non comptés.</div>` : '') +
        `<div class="info">Maille de calcul ${nf(R.pas, 0)} m sur le MNT 2024. Estimation d'avant-projet : sans dévers, sans décapage de terre végétale ni purge.</div>`;
      el.querySelector('.bR').textContent = 'remblai ' + nf(hmax, 1) + ' m'; el.querySelector('.bD').textContent = 'déblai ' + nf(hmax, 1) + ' m';
      sauvegarder();
      document.dispatchEvent(new Event('calques'));           // la vue 3D reprend la carte déblai / remblai
    } catch (e) {
      if (moi === T.jeton && m.terr === T) elRes.innerHTML = `<div class="note">Calcul impossible : ${e.message}.</div>`;
    }
  }
  const planifier = () => { clearTimeout(T.minuterie); T.minuterie = setTimeout(() => calculer(false), 350); };

  el.querySelectorAll('input[data-p]').forEach(i => i.oninput = () => { const v = parseFloat(i.value); if (isFinite(v)) { P[i.dataset.p] = v; planifier(); } });
  el.querySelectorAll('input[data-a]').forEach(i => i.oninput = () => { const v = parseFloat(i.value); if (isFinite(v)) { P.altitudes[+i.dataset.a] = v; planifier(); } });
  el.querySelector('input[type=range]').oninput = e => { T.opacite = +e.target.value; if (T.image) T.image.setOpacity(T.opacite); document.dispatchEvent(new Event('calques')); };
  el.querySelectorAll('button[data-b]').forEach(b => b.onclick = () => {
    const quoi = b.dataset.b, n = m.pts.length;
    if (quoi === 'equilibre') return calculer(true);
    if (quoi === 'terrain') P.altitudes = terrain.map(z => Math.round(z * 10) / 10);
    else if (quoi === 'regulier') P.altitudes = P.altitudes.map((z, i) => Math.round((P.altitudes[0] + (P.altitudes[n - 1] - P.altitudes[0]) * cumul[i] / cumul[n - 1]) * 100) / 100);
    else if (quoi === 'moyenne') P.altitude = Math.round(s.altMoy * 10) / 10;
    ecrire(); calculer(false);
  });
  calculer(false);
}
