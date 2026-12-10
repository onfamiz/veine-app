// Trophées : définis dans trophees.json, évalués sur les séances (les tiennes ou celles d'un ami).
// Un trophée = { id, nom, description, niveau ("commun" = argent, "rare" = violet), icone, regle }.
// Seuls les trophées obtenus s'affichent : les autres restent une surprise.
//
// Règles disponibles (champ « genre »). Les seuils (« min »…) se changent dans trophees.json, sans toucher au code.
//   seances           min, [type], [avecMembre], [muscu]   N séances (d'un type / avec un membre @ / de muscu)
//   semaine           min, [muscu]                         N séances dans une même semaine
//   serieSemaines     min, [parSemaine=1], [muscu]         N semaines d'affilée avec au moins « parSemaine » séance(s)
//   semaineComplete   types:[…]                            tous ces types dans une même semaine
//   memePartenaire    min                                  N séances avec le même partenaire
//   membresDistincts  min                                  N membres @ différents parmi tes partenaires
//   jour              jour:"MM-JJ"                         une séance ce jour-là, quelle que soit l'année
// Pour inventer un nouveau genre : écrire une fonction ci-dessous, puis l'utiliser dans trophees.json.
// Les règles n'utilisent que date / type / partenaires : elles marchent donc aussi sur le récap d'un ami.
import { esc } from './outils.js';
import { svgIcone } from './icones.js';

const parDate = (a, b) => a.date.localeCompare(b.date);
// Numéro de semaine (lundi → dimanche), calculé depuis « AAAA-MM-JJ » sans souci de fuseau horaire
const semaineDe = date => { const [a, m, j] = date.split('-').map(Number); return Math.floor((Date.UTC(a, m - 1, j) / 86400000 + 3) / 7); };
const retenir = (regle, seances, ctx) => seances.filter(s => !regle.muscu || ctx.estSplit?.(s.type)).sort(parDate);
const parSemaine = l => { const m = new Map(); for (const s of l) m.set(semaineDe(s.date), [...(m.get(semaineDe(s.date)) || []), s]); return m; };
const obtenu = date => date ? { date } : null;

const genres = {
  seances: (regle, seances, ctx) => {
    const l = retenir(regle, seances, ctx)
      .filter(s => !regle.type || s.type === regle.type)
      .filter(s => !regle.avecMembre || (s.partenaires || []).some(p => ctx.membres.includes(p)));
    const min = regle.min || 1;
    return l.length >= min ? obtenu(l[min - 1].date) : null;
  },
  semaine: (regle, seances, ctx) => {
    let meilleur = null;
    for (const l of parSemaine(retenir(regle, seances, ctx)).values())
      if (l.length >= (regle.min || 1)) { const d = l[(regle.min || 1) - 1].date; if (!meilleur || d < meilleur) meilleur = d; }
    return obtenu(meilleur);
  },
  serieSemaines: (regle, seances, ctx) => {
    const ok = [...parSemaine(retenir(regle, seances, ctx))].filter(([, l]) => l.length >= (regle.parSemaine || 1)).sort((a, b) => a[0] - b[0]);
    let run = 0;
    for (let i = 0; i < ok.length; i++) {
      run = i && ok[i][0] === ok[i - 1][0] + 1 ? run + 1 : 1;
      if (run >= (regle.min || 1)) return obtenu(ok[i][1].at(-1).date);
    }
    return null;
  },
  semaineComplete: (regle, seances, ctx) => {
    let meilleur = null;
    for (const l of parSemaine(retenir(regle, seances, ctx)).values()) {
      const vus = new Set(); let fin = null;
      for (const s of l) if (regle.types.includes(s.type) && !vus.has(s.type)) { vus.add(s.type); fin = s.date; }
      if (vus.size === regle.types.length && (!meilleur || fin < meilleur)) meilleur = fin;
    }
    return obtenu(meilleur);
  },
  memePartenaire: (regle, seances, ctx) => {
    const n = new Map();
    for (const s of retenir(regle, seances, ctx)) for (const p of new Set(s.partenaires || [])) {
      n.set(p, (n.get(p) || 0) + 1);
      if (n.get(p) >= (regle.min || 1)) return obtenu(s.date);
    }
    return null;
  },
  membresDistincts: (regle, seances, ctx) => {
    const vus = new Set();
    for (const s of retenir(regle, seances, ctx)) {
      for (const p of s.partenaires || []) if (ctx.membres.includes(p)) vus.add(p);
      if (vus.size >= (regle.min || 1)) return obtenu(s.date);
    }
    return null;
  },
  jour: (regle, seances) => obtenu(seances.filter(s => s.date.slice(5) === regle.jour).sort(parDate)[0]?.date)
};

export function evaluer(definitions, seances, contexte = {}) {
  const ctx = { membres: [], ...contexte };
  return (definitions || []).map(t => ({ ...t, obtenu: genres[t.regle?.genre]?.(t.regle, seances, ctx) || null }));
}

const NIVEAUX = ['commun', 'rare'];

export function vueTrophees(definitions, seances, contexte) {
  const obtenus = evaluer(definitions, seances, contexte).filter(t => t.obtenu);
  if (!obtenus.length) return '';
  return `<h2>Trophées</h2>
    <div class="trophees">${obtenus.map(t => `<div class="troph ${NIVEAUX.includes(t.niveau) ? t.niveau : 'commun'}">
      <span class="medaille">${svgIcone(t.icone, 26)}</span><div><b>${esc(t.nom)}</b><small>${esc(t.description)}</small></div></div>`).join('')}</div>`;
}
