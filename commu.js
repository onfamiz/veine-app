// Onglet Profil : le fil de tes amis (et le tien), l'accès aux amis, le compte discret en bas.
import * as sync from './sync.js';
import * as db from './store.js';
import { esc, jour, affiche, enumerer } from './outils.js';
import { svgIcone } from './icones.js';

const PERSONNES = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.500" r="3"/><path d="M3 20c0-3.300 2.700-6 6-6s6 2.700 6 6"/><circle cx="17" cy="9.500" r="2.300"/><path d="M17 14.200c2.400.3 4 2.200 4 4.800"/></svg>';

// Une même sortie, publiée par plusieurs amis, n'est affichée qu'une fois : même jour, et ils se citent.
// Même type : il suffit que l'un cite l'autre. Types différents (pecs pour l'un, cardio pour l'autre) : il faut qu'ils se citent mutuellement.
export function sorties(entrees) {
  const parent = entrees.map((_, i) => i);
  const racine = i => parent[i] === i ? i : (parent[i] = racine(parent[i]));
  const cite = (a, b) => (a.avec || []).includes(b.pseudo);
  entrees.forEach((a, i) => entrees.forEach((b, j) => {
    if (j <= i || a.date !== b.date || a.pseudo === b.pseudo) return;
    if (a.type === b.type ? cite(a, b) || cite(b, a) : cite(a, b) && cite(b, a)) parent[racine(j)] = racine(i);
  }));
  const groupes = new Map();
  entrees.forEach((e, i) => groupes.set(racine(i), [...(groupes.get(racine(i)) || []), e]));
  return [...groupes.values()];
}

const pied = (c, version, diagnostic) => `<p class="doux compte">Connecté : ${esc(affiche(c.pseudo))}. ${esc(sync.occupe() ? 'Synchronisation…' : sync.etat || (c.derniere ? 'Dernière synchro : ' + new Date(c.derniere).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Pas encore synchronisé.'))}</p>
    <button class="discret" data-act="synchro">Synchroniser</button>
    <button class="discret" data-act="deconnexion">Se déconnecter</button>
    ${diagnostic ? `<button class="discret" data-act="diag">Diagnostic</button>
    <pre id="diag" class="doux" ${sync.diag ? '' : 'hidden'} style="white-space:pre-wrap;font-size:11px;line-height:1.5;text-align:left">${esc(sync.diag)}</pre>` : ''}
    <p class="doux version">Veine v${esc(version)} · <button class="discret" data-act="maj">Forcer la mise à jour</button></p>`;

export function ecranCommu(vue, proprietaire, version, { type, sous, taille = 8, diagnostic = false } = {}) {
  const c = sync.infos();
  if (!c) {
    vue.innerHTML = `<h1>Profil</h1><p class="doux">Connecte-toi pour sauvegarder tes séances et voir celles de tes amis.</p>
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
  const amis = c.amis || [], recues = c.recues || [], envoyees = c.envoyees || [];
  // Un membre de l'appli s'affiche en violet ; s'il est ton ami, il est aussi cliquable (son récap).
  const nom = n => amis.includes(n) ? `<a class="membre" href="#commu/ami/${encodeURIComponent(n)}">${esc(affiche(n))}</a>`
    : membres.has(n) ? `<span class="membre">${esc(affiche(n))}</span>` : esc(affiche(n));

  if (sous === 'amis') {
    const libres = [...membres].filter(m => m !== c.pseudo && ![...amis, ...recues, ...envoyees].includes(m)).sort();
    vue.innerHTML = `<a class="retour" href="#commu">← Profil</a><h1>Amis</h1>
      ${recues.length ? `<h2>Demandes reçues</h2><div class="carte">${recues.map(x => `<div class="ligne"><b>${esc(affiche(x))}</b><span>
        <button class="puce on" data-act="amiAjouter" data-p="${esc(x)}">Accepter</button> <button class="puce" data-act="amiRefuser" data-p="${esc(x)}">Refuser</button></span></div>`).join('')}</div>` : ''}
      <h2>Mes amis</h2>
      <div class="carte">${amis.map(x => `<div class="ligne"><a class="nomami" href="#commu/ami/${encodeURIComponent(x)}">${esc(affiche(x))}</a>
        <button class="discret" data-act="amiSupprimer" data-p="${esc(x)}">Supprimer</button></div>`).join('') || '<span class="doux">Aucun ami pour le moment.</span>'}</div>
      ${envoyees.length ? `<h2>En attente</h2><div class="carte">${envoyees.map(x => `<div class="ligne"><span>${esc(affiche(x))} <span class="doux">demande envoyée</span></span>
        <button class="discret" data-act="amiAnnuler" data-p="${esc(x)}">Annuler</button></div>`).join('')}</div>` : ''}
      <h2>Ajouter un ami</h2>
      <div class="puces">${libres.map(x => `<button class="puce" data-act="amiAjouter" data-p="${esc(x)}">+ ${esc(affiche(x))}</button>`).join('') || '<span class="doux">Tout le monde est déjà dans ta liste.</span>'}</div>`;
    return;
  }

  // Le fil : mes séances et celles de mes amis, les plus récentes d'abord, sans défilement.
  // Gris : une séance solo, ou avec quelqu'un qui n'est ni toi ni l'un de tes amis. Violet : au moins deux d'entre vous, en un seul bloc.
  const mien = new Set([c.pseudo, ...amis]);
  const blocs = sorties([
    ...db.terminees().map(s => ({ pseudo: c.pseudo, date: s.date, type: s.type, avec: s.partenaires, ts: s.publieLe })),
    ...Object.entries(c.publics || {}).flatMap(([p, l]) => l.map(s => ({ ...s, pseudo: p })))
  ]).map(g => {
    const cites = [...new Set(g.flatMap(e => e.avec || []))];
    const groupe = [...new Set([...g.map(e => e.pseudo), ...cites.filter(p => mien.has(p))])]
      .sort((a, b) => (b === c.pseudo) - (a === c.pseudo) || affiche(a).localeCompare(affiche(b)));
    return { date: g[0].date, ts: Math.max(...g.map(e => e.ts || 0)), types: [...new Set(g.map(e => e.type))], groupe, autres: cites.filter(p => !groupe.includes(p)), collectif: groupe.length >= 2 };
  }).sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts || Number(b.collectif) - Number(a.collectif)).slice(0, taille);
  const lien = p => p === c.pseudo ? esc(affiche(p)) : `<a class="nomami" href="#commu/ami/${encodeURIComponent(p)}">${esc(affiche(p))}</a>`;
  vue.innerHTML = `<h1>Profil</h1>
    <a class="fantome on" href="#commu/amis">${PERSONNES}<span>Amis</span>
      <small>${recues.length ? `${recues.length} demande${recues.length > 1 ? 's' : ''} reçue${recues.length > 1 ? 's' : ''}` : `${amis.length} ami${amis.length > 1 ? 's' : ''}`}</small></a>
    ${blocs.map(b => `<div class="carte sortie ${b.collectif ? 'violette' : 'grise'}"><div><b>${enumerer(b.groupe.map(lien))}</b> · ${esc(enumerer(b.types.map(t => type(t).nom)))}<br>
      <span class="doux">${[jour(b.date, { weekday: 'long', day: 'numeric', month: 'long' }), b.autres.length ? 'avec ' + enumerer(b.autres.map(nom)) : (b.groupe.length > 1 ? '' : 'Solo')].filter(Boolean).join(' · ')}</span></div><span class="logos">${b.types.map(t => svgIcone(type(t).icone, 22)).join('')}</span></div>`).join('')
      || `<p class="doux">${sync.occupe() || !sync.etat ? 'Chargement…' : 'Aucune séance pour le moment.'}</p>`}
    ${pied(c, version, diagnostic)}`;
}
