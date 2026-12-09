// Onglet Communauté : les derniers entraînements, sans défilement infini.
import * as sync from './sync.js';
import { esc, jour } from './outils.js';

export function ecranCommu(vue, proprietaire) {
  const c = sync.infos();
  if (!c) {
    vue.innerHTML = `<h1>Communauté</h1><p class="doux">Connecte-toi pour sauvegarder tes séances et voir les autres.</p>
      <form class="carte" data-connexion>
        <label class="ligne"><span class="doux">Pseudo</span><input name="pseudo" required autocomplete="username"></label>
        <label class="ligne"><span class="doux">Clé</span><input name="jeton" type="password" required autocomplete="current-password"></label>
        <label class="ligne"><span class="doux">Compte GitHub</span><input name="proprietaire" required autocapitalize="none" value="${esc(proprietaire)}"></label>
        <button class="gros">Se connecter</button>
      </form>`;
    return;
  }
  vue.innerHTML = `<h1>Communauté</h1>
    <button class="fantome ${c.visible ? 'on' : ''}" data-act="fantome" aria-pressed="${!!c.visible}">
      <span>👻 Fantôme ${c.visible ? 'activé' : 'éteint'}</span><small>${c.visible ? 'Tu vois et tu es vu' : 'Active-le pour voir et être vu'}</small></button>
    ${c.visible ? (c.fil || []).map(s => `<div class="carte"><b>${esc(s.pseudo)}</b> · ${esc(s.nom)}<br>
      <span class="doux">${jour(s.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${s.avec.length ? 'avec ' + esc(s.avec.join(', ')) : 'Solo'}</span></div>`).join('')
      || '<p class="doux">Personne pour le moment.</p>' : ''}
    <p class="doux">Connecté : ${esc(c.pseudo)}. ${esc(sync.etat)}</p>
    <button class="discret" data-act="synchro">Synchroniser</button>
    <button class="discret" data-act="deconnexion">Se déconnecter</button>`;
}
