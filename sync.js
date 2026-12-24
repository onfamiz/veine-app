// Synchronisation avec le dépôt privé des logs.
//   <pseudo>/seances/<id>.json : une séance par fichier
//   <pseudo>/public.json       : séances réduites (date, type, partenaires) : lues par tes amis
//   <pseudo>/amis.json         : tes demandes et refus d'amitié (voir amis.js)
//   config.json « membres »    : liste des pseudos autorisés (sinon membres.json dans les logs, facultatif)
import * as db from './store.js';
import * as amis from './amis.js';
import * as photos from './photos.js';
import { idDe } from './outils.js';

const RACINE = db.ENV === 'dev' ? '_dev/' : '';
let compte = db.lire('compte', null);
let reglages, nomType, apres = () => {}, enCours = null, relancer = false;
let dernierDepot = null;
export let etat = '';
let debut = 0;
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

async function api(c, chemin, { brut, binaire, ...options } = {}) {
  const stop = new AbortController(), minuteur = setTimeout(() => stop.abort(), 25000);   // une requête muette ne doit pas bloquer la synchro
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${c.proprietaire}/${c.depot}${chemin}`, {
      cache: 'no-store', ...options, signal: stop.signal,
      headers: { Authorization: `Bearer ${c.jeton}`, Accept: brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
    });
  } finally { clearTimeout(minuteur); }
  if (!r.ok) throw Object.assign(new Error('github'), { status: r.status });
  return binaire ? r.blob() : r.json();
}
const poster = (c, chemin, corps, method = 'POST') => api(c, chemin, { method, body: JSON.stringify(corps) });
const blob = (c, sha) => api(c, `/git/blobs/${sha}`, { brut: true });

async function lireDepot(c) {
  const branche = (await api(c, '')).default_branch;
  const tete = (await api(c, `/git/ref/heads/${branche}`)).object.sha;
  const arbre = (await api(c, `/git/commits/${tete}`)).tree.sha;
  const rep = await api(c, `/git/trees/${arbre}?recursive=1`), liste = rep.tree;
  const fichiers = new Map(liste.filter(f => f.type === 'blob' && f.path.startsWith(RACINE)).map(f => [f.path.slice(RACINE.length), f.sha]));
  const membres = [...new Set([...fichiers.keys()].filter(p => p.includes('/') && !p.startsWith('_')).map(p => p.split('/')[0]))];
  const autorises = liste.find(f => f.path === 'membres.json')?.sha;
  return { branche, tete, arbre, fichiers, membres, autorises, tronque: !!rep.truncated };
}

// Ce que tes amis peuvent voir : le type, la date et les partenaires de chaque séance. Rien d'autre.
// La photo n'est publiée que par son identifiant : le fichier est dans <pseudo>/photos/.
const publication = () => JSON.stringify({ seances: db.terminees().map(s => ({ date: s.date, type: s.type, avec: s.partenaires, ts: s.publieLe, ...(s.photo ? { id: s.id, photo: s.photo } : {}) })) });
const base64 = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); });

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
    const nouvelles = {};                                // photos envoyées pendant cet essai
    const dejaEnvoyees = compte.photos ||= {};
    for (const id of Object.keys(lot)) {
      const s = db.trouver(id), path = `${moi}photos/${id}.jpg`;
      if (s?.terminee && s.photo) {
        if (dejaEnvoyees[id] === s.photo && d.fichiers.has(path)) continue;
        const b = await photos.locale(id);               // photo venue d'un autre téléphone : rien à renvoyer d'ici
        if (!b) continue;
        entree(path, { sha: (await poster(compte, '/git/blobs', { content: await base64(b), encoding: 'base64' })).sha });
        nouvelles[id] = s.photo;
      } else if (d.fichiers.has(path)) entree(path, { sha: null });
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
    Object.assign(compte.photos ||= {}, nouvelles);
    compte.amisPublie = lesAmis;
    dernierDepot = entrees.length ? null : d; // rien envoyé : inutile de relire le dépôt
    Object.entries(lot).forEach(([id, h]) => db.envoye(id, h));
    return Object.keys(lot);
  }
}

async function recevoir(envoyees) {
  const d = dernierDepot || await lireDepot(compte);
  dernierDepot = null;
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
    try { const data = await blob(compte, sha); cache[path] = { sha, data }; return data; }
    catch (e) { if (!cache[path]) echec ||= e; return cache[path]?.data ?? null; }   // sans copie en mémoire : on le dit, plutôt que d'afficher « 0 ami »
  };
  let echec = null;
  compte.membres = compte.membres.filter(Boolean);
  const autres = compte.membres.filter(m => m !== compte.pseudo);
  compte.autres = Object.fromEntries(await Promise.all(autres.map(async m => [m, amis.normal(await lu(m, 'amis.json'))])));
  if (echec) throw Object.assign(echec, { etape: 'lecture des amis' });
  compte.photoSha = {};                              // empreintes des photos (les miennes et celles de mes amis) : lues à la demande
  if (recalculer()) relancer = true;                 // une demande refusée a été nettoyée : on renvoie mon fichier
  const permis = new Set([compte.pseudo, ...compte.amis]);
  for (const [path, sha] of d.fichiers) { const [m, dossier] = path.split('/'); if (dossier === 'photos' && permis.has(m)) compte.photoSha[path] = sha; }
  compte.publics = Object.fromEntries(await Promise.all(compte.amis.map(async m =>
    [m, ((await lu(m, 'public.json'))?.seances || []).filter(s => s.type && s.date)])));
  for (const p of Object.keys(cache)) if (!compte.amis.includes(p.split('/')[0]) && p.endsWith('public.json')) delete cache[p];

  const prefixe = `${compte.pseudo}/seances/`;
  const connus = db.lire('shas', {});
  const distants = new Set(), aLire = [];
  for (const [path, sha] of d.fichiers) {
    if (!path.startsWith(prefixe)) continue;
    const id = path.slice(prefixe.length, -5);
    distants.add(id);
    if (db.enAttente()[id]) continue;
    if (connus[id] !== sha && !envoyees.includes(id)) aLire.push([id, sha]);
    else connus[id] = sha;
  }
  for (let i = 0; i < aLire.length; i += 8)            // par lots de 8, une séance illisible est ignorée sans bloquer le reste
    await Promise.all(aLire.slice(i, i + 8).map(async ([id, sha]) => { try { db.recevoir(await blob(compte, sha)); connus[id] = sha; } catch {} }));
  for (const id of Object.keys(connus)) {
    if (distants.has(id) || db.enAttente()[id]) continue;
    db.retirer(id);
    delete connus[id];
  }
  db.ecrire('shas', connus);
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
// Adresse affichable d'une photo : la mienne depuis le téléphone, celle d'un ami depuis les logs (puis gardée en mémoire).
const liens = new Map();
export function photo(auteur, id, version) {
  const cle = `${auteur}/${id}/${version}`;
  if (liens.has(cle)) return liens.get(cle);
  const lien = (async () => {
    let b = auteur === 'moi' || auteur === compte?.pseudo ? await photos.locale(id) : null;
    if (!b) {
      const sha = compte?.photoSha?.[`${auteur === 'moi' ? compte.pseudo : auteur}/photos/${id}.jpg`];
      if (sha) {
        b = await photos.enCache(sha);
        if (!b) { try { b = await api(compte, `/git/blobs/${sha}`, { brut: true, binaire: true }); photos.mettreEnCache(sha, b); } catch {} }
      }
    }
    return b ? URL.createObjectURL(b) : null;
  })();
  liens.set(cle, lien);
  lien.then(u => { if (!u) liens.delete(cle); });
  return lien;
}
export const visiteur = p => ({
  terminees: () => (compte?.publics?.[p] || []).map(s => ({ date: s.date, type: s.type, partenaires: s.avec || [], lieu: '', exercices: [], terminee: true, publieLe: s.ts }))
    .sort((a, b) => b.date.localeCompare(a.date))
});

const reseau = e => !navigator.onLine || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message));
const message = e => reseau(e) ? 'Hors ligne : envoi dès le retour du réseau.'
  : e.name === 'AbortError' ? 'Réseau trop lent (délai dépassé) : réessaie.'
  : e.status === 401 ? 'Clé refusée ou expirée.'
  : e.status === 403 ? "La clé n'a pas le droit d'écrire (Contents : Read and write)."
  : e.status === 404 ? 'Dépôt introuvable : vérifie le compte GitHub et la clé.'
  : e.status === 409 ? 'Le dépôt des logs est vide : ajoute-lui un README.'
  : `Synchronisation impossible (${e.status || e.name || 'erreur'}${e.etape ? ' : ' + e.etape : ''}${e.status ? '' : ' - ' + String(e.message).slice(0, 80)}).`;
const etape = (nom, promesse) => promesse.catch(e => { throw Object.assign(e, { etape: e.etape || nom }); });

export function synchroniser() {
  if (!compte) return Promise.resolve();
  if (enCours && Date.now() - debut < 90000) { relancer = true; return enCours; }
  debut = Date.now();
  enCours = (async () => {
    try {
      do { relancer = false; await recevoir(await etape('envoi', envoyer())); } while (relancer);
      compte.derniere = Date.now();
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
  if (sonAmis) {
    try { c.moi = amis.normal(await blob(c, sonAmis)); }
    catch { throw new Error('Impossible de relire tes amis : réessaie dans un instant (rien n\'a été modifié).'); }   // sinon on écraserait ta liste par une liste vide
  }
  db.terminees().filter(s => !d.fichiers.has(`${nom}/seances/${s.id}.json`)).forEach(s => db.marquer(s.id));
  compte = c;
  db.ecrire('proprietaireDonnees', nom);
  db.ecrire('shas', {});
  garder();
  await synchroniser();
}

export function deconnecter() { compte = null; etat = ''; garder(); db.ecrire('shas', {}); }

// Diagnostic : lit tout ce qu'il faut pour comprendre une synchro qui ne marche pas, sans rien modifier.
async function analyse() {
  if (!compte) return ['Pas connecté.'];
  const L = [], ok = (m) => L.push('OK   ' + m), ko = (m) => L.push('ERR  ' + m);
  L.push(`Veine v${reglages.version || '?'} · ${compte.pseudo} · ${navigator.onLine ? 'en ligne' : 'HORS LIGNE'}`);
  L.push(`Dernière synchro réussie : ${compte.derniere ? new Date(compte.derniere).toLocaleString('fr-FR') : 'jamais'}`);
  L.push(`Synchro en cours : ${enCours ? 'oui, depuis ' + Math.round((Date.now() - debut) / 1000) + ' s' : 'non'} · état : ${etat || '(vide)'}`);
  const brut = async chemin => fetch(`https://api.github.com${chemin}`, { cache: 'no-store', headers: { Authorization: `Bearer ${compte.jeton}`, Accept: 'application/vnd.github+json' } });
  try {
    const r = await brut(`/repos/${compte.proprietaire}/${compte.depot}`);
    const fin = r.headers.get('github-authentication-token-expiration');
    (r.ok ? ok : ko)(`dépôt ${compte.proprietaire}/${compte.depot} : HTTP ${r.status}${fin ? ' · la clé expire le ' + fin : ''}`);
    const q = (await (await brut('/rate_limit')).json()).rate;
    (q.remaining > 50 ? ok : ko)(`quota GitHub : ${q.remaining}/${q.limit} requêtes (remise à zéro à ${new Date(q.reset * 1000).toLocaleTimeString('fr-FR')})`);
  } catch (e) { ko('GitHub injoignable : ' + e.message); return L; }
  let d;
  try {
    const t0 = performance.now(); d = await lireDepot(compte);
    ok(`dépôt lu en ${Math.round(performance.now() - t0)} ms : ${d.fichiers.size} fichiers${d.tronque ? ' (LISTE TRONQUÉE)' : ''}, dossiers : ${d.membres.join(', ')}`);
  } catch (e) { ko('lecture du dépôt : ' + (e.status || e.message)); return L; }
  const lus = {};
  for (const m of (compte.membres || d.membres)) {
    const sha = d.fichiers.get(`${m}/amis.json`);
    if (!sha) { L.push(`--   ${m} : pas de amis.json`); continue; }
    try { lus[m] = amis.normal(await blob(compte, sha)); ok(`${m}/amis.json : ajoute ${Object.keys(lus[m].ajoutes).join(', ') || 'personne'}`); }
    catch (e) { ko(`${m}/amis.json illisible : ${e.status || e.message}`); }
  }
  if (lus[compte.pseudo]) {
    const autres = Object.fromEntries(Object.entries(lus).filter(([m]) => m !== compte.pseudo));
    const r = amis.relations(compte.pseudo, amis.normal(lus[compte.pseudo]), autres);
    L.push(`Calcul : amis = ${r.amis.join(', ') || 'aucun'} · demandes reçues = ${r.recues.join(', ') || 'aucune'} · envoyées = ${r.envoyees.join(', ') || 'aucune'}`);
  }
  L.push(`Sur ce téléphone : amis = ${(compte.amis || []).join(', ') || 'aucun'}`);
  return L;
}

export let diag = '';        // le résultat survit aux rafraîchissements de l'écran
export async function diagnostiquer() {
  diag = 'Analyse en cours…'; apres();
  try { diag = (await analyse()).join('\n'); } catch (e) { diag = 'Diagnostic impossible : ' + e.message; }
  apres();
}
