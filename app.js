import * as db from './store.js';
import * as sync from './sync.js';
import { afficherChrono } from './chrono.js';
import { ecranCommu } from './commu.js';
import { esc, enDate, jour, nb } from './outils.js';

const config = await fetch('exercices.json', { cache: 'no-store' }).then(r => r.json());
const reglages = await fetch('config.json', { cache: 'no-store' }).then(r => r.json());
// Sur GitHub Pages, le compte se déduit de l'adresse.
const proprietaire = reglages.proprietaire || (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '');
const vue = document.getElementById('vue');
const ouverts = new Set();
let toutVoir = false;
let panneau = null; // 'lieu' ou 'potes' quand une liste est dépliée

const ICONES = {
  haltere: 'M6 20v8M12 15v18M36 15v18M42 20v8M12 24h24',
  dos: 'M10 8c4 4 8 4 14 4s10 0 14-4c0 14-6 20-8 32H18C16 28 10 22 10 8zM24 12v28',
  epaules: 'M18 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M8 40c0-12 7-18 16-18s16 6 16 18M15 40v-8M33 40v-8',
  bras: 'M10 40c8 4 22 2 28-8 2-6-4-12-10-8l-8 2-2-14 6-4-8-2-6 6c-2 10-2 20 0 28z',
  jambes: 'M18 6l-2 18 4 18M30 6l2 18-4 18M18 6h12M14 42h6M28 42h6',
  abdos: 'M14 8h20v26c-4 6-16 6-20 0zM24 8v32M14 18h20M14 28h20',
  boxe: 'M14 30V16a8 8 0 0 1 8-8h8a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H14zM14 32h18v8H14zM14 18h-3a5 5 0 0 0 0 10h3',
  cardio: 'M6 26h8l5-12 9 24 5-12h9',
  course: 'M27 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 22l10-6 8 6 8 2M22 16l-2 14 10 6-2 8M20 30l-6 8H8',
  circuit: 'M12 18a14 14 0 0 1 24 0M36 8v10H26M36 30a14 14 0 0 1-24 0M12 40V30h10',
  reeduc: 'M18 8h12v10h10v12H30v10H18V30H8V18h10z'
};
const icone = nom => `<svg aria-hidden="true" width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONES[nom] || ICONES.haltere}"/></svg>`;

const type = id => config.types.find(t => t.id === id) || { id, nom: id, icone: 'haltere' };
const exo = id => config.exercices.find(e => e.id === id) || { id, nom: id, champs: ['reps', 'poids'], types: [] };
const aujourdhui = () => new Date().toLocaleDateString('sv-SE');
const resume = e => e.series.filter(s => !s.echauffement).map(s =>
  s.poids !== undefined && s.reps !== undefined ? `${s.reps}×${nb(s.poids)}`
    : exo(e.id).champs.filter(c => s[c] !== undefined).map(c => `${nb(s[c])} ${config.champs[c].nom.toLowerCase()}`).join(', ')
).join(' · ');
const serieVide = id => Object.fromEntries(exo(id).champs.map(c => [c, config.champs[c].defaut]));
const uniques = liste => [...new Set(liste.filter(Boolean))];

// Un exercice ajouté reprend les valeurs de la dernière fois.
function nouvelExo(id, seanceId) {
  const avant = db.dernierePerf(id, seanceId);
  return { id, fait: false, note: '', series: avant ? structuredClone(avant.series) : [serieVide(id)] };
}

function demarrer(typeId) {
  const enCours = db.toutes().find(s => !s.terminee && s.type === typeId);
  if (enCours) return location.hash = `seance/${enCours.id}`;
  const avant = db.derniereSeance(typeId);
  const id = `${Date.now()}`;
  db.ajouter({
    id, type: typeId, date: aujourdhui(), lieu: avant?.lieu || '', partenaires: [], terminee: false,
    exercices: (avant?.exercices || []).map(e => nouvelExo(e.id, id))
  });
  location.hash = `seance/${id}`;
}

/* ---------- Écrans ---------- */
function ecranNouvelle() {
  vue.innerHTML = `<h1>Nouvelle séance</h1><p class="doux">On travaille quoi aujourd'hui ?</p><div class="grille">${
    config.types.map(t => {
      const derniere = db.derniereSeance(t.id);
      const enCours = db.toutes().some(s => !s.terminee && s.type === t.id);
      return `<button class="tuile ${derniere ? 'fait' : ''}" data-act="demarrer" data-id="${t.id}">${icone(t.icone)}
        <span><b>${t.nom}</b><small>${enCours ? 'En cours…' : derniere ? 'Dernière : ' + jour(derniere.date) : 'Jamais faite'}</small></span></button>`;
    }).join('')}</div>`;
}

function blocExo(s, e, n) {
  const def = exo(e.id);
  const avant = db.dernierePerf(e.id, s.id);
  const ouvert = ouverts.has(n);
  return `<div class="bloc ${e.fait ? 'fait' : ''}">
    <button class="tete" data-act="ouvrir" data-n="${n}"><span>${esc(def.nom)}</span><small>${e.fait ? esc(resume(e)) || 'Fait' : 'À remplir'}</small></button>
    ${ouvert ? `<div class="corps">
      ${avant ? `<p class="doux">La dernière fois : ${esc(resume(avant))}</p>` : ''}
      ${e.series.map((serie, k) => `<div class="serie">
        <div class="ligne"><small>${serie.echauffement ? 'Échauffement' : 'Série ' + (e.series.slice(0, k + 1).filter(x => !x.echauffement).length)}</small>
          <button class="discret" data-act="otserie" data-n="${n}" data-k="${k}">Retirer</button></div>
        ${def.champs.map(c => `<div class="pas"><span>${config.champs[c].nom}</span>
          <button data-act="pas" data-n="${n}" data-k="${k}" data-c="${c}" data-d="-1" aria-label="Moins">−</button>
          <input inputmode="decimal" aria-label="${config.champs[c].nom}" data-champ="${c}" data-n="${n}" data-k="${k}" value="${serie[c] === undefined ? '' : nb(serie[c])}">
          <button data-act="pas" data-n="${n}" data-k="${k}" data-c="${c}" data-d="1" aria-label="Plus">+</button></div>`).join('')}
      </div>`).join('')}
      <button class="contour" data-act="serie" data-n="${n}">+ Ajouter une série</button>
      <input placeholder="Note" aria-label="Note" data-note="${n}" value="${esc(e.note)}">
      <button class="valider" data-act="valider" data-n="${n}">✓ Valider l'exercice</button>
      <button class="discret" data-act="otexo" data-n="${n}">Retirer de la séance</button>
    </div>` : ''}
  </div>`;
}

function ecranSeance(id) {
  const s = db.trouver(id);
  if (!s) return location.hash = 'new';
  const lieux = uniques(db.terminees().map(x => x.lieu));
  const moi = sync.infos()?.pseudo;
  const membres = (sync.infos()?.membres || []).filter(m => m !== moi);
  const potes = uniques([...s.partenaires, ...membres, ...db.terminees().flatMap(x => x.partenaires)]);
  const puce = (p, on) => `<button class="puce ${on ? 'on' : ''}" data-act="pote" data-nom="${esc(p)}">${membres.includes(p) ? '@' : ''}${esc(p)}</button>`;
  const dispo = config.exercices.filter(e => (toutVoir || e.partout || e.types.includes(s.type)) && !s.exercices.some(x => x.id === e.id))
    .sort((x, y) => !!x.partout - !!y.partout);
  vue.innerHTML = `<a class="doux" href="#${s.terminee ? 'histo' : 'new'}">← Retour</a><h1>${type(s.type).nom}</h1>
    <div class="carte">
      <label class="ligne"><span class="doux">Date</span><input type="date" data-info="date" value="${s.date}"></label>
      <button class="ligne large" data-act="panneau" data-p="lieu"><span class="doux">Lieu</span><span>${esc(s.lieu) || 'Où ça ?'} ▾</span></button>
      ${panneau === 'lieu' ? `<div class="puces">${lieux.map(l => `<button class="puce ${l === s.lieu ? 'on' : ''}" data-act="lieu" data-nom="${esc(l)}">${esc(l)}</button>`).join('')}
        <button class="puce" data-act="nvlieu">Nouveau lieu…</button></div>` : ''}
      <div class="ligne"><span class="doux">Avec</span><span class="puces fin">${s.partenaires.map(p => puce(p, true)).join('')}
        <button class="puce" data-act="panneau" data-p="potes" aria-label="Ajouter un partenaire">+</button></span></div>
      ${panneau === 'potes' ? `<div class="puces">${potes.filter(p => !s.partenaires.includes(p)).map(p => puce(p)).join('')}
        <button class="puce" data-act="nvpote">Nouveau…</button></div>` : ''}
    </div>
    <h2>Sélectionnés</h2>
    ${s.exercices.map((e, n) => blocExo(s, e, n)).join('') || '<p class="doux">Choisis un exercice ci-dessous.</p>'}
    <h2>Ajouter un exercice</h2>
    <div class="grille">${dispo.map(e => `<button class="tuile exo" data-act="ajoutexo" data-id="${e.id}">${icone(e.icone || type(e.types[0]).icone)}<span>${esc(e.nom)}</span></button>`).join('')}</div>
    <button class="discret" data-act="toutvoir">${toutVoir ? 'Seulement ' + type(s.type).nom : 'Voir tous les exercices'}</button>
    ${s.terminee ? '<a class="gros" href="#histo">Enregistré ✓</a>' : '<button class="gros" data-act="terminer">Terminer la séance</button>'}
    <button class="discret" data-act="supprimer">Supprimer la séance</button>`;
}

function ecranHisto() {
  let mois = '';
  vue.innerHTML = `<h1>Historique</h1>` + (db.terminees().map(s => {
    const m = jour(s.date, { month: 'long', year: 'numeric' });
    const titre = m !== mois ? `<h2>${mois = m}</h2>` : '';
    return `${titre}<a class="carte ligne" href="#seance/${s.id}"><span><b>${type(s.type).nom}</b><br>
      <span class="doux">${jour(s.date, { weekday: 'short', day: 'numeric' })} · ${esc(s.lieu)} · ${esc(s.partenaires.join(', ') || 'Solo')}</span></span><span class="doux">Modifier</span></a>`;
  }).join('') || '<p class="doux">Rien pour l\'instant. Importe ton historique depuis l\'onglet Récap.</p>');
}

const favori = liste => Object.entries(liste.filter(Boolean).reduce((a, x) => (a[x] = (a[x] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1])[0];

function ecranRecap() {
  const toutes = db.terminees();
  const principales = toutes.filter(s => !type(s.type).annexe);
  const lundi = new Date(); lundi.setHours(0, 0, 0, 0); lundi.setDate(lundi.getDate() - (lundi.getDay() + 6) % 7);
  const semaine = principales.filter(s => enDate(s.date) >= lundi).length;
  const records = {};
  toutes.forEach(s => s.exercices.forEach(e => {
    if (exo(e.id).assistance || !e.fait) return;
    e.series.forEach(x => { if (!x.echauffement && x.poids > (records[e.id]?.poids || 0)) records[e.id] = { poids: x.poids, date: s.date }; });
  }));
  const carte = (titre, f) => `<div class="carte"><span class="doux">${titre}</span><div class="stat">${f ? esc(f[0]) : '–'}</div><span class="doux">${f ? f[1] + ' fois' : ''}</span></div>`;
  vue.innerHTML = `<h1>Récap</h1>
    <div class="hero">Cette semaine<strong>${semaine}</strong>séance${semaine > 1 ? 's' : ''}</div>
    <div class="grille">
      ${carte('Partenaire préféré', favori(principales.flatMap(s => s.partenaires)))}
      ${carte('Séance favorite', favori(principales.map(s => type(s.type).nom)))}
      ${carte('Lieu favori', favori(principales.map(s => s.lieu)))}
      <div class="carte"><span class="doux">Au total</span><div class="stat">${principales.length}</div><span class="doux">séances</span></div>
    </div>
    <h2>Records</h2>
    <div class="carte">${Object.entries(records).sort((a, b) => b[1].poids - a[1].poids).map(([id, r]) =>
      `<div class="ligne"><span>${esc(exo(id).nom)}<br><span class="doux">${jour(r.date)}</span></span><b>${nb(r.poids)} kg</b></div>`).join('') || '<span class="doux">Pas encore de record.</span>'}</div>
    <h2>Sauvegarde</h2>
    <label class="gros">Importer des séances<input type="file" accept=".json,application/json" data-import hidden></label>
    <button class="discret" data-act="exporter">Exporter mes séances</button>`;
}

/* ---------- Navigation et actions ---------- */
function afficher() {
  const [page, id] = (location.hash.slice(1) || 'new').split('/');
  document.querySelectorAll('nav a:not(.plus)').forEach(a => a.classList.toggle('actif', a.hash === '#' + page));
  if (page === 'seance') ecranSeance(id);
  else if (page === 'histo') ecranHisto();
  else if (page === 'recap') ecranRecap();
  else if (page === 'commu') ecranCommu(vue, proprietaire);
  else if (page === 'chrono') afficherChrono(vue, config.chrono);
  else ecranNouvelle();
}
addEventListener('hashchange', () => {
  ouverts.clear(); toutVoir = false; panneau = null; afficher(); scrollTo(0, 0);
  if (Object.keys(db.enAttente()).length || location.hash === '#commu') sync.synchroniser();
});

const courante = () => db.trouver(location.hash.split('/')[1]);
const lire = v => { const x = parseFloat(v.replace(',', '.')); return Number.isFinite(x) ? x : undefined; };

const actions = {
  demarrer: d => demarrer(d.id),
  exporter: () => db.exporter(),
  fantome: () => { sync.basculerFantome(); },
  synchro: () => { sync.synchroniser(); },
  deconnexion: () => sync.deconnecter(),
  ouvrir: d => ouverts.has(+d.n) ? ouverts.delete(+d.n) : ouverts.add(+d.n),
  ajoutexo: (d, s) => { s.exercices.push(nouvelExo(d.id, s.id)); ouverts.add(s.exercices.length - 1); },
  otexo: (d, s) => { s.exercices.splice(+d.n, 1); ouverts.clear(); },
  serie: (d, s) => { const e = s.exercices[d.n]; e.series.push({ ...(e.series.at(-1) || serieVide(e.id)), echauffement: undefined }); },
  otserie: (d, s) => s.exercices[d.n].series.splice(+d.k, 1),
  pas: (d, s) => {
    const serie = s.exercices[d.n].series[d.k];
    serie[d.c] = Math.max(0, Math.round(((serie[d.c] || 0) + d.d * config.champs[d.c].pas) * 100) / 100);
    s.exercices[d.n].fait = true;
  },
  valider: (d, s) => { s.exercices[d.n].fait = true; ouverts.delete(+d.n); },
  pote: (d, s) => s.partenaires = s.partenaires.includes(d.nom) ? s.partenaires.filter(p => p !== d.nom) : [...s.partenaires, d.nom],
  nvpote: (d, s) => { const nom = prompt('Prénom du partenaire')?.trim(); if (nom && !s.partenaires.includes(nom)) s.partenaires.push(nom); },
  toutvoir: () => toutVoir = !toutVoir,
  panneau: d => panneau = panneau === d.p ? null : d.p,
  lieu: (d, s) => { s.lieu = d.nom; panneau = null; },
  nvlieu: (d, s) => { const nom = prompt('Nom du lieu')?.trim(); if (nom) { s.lieu = nom; panneau = null; } },
  terminer: (d, s) => {
    const vides = s.exercices.filter(e => !e.fait).length;
    if (vides && !confirm(`${vides} exercice(s) non validé(s) seront retirés. Terminer ?`)) return;
    s.exercices = s.exercices.filter(e => e.fait);
    s.terminee = true;
    db.sauver();
    db.marquer(s.id);
    location.hash = 'histo';
  },
  supprimer: (d, s) => {
    if (!confirm('Supprimer cette séance ?')) return;
    db.supprimer(s.id);
    location.hash = 'new';
  }
};

vue.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const s = courante();
  actions[b.dataset.act](b.dataset, s);
  db.sauver();
  // Modifier une séance déjà terminée la renvoie vers les logs.
  if (s?.terminee && !['ouvrir', 'toutvoir', 'panneau', 'supprimer', 'terminer'].includes(b.dataset.act)) db.marquer(s.id);
  afficher();
});

// La saisie au clavier enregistre sans redessiner, pour garder le focus.
vue.addEventListener('input', e => {
  const el = e.target, d = el.dataset, s = courante();
  if (!s) return;
  if (d.info) s[d.info] = el.value || (d.info === 'date' ? s.date : '');
  else if (d.champ) {
    s.exercices[d.n].series[d.k][d.champ] = lire(el.value);
    s.exercices[d.n].fait = true;
    el.closest('.bloc').classList.add('fait');
  } else if (d.note !== undefined) s.exercices[d.note].note = el.value;
  else return;
  db.sauver();
  if (s.terminee) db.marquer(s.id);
});

vue.addEventListener('change', async e => {
  if (!e.target.matches('[data-import]')) return;
  try {
    const n = await db.importer(e.target.files[0], m => confirm(m));
    if (n) alert(`${n} séances importées 💜`);
  }
  catch { alert('Fichier illisible : choisis veine-seances.json.'); }
  afficher();
  sync.synchroniser();
});

vue.addEventListener('submit', async e => {
  e.preventDefault();
  const bouton = e.target.querySelector('button');
  bouton.textContent = 'Connexion…';
  try { await sync.connecter(Object.fromEntries(new FormData(e.target))); afficher(); }
  catch (erreur) { alert(erreur.message); bouton.textContent = 'Se connecter'; }
});

// Après une synchro, on redessine sauf pendant une saisie.
sync.initialiser(reglages, config.types, () => { if (!/^#(seance|chrono)/.test(location.hash) && !vue.querySelector('[data-connexion]')) afficher(); });
navigator.serviceWorker?.register('sw.js');

afficher();
sync.synchroniser();
