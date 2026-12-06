'use strict';
// Fenêtre « Mise à jour » : version installée, recherche d'une version plus récente sur GitHub, installation.
(() => {
  const css = document.createElement('style');
  css.textContent = `
    #btnMaj { border: 1px solid var(--bord); background: #fff; border-radius: 5px; font: inherit; font-size: 12px; padding: 1px 8px; cursor: pointer; color: var(--texte); }
    #btnMaj.dispo { border-color: var(--accent); color: var(--accent); font-weight: 600; }
    #majFond { position: fixed; inset: 0; z-index: 6000; background: rgba(20,28,38,.45); display: flex; align-items: center; justify-content: center; }
    #majBoite { width: min(460px, calc(100vw - 32px)); background: #fff; border-radius: 10px; box-shadow: 0 10px 40px rgba(0,0,0,.35); padding: 18px 20px; }
    #majBoite h2 { margin: 0 0 10px; font-size: 17px; }
    #majBoite table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; }
    #majBoite td { padding: 3px 0; vertical-align: top; } #majBoite td:first-child { color: var(--doux); width: 130px; }
    #majBoite .etat { min-height: 38px; margin: 8px 0; }
    #majBoite .etat.erreur { color: #c92a2a; } #majBoite .etat.ok { color: #2b8a3e; }
    #majBoite .actions { display: flex; gap: 8px; justify-content: flex-end; }
    #majBoite button { font: inherit; padding: 6px 14px; border: 1px solid var(--bord); border-radius: 6px; background: #fff; cursor: pointer; }
    #majBoite button.principal { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
    #majBoite button:disabled { opacity: .5; cursor: default; }
    #majBoite .petit { color: var(--doux); font-size: 12px; }`;
  document.head.appendChild(css);
  const btn = document.getElementById('btnMaj');
  const jour = d => d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' à ' + new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'date inconnue';
  const court = v => v && v.sha ? v.sha.slice(0, 7) : '?';
  const propre = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  async function ouvrir() {
    const fond = document.createElement('div'); fond.id = 'majFond';
    fond.innerHTML = `<div id="majBoite"><h2>Mise à jour de l'application</h2>
      <table><tr><td>Version installée</td><td class="loc">…</td></tr><tr><td>Dernière version</td><td class="dist">–</td></tr></table>
      <div class="etat"></div>
      <div class="petit">La mise à jour remplace le programme uniquement : la photo, le relief, vos mesures, notes, dessins et calques sont conservés. Connexion internet nécessaire.</div>
      <div class="actions" style="margin-top:12px"><button class="fermer">Fermer</button><button class="verifier">Rechercher une mise à jour</button><button class="principal installer" hidden>Installer</button></div></div>`;
    document.body.appendChild(fond);
    const q = s => fond.querySelector(s), etat = q('.etat');
    const dire = (texte, classe) => { etat.textContent = texte; etat.className = 'etat ' + (classe || ''); };
    const fermer = () => fond.remove();
    q('.fermer').onclick = fermer;
    fond.onclick = e => { if (e.target === fond && !q('.fermer').disabled) fermer(); };
    let dev = false;
    const montrer = v => { q('.loc').innerHTML = v.sha ? `${propre(v.date ? jour(v.date) : 'date inconnue')} <span class="petit">(${court(v)})</span>` + (v.message ? `<div class="petit">${propre(v.message)}</div>` : '') : 'inconnue'; };
    try { const v = await (await fetch('api/version')).json(); dev = v.developpement; montrer(v); } catch (_) { q('.loc').textContent = 'serveur injoignable'; }

    async function verifier() {
      q('.verifier').disabled = true; dire('Recherche sur GitHub…');
      try {
        const rep = await fetch('api/maj/verifier'), r = await rep.json();
        if (!rep.ok) throw new Error(r.erreur || 'erreur ' + rep.status);
        q('.dist').innerHTML = `${propre(jour(r.distante.date))} <span class="petit">(${court(r.distante)})</span><div class="petit">${propre(r.distante.message)}</div>`;
        btn.classList.toggle('dispo', !r.aJour && !dev);
        if (r.aJour) dire('L\'application est à jour.', 'ok');
        else if (dev) dire('Une version différente existe sur GitHub. Cette copie est une copie de développement : elle se met à jour avec « git pull ».');
        else { dire('Une nouvelle version est disponible.'); q('.installer').hidden = false; }
      } catch (e) { dire('Recherche impossible : ' + e.message + '.', 'erreur'); }
      q('.verifier').disabled = false;
    }
    q('.verifier').onclick = verifier;
    q('.installer').onclick = async () => {
      fond.querySelectorAll('button').forEach(b => { b.disabled = true; });
      dire('Téléchargement et installation…');
      try {
        const rep = await fetch('api/maj/installer', { method: 'POST', headers: { 'X-Karellis': '1' } }), r = await rep.json();
        if (!rep.ok) throw new Error(r.erreur || 'erreur ' + rep.status);
        dire('Mise à jour installée. Redémarrage de l\'application…', 'ok');
        // le serveur redémarre : on attend qu'il réponde avec la nouvelle version, puis on recharge la page
        for (let i = 0; i < 60; i++) {
          await new Promise(ok => setTimeout(ok, 1000));
          try { const v = await (await fetch('api/version', { cache: 'no-store' })).json(); if (v.sha === r.installee.sha) return location.reload(); } catch (_) {}
        }
        dire('Mise à jour installée, mais l\'application ne répond pas : relancez-la depuis son raccourci.', 'erreur');
      } catch (e) { dire('Mise à jour impossible : ' + e.message + '.', 'erreur'); fond.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    };
    verifier();
  }
  btn.onclick = ouvrir;
})();
