// Synchronisation avec le dépôt privé des logs.
//   <pseudo>/seances/<id>.json : une séance par fichier
//   <pseudo>/public.json       : séances réduites (date, type, partenaires) : lues par tes amis
//   <pseudo>/amis.json         : tes demandes et refus d'amitié (voir amis.js)
//   config.json « membres »    : liste des pseudos autorisés (sinon membres.json dans les logs, facultatif)
import * as db from './store.js';
import * as amis from './amis.js';
import { idDe } from './outils.js';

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
  if (compte && !compte.moi) compte.moi = amis.vide();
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

// Ce que tes amis peuvent voir : le type, la date et les partenaires de chaque séance. Rien d'autre.
const publication = () => JSON.stringify({ seances: db.terminees().map(s => ({ date: s.date, type: s.type, avec: s.partenaires })) });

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
    const lesAmis = JSON.stringify(compte.moi);
    if (lesAmis !== compte.amisPublie || !d.fichiers.has(`${moi}amis.json`)) entree(`${moi}amis.json`, { content: lesAmis });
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
    compte.amisPublie = lesAmis;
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

  // Amis : on lit le fichier d'amitiés de chaque membre, puis les séances des seuls amis (blobs gardés en cache).
  const cache = compte.cache ||= {};
  const lu = async (pseudo, fichier) => {
    const path = `${pseudo}/${fichier}`, sha = d.fichiers.get(path);
    if (!sha) return null;
    if (cache[path]?.sha === sha) return cache[path].data;
    try { const data = await blob(compte, sha); cache[path] = { sha, data }; return data; } catch { return cache[path]?.data ?? null; }
  };
  const autres = compte.membres.filter(m => m !== compte.pseudo);
  compte.autres = Object.fromEntries(await Promise.all(autres.map(async m => [m, amis.normal(await lu(m, 'amis.json'))])));
  if (recalculer()) relancer = true;                 // une demande refusée a été nettoyée : on renvoie mon fichier
  compte.publics = Object.fromEntries(await Promise.all(compte.amis.map(async m =>
    [m, ((await lu(m, 'public.json'))?.seances || []).filter(s => s.type && s.date)])));
  for (const p of Object.keys(cache)) if (!compte.amis.includes(p.split('/')[0]) && p.endsWith('public.json')) delete cache[p];
}

function recalculer() {
  const r = amis.relations(compte.pseudo, compte.moi, compte.autres || {});
  Object.assign(compte, { amis: r.amis, recues: r.recues, envoyees: r.envoyees });
  return r.nettoye;
}
const agir = fonction => { fonction(); recalculer(); garder(); synchroniser(); };
const apresDe = (x, cle) => compte.autres?.[x]?.[cle]?.[compte.pseudo];
export const ajouterAmi = x => agir(() => { compte.moi.ajoutes[x] = amis.heure(compte.autres?.[x]?.refuses?.[compte.pseudo]); });
export const annulerAmi = x => agir(() => { delete compte.moi.ajoutes[x]; });
export const refuserAmi = x => agir(() => { delete compte.moi.ajoutes[x]; compte.moi.refuses[x] = amis.heure(apresDe(x, 'ajoutes')); });
export const visiteur = p => ({
  terminees: () => (compte?.publics?.[p] || []).map(s => ({ date: s.date, type: s.type, partenaires: s.avec || [], lieu: '', exercices: [], terminee: true }))
    .sort((a, b) => b.date.localeCompare(a.date))
});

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
  const c = { jeton: jeton.trim(), proprietaire: proprietaire.trim(), depot: reglages.depotLogs, moi: amis.vide(), cache: {} };
  let nom = idDe(pseudo.replace(/[^\p{L}\p{N}-]/gu, ''));   // on peut se connecter avec le nom affiché ou le trigramme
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
  const sonAmis = d.fichiers.get(`${nom}/amis.json`);          // nouveau téléphone : on retrouve ses amis
  if (sonAmis) { try { c.moi = amis.normal(await blob(c, sonAmis)); } catch {} }
  db.terminees().filter(s => !d.fichiers.has(`${nom}/seances/${s.id}.json`)).forEach(s => db.marquer(s.id));
  compte = c;
  db.ecrire('proprietaireDonnees', nom);
  db.ecrire('shas', {});
  garder();
  await synchroniser();
}

export function deconnecter() { compte = null; etat = ''; garder(); db.ecrire('shas', {}); }
