// Synchronisation avec le dépôt privé des logs.
//   <pseudo>/seances/<id>.json : une séance par fichier
//   <pseudo>/public.json       : ce que voit la communauté (rien si fantôme éteint)
//   config.json « membres »    : liste des pseudos autorisés (sinon membres.json dans les logs, facultatif)
import * as db from './store.js';

const RACINE = db.ENV === 'dev' ? '_dev/' : '';
let compte = db.lire('compte', null);
let reglages, nomType, apres = () => {}, enCours = null, relancer = false;
let dernierDepot = null;
export let etat = '';
export const occupe = () => !!enCours;

export const infos = () => compte;
const garder = () => db.ecrire('compte', compte);

export function initialiser(config, types, rappel) {
  reglages = config;
  nomType = id => types.find(t => t.id === id)?.nom || id;
  apres = rappel;
  addEventListener('online', synchroniser);
}

async function api(c, chemin, { brut, ...options } = {}) {
  const r = await fetch(`https://api.github.com/repos/${c.proprietaire}/${c.depot}${chemin}`, {
    cache: 'no-store', ...options,
    headers: { Authorization: `Bearer ${c.jeton}`, Accept: brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
  });
  if (!r.ok) throw Object.assign(new Error('github'), { status: r.status });
  return r.json();
}
const poster = (c, chemin, corps, method = 'POST') => api(c, chemin, { method, body: JSON.stringify(corps) });
const blob = (c, sha) => api(c, `/git/blobs/${sha}`, { brut: true });

async function lireDepot(c) {
  const branche = (await api(c, '')).default_branch;
  const tete = (await api(c, `/git/ref/heads/${branche}`)).object.sha;
  const arbre = (await api(c, `/git/commits/${tete}`)).tree.sha;
  const liste = (await api(c, `/git/trees/${arbre}?recursive=1`)).tree;
  const fichiers = new Map(liste.filter(f => f.type === 'blob' && f.path.startsWith(RACINE)).map(f => [f.path.slice(RACINE.length), f.sha]));
  const membres = [...new Set([...fichiers.keys()].filter(p => p.includes('/') && !p.startsWith('_')).map(p => p.split('/')[0]))];
  const autorises = liste.find(f => f.path === 'membres.json')?.sha;
  return { branche, tete, arbre, fichiers, membres, autorises };
}

const publication = () => JSON.stringify({
  visible: !!compte.visible,
  seances: compte.visible ? db.terminees().slice(0, reglages.tailleFil)
    .map(s => ({ nom: nomType(s.type), date: s.date, avec: s.partenaires })) : []
});

async function envoyer() {
  for (let essai = 1; ; essai++) {
    const d = await lireDepot(compte);
    const moi = `${compte.pseudo}/`;
    const lot = db.enAttente();
    const entrees = [];
    const entree = (path, contenu) => entrees.push({ path: RACINE + path, mode: '100644', type: 'blob', ...contenu });
    for (const id of Object.keys(lot)) {
      const s = db.trouver(id), path = `${moi}seances/${id}.json`;
      if (s?.terminee) entree(path, { content: JSON.stringify(s, null, 1) });
      else if (!s && d.fichiers.has(path)) entree(path, { sha: null });
    }
    const pub = publication();
    if (pub !== compte.publie || !d.fichiers.has(`${moi}public.json`)) entree(`${moi}public.json`, { content: pub });
    if (entrees.length) {
      try {
        const arbre = await poster(compte, '/git/trees', { base_tree: d.arbre, tree: entrees });
        const commit = await poster(compte, '/git/commits', { message: `Séances de ${compte.pseudo}`, tree: arbre.sha, parents: [d.tete] });
        await poster(compte, `/git/refs/heads/${d.branche}`, { sha: commit.sha }, 'PATCH');
      } catch (e) {
        if (e.status === 422 && essai < 3) continue; // quelqu'un a écrit en même temps
        throw e;
      }
    }
    compte.publie = pub;
    dernierDepot = entrees.length ? null : d; // rien envoyé : inutile de relire le dépôt
    Object.entries(lot).forEach(([id, h]) => db.envoye(id, h));
    return Object.keys(lot);
  }
}

async function recevoir(envoyees) {
  const d = dernierDepot || await lireDepot(compte);
  dernierDepot = null;
  const prefixe = `${compte.pseudo}/seances/`;
  const connus = db.lire('shas', {});
  const distants = new Set();
  for (const [path, sha] of d.fichiers) {
    if (!path.startsWith(prefixe)) continue;
    const id = path.slice(prefixe.length, -5);
    distants.add(id);
    if (db.enAttente()[id]) continue;
    if (connus[id] !== sha && !envoyees.includes(id)) db.recevoir(await blob(compte, sha));
    connus[id] = sha;
  }
  for (const id of Object.keys(connus)) {
    if (distants.has(id) || db.enAttente()[id]) continue;
    db.retirer(id);
    delete connus[id];
  }
  db.ecrire('shas', connus);

  // Les membres : ceux qui ont un dossier + ceux listés dans membres.json (même sans séance).
  let annuaire = [];
  if (!reglages.membres && d.autorises) { try { const l = await blob(compte, d.autorises); if (Array.isArray(l)) annuaire = l.map(String); } catch {} }
  compte.membres = reglages.membres ? [...reglages.membres] : [...new Set([...d.membres, ...annuaire])];
  let fil = [];
  if (compte.visible) {
    const parts = await Promise.all(compte.membres.map(async pseudo => {
      const sha = d.fichiers.get(`${pseudo}/public.json`);
      if (!sha) return [];
      try { const p = await blob(compte, sha); return p.visible ? p.seances.map(s => ({ ...s, pseudo })) : []; } catch { return []; }
    }));
    fil = parts.flat();
  }
  compte.fil = fil.sort((a, b) => b.date.localeCompare(a.date)).slice(0, reglages.tailleFil);
}

const message = e => !navigator.onLine || e instanceof TypeError ? 'Hors ligne : envoi dès le retour du réseau.'
  : e.status === 401 ? 'Clé refusée ou expirée.'
  : e.status === 403 ? "La clé n'a pas le droit d'écrire (Contents : Read and write)."
  : e.status === 404 ? 'Dépôt introuvable : vérifie le compte GitHub et la clé.'
  : e.status === 409 ? 'Le dépôt des logs est vide : ajoute-lui un README.'
  : 'Synchronisation impossible pour le moment.';

export function synchroniser() {
  if (!compte) return Promise.resolve();
  if (enCours) { relancer = true; return enCours; }
  enCours = (async () => {
    try {
      do { relancer = false; await recevoir(await envoyer()); } while (relancer);
      etat = `Synchronisé à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) { etat = message(e); }
    if (compte) garder();
    enCours = null;
    apres();
  })();
  return enCours;
}

export async function connecter({ pseudo, jeton, proprietaire }) {
  const c = { jeton: jeton.trim(), proprietaire: proprietaire.trim(), depot: reglages.depotLogs, visible: false };
  let nom = pseudo.replace(/[^\p{L}\p{N}-]/gu, '');
  if (!nom) throw new Error('Choisis un pseudo (lettres et chiffres).');
  let d;
  try { d = await lireDepot(c); } catch (e) { throw new Error(message(e)); }
  const pareil = m => String(m).toLowerCase() === nom.toLowerCase();
  if (Array.isArray(reglages.membres)) {            // liste des membres dans config.json (livrée avec l'appli)
    const prevu = reglages.membres.find(pareil);
    if (!prevu) throw new Error(`Le pseudo « ${nom} » n'est pas dans la liste des membres.`);
    nom = prevu;
  } else if (d.autorises) {
    let liste;
    try { liste = await blob(c, d.autorises); } catch { liste = null; }
    if (!Array.isArray(liste)) throw new Error('membres.json est mal écrit. Exemple : ["Arthur", "Léa"]');
    const prevu = liste.find(pareil);
    if (!prevu) throw new Error(`Le pseudo « ${nom} » n'est pas dans la liste des membres.`);
    nom = prevu;
  }
  nom = d.membres.find(pareil) || nom;
  const avant = db.lire('proprietaireDonnees', null);
  if (avant && avant !== nom) {
    if (!confirm(`Les séances de ce téléphone sont celles de ${avant}. Les effacer pour passer sur ${nom} ?`)) return;
    db.toutEffacer();
  }
  c.pseudo = nom;
  c.membres = reglages.membres || d.membres;
  const pub = d.fichiers.get(`${nom}/public.json`);
  if (pub) c.visible = (await blob(c, pub)).visible;
  db.terminees().filter(s => !d.fichiers.has(`${nom}/seances/${s.id}.json`)).forEach(s => db.marquer(s.id));
  compte = c;
  db.ecrire('proprietaireDonnees', nom);
  db.ecrire('shas', {});
  garder();
  await synchroniser();
}

export function deconnecter() { compte = null; etat = ''; garder(); db.ecrire('shas', {}); }
export function basculerFantome() { compte.visible = !compte.visible; compte.fil = []; garder(); return synchroniser(); }
