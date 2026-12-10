// Onglet Récap : tout est calculé à partir des séances terminées.
import { esc, enDate, jour, nb, affiche } from './outils.js';
import { vueTrophees } from './trophees.js';

let choix = null;       // exercice affiché dans la courbe
let toutRecords = false;

const lundiDe = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const compter = liste => Object.entries(liste.reduce((a, x) => (a[x] = (a[x] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
const lignes = (liste, max) => liste.length ? liste.map(([nom, n]) =>
  `<div class="barre"><span>${esc(nom)}</span><i><b style="width:${Math.round(n / max * 100)}%"></b></i><em>${n}</em></div>`).join('') : '<span class="doux">–</span>';

export function choisir(id) { choix = id; }
export function basculerRecords() { toutRecords = !toutRecords; }

function semaines(principales, nbSemaines = 12) {
  const debut = lundiDe(new Date()); debut.setDate(debut.getDate() - 7 * (nbSemaines - 1));
  const cases = Array.from({ length: nbSemaines }, (_, k) => { const d = new Date(debut); d.setDate(d.getDate() + 7 * k); return { d, n: 0 }; });
  principales.forEach(s => { const k = Math.round((lundiDe(enDate(s.date)) - debut) / 6048e5); if (cases[k]) cases[k].n++; });
  const max = Math.max(3, ...cases.map(c => c.n));
  return `<svg viewBox="0 0 340 130" class="graphe" role="img" aria-label="Séances par semaine">${cases.map((c, k) => {
    const h = c.n / max * 80, x = 8 + k * 27.500;
    return `<rect x="${x}" y="${100 - h}" width="20" height="${Math.max(h, 2)}" rx="6" fill="${c.n ? '#6A55C2' : '#E3E0EA'}"/>
      ${c.n ? `<text x="${x + 10}" y="${94 - h}" text-anchor="middle" class="val">${c.n}</text>` : ''}
      ${k % 3 === 0 || k === cases.length - 1 ? `<text x="${x + 10}" y="120" text-anchor="middle" class="axe">${c.d.getDate()}/${c.d.getMonth() + 1}</text>` : ''}`;
  }).join('')}</svg>`;
}

function courbe(points) {
  if (points.length < 2) return '<p class="doux">Pas encore assez de séances pour tracer une courbe.</p>';
  const t0 = enDate(points[0].date), t1 = enDate(points.at(-1).date);
  let lo = Math.min(...points.map(p => p.poids)), hi = Math.max(...points.map(p => p.poids));
  const marge = Math.max((hi - lo) * .2, 2); lo = Math.floor(lo - marge); hi = Math.ceil(hi + marge);
  const X = p => 34 + (t1 - t0 ? (enDate(p.date) - t0) / (t1 - t0) : .5) * 290, Y = p => 105 - (p.poids - lo) / (hi - lo) * 85;
  const record = Math.max(...points.map(p => p.poids));
  return `<svg viewBox="0 0 340 130" class="graphe" role="img" aria-label="Progression">
    <text x="2" y="24" class="axe">${hi}</text><text x="2" y="108" class="axe">${lo}</text>
    <path d="${points.map((p, k) => `${k ? 'L' : 'M'}${X(p).toFixed(1)} ${Y(p).toFixed(1)}`).join('')}" fill="none" stroke="#6A55C2" stroke-width="2.500" stroke-linejoin="round"/>
    ${points.map(p => `<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="${p.poids === record ? 5 : 3.500}" fill="${p.poids === record ? '#6A55C2' : '#fff'}" stroke="#6A55C2" stroke-width="2"/>`).join('')}
    <text x="34" y="124" class="axe">${jour(points[0].date)}</text><text x="324" y="124" text-anchor="end" class="axe">${jour(points.at(-1).date)}</text></svg>`;
}

export function ecranRecap(vue, { db, type, exo, visiteur, trophees, membres }) {
  const toutes = db.terminees();
  const principales = toutes.filter(s => !type(s.type).annexe);
  const lundi = lundiDe(new Date());
  const semaine = principales.filter(s => lundiDe(enDate(s.date)).getTime() === lundi.getTime()).length;
  const avec = s => s.partenaires.length ? s.partenaires.map(affiche) : ['Solo'];
  const partenaires = compter(principales.flatMap(avec));
  const lieux = compter(principales.map(s => s.lieu).filter(Boolean));
  const repartition = compter(principales.map(s => type(s.type).nom));

  // Dernière fois par groupe : les plus en retard en premier
  const aujourdhui = new Date(); aujourdhui.setHours(12, 0, 0, 0);
  const derniere = {}; principales.filter(s => type(s.type).split).forEach(s => { if (!derniere[s.type]) derniere[s.type] = s.date; });
  const retard = Object.entries(derniere).map(([t, d]) => [t, d, Math.round((aujourdhui - enDate(d)) / 864e5)]).sort((a, b) => b[2] - a[2]);

  // Records et progression : meilleure série de travail par exercice (hors exercices assistés)
  const records = {}, histoire = {};
  toutes.slice().reverse().forEach(s => s.exercices.forEach(e => {
    if (!e.fait || exo(e.id).assistance) return;
    const m = Math.max(0, ...e.series.filter(x => !x.echauffement && x.poids > 0).map(x => x.poids));
    if (!m) return;
    (histoire[e.id] ||= []).push({ date: s.date, poids: m });
    if (m > (records[e.id]?.poids || 0)) records[e.id] = { poids: m, date: s.date };
  }));
  const frequents = Object.entries(histoire).filter(([, h]) => h.length >= 3).sort((a, b) => b[1].length - a[1].length).slice(0, 10).map(([id]) => id);
  if (!choix || !histoire[choix]) choix = histoire['developpe-couche-barre'] ? 'developpe-couche-barre' : frequents[0];
  const pts = histoire[choix] || [];
  const gain = pts.length > 1 ? pts.at(-1).poids - pts[0].poids : 0;
  const liste = Object.entries(records).sort((a, b) => b[1].poids - a[1].poids);

  const carte = (titre, valeur, sous = '') => `<div class="carte"><span class="doux">${titre}</span><div class="stat">${esc(valeur)}</div><span class="doux">${sous}</span></div>`;
  vue.innerHTML = `${visiteur ? `<a class="retour" href="#commu/amis">← Amis</a><h1>Récap de ${esc(affiche(visiteur))}</h1>` : '<h1>Récap</h1>'}
    <div class="hero">Cette semaine<strong>${semaine}</strong>séance${semaine > 1 ? 's' : ''}</div>
    <div class="grille">
      ${carte('Séances', principales.length)}
      ${carte('Jours actifs', new Set(toutes.map(s => s.date)).size)}
      ${carte('Partenaires', partenaires.filter(([n]) => n !== 'Solo').length)}
      ${visiteur ? '' : carte('Lieux', lieux.length)}
    </div>
    <h2>Dernière fois</h2>
    <div class="carte">${retard.map(([t, d, n]) => `<div class="ligne"><span>${esc(type(t).nom)}</span>
      <span class="${n > 21 ? 'tard' : n > 10 ? 'moyen' : ''}"><b>${n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} j`}</b> <span class="doux">${jour(d)}</span></span></div>`).join('') || '<span class="doux">–</span>'}</div>
    <h2>Séances par semaine</h2><div class="carte">${semaines(principales)}</div>
    ${visiteur ? '' : `    <h2>Progression</h2>
    <div class="carte">
      <div class="puces defile">${frequents.map(id => `<button class="puce ${id === choix ? 'on' : ''}" data-act="courbe" data-id="${id}">${esc(exo(id).nom)}</button>`).join('')}</div>
      ${courbe(pts)}
      ${pts.length > 1 ? `<p class="doux">${nb(pts[0].poids)} kg → ${nb(pts.at(-1).poids)} kg · ${gain >= 0 ? '+' : ''}${nb(Math.round(gain * 10) / 10)} kg depuis le ${jour(pts[0].date)}</p>` : ''}
    </div>`}
    <h2>Répartition</h2><div class="carte">${lignes(repartition, repartition[0]?.[1] || 1)}</div>
    <h2>Avec qui</h2><div class="carte">${lignes(partenaires.slice(0, 8), partenaires[0]?.[1] || 1)}</div>
    ${visiteur ? '' : `    <h2>Lieux</h2><div class="carte">${lignes(lieux.slice(0, 6), lieux[0]?.[1] || 1)}</div>
    <h2>Records</h2>
    <div class="carte">${(toutRecords ? liste : liste.slice(0, 8)).map(([id, r]) =>
      `<div class="ligne"><span>${esc(exo(id).nom)}<br><span class="doux">${jour(r.date)}</span></span><b>${nb(r.poids)} kg</b></div>`).join('') || '<span class="doux">Pas encore de record.</span>'}</div>
    ${liste.length > 8 ? `<button class="discret" data-act="records">${toutRecords ? 'Réduire' : 'Tout voir'}</button>` : ''}`}
    ${vueTrophees(trophees, toutes, { membres, estSplit: id => !!type(id).split })}
    ${visiteur ? '' : `<h2>Sauvegarde</h2>
    <label class="gros">Importer des séances<input type="file" accept=".json,application/json" data-import hidden></label>
    <button class="discret" data-act="exporter">Exporter mes séances</button>`}`;
}
