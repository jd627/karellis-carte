'use strict';
// Profil en long d'une distance et plan des altitudes d'une surface.
// Chargé avant app.js ; utilise ses globales (carte, versLL, nf, fmtDist, fmtSurf, api, afficher) au moment des appels.

// =====================================================================
// Profil en long
// =====================================================================
const P = { el: null, cv: null, data: null, mesure: null, survol: -1, marqueur: null };

function pasRond(etendue, nb) {
  const brut = etendue / nb, p = Math.pow(10, Math.floor(Math.log10(brut)));
  return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= brut);
}

async function montrerProfil(m) {
  P.el = document.getElementById('profil'); P.cv = document.getElementById('profilCanvas');
  P.el.classList.add('ouvert');
  P.mesure = m; P.data = null; P.survol = -1;
  document.getElementById('profilTitre').textContent = 'Profil en long – Distance ' + m.id;
  document.getElementById('profilStats').textContent = 'Lecture des altitudes…';
  document.getElementById('profilLecture').textContent = '';
  dessinerProfil();
  try {
    const d = await api('api/profil', { points: m.pts });
    if (P.mesure !== m) return;
    P.data = d;
    const zs = d.z.filter(v => v !== null);
    if (!zs.length) { document.getElementById('profilStats').textContent = 'Tracé entièrement hors du MNT : pas de profil.'; return; }
    let pos = 0, neg = 0;
    for (let i = 1; i < d.z.length; i++) if (d.z[i] !== null && d.z[i - 1] !== null) { const dz = d.z[i] - d.z[i - 1]; if (dz > 0) pos += dz; else neg -= dz; }
    d.zmin = Math.min(...zs); d.zmax = Math.max(...zs);
    document.getElementById('profilStats').textContent =
      `${fmtDist(d.total)} · altitude ${nf(d.zmin, 1)} à ${nf(d.zmax, 1)} m · dénivelé +${nf(pos, 1)} / −${nf(neg, 1)} m` +
      (zs.length < d.z.length ? ' · tracé en partie hors MNT' : '');
    dessinerProfil();
  } catch (e) { document.getElementById('profilStats').textContent = 'Profil indisponible : ' + e.message; }
}

function fermerProfil() {
  if (P.el) P.el.classList.remove('ouvert');
  if (P.marqueur) { carte.removeLayer(P.marqueur); P.marqueur = null; }
  document.dispatchEvent(new CustomEvent('profil3d', { detail: null }));
  P.mesure = null; P.data = null;
}

function cadreProfil() {
  const r = P.cv.getBoundingClientRect();
  return { L: r.width, H: r.height, g: 58, d: 14, h: 12, b: 26 };
}

function dessinerProfil() {
  const cv = P.cv, c = cadreProfil(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(c.L * dpr); cv.height = Math.round(c.H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, c.L, c.H);
  const D = P.data;
  if (!D || D.zmin === undefined) return;
  const lw = c.L - c.g - c.d, lh = c.H - c.h - c.b;
  const marge = Math.max(1, (D.zmax - D.zmin) * 0.08);
  const pz = pasRond(D.zmax - D.zmin + 2 * marge, 5);
  const z0 = Math.floor((D.zmin - marge) / pz) * pz, z1 = Math.ceil((D.zmax + marge) / pz) * pz;
  const X = d => c.g + d / D.total * lw, Y = z => c.h + (z1 - z) / (z1 - z0) * lh;
  P.echelle = { X, lw, g: c.g };

  g.font = '11.5px system-ui, "Segoe UI", sans-serif';
  g.lineWidth = 1;
  // graduations des altitudes
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let z = z0; z <= z1 + 1e-6; z += pz) {
    g.strokeStyle = '#e3e7ec'; g.beginPath(); g.moveTo(c.g, Math.round(Y(z)) + .5); g.lineTo(c.g + lw, Math.round(Y(z)) + .5); g.stroke();
    g.fillStyle = '#5d6b7a'; g.fillText(nf(z, pz < 1 ? 1 : 0) + ' m', c.g - 6, Y(z));
  }
  // graduations des distances
  const pd = pasRond(D.total, Math.max(3, Math.floor(lw / 90)));
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (let d = 0; d <= D.total + 1e-6; d += pd) {
    g.strokeStyle = '#eef1f4'; g.beginPath(); g.moveTo(Math.round(X(d)) + .5, c.h); g.lineTo(Math.round(X(d)) + .5, c.h + lh); g.stroke();
    g.fillStyle = '#5d6b7a'; g.fillText(nf(d, pd < 1 ? 1 : 0) + ' m', X(d), c.h + lh + 6);
  }
  // sommets intermédiaires du tracé
  g.setLineDash([4, 4]); g.strokeStyle = '#9aa6b2';
  for (const s of D.sommets.slice(1, -1)) { g.beginPath(); g.moveTo(X(s), c.h); g.lineTo(X(s), c.h + lh); g.stroke(); }
  g.setLineDash([]);
  // courbe (interrompue hors MNT)
  let i = 0;
  while (i < D.z.length) {
    while (i < D.z.length && D.z[i] === null) i++;
    const debut = i;
    while (i < D.z.length && D.z[i] !== null) i++;
    if (i - debut < 2) continue;
    g.beginPath();
    for (let k = debut; k < i; k++) g.lineTo(X(D.d[k]), Y(D.z[k]));
    g.strokeStyle = '#0b6bcb'; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
    g.lineTo(X(D.d[i - 1]), c.h + lh); g.lineTo(X(D.d[debut]), c.h + lh); g.closePath();
    g.fillStyle = 'rgba(11,107,203,.13)'; g.fill();
  }
  g.lineWidth = 1; g.strokeStyle = '#8b97a4'; g.strokeRect(c.g + .5, c.h + .5, lw, lh);
  // point survolé
  const k = P.survol;
  if (k >= 0 && D.z[k] !== null) {
    g.strokeStyle = '#ff3d7f'; g.beginPath(); g.moveTo(X(D.d[k]), c.h); g.lineTo(X(D.d[k]), c.h + lh); g.stroke();
    g.fillStyle = '#ff3d7f'; g.beginPath(); g.arc(X(D.d[k]), Y(D.z[k]), 4, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
  }
}

function survolProfil(e) {
  const D = P.data;
  if (!D || !P.echelle) return;
  const r = P.cv.getBoundingClientRect();
  const d = Math.min(D.total, Math.max(0, (e.clientX - r.left - P.echelle.g) / P.echelle.lw * D.total));
  let k = Math.round(d / D.total * (D.d.length - 1));                      // échantillons presque réguliers : on affine autour
  while (k > 0 && D.d[k] > d) k--;
  while (k < D.d.length - 1 && D.d[k + 1] <= d) k++;
  P.survol = k;
  const el = document.getElementById('profilLecture');
  if (D.z[k] === null) el.textContent = `à ${nf(D.d[k], 1)} m : hors MNT`;
  else {
    // pente locale sur une dizaine de mètres autour du point
    let a = k, b = k;
    while (a > 0 && D.d[k] - D.d[a] < 5 && D.z[a - 1] !== null) a--;
    while (b < D.d.length - 1 && D.d[b] - D.d[k] < 5 && D.z[b + 1] !== null) b++;
    const pente = b > a ? (D.z[b] - D.z[a]) / (D.d[b] - D.d[a]) * 100 : 0;
    el.textContent = `à ${nf(D.d[k], 1)} m : altitude ${nf(D.z[k], 2)} m · pente ${pente >= 0 ? '+' : '−'}${nf(Math.abs(pente), 1)} %`;
  }
  const ll = versLL(D.x[k], D.y[k]);
  if (!P.marqueur) P.marqueur = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#ff3d7f', fillOpacity: 1, interactive: false }).addTo(carte);
  else P.marqueur.setLatLng(ll);
  document.dispatchEvent(new CustomEvent('profil3d', { detail: D.z[k] === null ? null : [D.x[k], D.y[k]] }));
  dessinerProfil();
}

document.addEventListener('DOMContentLoaded', () => {
  P.el = document.getElementById('profil'); P.cv = document.getElementById('profilCanvas');
  document.getElementById('profilFermer').onclick = fermerProfil;
  P.cv.addEventListener('mousemove', survolProfil);
  P.cv.addEventListener('mouseleave', () => { P.survol = -1; document.getElementById('profilLecture').textContent = ''; if (P.marqueur) { carte.removeLayer(P.marqueur); P.marqueur = null; } document.dispatchEvent(new CustomEvent('profil3d', { detail: null })); dessinerProfil(); });
  window.addEventListener('resize', () => { if (P.el.classList.contains('ouvert')) dessinerProfil(); });
});

// =====================================================================
// Plan des altitudes d'une surface : tranches colorées + courbes de niveau
// =====================================================================
const EQUIDISTANCES = [0.5, 1, 2, 5, 10, 20, 50, 100];
const TEINTES = [[52, 128, 72], [150, 190, 96], [240, 226, 140], [222, 164, 92], [160, 104, 62], [120, 82, 66], [236, 234, 230]];

function teinte(t) {
  const f = Math.min(0.9999, Math.max(0, t)) * (TEINTES.length - 1), i = Math.floor(f), u = f - i;
  return TEINTES[i].map((v, k) => Math.round(v + (TEINTES[i + 1][k] - v) * u));
}

function nettoyerAnalyses(m) {
  if (m.plan) { carte.removeLayer(m.plan.couche); m.plan = null; document.dispatchEvent(new Event('calques')); }
  if (P.mesure === m) fermerProfil();
}

async function basculerPlan(m) {
  if (m.plan) { carte.removeLayer(m.plan.couche); m.plan = null; m.couche.setStyle({ fillOpacity: 0.18 }); document.dispatchEvent(new Event('calques')); return afficher(); }
  const el = document.createElement('div');
  el.className = 'plan';
  el.innerHTML = '<div class="info">Calcul du plan des altitudes…</div>';
  m.plan = { el, couche: L.layerGroup().addTo(carte), opacite: 0.8 };
  afficher();
  try {
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const p of m.pts) { xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]); ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
    const plan = m.plan;
    const rep = await fetch(`api/relief?xmin=${xmin}&ymin=${ymin}&xmax=${xmax + 1}&ymax=${ymax + 1}&n=500`);
    if (!rep.ok) throw new Error('serveur ' + rep.status);
    const G = { cols: +rep.headers.get('X-Cols'), rows: +rep.headers.get('X-Rows'), pas: +rep.headers.get('X-Pas'), xmin, ymax: ymax + 1 };
    G.z = new Float32Array(await rep.arrayBuffer());
    if (m.plan !== plan) return;
    plan.G = G;
    // étendue des altitudes à l'intérieur du contour (approchée sur la grille)
    let zmin = Infinity, zmax = -Infinity;
    for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
      const v = G.z[r * G.cols + c];
      if (Number.isNaN(v) || !dansContour(G.xmin + c * G.pas, G.ymax - r * G.pas, m.pts)) continue;
      if (v < zmin) zmin = v; if (v > zmax) zmax = v;
    }
    if (zmin === Infinity) throw new Error('surface hors du MNT');
    plan.equi = EQUIDISTANCES.find(e => (zmax - zmin) / e <= 12) || 100;
    tracerPlan(m);
  } catch (e) { if (m.plan) m.plan.el.innerHTML = `<div class="note">Plan des altitudes impossible : ${e.message}.</div>`; }
}

function dansContour(x, y, p) {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

function tracerPlan(m) {
  const plan = m.plan, G = plan.G, eq = plan.equi;
  const k = Math.max(1, Math.min(8, Math.round(1400 / Math.max(G.cols, G.rows))));   // pixels du plan par maille du MNT
  const W = (G.cols - 1) * k, H = (G.rows - 1) * k;
  if (W < 1 || H < 1) { plan.el.innerHTML = '<div class="note">Surface trop petite pour un plan des altitudes.</div>'; return; }

  // 1. tranche d'altitude de chaque pixel (interpolation bilinéaire du MNT)
  const tranche = new Int32Array(W * H).fill(-2147483648);
  let bmin = Infinity, bmax = -Infinity;
  for (let j = 0; j < H; j++) {
    const gy = (j + .5) / k, r = Math.floor(gy), ty = gy - r;
    for (let i = 0; i < W; i++) {
      const gx = (i + .5) / k, c = Math.floor(gx), tx = gx - c, o = r * G.cols + c;
      const z = (G.z[o] * (1 - tx) + G.z[o + 1] * tx) * (1 - ty) + (G.z[o + G.cols] * (1 - tx) + G.z[o + G.cols + 1] * tx) * ty;
      if (!Number.isNaN(z)) tranche[j * W + i] = Math.floor(z / eq);
    }
  }
  // 2. masque du contour, dessiné par le canvas
  const px = p => [(p[0] - G.xmin) / G.pas * k, (G.ymax - p[1]) / G.pas * k];
  const chemin = g => { g.beginPath(); m.pts.forEach((p, n) => { const q = px(p); n ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); };
  const cm = document.createElement('canvas'); cm.width = W; cm.height = H;
  const gm = cm.getContext('2d', { willReadFrequently: true }); gm.fillStyle = '#000'; chemin(gm); gm.fill();
  const masque = gm.getImageData(0, 0, W, H).data;
  const compte = new Map();
  for (let n = 0; n < W * H; n++) {
    if (masque[n * 4 + 3] < 128 || tranche[n] === -2147483648) { tranche[n] = -2147483648; continue; }
    compte.set(tranche[n], (compte.get(tranche[n]) || 0) + 1);
    if (tranche[n] < bmin) bmin = tranche[n]; if (tranche[n] > bmax) bmax = tranche[n];
  }
  if (bmin === Infinity) { plan.el.innerHTML = '<div class="note">Surface hors du MNT.</div>'; return; }
  const couleur = b => teinte(bmax === bmin ? 0.3 : (b - bmin) / (bmax - bmin));

  // 3. aplats de couleur : un « plan » par tranche d'altitude
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const img = g.createImageData(W, H);
  for (let n = 0; n < W * H; n++) {
    if (tranche[n] === -2147483648) continue;
    const c = couleur(tranche[n]);
    img.data[n * 4] = c[0]; img.data[n * 4 + 1] = c[1]; img.data[n * 4 + 2] = c[2]; img.data[n * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  // 4. courbes de niveau (carrés mobiles sur la grille du MNT), limitées au contour
  g.save(); chemin(g); g.clip();
  const segs = new Map();
  const coupe = (za, zb, niv) => (niv - za) / (zb - za);
  for (let r = 0; r < G.rows - 1; r++) for (let c = 0; c < G.cols - 1; c++) {
    const o = r * G.cols + c, a = G.z[o], b = G.z[o + 1], d = G.z[o + G.cols + 1], e = G.z[o + G.cols];   // a b / e d
    if (Number.isNaN(a + b + d + e)) continue;
    const lo = Math.min(a, b, d, e), hi = Math.max(a, b, d, e);
    for (let n = Math.ceil(lo / eq); n * eq <= hi; n++) {
      const niv = n * eq, pts = [];
      if ((a < niv) !== (b < niv)) pts.push([c + coupe(a, b, niv), r]);
      if ((b < niv) !== (d < niv)) pts.push([c + 1, r + coupe(b, d, niv)]);
      if ((e < niv) !== (d < niv)) pts.push([c + coupe(e, d, niv), r + 1]);
      if ((a < niv) !== (e < niv)) pts.push([c, r + coupe(a, e, niv)]);
      if (pts.length < 2) continue;
      if (!segs.has(n)) segs.set(n, []);
      const l = segs.get(n);
      l.push(pts[0], pts[1]); if (pts.length === 4) l.push(pts[2], pts[3]);
    }
  }
  const maitresse = n => n % 5 === 0;
  for (const [n, l] of segs) {
    g.beginPath();
    for (let s = 0; s < l.length; s += 2) { g.moveTo(l[s][0] * k, l[s][1] * k); g.lineTo(l[s + 1][0] * k, l[s + 1][1] * k); }
    g.strokeStyle = 'rgba(40,30,20,.85)'; g.lineWidth = Math.max(1, W / 900) * (maitresse(n) ? 2 : 1); g.stroke();
  }
  // cotes : une étiquette par courbe, sur un segment situé dans le contour
  const corps = Math.max(11, Math.round(Math.max(W, H) / 55));
  g.font = `600 ${corps}px system-ui, "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const tous = segs.size > 14;
  for (const [n, l] of segs) {
    if (tous && !maitresse(n)) continue;
    const dedans = [];
    for (let s = 0; s < l.length; s += 2) {
      const x = (l[s][0] + l[s + 1][0]) / 2, y = (l[s][1] + l[s + 1][1]) / 2;
      if (masque[(Math.min(H - 1, Math.floor(y * k)) * W + Math.min(W - 1, Math.floor(x * k))) * 4 + 3] > 128) dedans.push([x * k, y * k]);
    }
    if (dedans.length < 8) continue;
    const q = dedans[Math.floor(dedans.length / 2)], txt = nf(n * eq, eq < 1 ? 1 : 0);
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = corps / 3; g.strokeText(txt, q[0], q[1]);
    g.fillStyle = '#231a12'; g.fillText(txt, q[0], q[1]);
  }
  g.restore();

  // 5. pose sur la carte, calée en Lambert 93
  plan.couche.clearLayers();
  const y0 = G.ymax - (G.rows - 1) * G.pas, x1 = G.xmin + (G.cols - 1) * G.pas;
  plan.image = L.Proj.imageOverlay(cv.toDataURL('image/png'), L.bounds([G.xmin, y0], [x1, G.ymax]), { opacity: plan.opacite, interactive: false });
  plan.couche.addLayer(plan.image);
  plan.canvas = cv; plan.bornes = [G.xmin, y0, x1, G.ymax];
  document.dispatchEvent(new Event('calques'));           // la vue 3D reprend le plan
  m.couche.setStyle({ fillOpacity: 0 });          // le remplissage rose fausserait les teintes

  // 6. légende : tranches et surface horizontale de chacune
  const aire = (G.pas / k) * (G.pas / k), dec = eq < 1 ? 1 : 0;
  let lignes = '';
  for (let b = bmax; b >= bmin; b--) {
    if (!compte.has(b)) continue;
    const c = couleur(b);
    lignes += `<tr><td class="c"><i style="background:rgb(${c})"></i></td><td class="t">${nf(b * eq, dec)} – ${nf((b + 1) * eq, dec)} m</td><td>${fmtSurf(compte.get(b) * aire)}</td></tr>`;
  }
  plan.el.innerHTML = `
    <label>Équidistance <select>${EQUIDISTANCES.map(e => `<option value="${e}"${e === eq ? ' selected' : ''}>${nf(e, e < 1 ? 1 : 0)} m</option>`).join('')}</select></label>
    <label>Opacité <input type="range" min="0.2" max="1" step="0.05" value="${plan.opacite}"></label>
    <table>${lignes}</table>
    <div class="info">Surface horizontale par tranche d'altitude. Maille du relief : ${nf(G.pas, G.pas % 1 ? 1 : 0)} m.</div>`;
  plan.el.querySelector('select').onchange = e => {
    const v = parseFloat(e.target.value);
    if ((bmax + 1) * eq / v - bmin * eq / v > 400) { e.target.value = eq; return; }     // trop de tranches pour rester lisible
    plan.equi = v; tracerPlan(m);
  };
  plan.el.querySelector('input').oninput = e => { plan.opacite = parseFloat(e.target.value); plan.image.setOpacity(plan.opacite); document.dispatchEvent(new Event('calques')); };
}
