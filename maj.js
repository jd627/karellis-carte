// Mise à jour de l'application depuis son dépôt GitHub public (le code seulement : les données ne sont jamais touchées).
// La version installée est décrite par version.json (écrit par l'installateur, puis par chaque mise à jour).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DEPOT = 'jd627/karellis-carte', BRANCHE = 'main';
const RACINE = __dirname, FICHIER = path.join(RACINE, 'version.json');
const AGENT = { 'User-Agent': 'carte-karellis' };

function versionLocale() {
  let v = {};
  try { v = JSON.parse(fs.readFileSync(FICHIER, 'utf8')); } catch (_) {}
  // copie de développement (dépôt git) : on se met à jour par « git pull », pas par ce mécanisme
  const dev = fs.existsSync(path.join(RACINE, '.git'));
  if (dev && !v.sha) { try { const t = fs.readFileSync(path.join(RACINE, '.git', 'HEAD'), 'utf8').trim(); v.sha = t.startsWith('ref: ') ? fs.readFileSync(path.join(RACINE, '.git', t.slice(5)), 'utf8').trim() : t; } catch (_) {} }
  return { sha: v.sha || null, date: v.date || null, message: v.message || null, developpement: dev, depot: DEPOT };
}

async function distante() {
  const r = await fetch(`https://api.github.com/repos/${DEPOT}/commits/${BRANCHE}`, { headers: Object.assign({ Accept: 'application/vnd.github+json' }, AGENT) });
  if (!r.ok) throw new Error(r.status === 404 ? 'dépôt GitHub introuvable ou privé' : 'GitHub a répondu ' + r.status);
  const c = await r.json();
  return { sha: c.sha, date: c.commit.committer.date, message: c.commit.message.split('\n')[0] };
}

async function verifier() {
  const locale = versionLocale(), d = await distante();
  return { locale, distante: d, aJour: locale.sha === d.sha };
}

// Lecture d'une archive zip (répertoire central), sans dépendance
function lireZip(buf) {
  let fin = buf.length - 22;
  while (fin >= 0 && buf.readUInt32LE(fin) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('archive illisible');
  const n = buf.readUInt16LE(fin + 10), entrees = [];
  let p = buf.readUInt32LE(fin + 16);
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('archive illisible');
    const methode = buf.readUInt16LE(p + 10), taille = buf.readUInt32LE(p + 20), lNom = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lCom = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const nom = buf.toString('utf8', p + 46, p + 46 + lNom);
    p += 46 + lNom + lExtra + lCom;
    if (nom.endsWith('/')) continue;
    const debut = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), brut = buf.subarray(debut, debut + taille);
    if (methode !== 0 && methode !== 8) throw new Error('compression non gérée');
    entrees.push({ nom, contenu: methode === 8 ? zlib.inflateRawSync(brut) : Buffer.from(brut) });
  }
  return entrees;
}

async function installer() {
  const locale = versionLocale();
  if (locale.developpement) throw new Error('copie de développement : utiliser « git pull »');
  const d = await distante();
  const r = await fetch(`https://codeload.github.com/${DEPOT}/zip/${d.sha}`, { headers: AGENT });
  if (!r.ok) throw new Error('téléchargement impossible (' + r.status + ')');
  // dans l'archive, tout est sous un dossier « depot-sha/ »
  const fichiers = lireZip(Buffer.from(await r.arrayBuffer())).map(e => ({ rel: e.nom.split('/').slice(1).join('/'), contenu: e.contenu }))
    .filter(e => e.rel && !e.rel.split('/').includes('..') && !path.isAbsolute(e.rel));
  if (!fichiers.some(e => e.rel === 'serveur.js') || !fichiers.some(e => e.rel === 'public/index.html')) throw new Error('archive incomplète');
  for (const e of fichiers) {
    const f = path.join(RACINE, e.rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + '.maj', e.contenu); fs.renameSync(f + '.maj', f);
  }
  // fichiers de la version précédente qui n'existent plus
  let avant = []; try { avant = JSON.parse(fs.readFileSync(FICHIER, 'utf8')).fichiers || []; } catch (_) {}
  const neufs = new Set(fichiers.map(e => e.rel));
  for (const rel of avant) if (!neufs.has(rel) && !rel.split('/').includes('..')) { try { fs.unlinkSync(path.join(RACINE, rel)); } catch (_) {} }
  fs.writeFileSync(FICHIER, JSON.stringify(Object.assign({}, d, { fichiers: [...neufs] })));
  return { installee: d, fichiers: fichiers.length };
}

module.exports = { versionLocale, verifier, installer };
