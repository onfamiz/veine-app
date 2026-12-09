// Onglet Communauté : les derniers entraînements, sans défilement infini.
import * as sync from './sync.js';
import { esc, jour } from './outils.js';

export function ecranCommu(vue, proprietaire, version) {
  const c = sync.infos();
  if (!c) {
    vue.innerHTML = `<h1>Communauté</h1><p class="doux">Connecte-toi pour sauvegarder tes séances et voir les autres.</p>
      <form class="carte" data-connexion>
        <label class="ligne"><span class="doux">Pseudo</span><input name="pseudo" required autocomplete="username"></label>
        <label class="ligne"><span class="doux">Clé</span><input name="jeton" type="password" required autocomplete="current-password"></label>
        <label class="ligne"><span class="doux">Compte GitHub</span><input name="proprietaire" required autocapitalize="none" value="${esc(proprietaire)}"></label>
        <button class="gros">Se connecter</button>
      </form>
      <p class="doux version">Veine v${esc(version)} · <button class="discret" data-act="maj">Forcer la mise à jour</button></p>`;
    return;
  }
  const membres = new Set(c.membres || []);
  const nom = n => membres.has(n) ? `<span class="membre">${esc(n)}</span>` : esc(n); // un membre de l'appli s'affiche en violet
  vue.innerHTML = `<h1>Communauté</h1>
    <button class="fantome ${c.visible ? 'on' : ''}" data-act="fantome" aria-pressed="${!c.visible}">
      ${c.visible
        ? '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.500" r="3"/><path d="M3 20c0-3.300 2.700-6 6-6s6 2.700 6 6"/><circle cx="17" cy="9.500" r="2.300"/><path d="M17 14.200c2.400.3 4 2.200 4 4.800"/></svg>'
        : '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V11a7 7 0 0 1 14 0v10l-3-2.200-2 2.200-2-2.200-2 2.200-2-2.200z"/><path d="M9.500 11h.01M14.500 11h.01"/></svg>'}
      <span>${c.visible ? 'Mode communauté' : 'Mode fantôme activé'}</span><small>${c.visible ? 'Tu vois les autres et ils te voient' : 'Invisible : tu ne vois personne et personne ne te voit'}</small></button>
    ${c.visible ? (c.fil || []).map(s => `<div class="carte"><b>${esc(s.pseudo)}</b> · ${esc(s.nom)}<br>
      <span class="doux">${jour(s.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${s.avec.length ? 'avec ' + s.avec.map(nom).join(', ') : 'Solo'}</span></div>`).join('')
      || `<p class="doux">${sync.occupe() || !sync.etat ? 'Chargement…' : sync.etat.startsWith('Synchronisé') ? 'Personne pour le moment.' : ''}</p>` : ''}
    <p class="doux">Connecté : ${esc(c.pseudo)}. ${esc(sync.etat)}</p>
    <button class="discret" data-act="synchro">Synchroniser</button>
    <button class="discret" data-act="deconnexion">Se déconnecter</button>
    <p class="doux version">Veine v${esc(version)} · <button class="discret" data-act="maj">Forcer la mise à jour</button></p>`;
}
