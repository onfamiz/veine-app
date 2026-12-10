// Trophées : définis dans trophees.json, évalués sur les séances (les tiennes ou celles d'un ami).
// Un trophée = { id, nom, description, regle }. Chaque « genre » de règle est une fonction ci-dessous :
// pour en ajouter un (série de semaines, record…), on l'écrit ici puis on l'utilise dans trophees.json.
import { esc, jour } from './outils.js';

const genres = {
  // « min » séances d'un type donné (ou de n'importe quel type si « type » est absent)
  seances: (regle, seances) => {
    const l = seances.filter(s => !regle.type || s.type === regle.type).sort((a, b) => a.date.localeCompare(b.date));
    const min = regle.min || 1;
    return l.length >= min ? { date: l[min - 1].date } : null;      // date du déblocage
  }
};

export function evaluer(definitions, seances) {
  return (definitions || []).map(t => ({ ...t, obtenu: genres[t.regle?.genre]?.(t.regle, seances) || null }));
}

const COUPE = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M9 20h6M10 17h4"/></svg>';

export function vueTrophees(definitions, seances) {
  const liste = evaluer(definitions, seances);
  if (!liste.length) return '';
  return `<h2>Trophées <span class="doux">${liste.filter(t => t.obtenu).length} / ${liste.length}</span></h2>
    <div class="grille">${liste.map(t => `<div class="troph ${t.obtenu ? 'on' : ''}">${COUPE}<b>${esc(t.nom)}</b>
      <small>${t.obtenu ? `Débloqué le ${jour(t.obtenu.date)}` : esc(t.description)}</small></div>`).join('')}</div>`;
}
