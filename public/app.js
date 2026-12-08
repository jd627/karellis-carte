'use strict';
// ---------- Géométrie de l'ortho (Lambert 93, 10 cm/pixel) ----------
const ORTHO = { xOuest: 964874, yNord: 6464872, largeur: 37410, hauteur: 44470, res: 0.1, zoomNatif: 8,
  version: '2025-1' };   // à changer quand les tuiles sont régénérées, pour contourner le cache du navigateur
const resolutions = [];
for (let z = 0; z <= ORTHO.zoomNatif + 2; z++) resolutions.push(ORTHO.res * Math.pow(2, ORTHO.zoomNatif - z));

const crs = new L.Proj.CRS('EPSG:2154',
  '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  { resolutions, origin: [ORTHO.xOuest, ORTHO.yNord] });

const versLL = (x, y) => crs.unproject(L.point(x, y));
const versL93 = ll => { const p = crs.project(ll); return [p.x, p.y]; };

const emprise = L.latLngBounds(
  versLL(ORTHO.xOuest, ORTHO.yNord - ORTHO.hauteur * ORTHO.res),
  versLL(ORTHO.xOuest + ORTHO.largeur * ORTHO.res, ORTHO.yNord));

const carte = L.map('carte', { crs, rotate: true, bearing: 0, rotateControl: false, touchRotate: true, shiftKeyRotate: false, pitchDrag: false,
  minZoom: 0, maxZoom: resolutions.length - 1, doubleClickZoom: false,
  attributionControl: false });
L.tileLayer('tuiles/{z}/{x}/{y}.jpg?v=' + ORTHO.version, { tileSize: 256, maxNativeZoom: ORTHO.zoomNatif, maxZoom: resolutions.length - 1,
  bounds: emprise, noWrap: true, keepBuffer: 4 }).addTo(carte);
L.control.scale({ imperial: false, maxWidth: 160 }).addTo(carte);
carte.fitBounds(emprise);
carte.setMaxBounds(emprise.pad(0.3));       // après le premier cadrage : l'extension de rotation ne le supporte pas à la création

// ---------- Formats ----------
const nf = (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtDist = m => m >= 10000 ? nf(m / 1000, 3) + ' km' : nf(m, 2) + ' m';
const fmtSurf = m2 => m2 >= 10000 ? nf(m2 / 10000, 4) + ' ha' : nf(m2, 1) + ' m²';
const fmtAlt = z => z === null || z === undefined ? 'hors MNT' : nf(z, 2) + ' m';
const fmtXY = (x, y) => nf(x, 2) + ' · ' + nf(y, 2);
function fmtDMS(v, pos, neg) {
  const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = (a - d - m / 60) * 3600;
  return d + '° ' + String(m).padStart(2, '0') + "' " + nf(s, 2).padStart(5, '0') + '" ' + (v >= 0 ? pos : neg);
}

async function api(url, corps) {
  const r = await fetch(url, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) } : undefined);
  if (!r.ok) throw new Error('Erreur serveur ' + r.status);
  return r.json();
}

// ---------- Barre d'état : position du curseur ----------
const elXY = document.getElementById('curXY'), elLL = document.getElementById('curLL'), elZ = document.getElementById('curZ');
let minuterie = null, jeton = 0;
carte.on('mousemove', e => {
  const [x, y] = versL93(e.latlng);
  elXY.textContent = fmtXY(x, y);
  elLL.textContent = nf(e.latlng.lat, 6) + '° N · ' + nf(e.latlng.lng, 6) + '° E';
  clearTimeout(minuterie);
  minuterie = setTimeout(async () => {
    const j = ++jeton;
    try { const r = await api(`api/altitude?x=${x}&y=${y}`); if (j === jeton) elZ.textContent = fmtAlt(r.altitude); } catch (_) {}
  }, 60);
});

// ---------- Modes ----------
const COULEUR = '#ff3d7f';
const AIDES = {
  point: 'Cliquez sur la carte pour obtenir les coordonnées et l\'altitude du point.',
  distance: 'Cliquez pour poser les points du tracé. Double-clic ou Entrée pour terminer, Échap pour annuler, Retour arrière pour retirer le dernier point.',
  surface: 'Cliquez pour poser les sommets du contour. Double-clic ou Entrée pour fermer, Échap pour annuler, Retour arrière pour retirer le dernier sommet.',
  note: 'Cliquez à l\'endroit où poser une note, puis saisissez son texte.',
  dessin: 'Dessin libre : choisissez la forme, la couleur et l\'épaisseur ci-dessous. Ligne et polygone : un clic par point, double-clic ou Entrée pour terminer. Main levée : maintenez le bouton enfoncé et tracez.',
  sig: 'Cliquez sur la carte pour placer l\'objet. Ligne ou surface : un clic par point, double-clic ou Entrée pour terminer, Échap pour annuler.',
  visi: 'Cliquez pour placer l\'observateur : les zones visibles depuis ce point s\'affichent (réglages dans l\'onglet Calques). Recliquez sur « Visibilité » pour l\'arrêter.'
};
let mode = 'point';
let encours = null;          // { type, pts:[[x,y]], couche, guide, stats }
const mesures = [];          // mesures terminées
const notes = [];            // annotations { id, p, texte, z, couche }
const dessins = [];          // dessins libres { id, forme: 'ligne' | 'polygone' | 'main', pts, couleur, epaisseur, couche }
const D = { forme: 'ligne', couleur: '#ffd43b', epaisseur: 4 };       // réglages de l'outil de dessin
let compteur = 0, compteurNotes = 0, compteurDessins = 0;
const fermee = m => m.type === 'surface' || m.forme === 'polygone';
const calque = L.layerGroup().addTo(carte);
const elListe = document.getElementById('liste'), elAide = document.getElementById('aide');

function choisirMode(m) {
  annuler();
  mode = m;
  document.querySelectorAll('#outils button[data-mode]').forEach(b => b.classList.toggle('actif', b.dataset.mode === m));
  elAide.textContent = AIDES[m];
  document.getElementById('dessinOptions').hidden = m !== 'dessin';
  reglerGlisser();
  afficher();
}
document.querySelectorAll('#outils button[data-mode]').forEach(b => b.onclick = () => {
  // un second clic sur « Visibilité » l'arrête : le calque et l'observateur disparaissent, on revient aux coordonnées
  if (b.dataset.mode === 'visi' && mode === 'visi') { window.analyses.arreterVisibilite(); return choisirMode('point'); }
  choisirMode(b.dataset.mode);
});
document.getElementById('toutEffacer').onclick = () => {
  if ((mesures.length || notes.length || dessins.length) && !confirm('Supprimer toutes les mesures, toutes les notes et tous les dessins enregistrés ?')) return;
  annuler(); mesures.forEach(m => { nettoyerAnalyses(m); fermerTerr(m); }); mesures.length = 0; notes.length = 0; dessins.length = 0; calque.clearLayers(); carte.closePopup(); sauvegarder(); afficher();
};
// Onglets du panneau
document.querySelectorAll('#onglets button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#onglets button').forEach(x => x.classList.toggle('actif', x === b));
  document.querySelectorAll('#panneau .onglet').forEach(o => { o.hidden = o.id !== 'onglet' + b.dataset.onglet; });
});

// Calculs plans (Lambert 93)
function longueur(pts, ferme) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (ferme && pts.length > 2) d += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return d;
}
function aire(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a) / 2;
}

// ---------- Clic : coordonnées ou pose d'un sommet ----------
const en3d = () => document.getElementById('vue3d').classList.contains('ouverte');
carte.on('click', e => clicOutil(versL93(e.latlng), resolutions[Math.round(carte.getZoom())] * 3));
// p : point Lambert 93 ; tol : distance sous laquelle un clic répété est ignoré (second clic d'un double-clic)
function clicOutil(p, tol) {
  const ll = versLL(p[0], p[1]);
  if (mode === 'point') {
    if (en3d() && window.sig && window.sig.toucher(p, tol * 3)) return;      // en 3D, un clic sur un objet du SIG ouvre sa fiche
    return montrerPoint(p, ll);
  }
  if (mode === 'visi') return window.analyses.observateur(p);
  if (mode === 'note') {
    const texte = prompt('Texte de la note :');
    if (texte && texte.trim()) { creerNote(p, texte.trim()); sauvegarder(); afficher(); }
    return;
  }
  if (mode === 'dessin' && D.forme === 'main') return;          // tracé à main levée : géré par glisser (plus bas)
  if (mode === 'sig' && window.sig.clic(p)) return;             // objet ponctuel du SIG : posé d'un seul clic
  if (!encours) {
    const S = mode === 'sig' ? window.sig.trace() : null;       // ligne ou surface d'une couche du SIG
    const dessin = mode === 'dessin' || !!S, coul = S ? S.couleur : dessin ? D.couleur : COULEUR, ep = S ? 3 : dessin ? D.epaisseur : 3;
    encours = { type: mode, forme: S ? S.forme : dessin ? D.forme : null, couleur: coul, pts: [] };
    encours.couche = (fermee(encours) ? L.polygon([], { color: coul, weight: dessin ? ep : 2.5, fillOpacity: 0.18 }) : L.polyline([], { color: coul, weight: ep })).addTo(carte);
    encours.guide = L.polyline([], { color: coul, weight: 1.5, dashArray: '5 5', interactive: false }).addTo(carte); encours.sommets = L.layerGroup().addTo(carte);
  }
  const d = encours.pts[encours.pts.length - 1];
  if (d && Math.hypot(d[0] - p[0], d[1] - p[1]) < tol) return;
  encours.pts.push(p);
  L.circleMarker(ll, { radius: 4, color: '#fff', weight: 1.5, fillColor: encours.couleur, fillOpacity: 1, interactive: false }).addTo(encours.sommets);
  redessiner();
  interroger(encours);
}
function survolOutil(p) {
  if (!encours || !encours.pts.length) return;
  const d = encours.pts[encours.pts.length - 1];
  const trait = [versLL(d[0], d[1]), versLL(p[0], p[1])];
  if (fermee(encours) && encours.pts.length > 1) trait.push(versLL(encours.pts[0][0], encours.pts[0][1]));
  encours.guide.setLatLngs(trait);
  encours.survol = p;
  afficher();
}
// Touches du tracé en cours ; renvoie true si la touche a servi
function toucheOutil(touche) {
  if (!encours) return false;
  if (touche === 'Escape') annuler();
  else if (touche === 'Enter') terminer();
  else if (touche === 'Backspace') { encours.pts.pop(); const c = encours.sommets.getLayers(); if (c.length) encours.sommets.removeLayer(c[c.length - 1]); if (!encours.pts.length) annuler(); else { redessiner(); interroger(encours); } }
  else return false;
  return true;
}
carte.on('dblclick', () => { if (encours) terminer(); });
carte.on('mousemove', e => survolOutil(versL93(e.latlng)));
// La vue 3D (vue3d.js) utilise les mêmes outils et le même panneau
window.outils = { clic: clicOutil, survol: survolOutil, touche: toucheOutil, terminer: () => { if (encours) terminer(); },
  etat: () => ({ mode, encours, mesures, notes, dessins }), fermee, mode: m => choisirMode(m), longueur, aire, libelle: m => m.type === 'surface' ? fmtSurf(aire(m.pts)) : fmtDist(longueur(m.pts, false)) };
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || en3d()) return;
  if (toucheOutil(e.key)) return;
  if (e.key === 'Escape') carte.closePopup();
  else if (!encours && e.key.toLowerCase() === 'c') choisirMode('point');
  else if (!encours && e.key.toLowerCase() === 'd') choisirMode('distance');
  else if (!encours && e.key.toLowerCase() === 's') choisirMode('surface');
  else if (!encours && e.key.toLowerCase() === 'n') carte.setBearing(0);
  else if (!encours && e.key.toLowerCase() === 'o') document.getElementById('btnOmbres').click();
  else if (!encours && e.key.toLowerCase() === 'v') document.getElementById('btn3d').click();
});

function redessiner() {
  encours.couche.setLatLngs(encours.pts.map(p => versLL(p[0], p[1])));
  afficher();
}
function annuler() {
  if (!encours) return;
  carte.removeLayer(encours.couche); carte.removeLayer(encours.guide); carte.removeLayer(encours.sommets);
  encours = null; afficher();
}
function terminer() {
  const { type, pts, forme } = encours;
  if (pts.length < (fermee(encours) ? 3 : 2)) return annuler();
  annuler();                                  // retire le tracé provisoire
  if (type === 'sig') return window.sig.poser(pts);
  if (type === 'dessin') creerDessin(forme, pts, D.couleur, D.epaisseur);
  else creerMesure(type, pts, ++compteur);
  sauvegarder(); afficher();
}
// Mesure définitive (tracée à l'instant ou relue dans le projet enregistré)
function creerMesure(type, pts, id, nom) {
  const ll = pts.map(p => versLL(p[0], p[1]));
  const m = { type, pts, id, nom: nom || (type === 'surface' ? 'Surface ' : 'Distance ') + id,
    couche: type === 'surface' ? L.polygon(ll, { color: COULEUR, weight: 2.5, fillOpacity: 0.18 }) : L.polyline(ll, { color: COULEUR, weight: 3 }),
    sommets: L.layerGroup(ll.map(q => L.circleMarker(q, { radius: 4, color: '#fff', weight: 1.5, fillColor: COULEUR, fillOpacity: 1, interactive: false }))) };
  compteur = Math.max(compteur, id);
  m.groupe = L.layerGroup([m.couche, m.sommets]).addTo(calque);
  m.couche.bindTooltip('', { permanent: true, direction: 'center', className: 'etiquette' });
  mesures.unshift(m);
  etiqueter(m);
  interroger(m);
  return m;
}
function creerNote(p, texte, id) {
  const n = { id: id || ++compteurNotes, p, texte, z: null };
  compteurNotes = Math.max(compteurNotes, n.id);
  n.couche = L.circleMarker(versLL(p[0], p[1]), { radius: 6, color: '#fff', weight: 2, fillColor: '#f59f00', fillOpacity: 1 })
    .bindTooltip(texte, { permanent: true, direction: 'right', offset: [8, 0], className: 'etiquette note' }).addTo(calque);
  api(`api/altitude?x=${p[0]}&y=${p[1]}`).then(r => { n.z = r.altitude; afficher(); }).catch(() => {});
  notes.push(n);
  return n;
}

// Dessin libre (sans mesure) : ligne, polygone ou tracé à main levée
function creerDessin(forme, pts, couleur, epaisseur, id) {
  const d = { id: id || ++compteurDessins, forme, pts, couleur, epaisseur };
  compteurDessins = Math.max(compteurDessins, d.id);
  const ll = pts.map(p => versLL(p[0], p[1]));
  d.couche = (forme === 'polygone' ? L.polygon(ll, { color: couleur, weight: epaisseur, fillOpacity: 0.15, interactive: false })
    : L.polyline(ll, { color: couleur, weight: epaisseur, interactive: false, smoothFactor: forme === 'main' ? 1.5 : 1 })).addTo(calque);
  dessins.push(d);
  return d;
}
// Main levée : on trace en maintenant le bouton gauche (le déplacement de la carte est suspendu dans ce mode)
let leve = null;
function reglerGlisser() { carte.dragging[mode === 'dessin' && D.forme === 'main' ? 'disable' : 'enable'](); }
carte.on('mousedown', e => {
  if (mode !== 'dessin' || D.forme !== 'main' || e.originalEvent.button !== 0) return;
  leve = { pts: [versL93(e.latlng)], couche: L.polyline([e.latlng], { color: D.couleur, weight: D.epaisseur, interactive: false }).addTo(carte) };
});
carte.on('mousemove', e => {
  if (!leve) return;
  const p = versL93(e.latlng), d = leve.pts[leve.pts.length - 1];
  if (Math.hypot(p[0] - d[0], p[1] - d[1]) < resolutions[Math.round(carte.getZoom())] * 3) return;
  leve.pts.push(p); leve.couche.addLatLng(e.latlng);
});
function finLeve() {
  if (!leve) return;
  carte.removeLayer(leve.couche);
  if (leve.pts.length > 1) { creerDessin('main', leve.pts, D.couleur, D.epaisseur); sauvegarder(); afficher(); }
  leve = null;
}
carte.on('mouseup', finLeve);
window.addEventListener('mouseup', finLeve);
{
  const o = document.getElementById('dessinOptions');
  o.querySelector('select').onchange = e => { annuler(); D.forme = e.target.value; reglerGlisser(); };
  o.querySelector('input[type=color]').oninput = e => { D.couleur = e.target.value; };
  o.querySelector('input[type=range]').oninput = e => { D.epaisseur = +e.target.value; };
}

// ---------- Enregistrement du projet (mesures, notes, calques) sur le serveur local ----------
let projetCharge = false, minuterieProjet = null;
function sauvegarder() {
  if (!projetCharge) return;
  clearTimeout(minuterieProjet);
  minuterieProjet = setTimeout(() => {
    const projet = { mesures: mesures.map(m => ({ id: m.id, type: m.type, nom: m.nom, pts: m.pts, terr: m.terrP })).reverse(),
      notes: notes.map(n => ({ id: n.id, p: n.p, texte: n.texte })),
      dessins: dessins.map(d => ({ id: d.id, forme: d.forme, pts: d.pts, couleur: d.couleur, epaisseur: d.epaisseur })),
      fond: window.fondCarte ? window.fondCarte.donnees() : undefined, pistes: window.pistes ? window.pistes.donnees('pistes') : undefined, chemins: window.pistes ? window.pistes.donnees('chemins') : undefined, calques: window.calquesMetier ? window.calquesMetier.donnees() : [] };
    fetch('api/projet', { method: 'PUT', body: JSON.stringify(projet) }).catch(() => {});
  }, 400);
}
window.sauvegarder = sauvegarder;
api('api/projet').then(d => {
  (d.mesures || []).forEach(m => { creerMesure(m.type, m.pts, m.id, m.nom).terrP = m.terr; });
  (d.dessins || []).forEach(x => creerDessin(x.forme, x.pts, x.couleur, x.epaisseur, x.id));
  (d.notes || []).forEach(n => creerNote(n.p, n.texte, n.id));
  projetCharge = true;
  window.projet = d; document.dispatchEvent(new Event('projet'));     // calques.js relit ses calques
  afficher();
}).catch(() => { projetCharge = true; });

// ---------- Exports ----------
function telecharger(nom, texte, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exporter(format) {
  if (!mesures.length && !notes.length && !dessins.length) return alert('Aucune mesure, note ni dessin à exporter.');
  const liste = [...mesures].reverse(), alt = (m, i) => (m.stats && m.stats.altitudes && m.stats.altitudes[i] != null ? m.stats.altitudes[i] : null);
  const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const geo = p => { const ll = versLL(p[0], p[1]); return [ll.lng, ll.lat]; };
  const jour = new Date().toISOString().slice(0, 10), base = 'karellis-mesures-' + jour;
  if (format === 'csv') {
    const fr = (v, d) => v == null ? '' : v.toFixed(d).replace('.', ','), L = [];
    L.push('Type;Nom;Distance horizontale (m);Distance terrain (m);Dénivelé + (m);Dénivelé - (m);Surface horizontale (m²);Surface terrain (m²);Périmètre (m)');
    for (const m of liste) { const s = m.stats || {}, S = m.type === 'surface';
      L.push([S ? 'Surface' : 'Distance', m.nom, S ? '' : fr(longueur(m.pts, false), 2), S ? '' : fr(s.distanceTerrain, 2), S ? '' : fr(s.denivelePos, 1), S ? '' : fr(s.deniveleNeg, 1),
        S ? fr(aire(m.pts), 1) : '', S ? fr(s.surfaceTerrain, 1) : '', S ? fr(longueur(m.pts, true), 2) : ''].join(';')); }
    L.push('', 'Type;Nom;Point;X Lambert 93;Y Lambert 93;Altitude IGN69 (m);Latitude;Longitude');
    for (const m of liste) m.pts.forEach((p, i) => { const g = geo(p); L.push([m.type === 'surface' ? 'Surface' : 'Distance', m.nom, i + 1, fr(p[0], 2), fr(p[1], 2), fr(alt(m, i), 2), fr(g[1], 7), fr(g[0], 7)].join(';')); });
    for (const n of notes) { const g = geo(n.p); L.push(['Note', n.texte.replace(/[;\n]/g, ' '), 1, fr(n.p[0], 2), fr(n.p[1], 2), fr(n.z, 2), fr(g[1], 7), fr(g[0], 7)].join(';')); }
    telecharger(base + '.csv', '\ufeff' + L.join('\r\n'), 'text/csv');
  } else if (format === 'kml') {
    const c = (m, pts) => pts.map((p, i) => { const g = geo(p); return g[0].toFixed(7) + ',' + g[1].toFixed(7) + ',' + (alt(m, i % m.pts.length) || 0).toFixed(1); }).join(' ');
    const P = liste.map(m => `<Placemark><name>${xml(m.nom)}</name><description>${xml(window.outils.libelle(m))}</description>` + (m.type === 'surface'
      ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${c(m, m.pts.concat([m.pts[0]]))}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
      : `<LineString><tessellate>1</tessellate><coordinates>${c(m, m.pts)}</coordinates></LineString>`) + '</Placemark>');
    for (const n of notes) { const g = geo(n.p); P.push(`<Placemark><name>${xml(n.texte)}</name><Point><coordinates>${g[0].toFixed(7)},${g[1].toFixed(7)},${(n.z || 0).toFixed(1)}</coordinates></Point></Placemark>`); }
    for (const d of dessins) { const co = (d.forme === 'polygone' ? d.pts.concat([d.pts[0]]) : d.pts).map(p => { const g = geo(p); return g[0].toFixed(7) + ',' + g[1].toFixed(7) + ',0'; }).join(' ');
      P.push(`<Placemark><name>Dessin ${d.id}</name>` + (d.forme === 'polygone' ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${co}</coordinates></LinearRing></outerBoundaryIs></Polygon>` : `<LineString><tessellate>1</tessellate><coordinates>${co}</coordinates></LineString>`) + '</Placemark>'); }
    telecharger(base + '.kml', `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Mesures Karellis ${jour}</name>\n${P.join('\n')}\n</Document></kml>`, 'application/vnd.google-earth.kml+xml');
  } else if (format === 'dxf') {
    const D = ['0', 'SECTION', '2', 'ENTITIES'], ascii = s => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
    for (const m of liste) {
      const calq = m.type === 'surface' ? 'SURFACES' : 'DISTANCES';
      D.push('0', 'POLYLINE', '8', calq, '66', '1', '70', m.type === 'surface' ? '9' : '8');           // polyligne 3D, fermée pour une surface
      m.pts.forEach((p, i) => D.push('0', 'VERTEX', '8', calq, '10', p[0].toFixed(3), '20', p[1].toFixed(3), '30', (alt(m, i) || 0).toFixed(3), '70', '32'));
      D.push('0', 'SEQEND', '0', 'TEXT', '8', calq, '10', m.pts[0][0].toFixed(3), '20', m.pts[0][1].toFixed(3), '30', (alt(m, 0) || 0).toFixed(3), '40', '2', '1', ascii(m.nom + ' : ' + window.outils.libelle(m)));
    }
    for (const n of notes) D.push('0', 'POINT', '8', 'NOTES', '10', n.p[0].toFixed(3), '20', n.p[1].toFixed(3), '30', (n.z || 0).toFixed(3),
      '0', 'TEXT', '8', 'NOTES', '10', (n.p[0] + 1).toFixed(3), '20', n.p[1].toFixed(3), '30', (n.z || 0).toFixed(3), '40', '2', '1', ascii(n.texte));
    for (const d of dessins) {
      D.push('0', 'POLYLINE', '8', 'DESSINS', '66', '1', '70', d.forme === 'polygone' ? '1' : '0');
      d.pts.forEach(p => D.push('0', 'VERTEX', '8', 'DESSINS', '10', p[0].toFixed(3), '20', p[1].toFixed(3), '30', '0'));
      D.push('0', 'SEQEND');
    }
    D.push('0', 'ENDSEC', '0', 'EOF');
    telecharger(base + '.dxf', D.join('\r\n') + '\r\n', 'application/dxf');
  } else {
    const F = liste.map(m => ({ type: 'Feature', properties: { nom: m.nom, type: m.type, valeur: window.outils.libelle(m) },
      geometry: m.type === 'surface' ? { type: 'Polygon', coordinates: [m.pts.concat([m.pts[0]]).map(geo)] } : { type: 'LineString', coordinates: m.pts.map(geo) } }));
    for (const n of notes) F.push({ type: 'Feature', properties: { nom: n.texte, type: 'note', altitude: n.z }, geometry: { type: 'Point', coordinates: geo(n.p) } });
    for (const d of dessins) F.push({ type: 'Feature', properties: { nom: 'Dessin ' + d.id, type: 'dessin', couleur: d.couleur },
      geometry: d.forme === 'polygone' ? { type: 'Polygon', coordinates: [d.pts.concat([d.pts[0]]).map(geo)] } : { type: 'LineString', coordinates: d.pts.map(geo) } });
    telecharger(base + '.geojson', JSON.stringify({ type: 'FeatureCollection', features: F }), 'application/geo+json');
  }
}
document.querySelectorAll('#exports button').forEach(b => b.onclick = () => exporter(b.dataset.export));
function etiqueter(m) {
  m.couche.setTooltipContent(m.type === 'surface' ? fmtSurf(aire(m.pts)) : fmtDist(longueur(m.pts, false)));
}

// Altitudes, distance et surface suivant le terrain : calculées par le serveur sur le MNT
async function interroger(m) {
  if (m.type === 'dessin' || m.type === 'sig') return;
  const n = m.pts.length;
  try {
    const r = await api('api/mesure', { points: m.pts, ferme: m.type === 'surface' && n >= 3 });
    if (m.pts.length === n) { m.stats = r; afficher(); }
  } catch (err) { m.erreur = err.message; afficher(); }
}

// ---------- Point : coordonnées + altitude ----------
async function montrerPoint(p, latlng) {
  const fiche3d = en3d() ? document.getElementById('v3dPoint') : null;
  const pop = fiche3d
    ? { setContent(c) { fiche3d.replaceChildren(c); fiche3d.style.display = 'block'; } }
    : L.popup({ maxWidth: 320 }).setLatLng(latlng).setContent('Lecture de l\'altitude…').openOn(carte);
  if (fiche3d) { fiche3d.textContent = 'Lecture de l\'altitude…'; fiche3d.style.display = 'block'; document.dispatchEvent(new CustomEvent('point3d', { detail: p })); }
  let z = null, erreur = false;
  try { z = (await api(`api/altitude?x=${p[0]}&y=${p[1]}`)).altitude; } catch (_) { erreur = true; }
  const texteCopie = `X=${p[0].toFixed(2)} Y=${p[1].toFixed(2)} Z=${z === null ? '' : z.toFixed(2)} (L93/IGN69) ; ${latlng.lat.toFixed(7)}, ${latlng.lng.toFixed(7)}`;
  const div = document.createElement('div');
  div.innerHTML = `<div class="alt">Altitude : ${erreur ? 'serveur injoignable' : fmtAlt(z)}</div>
    <table>
      <tr><td>X (Lambert 93)</td><td>${nf(p[0], 2)} m</td></tr>
      <tr><td>Y (Lambert 93)</td><td>${nf(p[1], 2)} m</td></tr>
      <tr><td>Latitude</td><td>${nf(latlng.lat, 7)}°</td></tr>
      <tr><td>Longitude</td><td>${nf(latlng.lng, 7)}°</td></tr>
      <tr><td></td><td>${fmtDMS(latlng.lat, 'N', 'S')}</td></tr>
      <tr><td></td><td>${fmtDMS(latlng.lng, 'E', 'O')}</td></tr>
    </table>
    <div class="actions"><button>Copier</button>${fiche3d ? '<button>Fermer</button>' : ''}</div>`;
  if (fiche3d) div.querySelectorAll('button')[1].onclick = () => { fiche3d.style.display = 'none'; document.dispatchEvent(new CustomEvent('point3d', { detail: null })); };
  const b = div.querySelector('button');
  b.onclick = async () => { try { await navigator.clipboard.writeText(texteCopie); b.textContent = 'Copié'; } catch (_) { b.textContent = 'Copie impossible'; } };
  pop.setContent(div);
}

// ---------- Panneau ----------
function lignes(m, survol) {
  const pts = survol && m.survol ? m.pts.concat([m.survol]) : m.pts;
  const s = m.stats, L = [];
  const rang = (a, b, gros) => L.push(`<tr${gros ? ' class="gros"' : ''}><td>${a}</td><td>${b}</td></tr>`);
  const aJour = s && s.altitudes.length === m.pts.length && !survol;
  if (m.type === 'distance') {
    rang('Distance horizontale', fmtDist(longueur(pts, false)), true);
    if (s && m.pts.length > 1) {
      rang('Distance suivant le terrain', fmtDist(s.distanceTerrain));
      rang('Dénivelé cumulé', '+' + nf(s.denivelePos, 1) + ' m / −' + nf(s.deniveleNeg, 1) + ' m');
      const a = s.altitudes[0], b = s.altitudes[s.altitudes.length - 1];
      if (a !== null && b !== null) {
        rang('Altitude départ → arrivée', nf(a, 1) + ' → ' + nf(b, 1) + ' m');
        if (s.distance > 0) rang('Pente moyenne', nf((b - a) / s.distance * 100, 1) + ' %');
      }
    }
    rang('Points', m.pts.length);
  } else {
    rang('Surface horizontale', pts.length >= 3 ? fmtSurf(aire(pts)) : '–', true);
    if (pts.length >= 3) rang('', nf(aire(pts), 1) + ' m²');
    rang('Périmètre', pts.length >= 2 ? fmtDist(longueur(pts, true)) : '–');
    if (aJour && s.surfaceTerrain !== undefined) {
      rang('Surface suivant le terrain', fmtSurf(s.surfaceTerrain));
      rang('Pente moyenne', nf(s.penteMoy, 1) + '°');
      rang('Altitude min / moy / max', nf(s.altMin, 0) + ' / ' + nf(s.altMoy, 0) + ' / ' + nf(s.altMax, 0) + ' m');
    }
    rang('Sommets', m.pts.length);
  }
  let note = '';
  if (m.erreur) note = 'Altitudes indisponibles (' + m.erreur + ').';
  else if (s && !survol && m.type === 'distance' && m.pts.length > 1 && !s.profilComplet) note = 'Une partie du tracé sort du MNT : distance terrain et dénivelé partiels.';
  else if (aJour && m.type === 'surface' && s.surface !== undefined && s.surfaceTerrain === undefined) note = 'Le contour sort en partie du MNT : surface terrain non calculée.';
  return `<table>${L.join('')}</table>` + (note ? `<div class="note">${note}</div>` : '');
}

function afficher() {
  document.dispatchEvent(new Event('mesures'));           // la vue 3D redessine les tracés
  elListe.innerHTML = '';
  if (encours) {
    const f = document.createElement('div');
    f.className = 'fiche encours';
    const mini = fermee(encours) ? 3 : 2;
    f.innerHTML = `<header><span>${encours.type === 'sig' ? 'Objet' : encours.type === 'dessin' ? 'Dessin' : encours.type === 'surface' ? 'Surface' : 'Distance'} en cours</span></header>${encours.type === 'dessin' || encours.type === 'sig' ? '' : lignes(encours, true)}
      <div class="actions"><button class="principal" ${encours.pts.length < mini ? 'disabled' : ''}>Terminer</button><button>Annuler</button></div>`;
    const [bt, ba] = f.querySelectorAll('.actions button');
    bt.onclick = terminer; ba.onclick = annuler;
    elListe.appendChild(f);
  }
  for (const m of mesures) {
    const f = document.createElement('div');
    f.className = 'fiche';
    f.innerHTML = `<header><span></span><button title="Renommer">✎</button><button title="Centrer la carte sur cette mesure">Voir</button><button title="Supprimer cette mesure">✕</button></header>${lignes(m, false)}`;
    f.querySelector('header span').textContent = m.nom;
    const [br, bv, bs] = f.querySelectorAll('header button');
    br.onclick = () => { const nom = prompt('Nom de la mesure :', m.nom); if (nom && nom.trim()) { m.nom = nom.trim(); sauvegarder(); afficher(); } };
    bv.onclick = () => en3d() ? document.dispatchEvent(new CustomEvent('voir3d', { detail: m })) : carte.fitBounds(m.couche.getBounds().pad(0.3));
    bs.onclick = () => { nettoyerAnalyses(m); fermerTerr(m); calque.removeLayer(m.groupe); mesures.splice(mesures.indexOf(m), 1); sauvegarder(); afficher(); };
    const act = document.createElement('div');
    act.className = 'actions';
    const ba = document.createElement('button');
    if (m.type === 'distance') { ba.textContent = 'Profil en long'; ba.onclick = () => montrerProfil(m); }
    else { ba.textContent = m.plan ? 'Masquer le plan des altitudes' : 'Plan des altitudes'; ba.onclick = () => basculerPlan(m); }
    act.appendChild(ba);
    const bt = document.createElement('button');
    bt.textContent = m.terr ? 'Masquer le terrassement' : (m.type === 'distance' ? 'Projet de piste : déblai / remblai' : 'Plateforme : déblai / remblai');
    bt.onclick = () => basculerTerr(m);
    act.appendChild(bt); f.appendChild(act);
    if (m.plan) f.appendChild(m.plan.el);
    if (m.terr) f.appendChild(m.terr.el);
    elListe.appendChild(f);
  }
  for (const n of notes) {
    const f = document.createElement('div');
    f.className = 'fiche';
    f.innerHTML = `<header><span></span><button title="Modifier le texte">✎</button><button title="Centrer sur cette note">Voir</button><button title="Supprimer cette note">✕</button></header>
      <table><tr><td>${nf(n.p[0], 1)} · ${nf(n.p[1], 1)}</td><td>${n.z == null ? '' : nf(n.z, 1) + ' m'}</td></tr></table>`;
    f.querySelector('header span').textContent = '📌 ' + n.texte;
    const [be, bv, bs] = f.querySelectorAll('header button');
    be.onclick = () => { const t = prompt('Texte de la note :', n.texte); if (t && t.trim()) { n.texte = t.trim(); n.couche.setTooltipContent(n.texte); sauvegarder(); afficher(); } };
    bv.onclick = () => en3d() ? document.dispatchEvent(new CustomEvent('voir3d', { detail: { pts: [n.p, [n.p[0] + 150, n.p[1] + 150], [n.p[0] - 150, n.p[1] - 150]] } })) : carte.setView(n.couche.getLatLng(), Math.max(carte.getZoom(), 6));
    bs.onclick = () => { calque.removeLayer(n.couche); notes.splice(notes.indexOf(n), 1); sauvegarder(); afficher(); };
    elListe.appendChild(f);
  }
  for (const d of dessins) {
    const f = document.createElement('div');
    f.className = 'fiche';
    const lib = d.forme === 'polygone' ? 'polygone · ' + fmtSurf(aire(d.pts)) : (d.forme === 'main' ? 'main levée · ' : 'ligne · ') + fmtDist(longueur(d.pts, false));
    f.innerHTML = `<header><i style="width:14px;height:14px;border-radius:3px;background:${d.couleur};border:1px solid rgba(0,0,0,.3)"></i><span></span><button title="Centrer sur ce dessin">Voir</button><button title="Supprimer ce dessin">✕</button></header>`;
    f.querySelector('header span').textContent = 'Dessin ' + d.id + ' (' + lib + ')';
    f.querySelector('header').style.marginBottom = 0; f.querySelector('header span').style.fontWeight = 400;
    const [bv, bs] = f.querySelectorAll('header button');
    bv.onclick = () => en3d() ? document.dispatchEvent(new CustomEvent('voir3d', { detail: d })) : carte.fitBounds(d.couche.getBounds().pad(0.3));
    bs.onclick = () => { calque.removeLayer(d.couche); dessins.splice(dessins.indexOf(d), 1); sauvegarder(); afficher(); };
    elListe.appendChild(f);
  }
  if (!encours && !mesures.length && !notes.length && !dessins.length) elListe.innerHTML = '<div class="vide">Aucune mesure, note ni dessin pour l\'instant.</div>';
}

choisirMode('point');

// Emprise visible (Lambert 93), limitée à l'ortho : sert à la vue 3D
window.empriseVisible = () => {
  const t = carte.getSize();
  // carte éventuellement tournée : on prend le rectangle Lambert 93 qui englobe les quatre coins de l'écran
  const c = [[0, 0], [t.x, 0], [0, t.y], [t.x, t.y]].map(p => versL93(carte.containerPointToLatLng(p)));
  const xs = c.map(p => p[0]), ys = c.map(p => p[1]);
  return { xmin: Math.max(Math.min(...xs), ORTHO.xOuest), ymin: Math.max(Math.min(...ys), ORTHO.yNord - ORTHO.hauteur * ORTHO.res),
           xmax: Math.min(Math.max(...xs), ORTHO.xOuest + ORTHO.largeur * ORTHO.res), ymax: Math.min(Math.max(...ys), ORTHO.yNord) };
};

// ---------- Rotation de la carte : clic droit + glisser, boutons, boussole ----------
const Rotation = L.Control.extend({
  options: { position: 'topleft' },
  onAdd() {
    const d = L.DomUtil.create('div', 'leaflet-bar rotation');
    const bouton = (html, titre, action, classe) => {
      const a = L.DomUtil.create('a', classe || '', d);
      a.innerHTML = html; a.title = titre; a.href = '#'; a.setAttribute('role', 'button');
      L.DomEvent.on(a, 'click', e => { L.DomEvent.stop(e); action(); });
      L.DomEvent.disableClickPropagation(a);
      return a;
    };
    this.aiguille = bouton('<svg viewBox="0 0 40 40"><polygon points="20,3 27,20 20,17 13,20" fill="#d6336c"/><polygon points="20,37 27,20 20,23 13,20" fill="#9aa6b2"/></svg>',
      'Boussole : cliquer pour remettre le nord en haut (touche N)', () => carte.setBearing(0), 'boussole').firstChild;
    bouton('⟲', 'Tourner la carte vers la gauche', () => carte.setBearing(carte.getBearing() - 15));
    bouton('⟳', 'Tourner la carte vers la droite', () => carte.setBearing(carte.getBearing() + 15));
    return d;
  }
});
const rotation = new Rotation().addTo(carte);
carte.on('rotate', () => { rotation.aiguille.style.transform = `rotate(${carte.getBearing()}deg)`; });

(() => {
  const cont = carte.getContainer();
  let depart = null;
  const angle = e => { const r = cont.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  cont.addEventListener('contextmenu', e => e.preventDefault());
  cont.addEventListener('mousedown', e => { if (e.button === 2) { depart = { a: angle(e), b: carte.getBearing() }; e.preventDefault(); } });
  window.addEventListener('mousemove', e => { if (depart) carte.setBearing(depart.b + angle(e) - depart.a); });
  window.addEventListener('mouseup', () => { depart = null; });
})();
window.ORTHO = ORTHO;
