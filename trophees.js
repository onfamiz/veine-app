// Trophées : définis dans trophees.json, évalués sur les séances (les tiennes ou celles d'un ami).
// Un trophée = { id, nom, description, niveau, icone, regle }. Chaque « genre » de règle est une fonction ci-dessous :
// pour en ajouter un (série de semaines, record…), on l'écrit ici puis on l'utilise dans trophees.json.
// Seuls les trophées obtenus s'affichent : les autres restent une surprise.
import { esc } from './outils.js';
import { svgIcone } from './icones.js';

const genres = {
  // « min » séances, éventuellement d'un « type » donné, éventuellement avec au moins un membre de l'appli (« avecMembre »)
  seances: (regle, seances, { membres = [] } = {}) => {
    const l = seances
      .filter(s => !regle.type || s.type === regle.type)
      .filter(s => !regle.avecMembre || (s.partenaires || []).some(p => membres.includes(p)))
      .sort((a, b) => a.date.localeCompare(b.date));
    const min = regle.min || 1;
    return l.length >= min ? { date: l[min - 1].date } : null;      // date du déblocage
  }
};

export function evaluer(definitions, seances, contexte) {
  return (definitions || []).map(t => ({ ...t, obtenu: genres[t.regle?.genre]?.(t.regle, seances, contexte) || null }));
}

const NIVEAUX = ['commun', 'rare'];

export function vueTrophees(definitions, seances, contexte) {
  const obtenus = evaluer(definitions, seances, contexte).filter(t => t.obtenu);
  if (!obtenus.length) return '';
  return `<h2>Trophées</h2>
    <div class="trophees">${obtenus.map(t => `<div class="troph ${NIVEAUX.includes(t.niveau) ? t.niveau : 'commun'}">
      <span class="medaille">${svgIcone(t.icone, 26)}</span><div><b>${esc(t.nom)}</b><small>${esc(t.description)}</small></div></div>`).join('')}</div>`;
}
