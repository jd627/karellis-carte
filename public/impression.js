'use strict';
// Impression à l'échelle (ou PDF par « Enregistrer au format PDF » du navigateur) :
// la carte est redimensionnée aux dimensions de la feuille, le zoom réglé pour l'échelle demandée, un cartouche ajouté.
(() => {
  const FORMATS = { A4: [210, 297], A3: [297, 420] };
  const ECHELLES = [250, 500, 1000, 2000, 2500, 5000, 10000, 25000];
  const MARGE = 8, CARTOUCHE = 24;                       // mm
  const PX_MM = 96 / 25.4;                               // pixels CSS par millimètre
  let avant = null, elBarre = null, elCartouche = null, elPage = null, R = null;

  const css = document.createElement('style');
  css.textContent = `
    body.impression { background: #7d8791; overflow: auto; height: auto; min-height: 100%; }
    body.impression #outils, body.impression #panneau, body.impression #profil, body.impression #soleil, body.impression #barre,
    body.impression #vue3d, body.impression .leaflet-control-container { display: none !important; }
    body.impression #carte { inset: auto; border: 0.3mm solid #000; }
    #impFeuille { position: absolute; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.45); }
    #impBarre { position: fixed; top: 0; left: 0; right: 0; z-index: 5000; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; padding: 8px 12px;
      background: #fff; border-bottom: 1px solid var(--bord); box-shadow: 0 2px 8px rgba(0,0,0,.25); }
    #impBarre label { display: flex; align-items: center; gap: 5px; color: var(--doux); }
    #impBarre input[type=text] { width: 260px; }
    #impBarre input, #impBarre select, #impBarre button { font: inherit; padding: 5px 8px; border: 1px solid var(--bord); border-radius: 5px; background: #fff; }
    #impBarre button { cursor: pointer; }
    #impBarre button.principal { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
    #impBarre .info { color: var(--doux); font-size: 12px; }
    #impCartouche { position: absolute; display: flex; gap: 5mm; align-items: stretch; border: 0.3mm solid #000; border-top: 0; background: #fff; color: #000;
      font-size: 8.5pt; line-height: 1.3; padding: 2mm 3mm; overflow: hidden; }
    #impCartouche h1 { font-size: 13pt; margin: 0 0 1mm; }
    #impCartouche .bloc { display: flex; flex-direction: column; justify-content: center; }
    #impCartouche .titre { flex: 1; min-width: 0; }
    #impCartouche .petit { font-size: 7pt; color: #333; }
    #impCartouche .nord { width: 16mm; align-items: center; }
    #impCartouche .nord svg { width: 12mm; height: 12mm; }
    #impCartouche .regle { height: 2mm; border: 0.25mm solid #000; background: linear-gradient(90deg, #000 0 25%, #fff 25% 50%, #000 50% 75%, #fff 75%); }
    #impCartouche .legende { max-width: 75mm; font-size: 7pt; overflow: hidden; }
    #impCartouche .legende table { border-collapse: collapse; } #impCartouche .legende td { padding: 0 1.5mm 0 0; white-space: nowrap; }
    #impCartouche .legende i { display: inline-block; width: 4mm; height: 2.4mm; border: 0.1mm solid #555; vertical-align: middle; }
    #impCartouche .legende .degrade { height: 3mm; width: 60mm; border: 0.1mm solid #555; }
    #impCartouche .legende .bornes { display: flex; justify-content: space-between; width: 60mm; }
    #impCartouche .legende .info { display: none; }
    @media print {
      body.impression { background: #fff; overflow: visible; }
      body.impression #impBarre { display: none; }
      #impFeuille { box-shadow: none; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }`;
  document.head.appendChild(css);
  const cssPage = document.createElement('style'); document.head.appendChild(cssPage);

  const echelleCourante = () => crs.scale ? Math.round(1 / crs.scale(carte.getZoom()) * PX_MM * 1000) : 1000;
  const rond = v => { const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; };

  function ouvrir() {
    if (avant) return;
    if (document.body.classList.contains('en3d')) return alert('L\'impression à l\'échelle se fait depuis la carte 2D : fermez d\'abord la vue 3D.');
    avant = { centre: carte.getCenter(), zoom: carte.getZoom(), snap: carte.options.zoomSnap, min: carte.options.minZoom, limites: carte.options.maxBounds };
    const courante = echelleCourante();
    document.body.classList.add('impression');

    elBarre = document.createElement('div'); elBarre.id = 'impBarre';
    elBarre.innerHTML = `
      <label>Titre <input type="text" id="impTitre" value="Les Karellis"></label>
      <label>Format <select id="impFormat"><option>A4</option><option>A3</option></select></label>
      <label>Orientation <select id="impSens"><option value="paysage">Paysage</option><option value="portrait">Portrait</option></select></label>
      <label>Échelle <select id="impEchelle"><option value="${courante}">Vue actuelle (1:${nf(courante, 0)})</option>${ECHELLES.map(e => `<option value="${e}">1:${nf(e, 0)}</option>`).join('')}</select></label>
      <button class="principal" id="impLancer">Imprimer / PDF</button>
      <button id="impQuitter">Fermer</button>
      <span class="info">Déplacez la carte pour cadrer. Dans la fenêtre d'impression : marges « Aucune », échelle 100 %.</span>`;
    elPage = document.createElement('div'); elPage.id = 'impFeuille';
    elCartouche = document.createElement('div'); elCartouche.id = 'impCartouche';
    document.body.append(elPage, elCartouche, elBarre);
    document.body.insertBefore(elPage, document.body.firstChild);

    elBarre.querySelectorAll('select').forEach(s => s.onchange = () => disposer(true));
    document.getElementById('impTitre').oninput = cartouche;
    document.getElementById('impLancer').onclick = () => window.print();
    document.getElementById('impQuitter').onclick = fermer;
    carte.options.zoomSnap = 0; carte.setMaxBounds(null); carte.setMinZoom(0);
    carte.scrollWheelZoom.disable(); carte.touchZoom.disable(); carte.boxZoom.disable(); carte.keyboard.disable();
    carte.on('rotate moveend', cartouche);
    document.addEventListener('calques', cartouche);
    disposer(true);
  }

  // Met la feuille, la carte et le cartouche aux dimensions voulues, puis règle le zoom sur l'échelle
  function disposer(recentrer) {
    const f = FORMATS[document.getElementById('impFormat').value], paysage = document.getElementById('impSens').value === 'paysage';
    const lf = paysage ? f[1] : f[0], hf = paysage ? f[0] : f[1], haut = elBarre.offsetHeight + 16;
    const centre = recentrer ? carte.getCenter() : null;
    R = { echelle: +document.getElementById('impEchelle').value, lf, hf };
    cssPage.textContent = `@page { size: ${lf}mm ${hf}mm; margin: 0; } @media print { #impFeuille { left: 0 !important; top: 0 !important; } }`;
    const gauche = `max(16px, calc(50vw - ${lf / 2}mm))`;
    Object.assign(elPage.style, { left: gauche, top: haut + 'px', width: lf + 'mm', height: hf + 'mm' });
    const c = document.getElementById('carte');
    elPage.append(c, elCartouche);
    Object.assign(c.style, { position: 'absolute', left: MARGE + 'mm', top: MARGE + 'mm', width: (lf - 2 * MARGE) + 'mm', height: (hf - 2 * MARGE - CARTOUCHE) + 'mm' });
    Object.assign(elCartouche.style, { left: MARGE + 'mm', top: (hf - MARGE - CARTOUCHE) + 'mm', width: (lf - 2 * MARGE) + 'mm', height: CARTOUCHE + 'mm' });
    carte.invalidateSize({ animate: false });
    const res = R.echelle / 1000 / PX_MM;                 // mètres terrain par pixel CSS
    carte.setView(centre || carte.getCenter(), crs.zoom(1 / res), { animate: false });
    cartouche();
  }

  function cartouche() {
    if (!elCartouche || !R) return;
    const titre = document.getElementById('impTitre').value.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const m = rond(R.echelle * 0.05), mm = m * 1000 / R.echelle;      // barre d'échelle d'environ 5 cm
    const A = window.analyses && window.analyses.etat, cap = carte.getBearing();
    const c = versL93(carte.getCenter()), auj = new Date().toLocaleDateString('fr-FR');
    elCartouche.innerHTML = `
      <div class="bloc titre"><h1>${titre || '&nbsp;'}</h1>
        <div>${A && A.titre ? A.titre + ' · ' : ''}Centre : X ${nf(c[0], 0)} · Y ${nf(c[1], 0)} (Lambert 93)</div>
        <div class="petit">Orthophoto 10 cm (2016, village 2025) · MNT 1 m 2024, altitudes NGF-IGN69 · édité le ${auj}</div></div>
      ${A && A.legende ? `<div class="bloc legende">${A.legende}</div>` : ''}
      ${window.sig && window.sig.legende() ? `<div class="bloc legende">${window.sig.legende()}</div>` : ''}
      <div class="bloc"><b>Échelle 1:${nf(R.echelle, 0)}</b>
        <div class="regle" style="width:${mm}mm"></div>
        <div style="display:flex;justify-content:space-between;width:${mm}mm"><span>0</span><span>${m >= 1000 ? nf(m / 1000, 1) + ' km' : nf(m, 0) + ' m'}</span></div>
        <div class="petit">1 cm = ${nf(R.echelle / 100, R.echelle < 1000 ? 1 : 0)} m</div></div>
      <div class="bloc nord"><svg viewBox="-12 -12 24 24" style="transform:rotate(${cap}deg)"><path d="M0-11 5 9 0 5-5 9Z" fill="#000"/><path d="M0-11 0 5-5 9Z" fill="#fff" stroke="#000" stroke-width=".6"/></svg><b>N</b></div>`;
  }

  function fermer() {
    if (!avant) return;
    carte.off('rotate moveend', cartouche);
    document.removeEventListener('calques', cartouche);
    const c = document.getElementById('carte');
    document.body.insertBefore(c, document.body.firstChild);
    c.removeAttribute('style');
    elBarre.remove(); elCartouche.remove(); elPage.remove(); elBarre = elCartouche = elPage = null; R = null;
    cssPage.textContent = '';
    document.body.classList.remove('impression');
    carte.options.zoomSnap = avant.snap; carte.setMinZoom(avant.min);
    carte.scrollWheelZoom.enable(); carte.touchZoom.enable(); carte.boxZoom.enable(); carte.keyboard.enable();
    carte.invalidateSize({ animate: false });
    carte.setView(avant.centre, avant.zoom, { animate: false });
    if (avant.limites) carte.setMaxBounds(avant.limites);
    avant = null;
  }

  document.getElementById('btnImprimer').onclick = ouvrir;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && avant) fermer(); });
})();
