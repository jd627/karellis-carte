'use strict';
// Calques issus d'OpenStreetMap : plan des pistes (pistes et remontées, couleur de la difficulté) et routes et chemins.
// Fichiers public/pistes.json et public/chemins.json produits par outils/pistes-osm.js. Chargé après calques.js.
(() => {
  const style = document.createElement('style');
  style.textContent = `.etiquette.piste { border: 0; background: none; color: #fff; font-size: 11.5px; font-weight: 700; padding: 0;
      text-shadow: 0 0 3px var(--c), 0 0 3px var(--c), 0 0 2px var(--c), 0 0 2px var(--c), 0 0 1px var(--c); }
    .etiquette.piste.penche { font-style: italic; }`;
  document.head.appendChild(style);
  const longueur = c => { let d = 0; for (let i = 1; i < c.length; i++) d += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); return d; };
  function milieu(c) {                                     // point à mi-longueur du tracé
    let reste = longueur(c) / 2;
    for (let i = 1; i < c.length; i++) { const d = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); if (d >= reste && d > 0) { const t = reste / d; return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t]; } reste -= d; }
    return c[0];
  }
  const tous = [];

  // cfg : { cle, titre, libelle, fichier, zoomNoms, note, classes: [{ cle, nom, couleur, lisere, epaisseur, tirets, penche, test(o) }] }
  function calqueOSM(cfg) {
    const CLASSES = cfg.classes;
    const E = { visible: false, noms: true, charge: false, groupe: L.layerGroup(), etiquettes: L.layerGroup(), date: '' };
    CLASSES.forEach(k => { k.visible = true; k.objets = []; });

    const bloc = document.createElement('div');
    bloc.className = 'bloc';
    bloc.innerHTML = `<h2>${cfg.titre}</h2>
      <label class="rang" style="justify-content:flex-start"><input type="checkbox" class="aff"> ${cfg.libelle}</label>
      <div class="detail" hidden>
        <label class="rang" style="justify-content:flex-start"><input type="checkbox" class="noms" checked> Noms</label>
        <div class="classes"></div>
        <div class="info"></div>
      </div>`;
    const hote = document.getElementById('ongletCalques');
    hote.insertBefore(bloc, hote.children[1 + tous.length] || null);
    const elAff = bloc.querySelector('.aff'), elNoms = bloc.querySelector('.noms'), elDetail = bloc.querySelector('.detail'), elClasses = bloc.querySelector('.classes'), elInfo = bloc.querySelector('.info');
    style.textContent += `\n.sans-noms-${cfg.cle} .etiquette.piste.${cfg.cle} { display: none; }`;

    async function charger() {
      if (E.charge) return;
      const d = await (await fetch(cfg.fichier)).json();
      E.date = d.date;
      // limites de la zone couverte par la photo, avec une marge
      const x0 = ORTHO.xOuest - 300, x1 = ORTHO.xOuest + ORTHO.largeur * ORTHO.res + 300, y1 = ORTHO.yNord + 300, y0 = ORTHO.yNord - ORTHO.hauteur * ORTHO.res - 300;
      for (const o of d.objets) {
        const c = o.c.map(p => versL93(L.latLng(p[1], p[0])));
        if (!c.some(p => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1)) continue;
        const k = CLASSES.find(q => q.test(o));
        if (k) k.objets.push({ t: o.surface ? 's' : 'l', c, n: o.nom });
      }
      E.charge = true;
    }
    // un nom par objet nommé (le plus long tronçon portant ce nom)
    function nomsDe(k) {
      const vus = new Map();
      for (const o of k.objets) if (o.n) { const d = longueur(o.c), a = vus.get(o.n); if (!a || d > a.d) vus.set(o.n, { d, o }); }
      return [...vus].map(([nom, v]) => ({ nom, p: milieu(v.o.c), couleur: k.couleurNom || k.couleur, penche: !!k.penche }));
    }

    function dessiner() {
      E.groupe.clearLayers(); E.etiquettes.clearLayers();
      if (!E.visible || !E.charge) { carte.removeLayer(E.groupe); carte.removeLayer(E.etiquettes); document.dispatchEvent(new Event('calques')); return; }
      for (const k of CLASSES) {
        if (!k.visible) continue;
        const ll = o => o.c.map(p => versLL(p[0], p[1]));
        const lignes = k.objets.filter(o => o.t === 'l').map(ll), surfaces = k.objets.filter(o => o.t === 's').map(o => [ll(o)]);
        if (lignes.length) {
          E.groupe.addLayer(L.polyline(lignes, { color: k.lisere || '#fff', weight: k.epaisseur + 2.5, opacity: 0.85, interactive: false }));      // liseré : lisible sur la photo
          E.groupe.addLayer(L.polyline(lignes, { color: k.couleur, weight: k.epaisseur, dashArray: k.tirets || null, interactive: false }));
        }
        if (surfaces.length) E.groupe.addLayer(L.polygon(surfaces, { color: k.couleur, weight: 2, fillOpacity: 0.25, interactive: false }));
        for (const n of nomsDe(k)) {
          const m = L.marker(versLL(n.p[0], n.p[1]), { interactive: false, opacity: 0, icon: L.divIcon({ className: '', iconSize: [0, 0] }) })
            .bindTooltip(n.nom, { permanent: true, direction: 'center', className: 'etiquette piste ' + cfg.cle + (n.penche ? ' penche' : '') });
          m.couleurNom = n.couleur;
          E.etiquettes.addLayer(m);
        }
      }
      E.groupe.addTo(carte); E.etiquettes.addTo(carte);
      E.etiquettes.eachLayer(m => { const t = m.getTooltip() && m.getTooltip().getElement(); if (t) t.style.setProperty('--c', m.couleurNom); });
      noms();
      document.dispatchEvent(new Event('calques'));
    }
    // les noms ne s'affichent qu'à partir d'un certain zoom, pour ne pas couvrir la carte
    function noms() { document.getElementById('carte').classList.toggle('sans-noms-' + cfg.cle, !E.noms || carte.getZoom() < cfg.zoomNoms); }
    carte.on('zoomend', noms);

    function listeClasses() {
      elClasses.innerHTML = '';
      for (const k of CLASSES) {
        if (!k.objets.length) continue;
        const d = document.createElement('div'); d.className = 'calque';
        d.innerHTML = `<input type="checkbox" ${k.visible ? 'checked' : ''}><i style="width:22px;height:5px;border-radius:2px;background:${k.couleur};outline:1px solid ${k.lisere || '#ccc'}"></i><span>${k.nom}</span><small>${k.objets.length}</small>`;
        d.querySelector('input').onchange = e => { k.visible = e.target.checked; dessiner(); window.sauvegarder(); };
        elClasses.appendChild(d);
      }
      elInfo.textContent = `Tracés issus d'OpenStreetMap (relevé du ${E.date.split('-').reverse().join('/')}), © les contributeurs d'OpenStreetMap. ${cfg.note}`;
    }
    async function basculer(visible) {
      E.visible = visible; elAff.checked = visible; elDetail.hidden = !visible;
      if (visible) { try { await charger(); } catch (e) { elDetail.hidden = false; elInfo.textContent = 'Fichier ' + cfg.fichier + ' introuvable (relancer outils/pistes-osm.js).'; return; } listeClasses(); }
      dessiner();
    }
    elAff.onchange = () => { basculer(elAff.checked); window.sauvegarder(); };
    elNoms.onchange = () => { E.noms = elNoms.checked; noms(); window.sauvegarder(); document.dispatchEvent(new Event('calques')); };

    const relire = () => { const p = window.projet && window.projet[cfg.cle]; if (!p) return;
      E.noms = p.noms !== false; elNoms.checked = E.noms; CLASSES.forEach(k => { k.visible = !(p.masquees || []).includes(k.cle); });
      if (p.visible) basculer(true); };
    if (window.projet) relire(); else document.addEventListener('projet', relire);

    const C = {
      cle: cfg.cle, etat: E,
      donnees: () => ({ visible: E.visible, noms: E.noms, masquees: CLASSES.filter(k => !k.visible).map(k => k.cle) }),
      // pour la vue 3D : mêmes objets que les calques métier, plus les noms à afficher
      calques: () => E.visible && E.charge ? CLASSES.filter(k => k.visible && k.objets.length).map(k => ({ visible: true, couleur: k.couleur, objets: k.objets, epaisseur: k.epaisseur })) : [],
      noms: () => E.visible && E.charge && E.noms ? CLASSES.filter(k => k.visible).flatMap(nomsDe) : []
    };
    tous.push(C);
    return C;
  }

  const descente = (o, ...niveaux) => o.genre === 'downhill' && niveaux.includes(o.sorte);
  calqueOSM({ cle: 'pistes', titre: 'Plan des pistes', libelle: 'Afficher les pistes et les remontées', fichier: 'pistes.json', zoomNoms: 2.5,
    note: 'Ce n\'est pas le plan officiel du domaine.',
    classes: [
      { cle: 'novice', nom: 'Pistes vertes', couleur: '#2f9e44', epaisseur: 3.5, test: o => descente(o, 'novice') },
      { cle: 'easy', nom: 'Pistes bleues', couleur: '#1c7ed6', epaisseur: 3.5, test: o => descente(o, 'easy') },
      { cle: 'intermediate', nom: 'Pistes rouges', couleur: '#e03131', epaisseur: 3.5, test: o => descente(o, 'intermediate') },
      { cle: 'advanced', nom: 'Pistes noires', couleur: '#111111', epaisseur: 3.5, test: o => descente(o, 'advanced', 'expert') },
      { cle: 'autres', nom: 'Hors-piste, snowpark', couleur: '#f08c00', epaisseur: 3.5, test: o => o.genre === 'downhill' || o.genre === 'snow_park' },
      { cle: 'rando', nom: 'Ski de rando, piétons', couleur: '#9c36b5', epaisseur: 3.5, tirets: '6 6', test: o => ['skitour', 'hike', 'nordic', 'sled'].includes(o.genre) },
      { cle: 'remontee', nom: 'Remontées mécaniques', couleur: '#343a40', epaisseur: 2, penche: true, test: o => o.genre === 'remontee' }
    ] });
  const voie = (o, ...sortes) => o.genre === 'voie' && sortes.includes(o.sorte);
  calqueOSM({ cle: 'chemins', titre: 'Routes et chemins', libelle: 'Afficher les routes et les chemins', fichier: 'chemins.json', zoomNoms: 3.5,
    note: 'Tracés indicatifs, à vérifier sur la photo.',
    classes: [
      { cle: 'route', nom: 'Routes', couleur: '#ffd43b', lisere: '#343a40', couleurNom: '#343a40', epaisseur: 3.5,
        test: o => voie(o, 'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street') },
      { cle: 'desserte', nom: 'Voies de desserte, parkings', couleur: '#f8f9fa', lisere: '#495057', couleurNom: '#343a40', epaisseur: 2, test: o => voie(o, 'service', 'services', 'pedestrian') },
      { cle: 'piste', nom: 'Pistes carrossables (4×4)', couleur: '#a0522d', epaisseur: 2.5, test: o => voie(o, 'track') },
      { cle: 'sentier', nom: 'Sentiers', couleur: '#c2255c', epaisseur: 2, tirets: '5 5', test: o => voie(o, 'path', 'footway', 'bridleway', 'steps', 'cycleway', 'via_ferrata') }
    ] });

  // Accès groupé : enregistrement du projet (app.js) et vue 3D (vue3d.js)
  window.pistes = {
    donnees: cle => tous.find(c => c.cle === cle).donnees(),
    calques: () => tous.flatMap(c => c.calques()),
    noms: () => tous.flatMap(c => c.noms())
  };
})();
