// Données : les séances vivent sur le téléphone, séparées du code.
export const ENV = location.pathname.includes('/dev/') ? 'dev' : 'prod';
const cle = nom => `veine:${ENV}:${nom}`;
export const lire = (nom, defaut) => JSON.parse(localStorage.getItem(cle(nom)) ?? 'null') ?? defaut;
export const ecrire = (nom, valeur) => localStorage.setItem(cle(nom), JSON.stringify(valeur));

let seances = lire('seances', []);
let attente = lire('attente', {}); // séances à envoyer : { id: horodatage }

export const sauver = () => ecrire('seances', seances);
export const toutes = () => seances;
export const trouver = id => seances.find(s => s.id === id);
export const terminees = () => seances.filter(s => s.terminee).sort((a, b) => b.date.localeCompare(a.date) || (b.publieLe || 0) - (a.publieLe || 0));

export function marquer(id) { attente[id] = Date.now(); ecrire('attente', attente); }
export const enAttente = () => ({ ...attente });
export function envoye(id, horodatage) {
  if (attente[id] === horodatage) delete attente[id]; // sinon modifiée entre-temps
  ecrire('attente', attente);
}

export function ajouter(seance) { seances.push(seance); sauver(); }
export function retirer(id) { seances = seances.filter(s => s.id !== id); sauver(); }
export function supprimer(id) { retirer(id); marquer(id); }
export function recevoir(seance) { retirer(seance.id); ajouter(seance); }
export function toutEffacer() { seances = []; attente = {}; sauver(); ecrire('attente', attente); }

// Fusion d'exercices (config « fusions ») : les anciennes séances sont mises à jour une fois pour toutes.
export function migrer(fusions, pseudos = {}, typesRetires = []) {
  let change = false;
  for (const s of seances.filter(x => typesRetires.includes(x.type))) supprimer(s.id); // aussi retirées des logs à la synchro
  for (const s of seances) {
    const noms = (s.partenaires || []).map(p => pseudos[p] || p);
    if (noms.some((p, k) => p !== s.partenaires[k])) {
      s.partenaires = [...new Set(noms)]; change = true;
      if (s.terminee) marquer(s.id);
    }
  }
  for (const s of seances) for (const e of s.exercices) {
    const f = fusions[e.id];
    if (!f) continue;
    if (f.note && !(e.note || '').toLowerCase().includes(f.note.slice(0, 4).toLowerCase())) e.note = e.note ? `${f.note} - ${e.note}` : f.note;
    e.id = f.vers; change = true;
    if (s.terminee) marquer(s.id);
  }
  if (change) sauver();
}

export function derniereSeance(type, saufId) {
  return terminees().find(s => s.type === type && s.id !== saufId);
}
export function dernierePerf(exoId, saufId) {
  for (const s of terminees()) {
    if (s.id === saufId) continue;
    const e = s.exercices.find(x => x.id === exoId && x.series.length);
    if (e) return e;
  }
}

export function exporter() {
  const blob = new Blob([JSON.stringify({ version: 1, seances }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'veine-seances.json';
  a.click();
}
// Un import AJOUTE les séances du fichier, sans jamais écraser ni supprimer celles de l'appli :
// une séance dont l'identifiant existe déjà est ignorée. Renvoie { ajoutees, ignorees }.
export async function importer(fichier) {
  const data = JSON.parse(await fichier.text());
  const valide = s => s.id && s.date && s.type && Array.isArray(s.exercices);
  if (!Array.isArray(data.seances) || !data.seances.length || !data.seances.every(valide)) throw new Error('format');
  const connus = new Set(seances.map(s => s.id));
  const nouvelles = data.seances.filter((s, i, l) => !connus.has(s.id) && l.findIndex(x => x.id === s.id) === i);
  seances = [...seances, ...nouvelles];
  sauver();
  nouvelles.forEach(s => marquer(s.id));
  return { ajoutees: nouvelles.length, ignorees: data.seances.length - nouvelles.length };
}
