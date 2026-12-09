// Petits outils d'affichage partagés.
export const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const enDate = iso => new Date(iso + 'T12:00');
export const jour = (iso, opts = { day: 'numeric', month: 'short' }) => enDate(iso).toLocaleDateString('fr-FR', opts);
export const nb = v => String(v).replace('.', ',');
