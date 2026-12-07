'use strict';
// Onglet « SIG » : couches d'objets (points, lignes, surfaces) avec fiche à champs libres, photos géolocalisées,
// documents et liens. Tout est enregistré sur le poste : donnees/sig.json et donnees/sig-fichiers/. Chargé après pistes.js.
(() => {
  const el = document.getElementById('ongletSig');
  const css = document.createElement('style');
  css.textContent = `
    #ongletSig { overflow-y: auto; padding: 10px 12px; } #ongletSig > * { flex-shrink: 0; }
    #ongletSig h2 { margin: 0; font-size: 14.5px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #ongletSig .tete { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
    #ongletSig button, .sigModale button { font: inherit; padding: 5px 9px; border: 1px solid var(--bord); border-radius: 5px; background: #fff; cursor: pointer; color: var(--texte); }
    #ongletSig button:hover, .sigModale button:hover { background: #f0f3f6; }
    #ongletSig button.principal, .sigModale button.principal { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
    #ongletSig button.nu { border: 0; padding: 3px 6px; color: var(--doux); }
    #ongletSig button.danger { color: #c92a2a; }
    #ongletSig .boutons { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
    #ongletSig input[type=text], #ongletSig input[type=number], #ongletSig input[type=date], #ongletSig input[type=search], #ongletSig select, #ongletSig textarea,
    .sigModale input[type=text], .sigModale input[type=number], .sigModale input[type=search], .sigModale select { font: inherit; padding: 4px 6px; border: 1px solid var(--bord); border-radius: 5px; width: 100%; background: #fff; }
    #ongletSig textarea { resize: vertical; min-height: 54px; }
    #ongletSig .info { color: var(--doux); font-size: 12px; margin: 6px 0; }
    #ongletSig .avis { color: #a15c00; font-size: 12px; margin: 6px 0; }
    .sigCouche { display: flex; align-items: center; gap: 7px; padding: 6px 0; border-top: 1px solid #eef1f4; }
    .sigCouche .nom { flex: 1; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .sigCouche .nom:hover { color: var(--accent); }
    .sigCouche small { color: var(--doux); }
    .sigClasses { padding: 0 0 5px 30px; font-size: 12px; color: var(--doux); display: flex; flex-wrap: wrap; gap: 3px 10px; }
    .sigClasses i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: -1px; }
    .sigObjet { display: flex; gap: 6px; padding: 5px 4px; border-top: 1px solid #eef1f4; cursor: pointer; align-items: center; }
    .sigObjet:hover { background: #f0f3f6; }
    .sigObjet span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sigObjet small { color: var(--doux); white-space: nowrap; }
    .sigChamp { display: block; margin: 7px 0; } .sigChamp > span { display: block; color: var(--doux); font-size: 12px; margin-bottom: 2px; }
    .sigPhotos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; margin: 6px 0; }
    .sigPhotos .ph { position: relative; aspect-ratio: 1; border-radius: 5px; overflow: hidden; background: #e9ecef; cursor: zoom-in; }
    .sigPhotos img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .sigPhotos .ph button, .sigDoc button { position: absolute; top: 2px; right: 2px; padding: 0 5px !important; border: 0 !important; background: rgba(0,0,0,.55) !important; color: #fff !important; border-radius: 4px; line-height: 18px; }
    .sigDoc { position: relative; display: flex; gap: 6px; align-items: center; padding: 5px 30px 5px 6px; border: 1px solid var(--bord); border-radius: 5px; margin: 4px 0; cursor: pointer; }
    .sigDoc:hover { background: #f0f3f6; } .sigDoc span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sigDoc button { top: 5px; right: 5px; }
    .sigMarque { display: flex; align-items: center; justify-content: center; }
    .sigMarque svg { display: block; filter: drop-shadow(0 1px 2px rgba(0,0,0,.5)); }
    .sigMarque.photo img { width: 40px; height: 40px; object-fit: cover; border-radius: 6px; border: 2.5px solid #fff; box-shadow: 0 1px 5px rgba(0,0,0,.6); display: block; }
    .sigPoignee { width: 14px; height: 14px; border-radius: 50%; background: #fff; border: 3px solid #0b6bcb; box-shadow: 0 1px 4px rgba(0,0,0,.5); cursor: move; }
    .sigPoignee.milieu { width: 10px; height: 10px; border-width: 2px; opacity: .75; cursor: copy; margin: 2px; }
    .etiquette.sig { border-color: #868e96; font-size: 11.5px; padding: 0 5px; }
    .sans-noms-sig .etiquette.sig { display: none; }
    .sigModale { position: fixed; inset: 0; z-index: 6000; background: rgba(20,28,38,.5); display: flex; align-items: center; justify-content: center; }
    .sigModale .boite { background: #fff; border-radius: 10px; box-shadow: 0 10px 40px rgba(0,0,0,.35); padding: 16px 18px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto; }
    .sigModale h2 { margin: 0 0 10px; font-size: 16px; }
    .sigModale table { border-collapse: collapse; width: 100%; } .sigModale td, .sigModale th { padding: 4px 6px; text-align: left; vertical-align: middle; }
    .sigModale .tableau th { position: sticky; top: 0; background: #f3f5f8; cursor: pointer; white-space: nowrap; border-bottom: 1px solid var(--bord); }
    .sigModale .tableau td { border-bottom: 1px solid #eef1f4; white-space: nowrap; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
    .sigModale .tableau tbody tr { cursor: pointer; } .sigModale .tableau tbody tr:hover { background: #e6f0fb; }
    .sigModale .grille { display: grid; grid-template-columns: 150px 1fr; gap: 7px 10px; align-items: center; }
    .sigModale .pied { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }
    .sigModale img.grande { max-width: min(1200px, calc(100vw - 80px)); max-height: calc(100vh - 140px); display: block; border-radius: 6px; }`;
  document.head.appendChild(css);

  // ---------- Données ----------
  const S = { couches: [], n: 0 };
  let vue = { ecran: 'couches', couche: null, objet: null }, saisie = null, filtre = '', charge = false, minuterie = null;
  const groupes = new Map();                               // couche.id -> L.layerGroup
  const surbrillance = L.layerGroup().addTo(carte);
  const id = () => ++S.n;
  const propre = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TYPES = { point: 'Points', ligne: 'Lignes', surface: 'Surfaces' };
  const SYMBOLES = { rond: 'Rond', carre: 'Carré', triangle: 'Triangle', losange: 'Losange', etoile: 'Étoile' };
  const PALETTE = ['#2f9e44', '#f08c00', '#e03131', '#1c7ed6', '#9c36b5', '#0c8599', '#868e96', '#5c940d'];

  function sauver() {
    if (!charge) return;
    clearTimeout(minuterie);
    minuterie = setTimeout(() => fetch('api/sig', { method: 'PUT', body: JSON.stringify(S) }).catch(() => {}), 400);
  }
  const champ = (nom, type, choix) => ({ id: 'c' + id(), nom, type: type || 'texte', choix: choix || [] });
  function couche(nom, type, couleur, symbole, champs) {
    return { id: id(), nom, type, couleur, symbole: symbole || 'rond', taille: 16, visible: true, etiquette: '', styleChamp: '', styleCouleurs: {}, vignette: false, champs: champs || [], objets: [] };
  }
  function couchesDeDepart() {
    const etat = ['Bon', 'À surveiller', 'Hors service'], coulEtat = { 'Bon': '#2f9e44', 'À surveiller': '#f08c00', 'Hors service': '#e03131' };
    const e = couche('Enneigeurs', 'point', '#1c7ed6', 'triangle', [champ('Numéro'), champ('Type', 'liste', ['Perche', 'Ventilateur', 'Lance mobile', 'Regard seul']), champ('Modèle'),
      champ('État', 'liste', etat), champ('Dernière visite', 'date'), champ('Remarques', 'note')]);
    e.etiquette = e.champs[0].id; e.styleChamp = e.champs[3].id; e.styleCouleurs = coulEtat;
    const r = couche('Réseau neige', 'ligne', '#0c8599', 'rond', [champ('Nom'), champ('Fluide', 'liste', ['Eau', 'Air', 'Électricité', 'Commande / fibre']), champ('Diamètre (mm)', 'nombre'),
      champ('Matériau'), champ('Année de pose', 'nombre'), champ('Remarques', 'note')]);
    r.styleChamp = r.champs[1].id; r.styleCouleurs = { 'Eau': '#1c7ed6', 'Air': '#868e96', 'Électricité': '#e03131', 'Commande / fibre': '#9c36b5' };
    const l = couche('Lampadaires', 'point', '#f59f00', 'rond', [champ('Numéro'), champ('Type de lampe', 'liste', ['LED', 'Sodium', 'Autre']), champ('Puissance (W)', 'nombre'),
      champ('Hauteur (m)', 'nombre'), champ('État', 'liste', etat), champ('Remarques', 'note')]);
    l.etiquette = l.champs[0].id; l.styleChamp = l.champs[4].id; l.styleCouleurs = coulEtat;
    return [e, r, l];
  }
  function couchePhotos() {
    let c = S.couches.find(k => k.photos);
    if (!c) { c = couche('Photos', 'point', '#ffffff', 'rond', [champ('Légende'), champ('Date', 'date'), champ('Auteur'), champ('Remarques', 'note')]); c.photos = true; c.vignette = true; S.couches.push(c); }
    return c;
  }

  // ---------- Apparence ----------
  const couleurDe = (c, o) => (c.styleChamp && o && c.styleCouleurs[o.v[c.styleChamp]]) || c.couleur;
  function svg(symbole, couleur, t) {
    const f = `fill="${couleur}" stroke="#fff" stroke-width="2" stroke-linejoin="round"`;
    const forme = { rond: `<circle cx="12" cy="12" r="8.5" ${f}/>`, carre: `<rect x="4" y="4" width="16" height="16" rx="2" ${f}/>`, triangle: `<path d="M12 3 21.5 20h-19Z" ${f}/>`,
      losange: `<path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" ${f}/>`, etoile: `<path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8Z" ${f}/>` }[symbole] || '';
    return `<svg viewBox="0 0 24 24" width="${t}" height="${t}">${forme}</svg>`;
  }
  const titre = (c, o) => { const v = c.etiquette && o.v[c.etiquette]; if (v) return String(v); const p = c.champs.find(k => o.v[k.id] && k.type !== 'note'); return p ? String(o.v[p.id]) : c.nom.replace(/s$/, '') + ' ' + o.id; };
  const photos = o => (o.pj || []).filter(j => j.type === 'photo');
  const centre = o => o.c.length === 1 ? o.c[0] : [o.c.reduce((s, p) => s + p[0], 0) / o.c.length, o.c.reduce((s, p) => s + p[1], 0) / o.c.length];

  function dessinerCarte() {
    for (const g of groupes.values()) carte.removeLayer(g);
    groupes.clear(); surbrillance.clearLayers();
    for (const c of S.couches) {
      if (!c.visible) continue;
      const g = L.layerGroup();
      for (const o of c.objets) {
        const coul = couleurDe(c, o), ll = o.c.map(p => versLL(p[0], p[1]));
        let m;
        if (c.type === 'point') {
          const ph = c.vignette && photos(o).find(j => j.mini);
          m = L.marker(ll[0], { icon: ph ? L.divIcon({ className: 'sigMarque photo', html: `<img src="sig-fichiers/${propre(ph.mini)}">`, iconSize: [44, 44] })
            : L.divIcon({ className: 'sigMarque', html: svg(c.symbole, coul, c.taille), iconSize: [c.taille, c.taille] }) });
        } else if (c.type === 'ligne') m = L.polyline(ll, { color: coul, weight: 3.5 });
        else m = L.polygon(ll, { color: coul, weight: 2.5, fillOpacity: 0.2 });
        const lib = c.etiquette && o.v[c.etiquette];
        if (lib) m.bindTooltip(String(lib), { permanent: true, direction: c.type === 'point' ? 'right' : 'center', offset: c.type === 'point' ? [c.taille / 2 + 2, 0] : [0, 0], className: 'etiquette sig' });
        // en mode « Coordonnées », un clic sur l'objet ouvre sa fiche ; dans les autres modes le clic va à l'outil en cours
        m.on('click', e => { if (window.outils.etat().mode === 'point') { L.DomEvent.stop(e); ouvrirFiche(c, o); } });
        g.addLayer(m);
      }
      g.addTo(carte); groupes.set(c.id, g);
    }
    if (vue.ecran === 'fiche' && vue.objet && vue.couche.visible) {
      const o = vue.objet, ll = o.c.map(p => versLL(p[0], p[1]));
      surbrillance.addLayer(vue.couche.type === 'point' ? L.circleMarker(ll[0], { radius: 17, color: '#0b6bcb', weight: 3, fill: false, interactive: false })
        : L.polyline(vue.couche.type === 'surface' ? ll.concat([ll[0]]) : ll, { color: '#0b6bcb', weight: 8, opacity: 0.45, interactive: false }));
    }
    noms();
    document.dispatchEvent(new Event('calques'));           // la vue 3D reprend les objets
  }
  const noms = () => document.getElementById('carte').classList.toggle('sans-noms-sig', carte.getZoom() < 4);
  carte.on('zoomend', noms);
  const majeur = () => { sauver(); dessinerCarte(); rendre(); };

  // ---------- Modification du tracé d'une ligne ou d'une surface : poignées à glisser ----------
  let edition = null;                                      // { c, o, g }
  function finEdition() { if (edition) { carte.removeLayer(edition.g); edition = null; } }
  function editer(c, o) {
    finEdition();
    edition = { c, o, g: L.layerGroup().addTo(carte) };
    if (en3d()) alert('La modification du tracé se fait sur la carte 2D : revenez à la carte pour glisser les points.');
    poignees(); rendre();
  }
  function poignees() {
    const { c, o, g } = edition, ferme = c.type === 'surface', mini = ferme ? 3 : 2;
    g.clearLayers();
    const ll = () => { const t = o.c.map(p => versLL(p[0], p[1])); return ferme ? t.concat([t[0]]) : t; };
    const apercu = L.polyline(ll(), { color: '#0b6bcb', weight: 2, dashArray: '6 5', interactive: false }).addTo(g);
    const valider = () => { o.modifie = new Date().toISOString().slice(0, 10); sauver(); dessinerCarte(); poignees(); rendre(); };
    o.c.forEach((p, i) => {
      const m = L.marker(versLL(p[0], p[1]), { draggable: true, zIndexOffset: 2000, icon: L.divIcon({ className: 'sigPoignee', iconSize: [14, 14] }),
        title: 'Glisser pour déplacer ; clic droit pour supprimer ce point' }).addTo(g);
      m.on('drag', () => { o.c[i] = versL93(m.getLatLng()); apercu.setLatLngs(ll()); });
      m.on('dragend', valider);
      m.on('click', e => L.DomEvent.stop(e));
      m.on('contextmenu', e => { L.DomEvent.stop(e); if (o.c.length > mini) { o.c.splice(i, 1); valider(); } });
    });
    // un petit point au milieu de chaque segment : un clic y ajoute un sommet
    const n = o.c.length;
    for (let i = 0; i < (ferme ? n : n - 1); i++) {
      const a = o.c[i], b = o.c[(i + 1) % n], mi = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const m = L.marker(versLL(mi[0], mi[1]), { zIndexOffset: 1500, icon: L.divIcon({ className: 'sigPoignee milieu', iconSize: [14, 14] }), title: 'Cliquer pour ajouter un point ici' }).addTo(g);
      m.on('click', e => { L.DomEvent.stop(e); o.c.splice(i + 1, 0, mi); valider(); });
    }
  }
  // Objet le plus proche d'un point (pour le clic en vue 3D) : { c, o } ou null
  function proche(p, tol) {
    const dSeg = (a, b) => { const ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / l2)) : 0; return Math.hypot(p[0] - a[0] - ux * t, p[1] - a[1] - uy * t); };
    let mieux = null, dMin = tol;
    for (const c of S.couches) {
      if (!c.visible) continue;
      for (const o of c.objets) {
        let d = Infinity;
        if (c.type === 'point') d = Math.hypot(p[0] - o.c[0][0], p[1] - o.c[0][1]) * 0.6;       // un point l'emporte sur une ligne voisine
        else { const n = o.c.length; for (let i = 0; i < (c.type === 'surface' ? n : n - 1); i++) d = Math.min(d, dSeg(o.c[i], o.c[(i + 1) % n])); }
        if (d < dMin) { dMin = d; mieux = { c, o }; }
      }
    }
    return mieux;
  }

  // ---------- Panneau ----------
  function rendre() {
    if (edition && (vue.ecran !== 'fiche' || vue.objet !== edition.o)) finEdition();
    if (vue.ecran === 'fiche' && vue.objet) return rendreFiche();
    if (vue.ecran === 'couche' && vue.couche) return rendreCouche();
    rendreCouches();
  }
  const nb = c => c.objets.length + (c.objets.length > 1 ? ' objets' : ' objet');

  function rendreCouches() {
    el.innerHTML = `<div class="tete"><h2>Couches</h2><button class="principal" data-a="nouvelle">＋ Couche</button></div>
      <input type="search" placeholder="Rechercher dans les fiches…" value="${propre(filtre)}">
      <div class="liste"></div>
      <div class="boutons"><button data-a="photos" title="Les photos prises au téléphone sont placées à l'endroit de la prise de vue">Ajouter des photos…</button><button data-a="import">Importer GeoJSON…</button></div>
      <div class="info">Astuce : glissez des photos sur la carte, elles se placent à l'endroit où elles ont été prises. Cliquez sur un objet de la carte (outil « Coordonnées ») pour ouvrir sa fiche.</div>
      <input type="file" accept="image/*" multiple hidden class="fPhotos"><input type="file" accept=".geojson,.json" hidden class="fImport">`;
    const liste = el.querySelector('.liste'), rech = el.querySelector('input[type=search]');
    const remplir = () => {
      liste.innerHTML = '';
      const q = filtre.trim().toLowerCase();
      if (q) {                                             // recherche dans toutes les fiches
        let n = 0;
        for (const c of S.couches) for (const o of c.objets) {
          if (!(titre(c, o) + ' ' + c.champs.map(k => o.v[k.id] || '').join(' ') + ' ' + (o.pj || []).map(j => j.nom).join(' ')).toLowerCase().includes(q)) continue;
          if (++n > 150) break;
          const d = document.createElement('div'); d.className = 'sigObjet';
          d.innerHTML = `${svg(c.type === 'point' ? c.symbole : 'carre', couleurDe(c, o), 14)}<span>${propre(titre(c, o))}</span><small>${propre(c.nom)}</small>`;
          d.onclick = () => ouvrirFiche(c, o, true);
          liste.appendChild(d);
        }
        if (!n) liste.innerHTML = '<div class="info">Aucune fiche ne contient ce texte.</div>';
        return;
      }
      for (const c of S.couches) {
        const d = document.createElement('div'); d.className = 'sigCouche';
        d.innerHTML = `<input type="checkbox" ${c.visible ? 'checked' : ''} title="Afficher ou masquer">${svg(c.type === 'point' ? c.symbole : 'carre', c.couleur === '#ffffff' ? '#adb5bd' : c.couleur, 16)}
          <span class="nom" title="Ouvrir la couche">${propre(c.nom)}</span><small>${c.objets.length}</small><button class="nu" title="Réglages de la couche">⚙</button>`;
        d.querySelector('input').onchange = e => { c.visible = e.target.checked; sauver(); dessinerCarte(); };
        d.querySelector('.nom').onclick = () => { vue = { ecran: 'couche', couche: c, objet: null }; rendre(); };
        d.querySelector('button').onclick = () => editerCouche(c);
        liste.appendChild(d);
        if (c.styleChamp) {
          const k = c.champs.find(x => x.id === c.styleChamp);
          if (k) { const s = document.createElement('div'); s.className = 'sigClasses'; s.innerHTML = k.choix.map(v => `<span><i style="background:${c.styleCouleurs[v] || c.couleur}"></i>${propre(v)}</span>`).join(''); liste.appendChild(s); }
        }
      }
      if (!S.couches.length) liste.innerHTML = '<div class="info">Aucune couche. Créez-en une avec « ＋ Couche ».</div>';
    };
    rech.oninput = () => { filtre = rech.value; remplir(); };
    remplir();
    el.querySelector('[data-a=nouvelle]').onclick = () => { const c = couche('Nouvelle couche', 'point', PALETTE[S.couches.length % PALETTE.length], 'rond', [champ('Nom'), champ('Remarques', 'note')]); c.etiquette = c.champs[0].id; S.couches.push(c); majeur(); editerCouche(c); };
    const fP = el.querySelector('.fPhotos'), fI = el.querySelector('.fImport');
    el.querySelector('[data-a=photos]').onclick = () => fP.click();
    fP.onchange = () => { const f = [...fP.files]; fP.value = ''; if (f.length) deposer(f, null); };
    el.querySelector('[data-a=import]').onclick = () => fI.click();
    fI.onchange = async () => { const f = fI.files[0]; fI.value = ''; if (f) importerGeoJSON(f); };
  }

  function rendreCouche() {
    const c = vue.couche;
    el.innerHTML = `<div class="tete"><button class="nu" data-a="retour" title="Retour aux couches">←</button><h2>${propre(c.nom)}</h2><button class="nu" data-a="regler" title="Réglages de la couche">⚙</button></div>
      <div class="boutons"><button class="principal" data-a="ajouter">＋ Ajouter</button><button data-a="tableau">Tableau</button><button data-a="csv">CSV</button><button data-a="geojson">GeoJSON</button></div>
      <div class="info">${TYPES[c.type]} · ${nb(c)}${saisie && saisie.couche === c ? ' · saisie en cours : cliquez sur la carte' : ''}</div><div class="liste"></div>`;
    const liste = el.querySelector('.liste');
    c.objets.slice(0, 300).forEach(o => {
      const d = document.createElement('div'); d.className = 'sigObjet';
      const n = (o.pj || []).length;
      d.innerHTML = `${svg(c.type === 'point' ? c.symbole : 'carre', couleurDe(c, o), 14)}<span>${propre(titre(c, o))}</span><small>${n ? '📎 ' + n : ''}</small>`;
      d.onclick = () => ouvrirFiche(c, o, true);
      liste.appendChild(d);
    });
    if (c.objets.length > 300) liste.insertAdjacentHTML('beforeend', '<div class="info">Liste limitée aux 300 premiers : utilisez le tableau.</div>');
    el.querySelector('[data-a=retour]').onclick = () => { vue = { ecran: 'couches' }; rendre(); };
    el.querySelector('[data-a=regler]').onclick = () => editerCouche(c);
    el.querySelector('[data-a=ajouter]').onclick = () => commencer(c);
    el.querySelector('[data-a=tableau]').onclick = () => tableau(c);
    el.querySelector('[data-a=csv]').onclick = () => exporter(c, 'csv');
    el.querySelector('[data-a=geojson]').onclick = () => exporter(c, 'geojson');
  }

  // ---------- Saisie sur la carte ----------
  function commencer(c) { saisie = { couche: c }; window.outils.mode('sig'); rendre(); }
  function arreter() { saisie = null; if (window.outils.etat().mode === 'sig') window.outils.mode('point'); }
  function creer(c, pts, valeurs) {
    const o = { id: id(), c: pts, v: valeurs || {}, pj: [], cree: new Date().toISOString().slice(0, 10) };
    c.objets.push(o);
    return o;
  }

  // ---------- Fiche d'un objet ----------
  function ouvrirFiche(c, o, centrer) {
    vue = { ecran: 'fiche', couche: c, objet: o };
    document.querySelector('#onglets button[data-onglet="Sig"]').click();
    if (centrer) voir(c, o);
    dessinerCarte(); rendre();
  }
  function voir(c, o) {
    if (en3d()) return document.dispatchEvent(new CustomEvent('voir3d', { detail: { pts: o.c.length > 2 ? o.c : [o.c[0], [centre(o)[0] + 120, centre(o)[1] + 120], [centre(o)[0] - 120, centre(o)[1] - 120]] } }));
    if (o.c.length === 1) carte.setView(versLL(o.c[0][0], o.c[0][1]), Math.max(carte.getZoom(), 6));
    else carte.fitBounds(L.latLngBounds(o.c.map(p => versLL(p[0], p[1]))).pad(0.4));
  }
  function rendreFiche() {
    const c = vue.couche, o = vue.objet;
    const saisieChamp = k => {
      const v = o.v[k.id] == null ? '' : o.v[k.id];
      if (k.type === 'liste') return `<select data-c="${k.id}"><option value=""></option>${k.choix.map(x => `<option ${x === v ? 'selected' : ''}>${propre(x)}</option>`).join('')}${v && !k.choix.includes(v) ? `<option selected>${propre(v)}</option>` : ''}</select>`;
      if (k.type === 'note') return `<textarea data-c="${k.id}">${propre(v)}</textarea>`;
      if (k.type === 'oui') return `<select data-c="${k.id}"><option value=""></option><option ${v === 'Oui' ? 'selected' : ''}>Oui</option><option ${v === 'Non' ? 'selected' : ''}>Non</option></select>`;
      return `<input type="${k.type === 'nombre' ? 'number' : k.type === 'date' ? 'date' : 'text'}" ${k.type === 'nombre' ? 'step="any"' : ''} data-c="${k.id}" value="${propre(v)}">`;
    };
    const ph = photos(o), docs = (o.pj || []).filter(j => j.type !== 'photo');
    el.innerHTML = `<div class="tete"><button class="nu" data-a="retour" title="Retour à la couche">←</button><h2>${propre(titre(c, o))}</h2></div>
      <div class="info">${propre(c.nom)} · <span class="geo">…</span></div>
      ${c.champs.map(k => `<label class="sigChamp"><span>${propre(k.nom)}</span>${saisieChamp(k)}</label>`).join('')}
      <div class="info" style="margin-top:10px;font-weight:600;color:var(--texte)">Photos, documents et liens</div>
      <div class="sigPhotos">${ph.map(j => `<div class="ph" data-j="${j.id}" title="${propre(j.nom)}${j.date ? ' · ' + j.date : ''}"><img src="sig-fichiers/${propre(j.mini || j.fichier)}" loading="lazy"><button title="Retirer">✕</button></div>`).join('')}</div>
      ${docs.map(j => `<div class="sigDoc" data-j="${j.id}" title="${propre(j.type === 'lien' ? j.url : j.nom)}"><b>${j.type === 'lien' ? '🔗' : '📄'}</b><span>${propre(j.nom)}</span><button title="Retirer">✕</button></div>`).join('')}
      <div class="boutons"><button data-a="fichier">＋ Photo ou fichier…</button><button data-a="lien">＋ Lien…</button></div>
      <div class="boutons"><button data-a="voir">Voir</button>${c.type === 'point' ? '<button data-a="deplacer" title="Puis cliquez le nouvel emplacement sur la carte">Déplacer</button>'
          : `<button data-a="tracer" ${edition && edition.o === o ? 'class="principal"' : ''} title="Déplacer, ajouter ou supprimer des points du tracé">${edition && edition.o === o ? 'Terminer le tracé' : 'Modifier le tracé'}</button>`}
        <button data-a="autre" title="Ajouter un autre objet dans cette couche">＋ Un autre</button><button class="danger" data-a="supprimer">Supprimer</button></div>
      <div class="avis">${saisie && saisie.deplacer === o ? 'Cliquez sur la carte le nouvel emplacement.' : edition && edition.o === o ? 'Glissez les points pour les déplacer. Cliquez un petit point (milieu d\'un segment) pour ajouter un sommet. Clic droit sur un point pour le supprimer.' : ''}</div>
      <input type="file" multiple hidden>`;
    // position, altitude, longueur ou surface
    const geo = el.querySelector('.geo');
    if (c.type === 'point') {
      geo.textContent = `X ${nf(o.c[0][0], 1)} · Y ${nf(o.c[0][1], 1)}`;
      api(`api/altitude?x=${o.c[0][0]}&y=${o.c[0][1]}`).then(r => { if (vue.objet === o && r.altitude !== null) geo.textContent += ` · altitude ${nf(r.altitude, 1)} m`; }).catch(() => {});
    } else geo.textContent = c.type === 'ligne' ? 'longueur ' + fmtDist(window.outils.longueur(o.c, false)) : 'surface ' + fmtSurf(window.outils.aire(o.c));
    el.querySelectorAll('[data-c]').forEach(i => i.onchange = () => {
      o.v[i.dataset.c] = i.value; o.modifie = new Date().toISOString().slice(0, 10); sauver();
      if (i.dataset.c === c.etiquette || i.dataset.c === c.styleChamp) dessinerCarte();
      el.querySelector('h2').textContent = titre(c, o);
    });
    const retirer = (j, e) => { e.stopPropagation(); if (!confirm('Retirer « ' + j.nom + ' » de cette fiche ?')) return;
      o.pj.splice(o.pj.indexOf(j), 1);
      for (const f of [j.fichier, j.mini]) if (f) fetch('api/sig/fichier?nom=' + encodeURIComponent(f), { method: 'DELETE', headers: { 'X-Karellis': '1' } }).catch(() => {});
      majeur(); };
    el.querySelectorAll('[data-j]').forEach(d => {
      const j = o.pj.find(x => String(x.id) === d.dataset.j);
      d.querySelector('button').onclick = e => retirer(j, e);
      d.onclick = () => {
        if (j.type === 'photo') return agrandir(j);
        if (j.type === 'doc') return window.open('sig-fichiers/' + encodeURIComponent(j.fichier), '_blank');
        if (/^https?:\/\//i.test(j.url)) return window.open(j.url, '_blank', 'noopener');
        fetch('api/sig/ouvrir', { method: 'POST', headers: { 'X-Karellis': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ cible: j.url }) }).catch(() => {});
      };
    });
    const fI = el.querySelector('input[type=file]');
    const agir = { retour: () => { vue = { ecran: 'couche', couche: c }; arreter(); dessinerCarte(); rendre(); }, voir: () => voir(c, o),
      fichier: () => fI.click(),
      lien: () => { const url = prompt('Adresse du lien : page web (https://…), ou chemin d\'un fichier ou d\'un dossier du poste ou du réseau (C:\\… ou \\\\serveur\\…)'); if (!url || !url.trim()) return;
        const nom = prompt('Nom affiché dans la fiche :', url.trim().split(/[\\/]/).filter(Boolean).pop()) || url.trim();
        o.pj.push({ id: id(), type: 'lien', nom: nom.trim(), url: url.trim() }); majeur(); },
      deplacer: () => { saisie = { couche: c, deplacer: o }; window.outils.mode('sig'); rendre(); },
      tracer: () => { if (edition && edition.o === o) { finEdition(); rendre(); } else editer(c, o); },
      autre: () => { commencer(c); vue = { ecran: 'couche', couche: c }; dessinerCarte(); rendre(); },
      supprimer: () => { if (!confirm('Supprimer « ' + titre(c, o) + ' » et ses pièces jointes ?')) return;
        for (const j of o.pj || []) for (const f of [j.fichier, j.mini]) if (f) fetch('api/sig/fichier?nom=' + encodeURIComponent(f), { method: 'DELETE', headers: { 'X-Karellis': '1' } }).catch(() => {});
        c.objets.splice(c.objets.indexOf(o), 1); vue = { ecran: 'couche', couche: c }; majeur(); } };
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = agir[b.dataset.a]);
    fI.onchange = () => { const f = [...fI.files]; fI.value = ''; if (f.length) deposer(f, o); };
  }
  function agrandir(j) {
    const m = modale(`<h2>${propre(j.nom)}${j.date ? ' <small style="font-weight:400;color:var(--doux)">· ' + propre(j.date) + '</small>' : ''}</h2><img class="grande" src="sig-fichiers/${propre(j.fichier)}">
      <div class="pied"><button data-a="orig">Ouvrir dans un onglet</button><button class="principal" data-a="fermer">Fermer</button></div>`);
    m.querySelector('[data-a=orig]').onclick = () => window.open('sig-fichiers/' + encodeURIComponent(j.fichier), '_blank');
  }
  function modale(html) {
    const m = document.createElement('div'); m.className = 'sigModale'; m.innerHTML = `<div class="boite">${html}</div>`;
    document.body.appendChild(m);
    m.onclick = e => { if (e.target === m) m.remove(); };
    const f = m.querySelector('[data-a=fermer]'); if (f) f.onclick = () => m.remove();
    return m;
  }

  // ---------- Photos géolocalisées et pièces jointes ----------
  // Lecture de la position GPS, de la date et de la direction dans les métadonnées (EXIF) d'une photo JPEG
  function exif(tampon) {
    try {
      const v = new DataView(tampon);
      if (v.getUint16(0) !== 0xFFD8) return {};
      let p = 2;
      while (p < v.byteLength - 12) {
        const marque = v.getUint16(p), l = v.getUint16(p + 2);
        if ((marque & 0xFF00) !== 0xFF00) break;
        if (marque === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
          const b = p + 10, le = v.getUint16(b) === 0x4949, u16 = d => v.getUint16(b + d, le), u32 = d => v.getUint32(b + d, le);
          const ifd = d => { const t = {}, n = u16(d); for (let i = 0; i < n; i++) { const e = d + 2 + i * 12; t[u16(e)] = { n: u32(e + 4), ou: e + 8 }; } return t; };
          const fraction = (e, k) => { const d = u32(e.ou) + k * 8; return u32(d) / u32(d + 4); };
          const texte = e => { const d = e.n > 4 ? u32(e.ou) : e.ou; let s = ''; for (let i = 0; i < e.n - 1; i++) s += String.fromCharCode(v.getUint8(b + d + i)); return s; };
          const r = {}, i0 = ifd(u32(4));
          if (i0[0x8769]) { const x = ifd(u32(i0[0x8769].ou)); if (x[0x9003]) r.date = texte(x[0x9003]).slice(0, 10).replace(/:/g, '-'); }
          if (i0[0x8825]) {
            const g = ifd(u32(i0[0x8825].ou)), deg = e => fraction(e, 0) + fraction(e, 1) / 60 + fraction(e, 2) / 3600;
            if (g[2] && g[4]) { r.lat = deg(g[2]) * (g[1] && texte(g[1]) === 'S' ? -1 : 1); r.lon = deg(g[4]) * (g[3] && texte(g[3]) === 'W' ? -1 : 1); }
            if (g[17]) r.cap = fraction(g[17], 0);
          }
          if (!isFinite(r.lat) || !isFinite(r.lon) || (r.lat === 0 && r.lon === 0)) { delete r.lat; delete r.lon; }
          return r;
        }
        p += 2 + l;
      }
    } catch (_) {}
    return {};
  }
  async function envoyer(nom, corps) {
    const r = await fetch('api/sig/fichier?nom=' + encodeURIComponent(nom), { method: 'POST', headers: { 'X-Karellis': '1' }, body: corps });
    if (!r.ok) throw new Error('envoi refusé');
    return (await r.json()).fichier;
  }
  async function vignette(f) {
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 360 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.82));
    } catch (_) { return null; }
  }
  // Dépôt de fichiers : sur une fiche ouverte (objet) ils s'y ajoutent ; sinon chaque photo crée un point dans la couche « Photos »
  async function deposer(fichiers, objet) {
    const sansGps = []; let dernier = null, n = 0;
    for (const f of fichiers) {
      const image = /^image\//.test(f.type) && !/heic|heif/i.test(f.type);
      if (!objet && !image) continue;
      try {
        const meta = image ? exif(await f.arrayBuffer()) : {}, mini = image ? await vignette(f) : null;
        const j = { id: id(), type: image && mini ? 'photo' : 'doc', nom: f.name, fichier: await envoyer(f.name, f), date: meta.date || '' };
        if (mini) j.mini = await envoyer('mini-' + f.name.replace(/\.[^.]+$/, '') + '.jpg', mini);
        if (meta.cap !== undefined) j.cap = Math.round(meta.cap);
        if (objet) objet.pj.push(j);
        else {
          const c = couchePhotos(); let p;
          if (meta.lat !== undefined) p = versL93(L.latLng(meta.lat, meta.lon));
          else { p = versL93(carte.getCenter()); p[0] += sansGps.length * 6; sansGps.push(f.name); }
          const v = {}; v[c.champs[0].id] = f.name.replace(/\.[^.]+$/, ''); if (meta.date) v[c.champs[1].id] = meta.date;
          dernier = { c, o: creer(c, [p], v) }; dernier.o.pj.push(j); c.visible = true;
        }
        n++;
      } catch (e) { alert('« ' + f.name + ' » n\'a pas pu être enregistré : ' + e.message); }
    }
    if (!n) return;
    if (dernier) { vue = { ecran: 'fiche', couche: dernier.c, objet: dernier.o }; document.querySelector('#onglets button[data-onglet="Sig"]').click(); if (n === 1 || sansGps.length) voir(dernier.c, dernier.o); }
    majeur();
    if (sansGps.length) alert(sansGps.length + ' photo(s) sans position GPS (' + sansGps.slice(0, 4).join(', ') + (sansGps.length > 4 ? '…' : '') + ') : elles sont posées au centre de la carte. Ouvrez leur fiche et utilisez « Déplacer ».');
  }
  // glisser-déposer de fichiers sur la carte ou sur une fiche
  document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (!e.dataTransfer || !e.dataTransfer.files.length || e.target.closest('.sigModale, #majFond')) return;
    e.preventDefault();
    const f = [...e.dataTransfer.files], surFiche = vue.ecran === 'fiche' && vue.objet && e.target.closest('#ongletSig');
    if (surFiche) deposer(f, vue.objet); else if (f.some(x => /^image\//.test(x.type))) deposer(f, null);
  });

  // ---------- Réglages d'une couche ----------
  function editerCouche(c) {
    const m = modale('<h2>Réglages de la couche</h2><div class="corps" style="width:min(640px, calc(100vw - 70px))"></div>');
    const corps = m.querySelector('.corps');
    const dessiner = () => {
      const listes = c.champs.filter(k => k.type === 'liste'), style = c.champs.find(k => k.id === c.styleChamp);
      corps.innerHTML = `<div class="grille">
          <span>Nom</span><input type="text" data-p="nom" value="${propre(c.nom)}">
          <span>Type d'objets</span><select data-p="type" ${c.objets.length ? 'disabled title="La couche contient déjà des objets"' : ''}>${Object.keys(TYPES).map(t => `<option value="${t}" ${t === c.type ? 'selected' : ''}>${TYPES[t]}</option>`).join('')}</select>
          <span>Couleur</span><input type="color" data-p="couleur" value="${c.couleur}" style="width:60px;height:28px;padding:0">
          ${c.type === 'point' ? `<span>Symbole</span><select data-p="symbole">${Object.keys(SYMBOLES).map(t => `<option value="${t}" ${t === c.symbole ? 'selected' : ''}>${SYMBOLES[t]}</option>`).join('')}</select>
          <span>Taille</span><input type="number" data-p="taille" min="8" max="40" value="${c.taille}">
          <span>Photo comme symbole</span><label><input type="checkbox" data-p="vignette" ${c.vignette ? 'checked' : ''}> afficher la première photo à la place du symbole</label>` : ''}
          <span>Étiquette sur la carte</span><select data-p="etiquette"><option value="">Aucune</option>${c.champs.filter(k => k.type !== 'note').map(k => `<option value="${k.id}" ${k.id === c.etiquette ? 'selected' : ''}>${propre(k.nom)}</option>`).join('')}</select>
          <span>Couleur selon</span><select data-p="styleChamp"><option value="">Couleur unique</option>${listes.map(k => `<option value="${k.id}" ${k.id === c.styleChamp ? 'selected' : ''}>${propre(k.nom)}</option>`).join('')}</select>
          ${style ? `<span></span><div style="display:flex;flex-wrap:wrap;gap:6px 14px">${style.choix.map((v, i) => `<label style="display:flex;align-items:center;gap:5px"><input type="color" data-v="${propre(v)}" value="${c.styleCouleurs[v] || PALETTE[i % PALETTE.length]}" style="width:34px;height:24px;padding:0">${propre(v)}</label>`).join('')}</div>` : ''}
        </div>
        <h2 style="margin-top:16px">Champs de la fiche</h2>
        <table><tr><th>Nom</th><th style="width:150px">Type</th><th>Choix proposés (séparés par des virgules)</th><th></th></tr>
          ${c.champs.map((k, i) => `<tr><td><input type="text" data-k="${i}" data-q="nom" value="${propre(k.nom)}"></td>
            <td><select data-k="${i}" data-q="type">${[['texte', 'Texte'], ['nombre', 'Nombre'], ['date', 'Date'], ['liste', 'Liste de choix'], ['oui', 'Oui / Non'], ['note', 'Texte long']].map(t => `<option value="${t[0]}" ${t[0] === k.type ? 'selected' : ''}>${t[1]}</option>`).join('')}</select></td>
            <td>${k.type === 'liste' ? `<input type="text" data-k="${i}" data-q="choix" value="${propre(k.choix.join(', '))}">` : ''}</td>
            <td><button data-sup="${i}" title="Supprimer ce champ (et ses valeurs)">✕</button></td></tr>`).join('')}</table>
        <div class="pied" style="justify-content:space-between"><span><button data-a="champ">＋ Champ</button> <button data-a="supprimer" style="color:#c92a2a">Supprimer la couche</button></span><button class="principal" data-a="fermer">Fermer</button></div>`;
      corps.querySelectorAll('[data-p]').forEach(i => i.onchange = () => {
        const p = i.dataset.p; c[p] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Math.min(40, Math.max(8, +i.value || 16)) : i.value;
        if (p === 'styleChamp') { const k = c.champs.find(x => x.id === c.styleChamp); if (k) k.choix.forEach((v, n) => { if (!c.styleCouleurs[v]) c.styleCouleurs[v] = PALETTE[n % PALETTE.length]; }); }
        majeur(); if (p === 'styleChamp' || p === 'type') dessiner();
      });
      corps.querySelectorAll('[data-v]').forEach(i => i.onchange = () => { c.styleCouleurs[i.dataset.v] = i.value; majeur(); });
      corps.querySelectorAll('[data-k]').forEach(i => i.onchange = () => {
        const k = c.champs[+i.dataset.k], q = i.dataset.q;
        if (q === 'choix') k.choix = i.value.split(',').map(x => x.trim()).filter(Boolean); else k[q] = i.value;
        majeur(); if (q !== 'nom') dessiner();
      });
      corps.querySelectorAll('[data-sup]').forEach(b => b.onclick = () => { const k = c.champs[+b.dataset.sup];
        if (c.objets.some(o => o.v[k.id]) && !confirm('Supprimer le champ « ' + k.nom + ' » et les valeurs saisies ?')) return;
        c.champs.splice(+b.dataset.sup, 1); c.objets.forEach(o => delete o.v[k.id]); if (c.etiquette === k.id) c.etiquette = ''; if (c.styleChamp === k.id) c.styleChamp = ''; majeur(); dessiner(); });
      corps.querySelector('[data-a=champ]').onclick = () => { c.champs.push(champ('Nouveau champ')); majeur(); dessiner(); };
      corps.querySelector('[data-a=supprimer]').onclick = () => {
        if (!confirm('Supprimer la couche « ' + c.nom + ' »' + (c.objets.length ? ', ses ' + nb(c) + ' et leurs pièces jointes' : '') + ' ?')) return;
        for (const o of c.objets) for (const j of o.pj || []) for (const f of [j.fichier, j.mini]) if (f) fetch('api/sig/fichier?nom=' + encodeURIComponent(f), { method: 'DELETE', headers: { 'X-Karellis': '1' } }).catch(() => {});
        S.couches.splice(S.couches.indexOf(c), 1); vue = { ecran: 'couches' }; arreter(); majeur(); m.remove(); };
      corps.querySelector('[data-a=fermer]').onclick = () => m.remove();
    };
    dessiner();
  }

  // ---------- Tableau ----------
  function tableau(c) {
    const m = modale(`<h2>${propre(c.nom)} <small style="font-weight:400;color:var(--doux)">· ${nb(c)}</small></h2>
      <input type="search" placeholder="Filtrer…" style="max-width:320px;margin-bottom:8px">
      <div style="max-height:calc(100vh - 220px);overflow:auto;width:min(1100px, calc(100vw - 70px))"><table class="tableau"><thead></thead><tbody></tbody></table></div>
      <div class="pied"><button class="principal" data-a="fermer">Fermer</button></div>`);
    const cols = c.champs.map(k => ({ nom: k.nom, val: o => o.v[k.id] == null ? '' : o.v[k.id], nombre: k.type === 'nombre' }));
    if (c.type === 'point') cols.push({ nom: 'X', val: o => o.c[0][0].toFixed(1), nombre: true }, { nom: 'Y', val: o => o.c[0][1].toFixed(1), nombre: true });
    else if (c.type === 'ligne') cols.push({ nom: 'Longueur (m)', val: o => window.outils.longueur(o.c, false).toFixed(1), nombre: true });
    else cols.push({ nom: 'Surface (m²)', val: o => window.outils.aire(o.c).toFixed(0), nombre: true });
    cols.push({ nom: 'Pièces jointes', val: o => (o.pj || []).length || '', nombre: true });
    let tri = -1, sens = 1, q = '';
    const remplir = () => {
      m.querySelector('thead').innerHTML = '<tr>' + cols.map((k, i) => `<th data-i="${i}">${propre(k.nom)}${i === tri ? (sens > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
      let L2 = c.objets.filter(o => !q || cols.some(k => String(k.val(o)).toLowerCase().includes(q)));
      if (tri >= 0) { const k = cols[tri]; L2 = [...L2].sort((a, b) => (k.nombre ? (+k.val(a) || 0) - (+k.val(b) || 0) : String(k.val(a)).localeCompare(String(k.val(b)), 'fr', { numeric: true })) * sens); }
      const corps = m.querySelector('tbody'); corps.innerHTML = '';
      for (const o of L2) { const tr = document.createElement('tr'); tr.innerHTML = cols.map(k => `<td>${propre(k.val(o))}</td>`).join(''); tr.onclick = () => { m.remove(); ouvrirFiche(c, o, true); }; corps.appendChild(tr); }
      m.querySelectorAll('th').forEach(th => th.onclick = () => { const i = +th.dataset.i; if (tri === i) sens = -sens; else { tri = i; sens = 1; } remplir(); });
    };
    m.querySelector('input').oninput = e => { q = e.target.value.trim().toLowerCase(); remplir(); };
    remplir();
  }

  // ---------- Exports et import ----------
  async function exporter(c, format) {
    if (!c.objets.length) return alert('Cette couche ne contient aucun objet.');
    const base = 'karellis-' + c.nom.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-' + new Date().toISOString().slice(0, 10);
    const geo = p => { const ll = versLL(p[0], p[1]); return [+ll.lng.toFixed(7), +ll.lat.toFixed(7)]; };
    if (format === 'geojson') {
      const F = c.objets.map(o => { const pr = {}; c.champs.forEach(k => { pr[k.nom] = o.v[k.id] == null ? '' : o.v[k.id]; }); pr.pieces_jointes = (o.pj || []).map(j => j.type === 'lien' ? j.url : j.nom).join(' | ');
        return { type: 'Feature', properties: pr, geometry: c.type === 'point' ? { type: 'Point', coordinates: geo(o.c[0]) } : c.type === 'ligne' ? { type: 'LineString', coordinates: o.c.map(geo) } : { type: 'Polygon', coordinates: [o.c.concat([o.c[0]]).map(geo)] } }; });
      return telecharger(base + '.geojson', JSON.stringify({ type: 'FeatureCollection', name: c.nom, features: F }), 'application/geo+json');
    }
    let alt = [];
    if (c.type === 'point') { try { alt = (await api('api/mesure', { points: c.objets.map(o => o.c[0]), ferme: false })).altitudes; } catch (_) {} }
    const fr = (v, d) => v == null ? '' : v.toFixed(d).replace('.', ','), txt = v => '"' + String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
    const L2 = [c.champs.map(k => txt(k.nom)).concat(c.type === 'point' ? ['X Lambert 93', 'Y Lambert 93', 'Altitude (m)', 'Latitude', 'Longitude'] : c.type === 'ligne' ? ['Longueur (m)'] : ['Surface (m²)'], ['Pièces jointes']).join(';')];
    c.objets.forEach((o, i) => { const g = geo(centre(o));
      L2.push(c.champs.map(k => k.type === 'nombre' && o.v[k.id] !== '' && o.v[k.id] != null ? String(o.v[k.id]).replace('.', ',') : txt(o.v[k.id])).concat(
        c.type === 'point' ? [fr(o.c[0][0], 2), fr(o.c[0][1], 2), fr(alt[i], 2), fr(g[1], 7), fr(g[0], 7)] : c.type === 'ligne' ? [fr(window.outils.longueur(o.c, false), 2)] : [fr(window.outils.aire(o.c), 1)],
        [txt((o.pj || []).map(j => j.type === 'lien' ? j.url : j.nom).join(' | '))]).join(';')); });
    telecharger(base + '.csv', '\ufeff' + L2.join('\r\n'), 'text/csv');
  }
  async function importerGeoJSON(f) {
    try {
      const d = JSON.parse(await f.text()), feats = (d.type === 'FeatureCollection' ? d.features : [d]).filter(x => x && x.geometry);
      if (!feats.length) throw new Error('aucun objet');
      const genre = t => /Point/.test(t) ? 'point' : /Line/.test(t) ? 'ligne' : 'surface', type = genre(feats[0].geometry.type);
      const cles = [...new Set(feats.flatMap(x => Object.keys(x.properties || {})))].slice(0, 30);
      const c = couche(f.name.replace(/\.[^.]+$/, ''), type, PALETTE[S.couches.length % PALETTE.length], 'rond', cles.map(k => champ(k)));
      if (c.champs[0]) c.etiquette = c.champs[0].id;
      const pt = p => Math.abs(p[0]) > 180 ? [p[0], p[1]] : versL93(L.latLng(p[1], p[0]));       // déjà en Lambert 93, sinon longitude / latitude
      for (const x of feats) {
        const g = x.geometry; if (genre(g.type) !== type) continue;
        const parts = g.type === 'Point' ? [[g.coordinates]] : g.type === 'MultiPoint' ? g.coordinates.map(p => [p]) : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates
          : g.type === 'Polygon' ? [g.coordinates[0].slice(0, -1)] : g.type === 'MultiPolygon' ? g.coordinates.map(q => q[0].slice(0, -1)) : [];
        for (const pts of parts) { const v = {}; c.champs.forEach(k => { const val = (x.properties || {})[k.nom]; if (val != null && typeof val !== 'object') v[k.id] = String(val); }); creer(c, pts.map(pt), v); }
      }
      S.couches.push(c); vue = { ecran: 'couche', couche: c }; majeur();
      if (c.objets.length) carte.fitBounds(L.latLngBounds(c.objets.flatMap(o => o.c).map(p => versLL(p[0], p[1]))).pad(0.2));
    } catch (e) { alert('Import impossible : ' + e.message); }
  }

  // ---------- Liens avec les outils, la vue 3D et l'impression ----------
  window.sig = {
    // clic en mode « sig » : pose ou déplace un point ; renvoie false pour laisser tracer une ligne ou une surface
    clic(p) {
      if (!saisie) return true;
      if (saisie.deplacer) { const o = saisie.deplacer; o.c = [p]; arreter(); majeur(); return true; }
      if (saisie.couche.type !== 'point') return false;
      const c = saisie.couche, o = creer(c, [p]);
      arreter(); vue = { ecran: 'fiche', couche: c, objet: o }; majeur();
      document.querySelector('#onglets button[data-onglet="Sig"]').click();
      return true;
    },
    // clic en vue 3D avec l'outil « Coordonnées » : ouvre la fiche de l'objet touché
    toucher(p, tol) {
      const t = proche(p, tol);
      if (!t) return false;
      ouvrirFiche(t.c, t.o);
      document.dispatchEvent(new CustomEvent('point3d', { detail: centre(t.o) }));
      return true;
    },
    trace: () => saisie ? { forme: saisie.couche.type === 'surface' ? 'polygone' : 'ligne', couleur: saisie.couche.couleur === '#ffffff' ? '#0b6bcb' : saisie.couche.couleur } : null,
    poser(pts) {
      if (!saisie) return;
      const c = saisie.couche, o = creer(c, pts);
      arreter(); vue = { ecran: 'fiche', couche: c, objet: o }; majeur();
      document.querySelector('#onglets button[data-onglet="Sig"]').click();
    },
    calques: () => S.couches.filter(c => c.visible && c.objets.length).map(c => ({ visible: true, couleur: c.couleur === '#ffffff' ? '#0b6bcb' : c.couleur, epaisseur: 3,
      objets: c.objets.map(o => ({ t: c.type === 'point' ? 'p' : c.type === 'ligne' ? 'l' : 's', c: o.c })) })),
    legende: () => { const V = S.couches.filter(c => c.visible && c.objets.length); return V.length ? '<table>' + V.map(c => `<tr><td><i style="background:${c.couleur}"></i></td><td>${propre(c.nom)} (${c.objets.length})</td></tr>`).join('') + '</table>' : ''; },
    etat: S
  };

  fetch('api/sig').then(r => r.json()).then(d => {
    if (d && Array.isArray(d.couches)) { S.couches = d.couches; S.n = d.n || 0; }
    else { S.couches = couchesDeDepart(); }
    charge = true;
    if (!d || !Array.isArray(d.couches)) sauver();
    dessinerCarte(); rendre();
  }).catch(() => { el.innerHTML = '<div class="avis">Les couches du SIG n\'ont pas pu être lues.</div>'; });
})();
