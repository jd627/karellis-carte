// Télécharge depuis OpenStreetMap (API Overpass) les pistes et remontées mécaniques, puis les routes et chemins du secteur,
// et écrit pistes.json et chemins.json dans le dossier des données. À relancer pour une mise à jour : node outils/pistes-osm.js
// Données © les contributeurs d'OpenStreetMap, licence ODbL.
const fs = require('fs'), path = require('path');
const ZONE = '45.175,6.35,45.26,6.46';                    // sud, ouest, nord, est
async function overpass(filtres) {
  const requete = `[out:json][timeout:90];(${filtres.map(f => `way${f}(${ZONE});`).join('')});out tags geom;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'carte-locale/1.0' }, body: 'data=' + encodeURIComponent(requete) });
  if (!r.ok) throw new Error('Overpass ' + r.status);
  return (await r.json()).elements.filter(e => e.type === 'way' && e.geometry);
}
function ecrire(nom, objets) {
  const base = [path.join(__dirname, '..', 'donnees'), path.join(__dirname, '..', '..', 'donnees')].find(d => fs.existsSync(d)) || path.join(__dirname, '..', 'donnees');
  const sortie = path.join(base, nom);
  fs.writeFileSync(sortie, JSON.stringify({ date: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap (ODbL)', objets }));
  console.log(objets.length + ' objets écrits dans ' + sortie);
}
const coords = e => e.geometry.map(p => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
(async () => {
  const pistes = (await overpass(['["piste:type"]', '["aerialway"]'])).filter(e => e.tags.aerialway !== 'station');
  ecrire('pistes.json', pistes.map(e => ({ genre: e.tags.aerialway ? 'remontee' : e.tags['piste:type'], sorte: e.tags.aerialway || e.tags['piste:difficulty'] || '',
    nom: e.tags.name || '', surface: e.tags.area === 'yes', c: coords(e) })));
  const voies = (await overpass(['["highway"]'])).filter(e => !['proposed', 'construction', 'platform', 'rest_area', 'elevator'].includes(e.tags.highway) && e.tags.area !== 'yes');
  ecrire('chemins.json', voies.map(e => ({ genre: 'voie', sorte: e.tags.highway, nom: e.tags.name || '', surface: false, c: coords(e) })));
})().catch(e => { console.error(e.message); process.exit(1); });
