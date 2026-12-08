// Vue 3D : relief du MNT habillé de l'ortho, pour la zone visible sur la carte.
// Navigation « comme sur la carte » : glisser = déplacer, clic droit = pivoter/incliner, molette = zoom sur le pointeur.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { Line2 } from './vendor/lines/Line2.js';
import { LineGeometry } from './vendor/lines/LineGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { LineSegments2 } from './vendor/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/lines/LineSegmentsGeometry.js';

const el = document.getElementById('vue3d');
const elEtat = document.getElementById('v3dEtat'), elInfo = document.getElementById('v3dInfo');
const elExag = document.getElementById('v3dExag'), elExagVal = document.getElementById('v3dExagVal');
const elAiguille = document.getElementById('v3dAiguille');
const nf = (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

let rendu, scene, camera, controles, maillage, zBase = 0, centre = null, vueInitiale = null, demande = 0;
let grille = null;            // { b, cols, rows, pas, z } : pour connaître la hauteur du sol sans lancer de rayon
let portee = 1, anim = null, boucle = 0;
let enMain = false, enCharge = false, prochainEssai = 0;      // déplacement de la zone affichée (voir deplacerZone)
const INCL_MAX = Math.PI / 2 - 0.04;      // ne pas passer sous l'horizon
const N_GRILLE = 1000;                    // nœuds du relief sur le grand côté (le MNT est à 1 m : au-delà d'1 km de large il est allégé)
const HORIZON = 0xe6eef5;
const elRelief = document.getElementById('v3dRelief');
let ciel = null, socle = null, ombre = null;

function initialiser() {
  rendu = new THREE.WebGLRenderer({ antialias: true });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  rendu.setClearColor(HORIZON);
  el.prepend(rendu.domElement);
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON, 1, 10);            // brume légère : les lointains s'éclaircissent
  // ciel : dégradé du bleu au zénith vers l'horizon clair, sol neutre dessous
  ciel = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { haut: { value: new THREE.Color(0x4c8fd6) }, horizon: { value: new THREE.Color(HORIZON) }, bas: { value: new THREE.Color(0xc3ccd5) } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 haut, horizon, bas; varying vec3 d;
      void main() { float h = normalize(d).y;
        vec3 c = h > 0.0 ? mix(horizon, haut, pow(h, 0.6)) : mix(horizon, bas, pow(min(1.0, -h * 2.5), 0.7));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` }));
  ciel.renderOrder = -10; ciel.frustumCulled = false;
  scene.add(ciel);
  camera = new THREE.PerspectiveCamera(45, 1, 1, 100000);
  controles = new OrbitControls(camera, rendu.domElement);
  controles.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };   // Ctrl/Maj + glisser = pivoter
  controles.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controles.screenSpacePanning = false;       // le déplacement suit le sol, pas l'écran
  controles.zoomToCursor = true;              // la molette zoome sur le point visé
  controles.enableDamping = true; controles.dampingFactor = 0.12;
  controles.rotateSpeed = 0.6; controles.zoomSpeed = 1.3;
  controles.maxPolarAngle = INCL_MAX;
  controles.addEventListener('start', () => { anim = null; enMain = true; });
  controles.addEventListener('end', () => { enMain = false; });
  window.addEventListener('resize', redimensionner);
  rendu.domElement.addEventListener('pointermove', survol);
  rendu.domElement.addEventListener('dblclick', e => window.outils.etat().encours ? window.outils.terminer() : recentrerSur(e));
  // un clic sans glisser actionne l'outil choisi (coordonnées, distance, surface)
  let appui = null;
  rendu.domElement.addEventListener('pointerdown', e => { appui = e.button === 0 && !e.ctrlKey && !e.shiftKey ? [e.clientX, e.clientY] : null; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!appui || Math.hypot(e.clientX - appui[0], e.clientY - appui[1]) > 5) return;
    appui = null;
    const t = viser(e);
    if (t) window.outils.clic(versL93(t.point), etat().dist * 0.006);
  });
  scene.add(traces); scene.add(metier);
  rendu.domElement.addEventListener('contextmenu', e => e.preventDefault());
}
function redimensionner() {
  if (!el.classList.contains('ouverte')) return;
  rendu.setSize(el.clientWidth, el.clientHeight, false);
  camera.aspect = el.clientWidth / el.clientHeight;
  camera.updateProjectionMatrix();
  aRedessiner = true;                      // l'épaisseur des traits dépend de la taille de l'écran
}

// ---------- Hauteur du sol (repère 3D) à partir de la grille du relief ----------
function hauteurSol(x, z) {
  if (!grille || !maillage) return null;
  const g = grille, fc = (x + centre.x - g.b.xmin) / g.pas, fr = (g.b.ymax - (centre.y - z)) / g.pas;
  const c = Math.floor(fc), r = Math.floor(fr);
  if (c < 0 || r < 0 || c >= g.cols - 1 || r >= g.rows - 1) return null;
  const tx = fc - c, ty = fr - r, o = r * g.cols + c;
  const v = (g.z[o] * (1 - tx) + g.z[o + 1] * tx) * (1 - ty) + (g.z[o + g.cols] * (1 - tx) + g.z[o + g.cols + 1] * tx) * ty;
  return Number.isNaN(v) ? null : (v - zBase) * maillage.scale.y;
}

// ---------- État de la vue : cible au sol, azimut, inclinaison, distance ----------
function etat() {
  const d = camera.position.clone().sub(controles.target);
  return { cible: controles.target.clone(), az: Math.atan2(d.x, d.z), incl: Math.acos(Math.min(1, Math.max(-1, d.y / d.length()))), dist: d.length() };
}
function appliquer(e) {
  controles.target.copy(e.cible);
  const s = Math.sin(e.incl);
  camera.position.set(e.cible.x + e.dist * s * Math.sin(e.az), e.cible.y + e.dist * Math.cos(e.incl), e.cible.z + e.dist * s * Math.cos(e.az));
  camera.lookAt(e.cible);
}
// Transition douce vers une nouvelle vue (les champs absents ne changent pas)
function allerA(vers, ms = 350) {
  const de = etat(), a = Object.assign({}, de, vers);
  a.incl = Math.min(INCL_MAX, Math.max(0.01, a.incl));
  a.dist = Math.min(controles.maxDistance, Math.max(controles.minDistance, a.dist));
  a.az = de.az + Math.atan2(Math.sin(a.az - de.az), Math.cos(a.az - de.az));      // par le plus court chemin
  anim = { de, a, t0: performance.now(), ms };
}

function image() {
  boucle = requestAnimationFrame(image);
  if (!maillage) { rendu.render(scene, camera); return; }
  if (anim) {
    const u = Math.min(1, (performance.now() - anim.t0) / anim.ms), k = u * u * (3 - 2 * u), { de, a } = anim;
    appliquer({ cible: de.cible.clone().lerp(a.cible, k), az: de.az + (a.az - de.az) * k, incl: de.incl + (a.incl - de.incl) * k, dist: de.dist * Math.pow(a.dist / de.dist, k) });
    if (u >= 1) anim = null;
  } else controles.update();

  // la cible reste dans la zone et posée sur le terrain : on pivote toujours autour d'un point du sol
  const t = controles.target, L = grille.b.xmax - grille.b.xmin, H = grille.b.ymax - grille.b.ymin;
  const cx = Math.min(L / 2, Math.max(-L / 2, t.x)), cz = Math.min(H / 2, Math.max(-H / 2, t.z));
  if (cx !== t.x || cz !== t.z) { camera.position.x += cx - t.x; camera.position.z += cz - t.z; t.x = cx; t.z = cz; }
  const h = hauteurSol(t.x, t.z);
  if (!enCharge && !enMain && !anim && (Math.abs(t.x) > L * 0.3 || Math.abs(t.z) > H * 0.3) && performance.now() > prochainEssai) deplacerZone();
  if (h !== null && !anim) { const dy = (h - t.y) * 0.2; t.y += dy; camera.position.y += dy; }
  // la caméra ne traverse pas le terrain
  const hc = hauteurSol(camera.position.x, camera.position.z);
  if (hc !== null && camera.position.y < hc + portee / 400) camera.position.y = hc + portee / 400;

  elAiguille.style.transform = `rotate(${Math.atan2(camera.position.x - t.x, camera.position.z - t.z)}rad)`;
  if (aRedessiner) tracer();
  ciel.position.copy(camera.position);
  rendu.render(scene, camera);
  // étiquettes des mesures, posées à l'écran sur leur point 3D
  const w = el.clientWidth, hh = el.clientHeight;
  for (const e of etiquettes) {
    v3.copy(e.pos).project(camera);
    e.div.style.display = v3.z < 1 ? '' : 'none';
    e.div.style.left = ((v3.x + 1) / 2 * w) + 'px'; e.div.style.top = ((1 - v3.y) / 2 * hh) + 'px';
  }
}

// Texture : assemblage des tuiles de l'ortho couvrant l'emprise, au meilleur zoom tenant dans la limite de la carte graphique
async function texture(b) {
  const O = window.ORTHO, maxi = Math.min((navigator.deviceMemory || 4) >= 8 ? 8192 : 4096, rendu.capabilities.maxTextureSize);   // image plus fine si l'ordinateur a assez de mémoire
  let z = O.zoomNatif, res = O.res;
  while (z > 0 && Math.max(b.xmax - b.xmin, b.ymax - b.ymin) / res > maxi) { z--; res *= 2; }
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round((b.xmax - b.xmin) / res)); cv.height = Math.max(1, Math.round((b.ymax - b.ymin) / res));
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  const px0 = (b.xmin - O.xOuest) / res, py0 = (O.yNord - b.ymax) / res;
  const attentes = [];
  for (let tx = Math.floor(px0 / 256); tx * 256 < px0 + cv.width; tx++)
    for (let ty = Math.floor(py0 / 256); ty * 256 < py0 + cv.height; ty++)
      attentes.push(new Promise(ok => {
        const im = new Image();
        im.onload = () => { g.drawImage(im, Math.round(tx * 256 - px0), Math.round(ty * 256 - py0)); ok(); };
        im.onerror = ok;                               // tuile absente = zone blanche de l'ortho
        im.src = `tuiles/${z}/${tx}/${ty}.jpg?v=${O.version}`;
      }));
  await Promise.all(attentes);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = rendu.capabilities.getMaxAnisotropy();
  return t;
}

async function ouvrir() {
  const b = window.empriseVisible();
  if (b.xmax - b.xmin < 5 || b.ymax - b.ymin < 5) return;
  el.classList.add('ouverte'); document.body.classList.add('en3d'); document.getElementById('btn3d').classList.add('actif');
  if (!rendu) initialiser();
  const moi = ++demande;
  elEtat.style.display = ''; elEtat.textContent = 'Préparation du relief…';
  elInfo.textContent = 'Survolez le terrain';
  vider(); redimensionner();
  cancelAnimationFrame(boucle); image();
  try {
    const [rep, tex] = await Promise.all([fetch(`api/relief?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=${N_GRILLE}`), texture(b)]);
    if (!rep.ok) throw new Error('serveur ' + rep.status);
    const cols = +rep.headers.get('X-Cols'), rows = +rep.headers.get('X-Rows'), pas = +rep.headers.get('X-Pas');
    const z = new Float32Array(await rep.arrayBuffer());
    if (moi !== demande) return;
    construire(b, cols, rows, pas, z, tex);
    elEtat.style.display = 'none';
  } catch (e) { elEtat.textContent = 'Vue 3D impossible : ' + e.message; }
}

// Quand on s'approche du bord, la zone affichée est rechargée autour du point visé : on peut ainsi parcourir tout le domaine
// sans revenir à la carte. La vue (direction, inclinaison, distance) est conservée.
async function deplacerZone() {
  const b0 = emprise3d, O = window.ORTHO, L = b0.xmax - b0.xmin, H = b0.ymax - b0.ymin, p = versL93(controles.target);
  const xmin = Math.max(O.xOuest, Math.min(O.xOuest + O.largeur * O.res - L, p[0] - L / 2));
  const ymin = Math.max(O.yNord - O.hauteur * O.res, Math.min(O.yNord - H, p[1] - H / 2));
  prochainEssai = performance.now() + 1500;
  if (Math.abs(xmin - b0.xmin) < L * 0.1 && Math.abs(ymin - b0.ymin) < H * 0.1) return;      // déjà au bord de l'orthophoto
  const b = { xmin, ymin, xmax: xmin + L, ymax: ymin + H }, moi = ++demande;
  enCharge = true; elEtat.style.display = ''; elEtat.textContent = 'Chargement de la zone voisine…';
  try {
    const [rep, tex] = await Promise.all([fetch(`api/relief?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=${N_GRILLE}`), texture(b)]);
    if (!rep.ok) throw new Error('serveur ' + rep.status);
    const cols = +rep.headers.get('X-Cols'), rows = +rep.headers.get('X-Rows'), pas = +rep.headers.get('X-Pas');
    const z = new Float32Array(await rep.arrayBuffer());
    if (moi !== demande || !maillage) { tex.dispose(); return; }
    if (!z.some(v => v === v)) { tex.dispose(); return; }                                   // rien au-delà : hors du MNT
    const e = etat(), garder = { cible: versL93(e.cible), az: e.az, incl: e.incl, dist: e.dist };
    vider(); construire(b, cols, rows, pas, z, tex, garder);
  } catch (_) {} finally { enCharge = false; if (moi === demande) elEtat.style.display = 'none'; }
}

function construire(b, cols, rows, pas, z, tex, garder) {
  let zmin = Infinity, zmax = -Infinity;
  for (const v of z) if (!Number.isNaN(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
  if (zmin === Infinity) throw new Error('aucune altitude disponible sur cette zone (hors MNT)');
  zBase = zmin;
  const L = b.xmax - b.xmin, H = b.ymax - b.ymin;
  centre = { x: (b.xmin + b.xmax) / 2, y: (b.ymin + b.ymax) / 2 };
  const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, x = b.xmin + c * pas, y = b.ymax - r * pas, v = z[i];
    // repère 3D : X = est, Y = altitude (au-dessus du point bas), Z = sud
    pos[i * 3] = x - centre.x; pos[i * 3 + 1] = Number.isNaN(v) ? 0 : v - zBase; pos[i * 3 + 2] = centre.y - y;
    uv[i * 2] = (x - b.xmin) / L; uv[i * 2 + 1] = (y - b.ymin) / H;
  }
  const idx = new Uint32Array((cols - 1) * (rows - 1) * 6); let ni = 0;
  const valide = new Uint8Array((cols - 1) * (rows - 1));
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, d = a + 1, e = a + cols, f = e + 1;
    if (Number.isNaN(z[a] + z[d] + z[e] + z[f])) continue;        // pas de facette hors MNT
    valide[r * (cols - 1) + c] = 1;
    idx[ni++] = a; idx[ni++] = e; idx[ni++] = d; idx[ni++] = d; idx[ni++] = e; idx[ni++] = f;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, ni), 1));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols * rows * 3).fill(1), 3));   // éclairement (ombres)
  maillage = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));       // les tracés passent devant le terrain
  maillage.scale.y = parseFloat(elExag.value);
  scene.add(maillage);
  grille = { b, cols, rows, pas, z };
  emprise3d = b;

  // socle : des parois descendent du bord du relief, la zone se lit comme un bloc et non comme une feuille
  // (parois sur tous les bords : limite de la zone affichée comme limite du MNT)
  const prof = -Math.max(L, H) * 0.035, sp = [], sc = [];
  const pleine = (r, c) => r >= 0 && c >= 0 && r < rows - 1 && c < cols - 1 && valide[r * (cols - 1) + c] === 1;
  const paroi = (i, j) => {
    const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2], bx = pos[j * 3], by = pos[j * 3 + 1], bz = pos[j * 3 + 2];
    sp.push(ax, ay, az, bx, by, bz, ax, prof, az, bx, by, bz, bx, prof, bz, ax, prof, az);
    for (const haut of [1, 1, 0, 1, 0, 0]) haut ? sc.push(0.36, 0.33, 0.30) : sc.push(0.17, 0.165, 0.16);
  };
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    if (!valide[r * (cols - 1) + c]) continue;
    const a = r * cols + c, d = a + 1, e = a + cols, f = e + 1;
    if (!pleine(r - 1, c)) paroi(a, d);
    if (!pleine(r + 1, c)) paroi(e, f);
    if (!pleine(r, c - 1)) paroi(a, e);
    if (!pleine(r, c + 1)) paroi(d, f);
  }
  if (sp.length) {
    const gs = new THREE.BufferGeometry();
    gs.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); gs.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    socle = new THREE.Mesh(gs, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    maillage.add(socle);                             // enfant du terrain : suit l'exagération du relief
  }

  portee = Math.max(L, H);
  camera.near = portee / 3000; camera.far = portee * 20; camera.updateProjectionMatrix();
  controles.minDistance = portee / 150; controles.maxDistance = portee * 3;
  scene.fog.near = portee * 0.9; scene.fog.far = portee * 9;
  ciel.scale.setScalar(portee * 10);
  const sol = hauteurSol(0, 0);
  vueInitiale = { cible: new THREE.Vector3(0, sol === null ? (zmax - zmin) / 2 : sol, 0), az: 0, incl: 50 * Math.PI / 180, dist: portee * 0.95 };
  anim = null;
  if (garder) {
    const x = garder.cible[0] - centre.x, zz = centre.y - garder.cible[1], hs = hauteurSol(x, zz);
    appliquer({ cible: new THREE.Vector3(x, hs === null ? vueInitiale.cible.y : hs, zz), az: garder.az, incl: garder.incl, dist: garder.dist });
  } else appliquer(vueInitiale);
  controles.update();
  aRedessiner = true;
  habiller();
  eclairer();
  batir();
  ombres3D();
}

// ---------- Bâtiments en volume ----------
// Formes réelles tirées du LiDAR HD de l'IGN (fichier batiments-lidar.bin fourni par le serveur) : par mailles de 50 cm, le
// contour du bâtiment et la hauteur du toit au-dessus du sol. Le toit reprend la photo aérienne, les murs sont unis.
// Sans ce relevé, on se rabat sur les emprises de la BD TOPO, montées en blocs à hauteur unique (batiments.json).
let bati = null, donneesBati = null, lidar, donneesPonts;
const TOITS_COURBES = [[967128, 6464443, 967212, 6464570]];      // le Forum (xmin, ymin, xmax, ymax en Lambert 93)
const elBati = document.getElementById('v3dBati');
async function chargerLidar() {
  try {
    const rep = await fetch('batiments-lidar.bin');
    if (!rep.ok) return null;
    const buf = await rep.arrayBuffer(), long = new DataView(buf).getUint32(0, true);
    const e = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, long))), n = Math.round(e.cote / e.pas), dalles = new Map();
    for (const d of e.dalles) dalles.set(d.kx + ',' + d.ky, new Uint8Array(buf, 4 + long + d.debut, n * n));
    // accès à une maille par ses indices (I vers l'est, J vers le sud), toutes dalles confondues
    const acces = carte => { let dtx = null, dty = null, dd = null; return (I, J) => {
      const tx = Math.floor(I / n), ty = Math.floor(J / n);
      if (tx !== dtx || ty !== dty) { dtx = tx; dty = ty; dd = carte.get(tx + ',' + (-ty)) || null; }
      return dd ? dd[(J - ty * n) * n + (I - tx * n)] : 0;
    }; };
    const passe = (source, calcul) => {
      const lire = acces(source), sortie = new Map();
      for (const [cle, d] of source) {
        const [kx, ky] = cle.split(',').map(Number), I0 = kx * n, J0 = -ky * n, r2 = new Float32Array(n * n);
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (d[r * n + c]) r2[r * n + c] = calcul(lire, I0 + c, J0 + r, d[r * n + c]);
        sortie.set(cle, r2);
      }
      return sortie;
    };
    // 1. les mailles du bord d'un toit sont souvent plus basses (mélange toit / sol) : chaque maille prend la plus grande hauteur
    //    de ses voisines, ce qui donne des bords et des décrochements nets
    let h = passe(dalles, (lire, I, J) => { let v = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const w = lire(I + p, J + q); if (w > v) v = w; } return v; });
    // 2. lissage qui respecte les décrochements : moyenne des mailles voisines de hauteur proche. Léger partout (pans de toit
    //    réguliers), appuyé sur les toits en courbe continue comme la vague du Forum.
    const dansZone = (I, J) => { const x = (I + 0.5) * e.pas, y = -(J + 0.5) * e.pas; return TOITS_COURBES.some(z => x > z[0] && y > z[1] && x < z[2] && y < z[3]); };
    const lisser = (rayon, ecart, ou) => (lire, I, J, v) => {
      if (ou && !ou(I, J)) return v;
      let somme = 0, nb = 0;
      for (let q = -rayon; q <= rayon; q++) for (let p = -rayon; p <= rayon; p++) { const w = lire(I + p, J + q); if (w && Math.abs(w - v) <= ecart) { somme += w; nb++; } }
      return somme / nb;
    };
    h = passe(h, lisser(2, 3));
    for (let k = 0; k < 2; k++) h = passe(h, lisser(6, 10, dansZone));
    return { pas: e.pas, n, dalles: h, cel: acces(h) };
  } catch (_) { return null; }
}
// Façade : une travée de 2,8 m sur un étage de 2,7 m, répétée. Bardage de bois à lames verticales, fenêtre à deux vantaux,
// bandeau de plancher — l'allure des villages de vacances des Karellis.
const TRAVEE = 2.8, ETAGE = 2.7;
const FACADES = {
  bois:  { teinte: [158, 96, 52], lames: true, nez: '#d9d2c4', cadre: '#efe9dc', fenetre: [62, 70, 132, 112] },      // bardage orangé, fenêtre à deux vantaux
  clair: { teinte: [205, 172, 124], lames: true, nez: null, cadre: null, fenetre: [72, 44, 112, 176] },               // bois blond, portes-fenêtres hautes
  zinc:  { teinte: [150, 153, 157], lames: false, nez: null, cadre: null, fenetre: [92, 96, 72, 96] },                // habillage métallique gris, petites baies
  gris:  { teinte: [180, 175, 180], lames: false, nez: null, cadre: null, fenetre: [56, 62, 144, 118] },              // panneaux gris clair, fenêtres jumelées
  rouge: { teinte: [176, 72, 40], lames: true, nez: '#e8e2d6', cadre: null, fenetre: [24, 56, 208, 140] },            // bardage rouge orangé, larges baies (commerces)
  vitre: { teinte: [140, 66, 40], lames: true, nez: null, cadre: null, fenetre: [14, 26, 228, 204] }                  // bois brun-rouge, façade presque entièrement vitrée
};
// Bâtiments d'aspect particulier : zone (xmin, ymin, xmax, ymax en Lambert 93), façade, et hauteur d'attique habillée autrement.
const STYLES = [
  { nom: 'Remontées mécaniques', zone: [967149, 6464420, 967181, 6464443], facade: 'vitre' },
  { nom: 'Forum', zone: [967128, 6464443, 967212, 6464570], facade: 'rouge' },
  { nom: 'Kocoon', zone: [966974, 6464578, 967014, 6464620], facade: 'clair', attique: 5.4, facadeAttique: 'zinc' },
  { nom: 'Arc-en-Ciel', zone: [966843, 6464570, 966890, 6464634], facade: 'gris' }
];
const texFacades = {};
function textureFacade(cle) {
  if (texFacades[cle]) return texFacades[cle];
  const F = FACADES[cle], T = 256, cv = document.createElement('canvas'); cv.width = cv.height = T;
  const g = cv.getContext('2d'), [R, V, B] = F.teinte;
  let graine = 7; const alea = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  if (F.lames) {
    for (let x = 0; x < T; x += 8) {                             // lames de 9 cm, teintes légèrement différentes
      const k = 0.86 + alea() * 0.28;
      g.fillStyle = `rgb(${Math.round(R * k)},${Math.round(V * k)},${Math.round(B * k)})`; g.fillRect(x, 0, 8, T);
      g.fillStyle = 'rgba(60,30,10,.4)'; g.fillRect(x, 0, 1, T);
    }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${alea() < 0.5 ? '255,220,170' : '50,25,8'},${0.05 + alea() * 0.08})`; g.fillRect(alea() * T, alea() * T, 1, 6 + alea() * 30); }   // veinage
  } else {
    g.fillStyle = `rgb(${R},${V},${B})`; g.fillRect(0, 0, T, T);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${alea() < 0.5 ? '255,255,255' : '40,45,50'},${0.04 + alea() * 0.07})`; g.beginPath(); g.arc(alea() * T, alea() * T, 8 + alea() * 26, 0, 7); g.fill(); }   // tôle marbrée
    g.fillStyle = 'rgba(40,45,50,.5)'; g.fillRect(0, 0, 1, T); g.fillRect(T / 2, 0, 1, T); g.fillRect(0, T / 2, T, 1);   // joints des panneaux
  }
  if (F.nez) { g.fillStyle = F.nez; g.fillRect(0, T - 14, T, 14); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, T - 16, T, 2); }   // nez de plancher
  else { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, T - 3, T, 3); }
  const [fx, fy, fl, fh] = F.fenetre;
  if (F.cadre) { g.fillStyle = F.cadre; g.fillRect(fx - 4, fy - 4, fl + 8, fh + 8); }
  g.fillStyle = '#3a2a1c'; g.fillRect(fx - 2, fy - 2, fl + 4, fh + 4);            // dormant
  const verre = g.createLinearGradient(0, fy, 0, fy + fh); verre.addColorStop(0, '#5f7f9a'); verre.addColorStop(1, '#22323f');
  g.fillStyle = verre; g.fillRect(fx, fy, fl, fh);
  g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + fl * 0.55, fy); g.lineTo(fx + fl * 0.2, fy + fh); g.lineTo(fx, fy + fh); g.fill();   // reflet
  g.fillStyle = '#3a2a1c'; g.fillRect(fx + fl / 2 - 2, fy, 4, fh);                // montant central
  if (F.cadre) { g.fillStyle = '#cfc8ba'; g.fillRect(fx - 9, fy + fh + 4, fl + 18, 6); }   // appui
  const t = texFacades[cle] = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = rendu.capabilities.getMaxAnisotropy();
  return t;
}
// lots : murs regroupés par façade { bois: { mp, mc, mu }, … } ; tp, tu : toits
const lotDe = (lots, cle) => lots[cle] || (lots[cle] = { mp: [], mc: [], mu: [] });
function poser(lots, tp, tu, m) {
  if (!Object.keys(lots).length && !tp.length) return;
  bati = new THREE.Group();
  for (const cle in lots) {
    const gm = new THREE.BufferGeometry(), l = lots[cle];
    gm.setAttribute('position', new THREE.Float32BufferAttribute(l.mp, 3)); gm.setAttribute('color', new THREE.Float32BufferAttribute(l.mc, 3));
    gm.setAttribute('uv', new THREE.Float32BufferAttribute(l.mu, 2));
    bati.add(new THREE.Mesh(gm, new THREE.MeshBasicMaterial({ map: textureFacade(cle), vertexColors: true, side: THREE.DoubleSide })));
  }
  const gt = new THREE.BufferGeometry();
  gt.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); gt.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
  bati.add(new THREE.Mesh(gt, new THREE.MeshBasicMaterial({ map: m.material.map, side: THREE.DoubleSide })));
  m.add(bati);                                       // enfant du terrain : suit l'exagération du relief
}
async function batir() {
  if (bati) { bati.parent && bati.parent.remove(bati); bati.children.forEach(o => { o.geometry.dispose(); o.material.dispose(); }); bati = null; }
  if (!maillage || !elBati.checked) return;
  const m = maillage;
  if (lidar === undefined) { const l = await chargerLidar(); if (lidar === undefined) lidar = l; }
  if (m !== maillage || !elBati.checked || bati) return;
  if (!lidar) return batirBlocs(m);
  const { pas, n, dalles } = lidar, b = grille.b, L = b.xmax - b.xmin, H = b.ymax - b.ymin;
  // mailles repérées par (I, J) : I vers l'est, J vers le sud ; le nœud (I, J) est le coin nord-ouest de la maille, en x = I × pas, y = −J × pas
  const cel = lidar.cel;
  const noeud = (I, J) => {                             // [x, y, z] du toit en ce nœud (y en mètres au-dessus du point bas, non exagéré), et le sol
    const x = I * pas - centre.x, z = centre.y + J * pas, s = hauteurSol(x, z);
    if (s === null) return null;
    const h = Math.max(cel(I - 1, J - 1), cel(I, J - 1), cel(I - 1, J), cel(I, J)) / 4, sol = s / m.scale.y;
    return [x, sol + h, z, sol - 1, (I * pas - b.xmin) / L, (-J * pas - b.ymin) / H, h];
  };
  const lots = {}, tp = [], tu = [];
  const lx = Math.sin(155 * Math.PI / 180), lz = -Math.cos(155 * Math.PI / 180);        // même lumière que l'ombrage du relief
  // direction d'une façade, arrondie à 7,5° : les fenêtres se suivent le long d'un mur même si son contour est en escalier
  const repere = (gx, gz) => {
    const an = Math.round(Math.atan2(gz, gx) / (Math.PI / 24)) * (Math.PI / 24), nx = Math.cos(an), nz = Math.sin(an);
    return { nx, nz, f: 0.58 + 0.45 * Math.max(0, nx * lx + nz * lz) };                 // (nx, nz) : vers l'extérieur
  };
  const face = (R, sommets, cle) => {
    const l = lotDe(lots, cle);
    for (const v of sommets) { const y = v[7] === undefined ? v[1] : v[7]; l.mp.push(v[0], y, v[2]); l.mu.push((-v[0] * R.nz + v[2] * R.nx) / TRAVEE, y / ETAGE); l.mc.push(R.f, R.f, R.f); }
  };
  const haut = (v, y) => { const w = v.slice(); w[7] = y; return w; };                      // le même nœud, à une autre hauteur
  const styleDe = (I, J) => { const x = (I + 0.5) * pas, y = -(J + 0.5) * pas; return STYLES.find(t => x > t.zone[0] && y > t.zone[1] && x < t.zone[2] && y < t.zone[3]); };
  const mur = (A, B, I, J) => {
    let gx = 0, gz = 0;                                 // somme des mailles bâties voisines : vers l'intérieur du bâtiment
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) if (cel(I + di, J + dj)) { gx += di; gz += dj; }
    const R = repere(-gx, -gz), st = styleDe(I, J);
    if (st && st.attique && A[1] - A[3] > st.attique + 2 && B[1] - B[3] > st.attique + 2) {            // attique habillé autrement
      const ya = Math.round((Math.max(A[1], B[1]) - st.attique) / ETAGE) * ETAGE, yb = ya;      // limite calée sur un plancher : une ligne nette
      face(R, [haut(A, A[3]), haut(B, B[3]), haut(B, yb), haut(A, A[3]), haut(B, yb), haut(A, ya)], st.facade);
      face(R, [haut(A, ya), haut(B, yb), B, haut(A, ya), B, A], st.facadeAttique);
    } else face(R, [haut(A, A[3]), haut(B, B[3]), B, haut(A, A[3]), B, A], st ? st.facade : 'bois');
  };
  for (const [cle, d] of dalles) {
    const [kx, ky] = cle.split(',').map(Number), I0 = kx * n, J0 = -ky * n;
    if ((I0 + n) * pas < b.xmin || I0 * pas > b.xmax || -J0 * pas < b.ymin || -(J0 + n) * pas > b.ymax) continue;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!d[r * n + c]) continue;
      const I = I0 + c, J = J0 + r, x = (I + 0.5) * pas, y = -(J + 0.5) * pas;
      if (x < b.xmin || x > b.xmax || y < b.ymin || y > b.ymax) continue;
      const a = noeud(I, J), e = noeud(I + 1, J), f = noeud(I, J + 1), g = noeud(I + 1, J + 1);
      if (!a || !e || !f || !g) continue;
      if (Math.max(a[6], e[6], f[6], g[6]) - Math.min(a[6], e[6], f[6], g[6]) > 1.2) {
        // décrochement entre deux parties de hauteurs différentes : c'est une façade, pas un toit
        face(repere(e[6] + g[6] - a[6] - f[6], f[6] + g[6] - a[6] - e[6]), [a, f, e, e, f, g], (styleDe(I, J) || { facade: 'bois' }).facade);        // tournée vers la partie basse
      } else for (const v of [a, f, e, e, f, g]) { tp.push(v[0], v[1], v[2]); tu.push(v[4], v[5]); }
      if (!cel(I, J - 1)) mur(a, e, I, J);
      if (!cel(I, J + 1)) mur(f, g, I, J);
      if (!cel(I - 1, J)) mur(a, f, I, J);
      if (!cel(I + 1, J)) mur(e, g, I, J);
    }
  }
  poser(lots, tp, tu, m);
  batirAmenagements(m);
  batirPonts(m);
}
// Ponts et passerelles (OpenStreetMap, fichier ponts.json) : un tablier tendu entre les deux appuis, à la hauteur du terrain
// ou du bâtiment rejoint, avec garde-corps ; les passerelles piétonnes de la station sont couvertes d'un toit.
async function batirPonts(m) {
  if (donneesPonts === undefined) {
    let d = null;
    try { const rep = await fetch('ponts.json'); if (rep.ok) d = (await rep.json()).objets || null; } catch (_) {}
    if (donneesPonts === undefined) donneesPonts = d ? d.map(o => ({ sorte: o.sorte, c: o.c.map(q => { const p = crs.project(L.latLng(q[1], q[0])); return [p.x, p.y]; }) })) : null;
  }
  if (m !== maillage || !elBati.checked || !donneesPonts) return;
  const b = grille.b, op = [], oc = [];
  const terrain = p => { const s = hauteurSol(p[0] - centre.x, centre.y - p[1]); return s === null ? null : s / m.scale.y; };
  const dessus = p => { const t = terrain(p); return t === null ? null : t + (lidar ? lidar.cel(Math.floor(p[0] / lidar.pas), Math.floor(-p[1] / lidar.pas)) / 4 : 0); };
  const quad = (A, B, C, D, col) => { for (const v of [A, B, C, A, C, D]) { op.push(v[0] - centre.x, v[2], centre.y - v[1]); oc.push(col[0], col[1], col[2]); } };
  for (const o of donneesPonts) {
    if (!o.c.some(p => p[0] > b.xmin && p[0] < b.xmax && p[1] > b.ymin && p[1] < b.ymax)) continue;
    // axe rééchantillonné tous les mètres, prolongé de 2,5 m à chaque bout pour s'ancrer dans le talus ou le bâtiment
    const c = o.c.slice(), prolonger = (A, B) => { const l = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1; return [A[0] + (A[0] - B[0]) / l * 2.5, A[1] + (A[1] - B[1]) / l * 2.5]; };
    c.unshift(prolonger(c[0], c[1])); c.push(prolonger(c[c.length - 1], c[c.length - 2]));
    const axe = [];
    for (let i = 1; i < c.length; i++) { const l = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]), nb = Math.max(1, Math.round(l)); for (let k = i === 1 ? 0 : 1; k <= nb; k++) axe.push([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * k / nb, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * k / nb]); }
    const hs = axe.map(dessus);
    if (hs.some(v => v === null) || axe.length < 4) continue;
    const yA = Math.max(...hs.slice(0, 4)), yB = Math.max(...hs.slice(-4)), N = axe.length - 1;
    const pieton = o.sorte === 'footway', demi = (pieton || o.sorte === 'path' || o.sorte === 'steps' ? 2.4 : o.sorte === 'track' ? 3.5 : 6.5) / 2;
    const P = axe.map((p, i) => {
      const a = axe[Math.max(0, i - 1)], d = axe[Math.min(N, i + 1)], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1, nx = -(d[1] - a[1]) / l, ny = (d[0] - a[0]) / l;
      return { p, nx, ny, y: Math.max(yA + (yB - yA) * i / N, terrain(p) + 0.2) };
    });
    const bord = (q, cote, dy) => [q.p[0] + q.nx * cote, q.p[1] + q.ny * cote, q.y + dy];
    const dalle = (haut, epais, large, col, colDessous) => {                 // ruban épais le long de l'axe
      for (let i = 0; i < N; i++) {
        const u = P[i], v = P[i + 1];
        quad(bord(u, -large, haut), bord(v, -large, haut), bord(v, large, haut), bord(u, large, haut), col);
        quad(bord(u, -large, haut - epais), bord(v, -large, haut - epais), bord(v, large, haut - epais), bord(u, large, haut - epais), colDessous);
        for (const k of [-large, large]) quad(bord(u, k, haut - epais), bord(v, k, haut - epais), bord(v, k, haut), bord(u, k, haut), colDessous);
      }
    };
    const bois = [0.33, 0.24, 0.17], sombre = [0.2, 0.17, 0.15], tole = [0.5, 0.53, 0.56];
    dalle(0, 0.4, demi, pieton ? bois : [0.36, 0.36, 0.37], sombre);                                       // tablier
    for (let i = 0; i < N; i++) for (const k of [-demi, demi]) quad(bord(P[i], k, 0), bord(P[i + 1], k, 0), bord(P[i + 1], k, 1.1), bord(P[i], k, 1.1), bois);   // garde-corps
    if (pieton) {
      dalle(2.75, 0.15, demi + 0.3, tole, sombre);                                                         // toit
      for (let i = 0; i < N; i += 3) for (const k of [-demi, demi]) quad(bord(P[i], k - 0.07, 1.1), bord(P[i], k + 0.07, 1.1), bord(P[i], k + 0.07, 2.6), bord(P[i], k - 0.07, 2.6), sombre);   // poteaux
    }
  }
  if (!op.length) return;
  if (!bati) { bati = new THREE.Group(); m.add(bati); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(oc, 3));
  bati.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}
// Aménagements absents de la photo (voir amenagements.js) : une plage horizontale posée à la hauteur moyenne du terrain, avec ses
// bords jusqu'au sol, et des bassins d'eau légèrement en creux.
function batirAmenagements(m) {
  if (m !== maillage || !elBati.checked || !window.amenagements) return;
  const b = grille.b, op = [], oc = [];
  const terrain = p => { const s = hauteurSol(p[0] - centre.x, centre.y - p[1]); return s === null ? null : s / m.scale.y; };
  const tri = (pts, y, col) => { for (const p of pts) { op.push(p[0] - centre.x, y, centre.y - p[1]); oc.push(col[0], col[1], col[2]); } };
  const bord = (poly, y0, y1, col) => { for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length]; for (const [p, y] of [[A, y0], [B, y0], [B, y1], [A, y0], [B, y1], [A, y1]]) { op.push(p[0] - centre.x, y, centre.y - p[1]); oc.push(col[0] * 0.8, col[1] * 0.8, col[2] * 0.8); } } };
  for (const a of window.amenagements) {
    if (!a.plage.every(p => p[0] > b.xmin && p[0] < b.xmax && p[1] > b.ymin && p[1] < b.ymax)) continue;
    const sols = [];
    for (let i = 0; i < a.plage.length; i++) { const A = a.plage[i], B = a.plage[(i + 1) % a.plage.length]; for (let k = 0; k < 8; k++) sols.push(terrain([A[0] + (B[0] - A[0]) * k / 8, A[1] + (B[1] - A[1]) * k / 8])); }
    if (sols.some(v => v === null)) continue;
    const y = sols.reduce((s, v) => s + v, 0) / sols.length + 0.4, bas = Math.min(...sols) - 0.5, v2 = pts => pts.map(p => new THREE.Vector2(p[0], p[1]));
    const tous = a.plage.concat(...a.bassins);
    for (const t of THREE.ShapeUtils.triangulateShape(v2(a.plage), a.bassins.map(v2))) tri(t.map(i => tous[i]), y, [0.72, 0.72, 0.69]);      // plage percée des bassins
    bord(a.plage, bas, y, [0.6, 0.6, 0.58]);
    for (const bassin of a.bassins) {
      for (const t of THREE.ShapeUtils.triangulateShape(v2(bassin), [])) tri(t.map(i => bassin[i]), y - 0.25, [0.1, 0.42, 0.75]);          // eau
      bord(bassin, y - 0.25, y, [0.75, 0.85, 0.9]);
    }
  }
  if (!op.length) return;
  if (!bati) { bati = new THREE.Group(); m.add(bati); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(oc, 3));
  bati.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}
async function batirBlocs(m) {
  if (!donneesBati) { try { donneesBati = (await (await fetch('batiments.json')).json()).objets || []; } catch (_) { donneesBati = null; return; } }
  if (m !== maillage || !elBati.checked || bati) return;
  const g = grille, b = g.b, L = b.xmax - b.xmin, H = b.ymax - b.ymin;
  const sol = p => { const h = hauteurSol(p[0] - centre.x, centre.y - p[1]); return h === null ? null : h / m.scale.y; };   // mètres au-dessus du point bas
  const lots = {}, tp = [], tu = [];
  const lx = Math.sin(155 * Math.PI / 180), lz = -Math.cos(155 * Math.PI / 180);        // même lumière que l'ombrage du relief
  for (const o of donneesBati) {
    let c = o.c;
    if (c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1]) c = c.slice(0, -1);
    if (c.length < 3 || !c.some(p => p[0] > b.xmin && p[0] < b.xmax && p[1] > b.ymin && p[1] < b.ymax)) continue;
    const zs = c.map(sol);
    if (zs.some(v => v === null)) continue;
    const bas = Math.min(...zs) - 0.5, haut = zs.reduce((s, v) => s + v, 0) / zs.length + o.h;
    const P = c.map(p => [p[0] - centre.x, centre.y - p[1]]);
    let du = 0;
    for (let i = 0; i < P.length; i++) {                                                 // murs
      const A = P[i], B = P[(i + 1) % P.length], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const lot = lotDe(lots, 'bois');
      lot.mp.push(A[0], bas, A[1], B[0], bas, B[1], B[0], haut, B[1], A[0], bas, A[1], B[0], haut, B[1], A[0], haut, A[1]);
      const f = 0.62 + 0.3 * Math.abs(dz * lx - dx * lz) / l;                            // façade plus claire face à la lumière (sens du contour inconnu)
      for (const [u, y] of [[du, bas], [du + l, bas], [du + l, haut], [du, bas], [du + l, haut], [du, haut]]) { lot.mu.push(u / TRAVEE, y / ETAGE); lot.mc.push(f + 0.2, f + 0.2, f + 0.2); }
      du += l;
    }
    const tri = THREE.ShapeUtils.triangulateShape(P.map(q => new THREE.Vector2(q[0], q[1])), []);
    for (const t of tri) for (const i of t) { tp.push(P[i][0], haut, P[i][1]); tu.push((c[i][0] - b.xmin) / L, (c[i][1] - b.ymin) / H); }
  }
  poser(lots, tp, tu, m);
  batirAmenagements(m);
  batirPonts(m);
}
elBati.addEventListener('change', batir);

// Ombres portées selon la date et l'heure choisies dans le panneau « Ombres » (voir soleil.js)
let emprise3d = null, jetonOmbres = 0;
async function ombres3D() {
  if (!maillage || !emprise3d) return;
  const S = window.soleil, m = maillage, moi = ++jetonOmbres;
  if (!S || !S.actif) { ombre = null; return eclairer(); }
  try {
    const b = emprise3d;
    const rep = await fetch(`api/ombres?xmin=${b.xmin}&ymin=${b.ymin}&xmax=${b.xmax}&ymax=${b.ymax}&n=${N_GRILLE}&az=${S.azGrille}&el=${S.hauteur}`);
    const o = new Uint8Array(await rep.arrayBuffer());
    if (moi !== jetonOmbres || m !== maillage || o.length !== grille.z.length) return;
    ombre = o; eclairer();
  } catch (_) {}
}
// Éclairement de chaque nœud : ombrage du relief selon l'orientation de la pente (les versants tournés vers la lumière sont
// éclaircis, les autres assombris, le terrain plat ne change pas), multiplié par les ombres portées quand elles sont affichées.
// Sans les ombres, la lumière vient du sud-sud-est, comme sur l'orthophoto.
function eclairer() {
  if (!maillage || !grille) return;
  const { cols, rows, pas, z } = grille, col = maillage.geometry.getAttribute('color'), a = col.array, ex = maillage.scale.y;
  const S = window.soleil, soleil = !!(S && S.actif && ombre), relief = elRelief.checked && !(soleil && S.hauteur <= 0);
  const az = (soleil ? S.azGrille : 155) * Math.PI / 180, ht = (soleil ? Math.max(3, S.hauteur) : 50) * Math.PI / 180;
  const lx = Math.sin(az) * Math.cos(ht), ly = Math.sin(ht), lz = -Math.cos(az) * Math.cos(ht);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, s = soleil ? ombre[i] / 255 : 1;          // 1 = au soleil
    let f = 1;
    if (relief && z[i] === z[i]) {
      const o = z[c > 0 ? i - 1 : i], e = z[c < cols - 1 ? i + 1 : i], n = z[r > 0 ? i - cols : i], su = z[r < rows - 1 ? i + cols : i];
      const nx = -ex * (e - o) / (2 * pas), nz = -ex * (su - n) / (2 * pas);
      if (nx === nx && nz === nz) {
        const ndl = (nx * lx + ly + nz * lz) / Math.sqrt(nx * nx + 1 + nz * nz);
        f = Math.min(1.3, Math.max(0.5, 1 + 0.85 * (ndl - ly)));
        f = 1 + (f - 1) * (0.35 + 0.65 * s);                          // à l'ombre, la lumière directe ne modèle presque plus le relief
      }
    }
    a[i * 3] = (0.30 + 0.70 * s) * f; a[i * 3 + 1] = (0.33 + 0.67 * s) * f; a[i * 3 + 2] = (0.42 + 0.58 * s) * f;   // ombre légèrement bleutée
  }
  col.needsUpdate = true;
}
elRelief.addEventListener('change', eclairer);
document.addEventListener('soleil', ombres3D);

function vider() {
  if (maillage) { scene.remove(maillage); maillage.geometry.dispose(); maillage.material.map.dispose(); maillage.material.dispose(); maillage = null; }
  if (habillage) { habillage.material.map.dispose(); habillage.material.dispose(); habillage = null; }
  if (bati) { bati.children.forEach(o => { o.geometry.dispose(); o.material.dispose(); }); bati = null; }
  if (socle) { socle.geometry.dispose(); socle.material.dispose(); socle = null; }
  ombre = null; vueInitiale = null; grille = null; anim = null;
  effacerTraces(); vider3(metier);
}
function fermer() {
  demande++; cancelAnimationFrame(boucle); vider();
  el.classList.remove('ouverte'); document.body.classList.remove('en3d'); document.getElementById('btn3d').classList.remove('actif');
  document.getElementById('v3dPoint').style.display = 'none'; pointMarque = null; pointProfil = null;
}

// ---------- Calques : analyses du relief et plans des altitudes plaqués sur le terrain, calques métier drapés ----------
const metier = new THREE.Group();
let habillage = null, jetonHabillage = 0, minuterieHabillage = null, pointProfil = null;
function vider3(groupe) { for (const o of [...groupe.children]) { groupe.remove(o); o.geometry.dispose(); o.material.dispose(); } }
async function habiller() {
  if (!maillage) return;
  const moi = ++jetonHabillage, m = maillage;
  // calques métier : tous les segments d'un calque dans un seul objet
  vider3(metier);
  for (const c of window.calquesMetier.liste.concat(window.pistes ? window.pistes.calques() : [], window.sig ? window.sig.calques() : [])) {
    if (!c.visible) continue;
    const pos = [], pts = [];
    for (const o of c.objets) {
      if (o.t === 'p') { const v = vers3d(o.c[0]); if (v) pts.push(v.x, v.y, v.z); continue; }
      const suite = o.t === 's' && o.c.length > 2 ? o.c.concat([o.c[0]]) : o.c;
      let avant = vers3d(suite[0]);
      for (let i = 1; i < suite.length; i++) {
        const A = suite[i - 1], B = suite[i], n = Math.max(1, Math.min(40, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / (grille.pas * 2))));
        for (let k = 1; k <= n; k++) { const v = vers3d([A[0] + (B[0] - A[0]) * k / n, A[1] + (B[1] - A[1]) * k / n]); if (avant && v) pos.push(avant.x, avant.y, avant.z, v.x, v.y, v.z); avant = v; }
      }
    }
    if (pos.length) {
      const g = new LineSegmentsGeometry(); g.setPositions(pos);
      const mat = new LineMaterial({ color: new THREE.Color(c.couleur).getHex(), linewidth: c.epaisseur || 2.5 }); mat.resolution.set(el.clientWidth, el.clientHeight);
      metier.add(new LineSegments2(g, mat));
    }
    if (pts.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const o = new THREE.Points(g, new THREE.PointsMaterial({ color: c.couleur, size: 7, sizeAttenuation: false, depthTest: false })); o.renderOrder = 2; metier.add(o);
    }
  }
  // analyse du relief active et plans des altitudes : une image transparente plaquée sur le même maillage
  const cv = await window.analyses.composer(emprise3d);
  if (moi !== jetonHabillage || m !== maillage) return;
  if (habillage) { m.remove(habillage); habillage.material.map.dispose(); habillage.material.dispose(); habillage = null; }
  if (!cv) return;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  habillage = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 0.5 }));
  m.add(habillage);                               // enfant du terrain : suit l'exagération du relief
}
document.addEventListener('calques', () => { aRedessiner = true; if (maillage) { clearTimeout(minuterieHabillage); minuterieHabillage = setTimeout(habiller, 300); } });
document.addEventListener('soleil', () => { if (maillage && ['heures', 'energie', 'instant'].includes(window.analyses.etat.cle)) { clearTimeout(minuterieHabillage); minuterieHabillage = setTimeout(habiller, 600); } });
document.addEventListener('profil3d', e => { pointProfil = e.detail; aRedessiner = true; });

// ---------- Tracés des mesures (les mêmes que sur la carte), drapés sur le relief ----------
const traces = new THREE.Group(), etiquettes = [], v3 = new THREE.Vector3();
const elEtiquettes = document.getElementById('v3dEtiquettes');
let aRedessiner = false, pointMarque = null;
const versL93 = p => [p.x + centre.x, centre.y - p.z];
const vers3d = p => { const x = p[0] - centre.x, z = centre.y - p[1], h = hauteurSol(x, z); return h === null ? null : new THREE.Vector3(x, h + portee / 2500, z); };

function effacerTraces() {
  for (const o of [...traces.children]) { traces.remove(o); o.geometry.dispose(); o.material.dispose(); }
  etiquettes.length = 0; elEtiquettes.replaceChildren();
}
function ligne(pts, ferme, pointille, couleur, epaisseur) {
  const suite = ferme ? pts.concat([pts[0]]) : pts, pos = [];
  for (let i = 0; i < suite.length; i++) {
    if (i === 0) { const v = vers3d(suite[0]); if (v) pos.push(v.x, v.y, v.z); continue; }
    const A = suite[i - 1], B = suite[i], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const n = Math.max(1, Math.min(400, Math.ceil(L / grille.pas)));          // un point par maille : le trait épouse le terrain
    for (let k = 1; k <= n; k++) { const v = vers3d([A[0] + (B[0] - A[0]) * k / n, A[1] + (B[1] - A[1]) * k / n]); if (v) pos.push(v.x, v.y, v.z); }
  }
  if (pos.length < 6) return;
  const g = new LineGeometry(); g.setPositions(pos);
  const m = new LineMaterial({ color: couleur === undefined ? 0xff3d7f : couleur, linewidth: epaisseur || (pointille ? 2 : 3.5), dashed: !!pointille, dashSize: portee / 150, gapSize: portee / 150 });
  m.resolution.set(el.clientWidth, el.clientHeight);
  const l = new Line2(g, m); l.computeLineDistances();
  traces.add(l);
}
function sommets(pts, couleur, taille) {
  const pos = [];
  for (const p of pts) { const v = vers3d(p); if (v) pos.push(v.x, v.y, v.z); }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ color: couleur, size: taille, sizeAttenuation: false, depthTest: false }));
  o.renderOrder = 2; traces.add(o);
}
function tracer() {
  aRedessiner = false;
  effacerTraces();
  if (!maillage) return;
  const E = window.outils.etat();
  for (const m of E.mesures) {
    ligne(m.pts, m.type === 'surface');
    sommets(m.pts, 0xff3d7f, 8);
    // étiquette au milieu du tracé (distance) ou au centre du contour (surface)
    let c;
    if (m.type === 'surface') c = [m.pts.reduce((s, p) => s + p[0], 0) / m.pts.length, m.pts.reduce((s, p) => s + p[1], 0) / m.pts.length];
    else { const i = Math.floor((m.pts.length - 1) / 2); c = [(m.pts[i][0] + m.pts[i + 1][0]) / 2, (m.pts[i][1] + m.pts[i + 1][1]) / 2]; }
    const pos = vers3d(c);
    if (pos) { const div = document.createElement('div'); div.className = 'etiquette'; div.textContent = window.outils.libelle(m); elEtiquettes.appendChild(div); etiquettes.push({ pos, div }); }
  }
  for (const d of E.dessins) ligne(d.pts, d.forme === 'polygone', false, new THREE.Color(d.couleur).getHex(), Math.max(2, d.epaisseur));
  const m = E.encours;
  if (m && m.pts.length) {
    if (m.pts.length > 1) ligne(m.pts, false);
    if (m.survol) ligne(window.outils.fermee(m) && m.pts.length > 1 ? [m.pts[m.pts.length - 1], m.survol, m.pts[0]] : [m.pts[m.pts.length - 1], m.survol], false, true);
    sommets(m.pts, 0xff3d7f, 8);
  }
  for (const n of E.notes) {
    const pos = vers3d(n.p);
    if (pos) { const div = document.createElement('div'); div.className = 'etiquette note'; div.textContent = n.texte; elEtiquettes.appendChild(div); etiquettes.push({ pos, div }); }
  }
  sommets(E.notes.map(n => n.p), 0xf59f00, 10);
  for (const n of (window.pistes ? window.pistes.noms() : [])) {
    const pos = vers3d(n.p);
    if (pos) { const div = document.createElement('div'); div.className = 'etiquette piste' + (n.penche ? ' penche' : ''); div.style.setProperty('--c', n.couleur); div.textContent = n.nom; elEtiquettes.appendChild(div); etiquettes.push({ pos, div }); }
  }
  const obs = window.analyses.etat.observateur;
  if (obs && window.analyses.etat.cle === 'visi') sommets([obs], 0x12b886, 13);
  if (pointMarque) sommets([pointMarque], 0x0b6bcb, 11);
  if (pointProfil) sommets([pointProfil], 0xff3d7f, 14);
}
document.addEventListener('mesures', () => { aRedessiner = true; });
document.addEventListener('point3d', e => { pointMarque = e.detail; aRedessiner = true; });
document.addEventListener('voir3d', e => {
  if (!maillage) return;
  const pts = e.detail.pts, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const c = vers3d([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
  if (c) allerA({ cible: c, dist: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.6 }, 500);
});

// ---------- Pointeur : coordonnées survolées, double-clic pour recentrer ----------
const rayon = new THREE.Raycaster(), souris = new THREE.Vector2();
let dernier = 0;
function viser(e) {
  if (!maillage) return null;
  const r = rendu.domElement.getBoundingClientRect();
  souris.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  rayon.setFromCamera(souris, camera);
  // on avance le long du rayon, maille par maille, jusqu'à passer sous le terrain (plus rapide qu'un test sur tous les triangles)
  const o = rayon.ray.origin, d = rayon.ray.direction, g = grille;
  const x0 = g.b.xmin - centre.x, x1 = x0 + (g.cols - 1) * g.pas, z0 = centre.y - g.b.ymax, z1 = z0 + (g.rows - 1) * g.pas;
  let t0 = 0, t1 = camera.far;
  for (const [p, v, a, b] of [[o.x, d.x, x0, x1], [o.z, d.z, z0, z1]]) {
    if (Math.abs(v) < 1e-9) { if (p < a || p > b) return null; continue; }
    const ta = (a - p) / v, tb = (b - p) / v;
    t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (t0 >= t1) return null;
  const pasT = Math.min(t1 - t0, g.pas * 0.7 / Math.max(1e-6, Math.hypot(d.x, d.z)));
  const ecart = t => { const h = hauteurSol(o.x + d.x * t, o.z + d.z * t); return h === null ? null : o.y + d.y * t - h; };
  let avant = null, tAvant = t0;
  for (let t = t0 + 1e-3; ; t += pasT) {
    if (t > t1) t = t1 - 1e-3;
    const v = ecart(t);
    if (v !== null && v <= 0) {
      let a = avant === null ? t : tAvant, b = t;                   // affinage entre le dernier point au-dessus et le premier dessous
      if (avant !== null) for (let k = 0; k < 12; k++) { const m = (a + b) / 2, vm = ecart(m); if (vm === null || vm > 0) a = m; else b = m; }
      const tt = (a + b) / 2, x = o.x + d.x * tt, z = o.z + d.z * tt, h = hauteurSol(x, z);
      return h === null ? null : { point: new THREE.Vector3(x, h, z) };
    }
    avant = v; tAvant = t;
    if (t >= t1 - 1e-3) return null;
  }
}
function survol(e) {
  if (!maillage || e.buttons || performance.now() - dernier < 60) return;
  dernier = performance.now();
  const t = viser(e);
  if (t) window.outils.survol(versL93(t.point));
  elInfo.textContent = t
    ? `X ${nf(t.point.x + centre.x, 1)} · Y ${nf(centre.y - t.point.z, 1)} · Altitude ${nf(t.point.y / maillage.scale.y + zBase, 1)} m`
    : 'Survolez le terrain';
}
function recentrerSur(e) {
  const t = viser(e);
  if (t) allerA({ cible: t.point.clone(), dist: etat().dist * 0.55 });
}

// ---------- Commandes : boutons et clavier ----------
const ACTIONS = {
  gauche: () => allerA({ az: etat().az - Math.PI / 6 }),
  droite: () => allerA({ az: etat().az + Math.PI / 6 }),
  plusIncl: () => allerA({ incl: etat().incl + Math.PI / 15 }),
  moinsIncl: () => allerA({ incl: etat().incl - Math.PI / 15 }),
  zoomPlus: () => allerA({ dist: etat().dist * 0.6 }),
  zoomMoins: () => allerA({ dist: etat().dist / 0.6 }),
  nord: () => allerA({ az: 0 }),
  dessus: () => allerA({ az: 0, incl: 0.01 }),
  initiale: () => { if (vueInitiale) allerA(vueInitiale, 500); }
};
function deplacer(avant, cote) {            // en fractions de la distance de vue, dans le sens du regard
  const e = etat(), d = e.dist * 0.25;
  const fx = -Math.sin(e.az), fz = -Math.cos(e.az);            // vers l'avant, à l'horizontale
  allerA({ cible: e.cible.clone().add(new THREE.Vector3((fx * avant - fz * cote) * d, 0, (fz * avant + fx * cote) * d)) }, 220);
}
const TOUCHES = {
  ArrowUp: () => deplacer(1, 0), ArrowDown: () => deplacer(-1, 0), ArrowLeft: () => deplacer(0, -1), ArrowRight: () => deplacer(0, 1),
  q: ACTIONS.gauche, a: ACTIONS.gauche, e: ACTIONS.droite, d: ACTIONS.droite,
  PageUp: ACTIONS.moinsIncl, PageDown: ACTIONS.plusIncl, '+': ACTIONS.zoomPlus, '=': ACTIONS.zoomPlus, '-': ACTIONS.zoomMoins,
  n: ACTIONS.nord, t: ACTIONS.dessus, r: ACTIONS.initiale, Home: ACTIONS.initiale
};
document.addEventListener('keydown', e => {
  if (!el.classList.contains('ouverte') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.altKey || e.metaKey) return;
  if (window.outils.touche(e.key)) return e.preventDefault();          // Entrée, Échap, Retour arrière pendant un tracé
  if (e.key === 'Escape') return fermer();
  const f = TOUCHES[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (f && maillage) { e.preventDefault(); f(); }
});
document.querySelectorAll('#vue3d [data-v3d]').forEach(b => b.addEventListener('click', () => { if (maillage) ACTIONS[b.dataset.v3d](); }));

elExag.addEventListener('input', () => {
  elExagVal.textContent = nf(parseFloat(elExag.value), 1);
  if (maillage) { maillage.scale.y = parseFloat(elExag.value); eclairer(); aRedessiner = true; clearTimeout(minuterieHabillage); minuterieHabillage = setTimeout(habiller, 300); }
});
document.getElementById('btn3d').addEventListener('click', () => el.classList.contains('ouverte') ? fermer() : ouvrir());
document.getElementById('v3dFermer').addEventListener('click', fermer);
