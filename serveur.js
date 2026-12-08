// Serveur local de la carte des Karellis : fichiers statiques, tuiles de l'ortho, altitudes (MNT 1 m).
// Aucune dépendance. Lancement : node serveur.js   puis http://localhost:8140
const http = require('http');
const fs = require('fs');
const path = require('path');
const maj = require('./maj');

const PORT = parseInt(process.env.PORT || '8140', 10);
const RACINE = __dirname;
const PUBLIC = path.join(RACINE, 'public');
// Données (tuiles, MNT, projet, extraits OpenStreetMap) : à côté du code, ou un cran au-dessus dans une installation Windows
// (elles ne sont jamais touchées par une mise à jour de l'application).
const DONNEES = process.env.KARELLIS_DONNEES || [path.join(RACINE, 'donnees'), path.join(RACINE, '..', 'donnees')].find(d => fs.existsSync(path.join(d, 'mnt.json'))) || path.join(RACINE, 'donnees');
const TUILES = path.join(DONNEES, 'tuiles');
if (!fs.existsSync(path.join(DONNEES, 'mnt.json'))) { console.error('Données introuvables dans ' + DONNEES + ' (mnt.json, mnt.bin, tuiles/).'); process.exit(2); }

// ---------- MNT ----------
const mnt = JSON.parse(fs.readFileSync(path.join(DONNEES, 'mnt.json'), 'utf8'));
const brut = fs.readFileSync(path.join(DONNEES, 'mnt.bin'));
const Z = new Float32Array(brut.buffer, brut.byteOffset, brut.length / 4);

function cellule(c, r) {
  if (c < 0 || r < 0 || c >= mnt.ncols || r >= mnt.nrows) return NaN;
  return Z[r * mnt.ncols + c];
}

// Altitude interpolée (bilinéaire) en Lambert 93 ; null hors couverture.
function altitude(x, y) {
  const fc = x - mnt.xOuest, fr = mnt.yNord - y;
  const c = Math.floor(fc), r = Math.floor(fr);
  const tx = fc - c, ty = fr - r;
  const v = [cellule(c, r), cellule(c + 1, r), cellule(c, r + 1), cellule(c + 1, r + 1)];
  const w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
  let s = 0, sw = 0;
  for (let i = 0; i < 4; i++) if (!Number.isNaN(v[i]) && w[i] > 0) { s += v[i] * w[i]; sw += w[i]; }
  // on exige que l'essentiel du poids repose sur des cellules renseignées
  return sw > 0.5 ? s / sw : null;
}

// Éclairement d'un point (0 = à l'ombre du relief, 1 = au soleil) : on remonte vers le soleil
// (dx, dy : direction horizontale du soleil ; pente : tangente de sa hauteur).
function eclaire(x, y, z0, dx, dy, pente) {
  let exces = -Infinity;
  for (let t = 1.5; ; t = t * 1.02 + 1) {
    const rayon = z0 + 0.3 + t * pente;
    if (rayon > mnt.zmax) break;
    const cc = Math.round(x + dx * t - mnt.xOuest), rr = Math.round(mnt.yNord - (y + dy * t));
    if (cc < 0 || rr < 0 || cc >= mnt.ncols || rr >= mnt.nrows) break;
    const v = Z[rr * mnt.ncols + cc];
    if (v !== v) continue;
    if (v - rayon > exces) { exces = v - rayon; if (exces > 0.5) break; }
  }
  return Math.min(1, Math.max(0, 0.5 - exces));          // bord adouci sur ±0,5 m
}

// Grille d'analyse commune (même définition que /api/relief)
function grilleDe(q) {
  const xmin = +q.xmin, ymin = +q.ymin, xmax = +q.xmax, ymax = +q.ymax;
  const n = Math.min(700, Math.max(16, +q.n || 400));
  if (![xmin, ymin, xmax, ymax].every(isFinite) || xmax <= xmin || ymax <= ymin) return null;
  const pas = Math.max(mnt.pas, Math.max(xmax - xmin, ymax - ymin) / n);
  return { xmin, ymax, pas, cols: Math.floor((xmax - xmin) / pas) + 1, rows: Math.floor((ymax - ymin) / pas) + 1 };
}
function lireCorps(req, max, suite) {
  const morceaux = []; let taille = 0;
  req.on('data', d => { taille += d.length; if (taille > max) req.destroy(); else morceaux.push(d); });
  req.on('end', () => suite(Buffer.concat(morceaux).toString('utf8')));
}
const PROJET = path.join(DONNEES, 'projet.json');

function dansPolygone(x, y, p) {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

// Terrassement : compare le terrain (MNT) à la surface du projet, maille par maille.
// Plateforme du projet : bande de largeur donnée autour de l'axe (piste) ou intérieur du contour (plateforme).
// Au-delà du bord, un talus rejoint le terrain : pente « td » en déblai, « tr » en remblai (mètres horizontaux par mètre de hauteur).
function terrasser(q) {
  const pts = q.pts, piste = q.type === 'piste';
  if (!Array.isArray(pts) || pts.length < (piste ? 2 : 3) || pts.length > 500 || !pts.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))) return { erreur: 'tracé invalide' };
  const demi = piste ? Math.min(100, Math.max(0.5, +q.largeur / 2 || 10)) : 0;
  const td = Math.min(10, Math.max(0, +q.talusDeblai || 0)), tr = Math.min(10, Math.max(0, +q.talusRemblai || 0));
  let alt;
  if (piste) { alt = (q.altitudes || []).map(Number); if (alt.length !== pts.length || !alt.every(isFinite)) return { erreur: 'altitudes du projet manquantes' }; }
  else { if (!isFinite(+q.altitude)) return { erreur: 'altitude du projet manquante' }; alt = [+q.altitude]; }
  const MARGE = 80;                                                   // largeur maximale des talus prise en compte (m)
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const p of pts) { xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]); ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
  xmin = Math.floor(xmin - demi - MARGE); ymin = Math.floor(ymin - demi - MARGE); xmax = Math.ceil(xmax + demi + MARGE); ymax = Math.ceil(ymax + demi + MARGE);
  const pas = Math.max(1, Math.ceil(Math.sqrt((xmax - xmin) * (ymax - ymin) / 1.5e6)));     // 1 m, davantage pour un très grand projet
  const cols = Math.ceil((xmax - xmin) / pas), rows = Math.ceil((ymax - ymin) / pas), N = cols * rows;
  const n = pts.length, segs = piste ? n - 1 : n;

  // 1. Pour chaque maille : terrain, distance au bord de la plateforme (0 dessus), altitude du projet sans décalage
  const zt = new Float32Array(N), dh = new Float32Array(N), zp = new Float32Array(N);
  let horsMnt = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = xmin + (c + 0.5) * pas, y = ymax - (r + 0.5) * pas, i = r * cols + c;
    let meilleur = Infinity, zproj = alt[0], dehors = 0;
    for (let k = 0; k < segs; k++) {
      const A = pts[k], B = pts[(k + 1) % n], ux = B[0] - A[0], uy = B[1] - A[1], L2 = ux * ux + uy * uy;
      const t0 = L2 ? ((x - A[0]) * ux + (y - A[1]) * uy) / L2 : 0, t = Math.max(0, Math.min(1, t0));
      const d = Math.hypot(x - A[0] - ux * t, y - A[1] - uy * t);
      if (d < meilleur) {
        meilleur = d;
        if (piste) {
          zproj = alt[k] + (alt[k + 1] - alt[k]) * t;
          // au-delà des extrémités de l'axe : pas de plateforme, seulement le talus de raccordement
          const L = Math.sqrt(L2), long = (k === 0 && t0 < 0) ? -t0 * L : (k === segs - 1 && t0 > 1) ? (t0 - 1) * L : 0;
          dehors = long > 0 ? Math.hypot(Math.max(0, Math.sqrt(Math.max(0, d * d - long * long)) - demi), long) : Math.max(0, d - demi);
        }
      }
    }
    if (!piste) dehors = dansPolygone(x, y, pts) ? 0 : meilleur;
    const z = dehors > MARGE ? null : altitude(x, y);
    if (z === null) { zt[i] = NaN; if (dehors === 0) horsMnt++; } else zt[i] = z;
    dh[i] = dehors; zp[i] = zproj;
  }

  // 2. Bilan pour un décalage vertical donné du projet
  function bilan(dz, grille) {
    let deblai = 0, remblai = 0, sPlate = 0, sDeblai = 0, sRemblai = 0, hDeblai = 0, hRemblai = 0, tronque = false;
    for (let i = 0; i < N; i++) {
      const t = zt[i];
      if (grille) grille[i] = NaN;
      if (Number.isNaN(t)) continue;
      const d = dh[i], p = zp[i] + dz;
      let e;                                                  // terrain − projet
      if (d === 0) { e = t - p; sPlate++; }
      else if (t > p) { if (!td) continue; e = t - (p + d / td); if (e <= 0) continue; if (d > MARGE - pas) tronque = true; }
      else { if (!tr) continue; e = t - (p - d / tr); if (e >= 0) continue; if (d > MARGE - pas) tronque = true; }
      if (e > 0) { deblai += e; sDeblai++; if (e > hDeblai) hDeblai = e; } else if (e < 0) { remblai -= e; sRemblai++; if (-e > hRemblai) hRemblai = -e; }
      if (grille) grille[i] = e;
    }
    const m2 = pas * pas;
    return { deblai: deblai * m2, remblai: remblai * m2, surfacePlateforme: sPlate * m2, surfaceDeblai: sDeblai * m2, surfaceRemblai: sRemblai * m2,
      hauteurDeblai: hDeblai, hauteurRemblai: hRemblai, tronque };
  }
  let dz = 0;
  if (q.equilibre) {
    // décalage vertical qui équilibre déblais (foisonnés) et remblais : le bilan décroît quand le projet monte
    const f = Math.min(3, Math.max(0.5, +q.foisonnement || 1));
    let bas = -60, haut = 60;
    for (let k = 0; k < 28; k++) { dz = (bas + haut) / 2; const b = bilan(dz); if (b.deblai * f > b.remblai) bas = dz; else haut = dz; }
    dz = Math.round((bas + haut) / 2 * 100) / 100;
  }
  const grille = new Float32Array(N), R = bilan(dz, grille);
  return Object.assign(R, { decalage: dz, pas, cols, rows, xmin, ymax, horsMnt: horsMnt * pas * pas, grille });
}

function mesurer(points, ferme) {
  const res = { altitudes: points.map(p => altitude(p[0], p[1])) };
  const segs = points.length - (ferme ? 0 : 1);
  let d2 = 0, d3 = 0, pos = 0, neg = 0, complet = true;
  for (let i = 0; i < segs; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    d2 += L;
    const n = Math.max(1, Math.ceil(L));          // un échantillon par mètre environ
    let zp = altitude(a[0], a[1]);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const z = altitude(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      const pas = L / n;
      if (z === null || zp === null) { complet = false; d3 += pas; }
      else {
        const dz = z - zp;
        d3 += Math.hypot(pas, dz);
        if (dz > 0) pos += dz; else neg -= dz;
      }
      zp = z;
    }
  }
  res.distance = d2; res.distanceTerrain = d3; res.denivelePos = pos; res.deniveleNeg = neg;
  res.profilComplet = complet;

  if (ferme && points.length >= 3) {
    let a2 = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++)
      a2 += points[j][0] * points[i][1] - points[i][0] * points[j][1];
    res.surface = Math.abs(a2) / 2;
    // Surface suivant le terrain : facteur de pente moyen des cellules du MNT situées dans le polygone.
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const p of points) { xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]); ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
    const c0 = Math.max(1, Math.ceil(xmin - mnt.xOuest)), c1 = Math.min(mnt.ncols - 2, Math.floor(xmax - mnt.xOuest));
    const r0 = Math.max(1, Math.ceil(mnt.yNord - ymax)), r1 = Math.min(mnt.nrows - 2, Math.floor(mnt.yNord - ymin));
    let n = 0, dedans = 0, somme = 0, zmin = Infinity, zmax = -Infinity, zsum = 0;
    for (let r = r0; r <= r1; r++) {
      const y = mnt.yNord - r;
      for (let c = c0; c <= c1; c++) {
        if (!dansPolygone(mnt.xOuest + c, y, points)) continue;
        dedans++;
        const z = cellule(c, r), e = cellule(c + 1, r), o = cellule(c - 1, r), nn = cellule(c, r - 1), s = cellule(c, r + 1);
        if (Number.isNaN(z + e + o + nn + s)) continue;
        const gx = (e - o) / 2, gy = (nn - s) / 2;
        somme += Math.sqrt(1 + gx * gx + gy * gy);
        zsum += z; if (z < zmin) zmin = z; if (z > zmax) zmax = z;
        n++;
      }
    }
    // couverture = part de la surface du polygone réellement couverte par le MNT
    res.couvertureMnt = res.surface > 0 ? Math.min(1, n / res.surface) : 0;
    if (n > 0 && res.couvertureMnt > 0.9) {
      res.surfaceTerrain = res.surface * (somme / n);
      res.altMin = zmin; res.altMax = zmax; res.altMoy = zsum / n;
      res.penteMoy = Math.acos(n / somme) * 180 / Math.PI;
    }
  }
  return res;
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };

// ---------- SIG : couches d'objets avec fiches (sig.json) et pièces jointes (sig-fichiers/) ----------
const SIG = path.join(DONNEES, 'sig.json'), SIG_FICHIERS = path.join(DONNEES, 'sig-fichiers');
function lireBinaire(req, max, suite) {
  const morceaux = []; let taille = 0, trop = false;
  req.on('data', d => { taille += d.length; if (taille > max) { trop = true; req.destroy(); } else morceaux.push(d); });
  req.on('end', () => { if (!trop) suite(Buffer.concat(morceaux)); });
}
// nom de fichier sûr : lettres, chiffres, tirets, points ; jamais de chemin
const nomSur = n => String(n || 'fichier').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '').slice(-80) || 'fichier';
// Ouvre un dossier ou un fichier du poste (lien d'une fiche) avec l'application Windows associée
function ouvrirLocal(cible) {
  const { execFile } = require('child_process');
  const explorateur = process.platform === 'win32' ? 'explorer.exe' : '/mnt/c/Windows/explorer.exe';
  execFile(explorateur, [cible], () => {});
}

// Bâtiments de la BD TOPO de l'IGN (emprise au sol et hauteur), pour la vue 3D. Téléchargés une fois sur l'étendue du MNT
// puis gardés dans le dossier des données (batiments.json ; le supprimer pour les retélécharger). Licence Ouverte Etalab.
let attenteBatiments = null;
function batiments() {
  const fichier = path.join(DONNEES, 'batiments.json');
  if (fs.existsSync(fichier)) return fs.promises.readFile(fichier);
  if (!attenteBatiments) attenteBatiments = (async () => {
    const bbox = [mnt.xOuest, mnt.yNord - mnt.nrows * mnt.pas, mnt.xOuest + mnt.ncols * mnt.pas, mnt.yNord].join(',');
    const objets = [];
    for (let debut = 0; ; debut += 5000) {
      const r = await fetch('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&SRSNAME=EPSG:2154' +
        `&BBOX=${bbox},EPSG:2154&COUNT=5000&STARTINDEX=${debut}&OUTPUTFORMAT=application/json`, { headers: { 'User-Agent': 'carte-locale/1.0' } });
      if (!r.ok) throw new Error('service IGN ' + r.status);
      const lot = (await r.json()).features || [];
      for (const f of lot) {
        const p = f.properties || {}, g = f.geometry;
        if (!g || p.etat_de_l_objet === 'En projet') continue;
        for (const poly of (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [])) {
          const c = poly[0].map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
          if (c.length > 3) objets.push({ h: p.hauteur > 0 ? p.hauteur : 4, nature: p.nature || '', usage: p.usage_1 || '', c });
        }
      }
      if (lot.length < 5000) break;
    }
    const d = JSON.stringify({ date: new Date().toISOString().slice(0, 10), source: 'IGN BD TOPO (Licence Ouverte Etalab 2.0)', objets });
    fs.writeFileSync(fichier, d);
    return d;
  })().finally(() => { attenteBatiments = null; });
  return attenteBatiments;
}
// Formes réelles des bâtiments d'après le LiDAR HD de l'IGN : là où le relevé classe les points en « bâtiment », on garde la
// hauteur au-dessus du sol (modèle numérique de hauteur), par mailles de 50 cm. Les dalles de 200 m contenant un bâtiment de la
// BD TOPO sont téléchargées une fois, puis gardées dans batiments-lidar.bin (le supprimer pour les retélécharger).
// Fichier : longueur de l'en-tête (4 octets), en-tête JSON { pas, cote, dalles: [{ kx, ky, debut }] }, puis un octet par maille
// (hauteur en quarts de mètre, 0 = pas de bâtiment), ligne nord en premier ; la dalle (kx, ky) a son coin nord-ouest en (kx, ky) × 200 m.
let attenteLidar = null, ZS = null;
// Surface pour les ombres : le terrain, relevé de la hauteur des bâtiments là où le LiDAR en connaît (sinon le terrain seul).
function surface() {
  if (ZS) return ZS;
  const fichier = path.join(DONNEES, 'batiments-lidar.bin');
  if (!fs.existsSync(fichier)) return Z;
  try {
    const b = fs.readFileSync(fichier), long = b.readUInt32LE(0), e = JSON.parse(b.subarray(4, 4 + long)), n = Math.round(e.cote / e.pas);
    const haut = new Uint8Array(mnt.ncols * mnt.nrows);
    for (const d of e.dalles) {
      const g = b.subarray(4 + long + d.debut, 4 + long + d.debut + n * n);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const v = g[r * n + c]; if (!v) continue;
        const cc = Math.round((d.kx * n + c + 0.5) * e.pas - mnt.xOuest), rr = Math.round(mnt.yNord - (d.ky * e.cote - (r + 0.5) * e.pas));
        if (cc >= 0 && rr >= 0 && cc < mnt.ncols && rr < mnt.nrows && v > haut[rr * mnt.ncols + cc]) haut[rr * mnt.ncols + cc] = v;
      }
    }
    const s = new Float32Array(Z);
    for (let i = 0; i < s.length; i++) if (haut[i]) s[i] += haut[i] / 4;
    return (ZS = s);
  } catch (_) { return Z; }
}
async function dalleIGN(couche, x0, y1, n, pas) {
  const r = await fetch('https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:2154&FORMAT=image/geotiff' +
    `&LAYERS=${couche}&BBOX=${x0},${y1 - n * pas},${x0 + n * pas},${y1}&WIDTH=${n}&HEIGHT=${n}`, { headers: { 'User-Agent': 'carte-locale/1.0' } });
  if (!r.ok || !/tiff/.test(r.headers.get('content-type') || '')) throw new Error('service IGN ' + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.readUInt16LE(0) !== 0x4949) throw new Error('image IGN illisible');
  const ifd = b.readUInt32LE(4), nb = b.readUInt16LE(ifd), t = {};
  for (let i = 0; i < nb; i++) { const o = ifd + 2 + i * 12; t[b.readUInt16LE(o)] = { n: b.readUInt32LE(o + 4), v: b.readUInt16LE(o + 2) === 3 ? b.readUInt16LE(o + 8) : b.readUInt32LE(o + 8) }; }
  if (t[259].v !== 1 || t[273].n !== 1 || t[256].v !== n || t[257].v !== n) throw new Error('image IGN inattendue');
  return { d: b.subarray(t[273].v), canaux: t[277].v };
}
function batimentsLidar() {
  const fichier = path.join(DONNEES, 'batiments-lidar.bin');
  if (fs.existsSync(fichier)) return fs.promises.readFile(fichier);
  if (!attenteLidar) attenteLidar = (async () => {
    const COTE = 200, PAS = 0.5, N = COTE / PAS, cles = new Set();
    for (const o of JSON.parse(await batiments()).objets) {
      const xs = o.c.map(p => p[0]), ys = o.c.map(p => p[1]);
      for (let kx = Math.floor((Math.min(...xs) - 5) / COTE); kx <= Math.floor((Math.max(...xs) + 5) / COTE); kx++)
        for (let ky = Math.ceil((Math.min(...ys) - 5) / COTE); ky <= Math.ceil((Math.max(...ys) + 5) / COTE); ky++) cles.add(kx + ',' + ky);
    }
    const dalles = [], morceaux = [], file = [...cles];
    const ouvrier = async () => {
      for (let cle; (cle = file.pop());) {
        const [kx, ky] = cle.split(',').map(Number);
        const [cl, mnh] = await Promise.all([dalleIGN('IGNF_LIDAR-HD_CLASS', kx * COTE, ky * COTE, N, PAS), dalleIGN('IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93', kx * COTE, ky * COTE, N, PAS)]);
        const g = Buffer.alloc(N * N); let plein = 0;
        for (let i = 0; i < N * N; i++) {
          const o = i * cl.canaux;
          if (cl.d[o] !== 180 || cl.d[o + 1] !== 20 || cl.d[o + 2] !== 20) continue;            // couleur de la classe « bâtiment »
          const h = mnh.d.readFloatLE(i * 4);
          if (h >= 1.5 && h < 80) { g[i] = Math.min(255, Math.round(h * 4)); plein++; }
        }
        if (plein > 15) { dalles.push({ kx, ky }); morceaux.push(g); }
      }
    };
    await Promise.all([ouvrier(), ouvrier(), ouvrier(), ouvrier()]);
    if (!dalles.length) throw new Error('aucun bâtiment dans le relevé LiDAR');
    dalles.forEach((d, i) => { d.debut = i * N * N; });
    const entete = Buffer.from(JSON.stringify({ date: new Date().toISOString().slice(0, 10), source: 'IGN LiDAR HD (Licence Ouverte Etalab 2.0)', pas: PAS, cote: COTE, dalles }));
    const long = Buffer.alloc(4); long.writeUInt32LE(entete.length);
    const d = Buffer.concat([long, entete, ...morceaux]);
    fs.writeFileSync(fichier, d); ZS = null;
    return d;
  })().finally(() => { attenteLidar = null; });
  return attenteLidar;
}
// Ponts et passerelles d'OpenStreetMap (voies portant bridge=*), pour la vue 3D : le relevé LiDAR ne les contient pas.
// Téléchargés une fois sur l'étendue du domaine, gardés dans ponts.json (longitude, latitude). © les contributeurs d'OpenStreetMap, ODbL.
let attentePonts = null;
function ponts() {
  const fichier = path.join(DONNEES, 'ponts.json');
  if (fs.existsSync(fichier)) return fs.promises.readFile(fichier);
  if (!attentePonts) attentePonts = (async () => {
    const requete = '[out:json][timeout:60];way["highway"]["bridge"](45.175,6.35,45.26,6.46);out tags geom;';
    let rep = null;
    for (const hote of ['overpass-api.de', 'overpass.kumi.systems', 'overpass.private.coffee']) {          // plusieurs serveurs : le premier est souvent saturé
      try {
        const r = await fetch(`https://${hote}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'carte-locale/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(requete), signal: AbortSignal.timeout(40000) });
        if (r.ok) { rep = await r.json(); if (rep && rep.elements) break; rep = null; }
      } catch (_) { rep = null; }
    }
    if (!rep) throw new Error('Overpass indisponible');
    const voies = rep.elements.filter(e => e.geometry && e.tags.bridge !== 'no').map(e => ({ sorte: e.tags.highway, c: e.geometry.map(p => [p.lon, p.lat]) }));
    // les tronçons qui se suivent forment un seul ouvrage
    for (let fusion = true; fusion;) {
      fusion = false;
      for (let i = 0; i < voies.length && !fusion; i++) for (let j = 0; j < voies.length && !fusion; j++) {
        if (i === j || voies[i].sorte !== voies[j].sorte) continue;
        const a = voies[i].c, b = voies[j].c, fin = a[a.length - 1];
        if (fin[0] === b[0][0] && fin[1] === b[0][1]) { voies[i].c = a.concat(b.slice(1)); voies.splice(j, 1); fusion = true; }
        else if (fin[0] === b[b.length - 1][0] && fin[1] === b[b.length - 1][1]) { voies[i].c = a.concat(b.slice(0, -1).reverse()); voies.splice(j, 1); fusion = true; }
      }
    }
    const d = JSON.stringify({ date: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap (ODbL)', objets: voies });
    fs.writeFileSync(fichier, d);
    return d;
  })().finally(() => { attentePonts = null; });
  return attentePonts;
}
function envoyerFichier(res, base, rel, cache) {
  const f = path.normalize(path.join(base, rel));
  if (!f.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(data);
  });
}
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const chemin = decodeURIComponent(url.pathname);

  if (chemin === '/api/altitude') {
    const x = parseFloat(url.searchParams.get('x')), y = parseFloat(url.searchParams.get('y'));
    if (!isFinite(x) || !isFinite(y)) return json(res, 400, { erreur: 'x et y requis' });
    return json(res, 200, { x, y, altitude: altitude(x, y) });
  }
  if (chemin === '/api/relief') {
    // Grille d'altitudes rééchantillonnée sur une emprise, pour la vue 3D (Float32, ligne nord en premier, NaN hors MNT)
    const q = k => parseFloat(url.searchParams.get(k));
    const xmin = q('xmin'), ymin = q('ymin'), xmax = q('xmax'), ymax = q('ymax');
    const n = Math.min(1000, Math.max(16, q('n') || 400));
    if (![xmin, ymin, xmax, ymax].every(isFinite) || xmax <= xmin || ymax <= ymin) return json(res, 400, { erreur: 'emprise invalide' });
    const pas = Math.max(mnt.pas, Math.max(xmax - xmin, ymax - ymin) / n);
    const cols = Math.floor((xmax - xmin) / pas) + 1, rows = Math.floor((ymax - ymin) / pas) + 1;
    const g = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const z = altitude(xmin + c * pas, ymax - r * pas);
      g[r * cols + c] = z === null ? NaN : z;
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Cols': cols, 'X-Rows': rows, 'X-Pas': pas });
    return res.end(Buffer.from(g.buffer));
  }
  if (chemin === '/api/projet') {
    // Mesures, notes et calques enregistrés (un seul fichier, réécrit à chaque modification)
    if (req.method === 'GET') return fs.readFile(PROJET, 'utf8', (e, d) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(e ? '{}' : d); });
    if (req.method === 'PUT') return lireCorps(req, 100e6, corps => {
      try { JSON.parse(corps); fs.writeFileSync(PROJET + '.tmp', corps); fs.renameSync(PROJET + '.tmp', PROJET); json(res, 200, { ok: true }); }
      catch (e) { json(res, 400, { erreur: e.message }); }
    });
  }
  if (chemin === '/api/terrassement' && req.method === 'POST') {
    // Volumes de déblai et de remblai d'un projet : piste (axe + largeur + altitudes aux sommets) ou plateforme (contour + altitude).
    // Réponse : Float32 des écarts terrain − projet (m, > 0 = déblai, NaN = non touché), résultats dans l'en-tête X-Resultat.
    return lireCorps(req, 2e6, corps => {
      let q; try { q = JSON.parse(corps); } catch (e) { return json(res, 400, { erreur: 'JSON invalide' }); }
      const r = terrasser(q);
      if (r.erreur) return json(res, 400, r);
      const g = r.grille; delete r.grille;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Resultat': JSON.stringify(r) });
      res.end(Buffer.from(g.buffer));
    });
  }
  if (chemin === '/api/ensoleillement' && req.method === 'POST') {
    // Pour une série de positions du soleil (une par pas de temps) : durée d'ensoleillement de chaque nœud et
    // « heures équivalentes plein soleil », pondérées par le cosinus de l'angle entre les rayons et la normale au terrain.
    return lireCorps(req, 1e6, corps => {
      try {
        const q = JSON.parse(corps), G = grilleDe(q);
        if (!G || !Array.isArray(q.soleils) || q.soleils.length > 400) throw new Error('paramètres invalides');
        const dt = (+q.pasMinutes || 60) / 60, N = G.cols * G.rows;
        const heures = new Float32Array(N), energie = new Float32Array(N), zs = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
        const d = Math.max(2, G.pas);
        for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
          const i = r * G.cols + c, x = G.xmin + c * G.pas, y = G.ymax - r * G.pas, z = altitude(x, y);
          if (z === null) { zs[i] = NaN; heures[i] = NaN; energie[i] = NaN; continue; }
          zs[i] = z;
          const e = altitude(x + d, y), o = altitude(x - d, y), n = altitude(x, y + d), s = altitude(x, y - d);
          const gx = e !== null && o !== null ? (e - o) / (2 * d) : 0, gy = n !== null && s !== null ? (n - s) / (2 * d) : 0;
          const k = 1 / Math.sqrt(gx * gx + gy * gy + 1);
          nx[i] = -gx * k; ny[i] = -gy * k; nz[i] = k;                    // normale au terrain (est, nord, haut)
        }
        for (const [az, el] of q.soleils) {
          if (!(el > 0)) continue;
          const a = az * Math.PI / 180, h = el * Math.PI / 180;
          const dx = Math.sin(a), dy = Math.cos(a), pente = Math.tan(h), sx = dx * Math.cos(h), sy = dy * Math.cos(h), sz = Math.sin(h);
          for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
            const i = r * G.cols + c;
            if (zs[i] !== zs[i]) continue;
            const inc = nx[i] * sx + ny[i] * sy + nz[i] * sz;             // cosinus de l'angle d'incidence
            if (inc <= 0) continue;                                       // versant tourné à l'opposé du soleil
            const lum = eclaire(G.xmin + c * G.pas, G.ymax - r * G.pas, zs[i], dx, dy, pente);
            heures[i] += lum * dt; energie[i] += lum * inc * dt;
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Cols': G.cols, 'X-Rows': G.rows, 'X-Pas': G.pas });
        res.end(Buffer.concat([Buffer.from(heures.buffer), Buffer.from(energie.buffer)]));
      } catch (e) { json(res, 400, { erreur: e.message }); }
    });
  }
  if (chemin === '/api/visibilite') {
    // Zones visibles depuis un observateur (ox, oy, hauteur oh au-dessus du sol) : 1 = visible, 0 = masqué, 2 = hors MNT
    const q = Object.fromEntries(url.searchParams), G = grilleDe(q);
    const ox = +q.ox, oy = +q.oy, oh = isFinite(+q.oh) ? +q.oh : 1.7, ch = isFinite(+q.ch) ? +q.ch : 0;
    const zo0 = isFinite(ox) && isFinite(oy) ? altitude(ox, oy) : null;
    if (!G || zo0 === null) return json(res, 400, { erreur: 'observateur hors du MNT ou paramètres invalides' });
    const zo = zo0 + oh, g = new Uint8Array(G.cols * G.rows);
    for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
      const x = G.xmin + c * G.pas, y = G.ymax - r * G.pas, zt0 = altitude(x, y);
      if (zt0 === null) { g[r * G.cols + c] = 2; continue; }
      const zt = zt0 + ch, D = Math.hypot(x - ox, y - oy), n = Math.min(800, Math.ceil(D / mnt.pas));
      let vu = 1;
      for (let k = 2; k < n - 1; k++) {
        const f = k / n, cc = Math.round(ox + (x - ox) * f - mnt.xOuest), rr = Math.round(mnt.yNord - (oy + (y - oy) * f));
        const v = Z[rr * mnt.ncols + cc];
        if (v === v && v > zo + (zt - zo) * f + 0.3) { vu = 0; break; }
      }
      g[r * G.cols + c] = vu;
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Cols': G.cols, 'X-Rows': G.rows, 'X-Pas': G.pas, 'X-Zobs': zo0 });
    return res.end(Buffer.from(g.buffer));
  }
  if (chemin === '/api/ombres') {
    // Ombres portées par le relief pour une position du soleil (azimut grille en degrés depuis le nord, hauteur en degrés).
    // Même grille que /api/relief ; un octet par nœud : 255 = au soleil, 0 = à l'ombre.
    const q = k => parseFloat(url.searchParams.get(k));
    const xmin = q('xmin'), ymin = q('ymin'), xmax = q('xmax'), ymax = q('ymax'), az = q('az'), el = q('el');
    const n = Math.min(1000, Math.max(16, q('n') || 400));
    if (![xmin, ymin, xmax, ymax, az, el].every(isFinite) || xmax <= xmin || ymax <= ymin) return json(res, 400, { erreur: 'paramètres invalides' });
    const pas = Math.max(mnt.pas, Math.max(xmax - xmin, ymax - ymin) / n);
    const cols = Math.floor((xmax - xmin) / pas) + 1, rows = Math.floor((ymax - ymin) / pas) + 1;
    const g = new Uint8Array(cols * rows);
    if (el > 0) {
      const S = surface();                                  // terrain + bâtiments
      const dx = Math.sin(az * Math.PI / 180), dy = Math.cos(az * Math.PI / 180), pente = Math.tan(el * Math.PI / 180);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = xmin + c * pas, y = ymax - r * pas, z0 = altitude(x, y);
        if (z0 === null) { g[r * cols + c] = 255; continue; }
        let exces = -Infinity;
        // on remonte vers le soleil : le point est à l'ombre si le terrain ou un bâtiment dépasse le rayon
        for (let t = 1.5; ; t = t * 1.02 + 1) {
          const rayon = z0 + 0.3 + t * pente;
          if (rayon > mnt.zmax) break;
          const cc = Math.round(x + dx * t - mnt.xOuest), rr = Math.round(mnt.yNord - (y + dy * t));
          if (cc < 0 || rr < 0 || cc >= mnt.ncols || rr >= mnt.nrows) break;
          const v = S[rr * mnt.ncols + cc];
          if (v !== v) continue;
          if (v - rayon > exces) { exces = v - rayon; if (exces > 0.5) break; }
        }
        g[r * cols + c] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - exces)));   // bord adouci sur ±0,5 m
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Cols': cols, 'X-Rows': rows, 'X-Pas': pas });
    return res.end(Buffer.from(g.buffer));
  }
  if (chemin === '/api/profil' && req.method === 'POST') {
    // Profil en long : altitudes échantillonnées le long du tracé (pas d'environ 1 m, 2000 points au plus)
    let corps = '';
    req.on('data', d => { corps += d; if (corps.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        const { points } = JSON.parse(corps);
        if (!Array.isArray(points) || points.length < 2 || points.length > 5000 ||
            !points.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))) throw new Error('points invalides');
        let total = 0;
        for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
        const pas = Math.max(mnt.pas, total / 2000);
        const d = [0], z = [altitude(points[0][0], points[0][1])], x = [points[0][0]], y = [points[0][1]], sommets = [0];
        let cumul = 0;
        for (let i = 1; i < points.length; i++) {
          const A = points[i - 1], B = points[i], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          const n = Math.max(1, Math.round(L / pas));
          for (let k = 1; k <= n; k++) {
            const t = k / n, px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t;
            d.push(cumul + L * t); z.push(altitude(px, py)); x.push(px); y.push(py);
          }
          cumul += L; sommets.push(cumul);
        }
        json(res, 200, { d, z, x, y, sommets, total });
      } catch (e) { json(res, 400, { erreur: e.message }); }
    });
    return;
  }
  if (chemin === '/api/mesure' && req.method === 'POST') {
    let corps = '';
    req.on('data', d => { corps += d; if (corps.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        const { points, ferme } = JSON.parse(corps);
        if (!Array.isArray(points) || points.length < 1 || points.length > 5000 ||
            !points.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))) throw new Error('points invalides');
        json(res, 200, mesurer(points, !!ferme));
      } catch (e) { json(res, 400, { erreur: e.message }); }
    });
    return;
  }
  if (chemin === '/api/sig') {
    if (req.method === 'GET') return fs.readFile(SIG, 'utf8', (e, d) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(e ? '{}' : d); });
    if (req.method === 'PUT') return lireCorps(req, 100e6, corps => {
      try { JSON.parse(corps); fs.writeFileSync(SIG + '.tmp', corps); fs.renameSync(SIG + '.tmp', SIG); json(res, 200, { ok: true }); }
      catch (e) { json(res, 400, { erreur: e.message }); }
    });
  }
  if (chemin === '/api/sig/fichier' && req.method === 'POST') {
    // dépôt d'une pièce jointe (photo, vignette, document) : le corps de la requête est le fichier
    if (req.headers['x-karellis'] !== '1') return json(res, 403, { erreur: 'refusé' });
    return lireBinaire(req, 200e6, buf => {
      try {
        fs.mkdirSync(SIG_FICHIERS, { recursive: true });
        const nom = Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '-' + nomSur(url.searchParams.get('nom'));
        fs.writeFileSync(path.join(SIG_FICHIERS, nom), buf);
        json(res, 200, { fichier: nom, taille: buf.length });
      } catch (e) { json(res, 500, { erreur: e.message }); }
    });
  }
  if (chemin === '/api/sig/fichier' && req.method === 'DELETE') {
    if (req.headers['x-karellis'] !== '1') return json(res, 403, { erreur: 'refusé' });
    const f = path.join(SIG_FICHIERS, nomSur(url.searchParams.get('nom')));
    return fs.unlink(f, () => json(res, 200, { ok: true }));
  }
  if (chemin === '/api/sig/ouvrir' && req.method === 'POST') {
    // n'ouvre que les liens réellement enregistrés dans une fiche
    if (req.headers['x-karellis'] !== '1') return json(res, 403, { erreur: 'refusé' });
    return lireCorps(req, 1e5, corps => {
      let cible = ''; try { cible = String(JSON.parse(corps).cible || ''); } catch (_) {}
      let connu = false;
      try { connu = JSON.parse(fs.readFileSync(SIG, 'utf8')).couches.some(c => c.objets.some(o => (o.pj || []).some(j => j.type === 'lien' && j.url === cible))); } catch (_) {}
      if (!connu || /^[a-z]+:\/\//i.test(cible)) return json(res, 403, { erreur: 'lien inconnu' });
      ouvrirLocal(cible); json(res, 200, { ok: true });
    });
  }
  if (chemin.startsWith('/sig-fichiers/')) return envoyerFichier(res, SIG_FICHIERS, chemin.slice(14), 'private, max-age=3600');
  if (chemin === '/api/version') return json(res, 200, maj.versionLocale());
  if (chemin === '/api/maj/verifier') return maj.verifier().then(r => json(res, 200, r), e => json(res, 502, { erreur: e.message }));
  if (chemin === '/api/maj/installer' && req.method === 'POST') {
    // l'en-tête propre à l'application écarte les demandes venant d'une autre page web
    if (req.headers['x-karellis'] !== '1') return json(res, 403, { erreur: 'refusé' });
    return maj.installer().then(r => { json(res, 200, r); setTimeout(() => process.exit(75), 400); },      // code 75 : le lanceur redémarre le serveur
      e => json(res, 500, { erreur: e.message }));
  }
  if (chemin === '/batiments-lidar.bin') return batimentsLidar().then(d => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache' }); res.end(require('zlib').gzipSync(d)); },
    e => json(res, 502, { erreur: e.message }));
  if (chemin === '/ponts.json') return ponts().then(d => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); res.end(d); },
    e => json(res, 502, { erreur: e.message }));
  if (chemin === '/batiments.json') return batiments().then(d => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); res.end(d); },
    e => json(res, 502, { erreur: e.message }));
  if (chemin === '/pistes.json' || chemin === '/chemins.json') return envoyerFichier(res, DONNEES, chemin.slice(1), 'no-cache');
  if (chemin.startsWith('/tuiles/')) return envoyerFichier(res, TUILES, chemin.slice(8), 'public, max-age=86400');
  envoyerFichier(res, PUBLIC, chemin === '/' ? 'index.html' : chemin.slice(1), 'no-cache');
}).listen(PORT, '127.0.0.1', () => console.log('Carte Karellis : http://localhost:' + PORT));
