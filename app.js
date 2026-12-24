import * as db from './store.js';
import { svgIcone } from './icones.js';
import * as sync from './sync.js';
import * as photos from './photos.js';
import { afficherChrono } from './chrono.js';
import { ecranCommu } from './commu.js';
import * as recap from './recap.js';
import { esc, enDate, jour, nb, regler, affiche, idDe, sansAccent } from './outils.js';

const config = await fetch('exercices.json', { cache: 'no-store' }).then(r => r.json());
const trophees = (await fetch('trophees.json', { cache: 'no-store' }).then(r => r.json()).catch(() => ({}))).trophees || [];
const reglages = await fetch('config.json', { cache: 'no-store' }).then(r => r.json());
regler(reglages.noms);
// Sur GitHub Pages, le compte se déduit de l'adresse.
const proprietaire = reglages.proprietaire || (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '');
db.migrer(config.fusions || {}, (reglages.renommages || {})[db.lire('proprietaireDonnees', null)] || {}, reglages.typesRetires || []);
const vue = document.getElementById('vue');
const ouverts = new Set();
let toutVoir = false;
let panneau = null; // 'lieu' ou 'potes' quand une liste est dépliée

const icone = nom => svgIcone(nom, 46);

const type = id => config.types.find(t => t.id === id) || { id, nom: id, icone: 'haltere' };
const exo = id => config.exercices.find(e => e.id === id) || { id, nom: id, champs: ['reps', 'poids'], types: [] };
const aujourdhui = () => new Date().toLocaleDateString('sv-SE');
const resume = e => e.series.filter(s => !s.echauffement).map(s =>
  s.poids !== undefined && s.reps !== undefined ? `${s.reps}×${nb(s.poids)}`
    : exo(e.id).champs.filter(c => s[c] !== undefined).map(c => `${nb(s[c])} ${config.champs[c].court || config.champs[c].nom.toLowerCase()}`).join(', ')
).join(' · ');
const serieVide = id => Object.fromEntries(exo(id).champs.map(c => [c, config.champs[c].defaut]));
const uniques = liste => [...new Set(liste.filter(Boolean))];

// Un exercice ajouté reprend les valeurs de la dernière fois.
// La première série d'un exercice de muscu (avec des répétitions, hors abdos) d'une séance du split est un échauffement.
function nouvelExo(id, seanceId, typeId) {
  const avant = db.dernierePerf(id, seanceId);
  const series = avant ? structuredClone(avant.series) : [serieVide(id)];
  const def = exo(id);
  if (type(typeId)?.split && !def.partout && def.champs.includes('reps') && series[0]) series[0].echauffement = true;
  return { id, fait: false, note: '', series };
}

function demarrer(typeId) {
  const enCours = db.toutes().find(s => !s.terminee && s.type === typeId);
  if (enCours) return location.hash = `seance/${enCours.id}`;
  const avant = db.derniereSeance(typeId);
  const id = `${Date.now()}`;
  db.ajouter({
    id, type: typeId, date: aujourdhui(), lieu: avant?.lieu || '', partenaires: [], terminee: false,
    exercices: (avant?.exercices || []).map(e => nouvelExo(e.id, id, typeId))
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
        <div class="ligne"><button class="etiquette" data-act="echauf" data-n="${n}" data-k="${k}" aria-label="Échauffement ou série">${serie.echauffement ? 'Échauffement' : 'Série ' + (e.series.slice(0, k + 1).filter(x => !x.echauffement).length)}</button>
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
  const puce = (p, on) => `<button class="puce ${on ? 'on' : ''}" data-act="pote" data-nom="${esc(p)}">${membres.includes(p) ? '@' : ''}${esc(affiche(p))}</button>`;
  const dispo = config.exercices.filter(e => (toutVoir || e.partout || e.types.includes(s.type)) && !s.exercices.some(x => x.id === e.id))
    .sort((x, y) => !!x.partout - !!y.partout);
  const tous = [...dispo, ...config.exercices.filter(e => !dispo.includes(e) && !s.exercices.some(x => x.id === e.id))];
  const tuile = e => `<button class="tuile exo${dispo.includes(e) ? '' : ' hors'}" data-act="ajoutexo" data-id="${e.id}" data-nom="${esc(sansAccent(e.nom))}">${icone(e.icone || type(e.types[0])?.icone || 'cardio')}<span>${esc(e.nom)}</span></button>`;
  vue.innerHTML = `<a class="doux" href="#${s.terminee ? 'histo' : 'new'}">← Retour</a><h1>${type(s.type).nom}</h1>
    <div class="carte">
      <label class="ligne"><span class="doux">Date</span><input type="date" data-info="date" value="${s.date}"></label>
      <button class="ligne large" data-act="panneau" data-p="lieu"><span class="doux">Lieu</span><span>${esc(s.lieu) || 'Où ça ?'} ▾</span></button>
      ${panneau === 'lieu' ? `<div class="puces">${lieux.map(l => `<button class="puce ${l === s.lieu ? 'on' : ''}" data-act="lieu" data-nom="${esc(l)}">${esc(l)}</button>`).join('')}
        <button class="puce" data-act="nvlieu">Nouveau lieu…</button></div>` : ''}
      <label class="ligne note"><span class="doux">Note</span><textarea rows="1" data-info="note" placeholder="Une remarque sur la séance" aria-label="Note de la séance">${esc(s.note || '')}</textarea></label>
      <div class="ligne"><span class="doux">Photo</span><span class="puces fin">
        <label class="puce">${s.photo ? 'Reprendre' : 'Prendre'}<input type="file" accept="image/*" capture="environment" hidden data-photo></label>
        <label class="puce">Galerie<input type="file" accept="image/*" hidden data-photo></label></span></div>
      ${s.photo ? `<div class="ligne"><img class="vignette" data-ph="moi" data-id="${s.id}" data-v="${s.photo}" alt="Photo de la séance"><button class="discret" data-act="photoretirer">Retirer la photo</button></div>` : ''}
      <div class="ligne"><span class="doux">Avec</span><span class="puces fin">${s.partenaires.map(p => puce(p, true)).join('')}
        <button class="puce" data-act="panneau" data-p="potes" aria-label="Ajouter un partenaire">+</button></span></div>
      ${panneau === 'potes' ? `<div class="puces">${potes.filter(p => !s.partenaires.includes(p)).map(p => puce(p)).join('')}
        <button class="puce" data-act="nvpote">Nouveau…</button></div>` : ''}
    </div>
    <h2>Sélectionnés</h2>
    ${s.exercices.map((e, n) => blocExo(s, e, n)).join('') || '<p class="doux">Choisis un exercice ci-dessous.</p>'}
    <h2>Ajouter un exercice</h2>
    <input class="recherche" type="search" placeholder="Chercher un exercice" aria-label="Chercher un exercice" data-recherche>
    <div class="grille">${tous.map(tuile).join('')}</div>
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
      <span class="doux">${jour(s.date, { weekday: 'short', day: 'numeric' })} · ${esc(s.lieu)} · ${esc(s.partenaires.map(affiche).join(', ') || 'Solo')}</span></span><span class="doux">Modifier</span></a>`;
  }).join('') || '<p class="doux">Rien pour l\'instant. Importe ton historique depuis l\'onglet Récap.</p>');
}

/* ---------- Publication : petite animation ---------- */
function celebrer(suite) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return suite();
  const f = document.createElement('div');
  f.className = 'fete';
  f.innerHTML = '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34"/><path d="M25 41l11 11 20-23"/></svg><p>Séance enregistrée</p>';
  document.body.append(f);
  setTimeout(() => { f.classList.add('sort'); suite(); }, 1300);
  setTimeout(() => f.remove(), 1750);
}

/* ---------- Navigation et actions ---------- */
function afficher() {
  const [page, id, cible] = (location.hash.slice(1) || 'new').split('/');
  document.querySelectorAll('nav a:not(.plus)').forEach(a => a.classList.toggle('actif', a.hash === '#' + page));
  if (page === 'seance') ecranSeance(id);
  else if (page === 'histo') ecranHisto();
  else if (page === 'recap') recap.ecranRecap(vue, { db, type, exo, trophees, membres: reglages.membres });
  else if (page === 'commu') {
    if (id !== 'ami') ecranCommu(vue, proprietaire, reglages.version, { type, sous: id, taille: reglages.tailleFil || 8, diagnostic: !!reglages.diagnostic });
    else if (sync.infos()?.amis?.includes(decodeURIComponent(cible || ''))) {          // récap d'un ami : seulement si l'amitié est acceptée
      const ami = decodeURIComponent(cible);
      recap.ecranRecap(vue, { db: sync.visiteur(ami), type, exo, visiteur: ami, trophees, membres: reglages.membres });
    } else location.hash = 'commu/amis';
  }
  else if (page === 'chrono') afficherChrono(vue, config.chrono);
  else ecranNouvelle();
}
addEventListener('hashchange', () => {
  ouverts.clear(); toutVoir = false; panneau = null;
  if (Object.keys(db.enAttente()).length || location.hash.startsWith('#commu')) sync.synchroniser();
  afficher(); scrollTo(0, 0);
});

const courante = () => db.trouver(location.hash.split('/')[1]);
const lire = v => { const x = parseFloat(v.replace(',', '.')); return Number.isFinite(x) ? x : undefined; };

const actions = {
  demarrer: d => demarrer(d.id),
  exporter: () => db.exporter(),
  courbe: d => recap.choisir(d.id),
  records: () => recap.basculerRecords(),
  amiAjouter: d => sync.ajouterAmi(d.p),
  amiRefuser: d => sync.refuserAmi(d.p),
  amiAnnuler: d => sync.annulerAmi(d.p),
  amiSupprimer: d => { if (confirm(`Retirer ${affiche(d.p)} de tes amis ?`)) sync.refuserAmi(d.p); },
  synchro: () => { sync.synchroniser(); },
  diag: () => { sync.diagnostiquer(); },
  deconnexion: () => sync.deconnecter(),
  // Vide le cache du téléphone et recharge : récupère la dernière version publiée.
  maj: async () => {
    try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {}
    try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
    location.reload();
  },
  ouvrir: d => ouverts.has(+d.n) ? ouverts.delete(+d.n) : ouverts.add(+d.n),
  ajoutexo: (d, s) => { s.exercices.push(nouvelExo(d.id, s.id, s.type)); ouverts.add(s.exercices.length - 1); },
  otexo: (d, s) => { s.exercices.splice(+d.n, 1); ouverts.clear(); },
  serie: (d, s) => { const e = s.exercices[d.n]; e.series.push({ ...(e.series.at(-1) || serieVide(e.id)), echauffement: undefined }); },
  echauf: (d, s) => { const serie = s.exercices[d.n].series[d.k]; serie.echauffement = serie.echauffement ? undefined : true; },
  otserie: (d, s) => s.exercices[d.n].series.splice(+d.k, 1),
  pas: (d, s) => {
    const serie = s.exercices[d.n].series[d.k];
    serie[d.c] = Math.max(0, Math.round(((serie[d.c] || 0) + d.d * config.champs[d.c].pas) * 100) / 100);
    s.exercices[d.n].fait = true;
  },
  valider: (d, s) => { s.exercices[d.n].fait = true; ouverts.delete(+d.n); },
  pote: (d, s) => s.partenaires = s.partenaires.includes(d.nom) ? s.partenaires.filter(p => p !== d.nom) : [...s.partenaires, d.nom],
  nvpote: (d, s) => { const saisi = prompt('Prénom du partenaire')?.trim(); const nom = saisi && idDe(saisi); if (nom && !s.partenaires.includes(nom)) s.partenaires.push(nom); },
  toutvoir: () => toutVoir = !toutVoir,
  panneau: d => panneau = panneau === d.p ? null : d.p,
  lieu: (d, s) => { s.lieu = d.nom; panneau = null; },
  nvlieu: (d, s) => { const nom = prompt('Nom du lieu')?.trim(); if (nom) { s.lieu = nom; panneau = null; } },
  terminer: (d, s) => {
    const vides = s.exercices.filter(e => !e.fait).length;
    if (vides && !confirm(`${vides} exercice(s) non validé(s) seront retirés. Terminer ?`)) return;
    s.exercices = s.exercices.filter(e => e.fait);
    s.terminee = true;
    s.publieLe = Date.now(); // horodatage caché : classe les séances d'un même jour, jamais affiché
    db.sauver();
    db.marquer(s.id);
    celebrer(() => location.hash = 'histo');
  },
  photoretirer: (d, s) => { s.photo = undefined; photos.retirer(s.id); },
  supprimer: (d, s) => {
    if (!confirm('Supprimer cette séance ?')) return;
    photos.retirer(s.id);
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
  if (s?.terminee && !['ouvrir', 'toutvoir', 'panneau', 'courbe', 'records', 'supprimer', 'terminer'].includes(b.dataset.act)) db.marquer(s.id);
  afficher();
});

// La saisie au clavier enregistre sans redessiner, pour garder le focus.
vue.addEventListener('input', e => {
  const el = e.target, d = el.dataset, s = courante();
  if (!s) return;
  if (el.matches('[data-recherche]')) {                    // filtre à la volée : toute la liste, pas seulement la séance
    const q = sansAccent(el.value.trim()), grille = vue.querySelector('.grille');
    grille.classList.toggle('cherche', !!q);
    grille.querySelectorAll('.tuile').forEach(t => t.hidden = !!q && !t.dataset.nom.includes(q));
    return;
  }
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
  if (e.target.matches('[data-photo]')) {
    const s = courante(), fichier = e.target.files[0];
    if (!s || !fichier) return;
    try {
      await photos.garder(s.id, await photos.reduire(fichier));
      s.photo = Date.now(); db.sauver();
      if (s.terminee) { db.marquer(s.id); sync.synchroniser(); }
    } catch { alert('Photo illisible : essaie une autre image.'); }
    afficher();
    return;
  }
  if (!e.target.matches('[data-import]')) return;
  try {
    const { ajoutees, ignorees } = await db.importer(e.target.files[0]);
    alert(ajoutees ? `${ajoutees} séance${ajoutees > 1 ? 's' : ''} ajoutée${ajoutees > 1 ? 's' : ''}${ignorees ? `, ${ignorees} déjà présente${ignorees > 1 ? 's' : ''}` : ''}.` : 'Rien à ajouter : tout est déjà dans l\'appli.');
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
// Android garde souvent l'appli en mémoire : au retour, on la recharge si une version plus récente est publiée.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  try {
    const v = (await fetch('config.json', { cache: 'no-store' }).then(r => r.json())).version;
    if (v && v !== reglages.version) { location.reload(); return; }
  } catch {}
  sync.synchroniser();                                   // au retour dans l'appli : amis et séances à jour
});

// Les photos se chargent après l'affichage (la mienne : le téléphone ; un ami : les logs, puis la mémoire de l'appareil).
async function remplirPhotos() {
  for (const img of vue.querySelectorAll('img[data-ph]:not([src])')) {
    const url = await sync.photo(img.dataset.ph, img.dataset.id, img.dataset.v);
    if (!img.isConnected) continue;
    if (url) img.src = url; else img.classList.add('vide');
  }
}
new MutationObserver(remplirPhotos).observe(vue, { childList: true, subtree: true });
vue.addEventListener('click', e => {                      // toucher une miniature : la photo en grand, toucher pour fermer
  const i = e.target.closest('img.vignette[src]');
  if (!i) return;
  const v = document.createElement('div');
  v.className = 'visionneuse';
  v.innerHTML = `<img src="${i.src}" alt="${esc(i.alt)}">`;
  v.onclick = () => v.remove();
  document.body.append(v);
});

afficher();
sync.synchroniser();
