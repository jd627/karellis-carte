'use strict';
// Ombres du relief selon la date et l'heure : position du soleil, panneau de réglage, voile d'ombre sur la carte.
// La vue 3D écoute l'évènement « soleil » et lit window.soleil (voir vue3d.js).

const SITE = { lat: 45.2283, lon: 6.4040 };            // station des Karellis
// Convergence des méridiens en Lambert 93 : le nord de la grille est décalé du nord géographique
const CONVERGENCE = Math.sin(46.5 * Math.PI / 180) * (SITE.lon - 3);        // ≈ 2,5°

window.soleil = { actif: false, hauteur: 0, azimut: 0, azGrille: 0 };

// Position du soleil (formules astronomiques usuelles, précision de l'ordre de 0,1°)
function positionSoleil(ms) {
  const rad = Math.PI / 180, d = ms / 864e5 - 0.5 + 2440588 - 2451545;
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const Ls = M + C + rad * 102.9372 + Math.PI, e = rad * 23.4397;
  const dec = Math.asin(Math.sin(e) * Math.sin(Ls)), ra = Math.atan2(Math.sin(Ls) * Math.cos(e), Math.cos(Ls));
  const phi = rad * SITE.lat, H = rad * (280.16 + 360.9856235 * d) + rad * SITE.lon - ra;
  const h = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;   // depuis le nord, sens horaire
  return { hauteur: h / rad, azimut: ((az / rad) % 360 + 360) % 360 };
}

// Heure légale française (Europe/Paris, heure d'été comprise) -> instant UTC
const fmtParis = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function instant(dateISO, minutes) {
  const [a, m, j] = dateISO.split('-').map(Number);
  const vise = Date.UTC(a, m - 1, j, 0, minutes);
  const p = {}; fmtParis.formatToParts(new Date(vise)).forEach(x => p[x.type] = +x.value);
  return vise - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - vise);
}
const hhmm = min => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const CARDINAUX = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

document.addEventListener('DOMContentLoaded', () => {
  const el = document.getElementById('soleil'), btn = document.getElementById('btnOmbres');
  const elDate = document.getElementById('soleilDate'), elHeure = document.getElementById('soleilHeure');
  const elVal = document.getElementById('soleilHeureVal'), elInfo = document.getElementById('soleilInfo'), elJouer = document.getElementById('soleilJouer');
  const S = window.soleil;
  const auj = new Date();
  elDate.value = auj.getFullYear() + '-' + String(auj.getMonth() + 1).padStart(2, '0') + '-' + String(auj.getDate()).padStart(2, '0');

  let voile = null, minuterie = null, jeton = 0, lecture = null;

  function calculer() {
    if (!elDate.value) return;
    const min = +elHeure.value, p = positionSoleil(instant(elDate.value, min));
    S.hauteur = p.hauteur; S.azimut = p.azimut; S.azGrille = p.azimut - CONVERGENCE;
    elVal.textContent = hhmm(min);
    // lever et coucher théoriques (horizon dégagé), à la minute
    let lever = null, coucher = null, avant = positionSoleil(instant(elDate.value, 0)).hauteur;
    for (let t = 1; t < 1440; t++) {
      const h = positionSoleil(instant(elDate.value, t)).hauteur;
      if (avant <= -0.83 && h > -0.83) lever = t;
      if (avant > -0.83 && h <= -0.83) coucher = t;
      avant = h;
    }
    elInfo.textContent = (p.hauteur > 0
      ? `Soleil à ${nf(p.hauteur, 1)}° de hauteur, azimut ${nf(p.azimut, 0)}° (${CARDINAUX[Math.round(p.azimut / 22.5) % 16]})`
      : 'Soleil sous l\'horizon') +
      (lever !== null && coucher !== null ? ` · lever ${hhmm(lever)}, coucher ${hhmm(coucher)} (horizon dégagé)` : '');
  }

  // Voile d'ombre sur la carte, recalculé pour la zone visible
  async function voiler() {
    const moi = ++jeton;
    if (!S.actif) { if (voile) { carte.removeLayer(voile); voile = null; } return; }
    const b = window.empriseVisible();
    if (b.xmax - b.xmin < 2 || b.ymax - b.ymin < 2) return;
    try {
      const rep = await fetch(`api/ombres?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=380&az=${S.azGrille}&el=${S.hauteur}`);
      const cols = +rep.headers.get('X-Cols'), rows = +rep.headers.get('X-Rows'), pas = +rep.headers.get('X-Pas');
      const o = new Uint8Array(await rep.arrayBuffer());
      if (moi !== jeton || !S.actif) return;
      const cv = document.createElement('canvas'); cv.width = cols; cv.height = rows;
      const g = cv.getContext('2d'), img = g.createImageData(cols, rows);
      for (let i = 0; i < o.length; i++) { img.data[i * 4] = 8; img.data[i * 4 + 1] = 14; img.data[i * 4 + 2] = 40; img.data[i * 4 + 3] = Math.round((255 - o[i]) * 0.62); }
      g.putImageData(img, 0, 0);
      const neuf = L.Proj.imageOverlay(cv.toDataURL('image/png'),
        L.bounds([b.xmin - pas / 2, b.ymax - (rows - 0.5) * pas], [b.xmin + (cols - 0.5) * pas, b.ymax + pas / 2]), { interactive: false });
      neuf.addTo(carte);
      if (voile) carte.removeLayer(voile);
      voile = neuf;
    } catch (_) {}
  }

  function maj(delai) {
    calculer();
    document.dispatchEvent(new Event('soleil'));              // la vue 3D se met à jour
    clearTimeout(minuterie);
    minuterie = setTimeout(voiler, delai);
  }
  function arreterLecture() { if (lecture) { clearInterval(lecture); lecture = null; elJouer.textContent = '▶ Journée'; } }

  function basculer(actif) {
    S.actif = actif;
    el.classList.toggle('ouvert', actif);
    btn.classList.toggle('actif', actif);
    if (!actif) arreterLecture();
    maj(0);
  }
  calculer();                                   // position du soleil disponible même sans ouvrir le panneau
  btn.onclick = () => basculer(!S.actif);
  document.getElementById('soleilFermer').onclick = () => basculer(false);
  elHeure.oninput = () => maj(120);
  elDate.onchange = () => maj(0);
  elJouer.onclick = () => {
    if (lecture) return arreterLecture();
    elJouer.textContent = '⏸ Pause';
    lecture = setInterval(() => { elHeure.value = (+elHeure.value + 15) % 1440; maj(0); }, 600);
  };
  carte.on('moveend', () => { if (S.actif) { clearTimeout(minuterie); minuterie = setTimeout(voiler, 150); } });
});
