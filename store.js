// Données : les séances vivent sur le téléphone, séparées du code.
const ENV = location.pathname.includes('/dev/') ? 'dev' : 'prod';
const CLE = `veine:${ENV}:seances`;

let seances = JSON.parse(localStorage.getItem(CLE) || '[]');

export const sauver = () => localStorage.setItem(CLE, JSON.stringify(seances));
export const toutes = () => seances;
export const trouver = id => seances.find(s => s.id === id);
export const terminees = () => seances.filter(s => s.terminee).sort((a, b) => b.date.localeCompare(a.date));

export function ajouter(seance) { seances.push(seance); sauver(); }
export function supprimer(id) { seances = seances.filter(s => s.id !== id); sauver(); }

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
// Fusionne : une séance de même identifiant est remplacée, les autres sont conservées.
export async function importer(fichier) {
  const data = JSON.parse(await fichier.text());
  if (!Array.isArray(data.seances)) throw new Error('format');
  const parId = new Map(seances.map(s => [s.id, s]));
  data.seances.forEach(s => parId.set(s.id, s));
  seances = [...parId.values()];
  sauver();
  return data.seances.length;
}
