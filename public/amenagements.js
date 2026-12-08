'use strict';
// Aménagements récents absents de l'orthophoto : dessinés par-dessus la carte et dans la vue 3D.
// La piscine Aquarellis apparaît en chantier sur la photo de 2025 ; ses bassins sont placés d'après l'emprise du chantier
// (positions approchées, en Lambert 93 : à ajuster ici si besoin).
(() => {
  // rectangle le long d'un axe : centre c, direction u (unitaire), de a0 à a1 le long de l'axe, demi-largeur l
  const rect = (c, u, a0, a1, l) => [[a0, -l], [a1, -l], [a1, l], [a0, l]].map(([a, p]) => [c[0] + a * u[0] + p * u[1], c[1] + a * u[1] - p * u[0]]);
  const c = [967016.05, 6464570.76], u = [0.481, -0.877];            // centre du grand bassin, axe vers le petit bassin (sud-sud-est)
  window.amenagements = [{
    nom: 'Piscine Aquarellis',
    plage: rect(c, u, -12, 25.5, 9.3),                               // dalle autour des bassins
    bassins: [rect(c, u, -8.3, 8.3, 4.8), rect(c, u, 15.8, 21.8, 4)]
  }];
  const versCarte = pts => pts.map(p => crs.unproject(L.point(p[0], p[1])));
  for (const a of window.amenagements) {
    L.polygon(versCarte(a.plage), { color: '#8d9299', weight: 1, fillColor: '#d9d9d4', fillOpacity: 1, interactive: false }).addTo(carte).bindTooltip(a.nom);
    for (const b of a.bassins) L.polygon(versCarte(b), { color: '#ffffff', weight: 2, fillColor: '#2f9fe0', fillOpacity: 1, interactive: false }).addTo(carte);
  }
})();
