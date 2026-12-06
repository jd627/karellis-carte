// Assemble les dalles ASC du MNT 1 m (Lambert 93 / IGN69) en une grille binaire unique.
// Usage : node outils/construire-mnt.js [dossier des .asc]
const fs = require('fs');
const path = require('path');

const src = process.argv[2] ||
  "/mnt/c/Users/jd/Documents/Karellis/Cartographie et plans/Ortho/ORTHO24/01_MNT-1m/1-ASC";
const dest = path.join(__dirname, '..', 'donnees');
fs.mkdirSync(dest, { recursive: true });

function lireEntete(texte) {
  const e = {};
  let pos = 0;
  for (let i = 0; i < 6; i++) {
    const fin = texte.indexOf('\n', pos);
    const [cle, val] = texte.slice(pos, fin).trim().split(/\s+/);
    e[cle.toLowerCase()] = parseFloat(val);
    pos = fin + 1;
  }
  e.debut = pos;
  if (e.xllcorner !== undefined) { e.xllcenter = e.xllcorner + e.cellsize / 2; e.yllcenter = e.yllcorner + e.cellsize / 2; }
  return e;
}

const fichiers = fs.readdirSync(src).filter(f => f.toLowerCase().endsWith('.asc'));
const dalles = fichiers.map(f => {
  const texte = fs.readFileSync(path.join(src, f), 'latin1');
  return { f, texte, e: lireEntete(texte) };
});

let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
for (const { e } of dalles) {
  if (e.cellsize !== 1) throw new Error('Pas de grille inattendu : ' + e.cellsize);
  xmin = Math.min(xmin, e.xllcenter); xmax = Math.max(xmax, e.xllcenter + e.ncols - 1);
  ymin = Math.min(ymin, e.yllcenter); ymax = Math.max(ymax, e.yllcenter + e.nrows - 1);
}
const ncols = Math.round(xmax - xmin) + 1, nrows = Math.round(ymax - ymin) + 1;
const grille = new Float32Array(ncols * nrows).fill(NaN);

let zmin = Infinity, zmax = -Infinity, nb = 0;
for (const { texte, e } of dalles) {
  const valeurs = texte.slice(e.debut).trim().split(/\s+/);
  if (valeurs.length !== e.ncols * e.nrows) throw new Error('Dalle incomplète');
  const c0 = Math.round(e.xllcenter - xmin);
  const yHaut = e.yllcenter + e.nrows - 1;       // centre de la première ligne du fichier
  const r0 = Math.round(ymax - yHaut);
  for (let r = 0; r < e.nrows; r++) {
    for (let c = 0; c < e.ncols; c++) {
      const v = parseFloat(valeurs[r * e.ncols + c]);
      if (v === e.nodata_value || !isFinite(v)) continue;
      grille[(r0 + r) * ncols + c0 + c] = v;
      if (v < zmin) zmin = v; if (v > zmax) zmax = v; nb++;
    }
  }
}

fs.writeFileSync(path.join(dest, 'mnt.bin'), Buffer.from(grille.buffer));
const meta = { ncols, nrows, pas: 1, xOuest: xmin, yNord: ymax, zmin, zmax, cellules: nb };
fs.writeFileSync(path.join(dest, 'mnt.json'), JSON.stringify(meta, null, 2));
console.log(dalles.length + ' dalles assemblées', meta);
