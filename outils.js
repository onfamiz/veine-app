// Petits outils d'affichage partagés.
export const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const enDate = iso => new Date(iso + 'T12:00');
export const jour = (iso, opts = { day: 'numeric', month: 'short' }) => enDate(iso).toLocaleDateString('fr-FR', opts);
export const nb = v => String(v).replace('.', ',');

// Noms affichés : les logs gardent le trigramme (APO, NCO…), config.json « noms » donne le nom montré dans l'appli.
let noms = {};
export const regler = table => { noms = table || {}; };
export const affiche = id => noms[id] || id;
export const idDe = nom => Object.keys(noms).find(k => noms[k].toLowerCase() === String(nom).toLowerCase()) || nom;

// « A, B et C » : des virgules, et « et » avant le dernier.
export const sansAccent = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const enumerer = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`;
