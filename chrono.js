// Chrono travail / repos (pas de repos après le dernier tour, sauf format « reposFinal »)
// ou simple minuteur (format avec « minuteur » : une durée réglable, sans tours).
let formats = [], i = 0, total = 10, tour = 1, repos = false, reste = 0, fin = 0, timer = null, termine = false;
let audio, verrou, racine;

const duree = () => repos ? formats[i].repos : formats[i].travail;
const simple = () => formats[i].minuteur != null;
const debut = () => simple() ? formats[i].minuteur : formats[i].travail;
const minimum = () => repos && !formats[i].reposFinal ? tour + 1 : tour;   // tours déjà entamés
const fini = () => simple() || (tour >= total && repos === !!formats[i].reposFinal);
const hms = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function bip(freq, sec = .15) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = freq; g.gain.value = .4;
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + sec);
}
function arreter() { clearInterval(timer); timer = null; verrou?.release().catch(() => {}); verrou = null; }
function raz() { arreter(); tour = 1; repos = false; termine = false; reste = debut(); }

function tic() {
  const r = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
  if (r === reste) return;
  reste = r;
  if (reste > 0) { if (reste <= 3) bip(660); }
  else if (fini()) { termine = true; arreter(); bip(990, .8); }
  else {
    if (repos) tour++;
    repos = !repos;
    reste = duree();
    fin = Date.now() + reste * 1000;
    bip(990, .4);
  }
  dessiner();
}

async function basculer() {
  if (termine) raz();
  else if (timer) arreter();
  else {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    fin = Date.now() + reste * 1000;
    timer = setInterval(tic, 200);
    verrou = await navigator.wakeLock?.request('screen').catch(() => null);
  }
}

const reglageTours = () => `<div class="carte ligne"><span>Nombre de tours</span><span>
    <button class="puce" data-t="-1" aria-label="Un tour de moins">−</button> <b>${total}</b>
    <button class="puce" data-t="1" aria-label="Un tour de plus">+</button></span></div>`;
const PRESETS = [60, 120, 180, 300];
const reglageMinuteur = () => `<div class="carte ligne"><span>Durée</span><span>
    <button class="puce" data-d="-1" aria-label="Moins de temps" ${timer ? 'disabled' : ''}>−</button> <b>${hms(formats[i].minuteur)}</b>
    <button class="puce" data-d="1" aria-label="Plus de temps" ${timer ? 'disabled' : ''}>+</button></span></div>
  <div class="puces">${PRESETS.map(p => `<button class="puce ${p === formats[i].minuteur ? 'on' : ''}" data-p="${p}" ${timer ? 'disabled' : ''}>${p / 60} min</button>`).join('')}</div>`;

function dessiner() {
  if (!racine?.querySelector('.rond')) return;
  const s = simple();
  if (!s) total = Math.max(total, minimum());
  racine.querySelector('.reglage').innerHTML = s ? reglageMinuteur() : reglageTours();
  racine.querySelector('.formats').innerHTML = formats.map((f, n) => `<button class="puce ${n === i ? 'on' : ''}" data-f="${n}">${f.nom}</button>`).join('');
  racine.querySelector('.rond').classList.toggle('repos', repos);
  racine.querySelector('.rond').innerHTML = `<b>${termine ? 'Terminé !' : s ? 'Minuteur' : repos ? 'Pause' : 'Travail'}</b>
    <strong>${hms(reste)}</strong><span>${s ? '&nbsp;' : `Tour ${tour} / ${total}`}</span>`;
  racine.querySelector('[data-go]').textContent = termine ? 'Recommencer' : timer ? 'Pause' : 'Démarrer';
}

export function afficherChrono(el, config) {
  if (!formats.length) { formats = config; reste = debut(); }
  el.innerHTML = `<div><h1>Chrono</h1></div><div class="puces formats"></div><div class="reglage"></div>
    <div class="rond"></div><button class="gros" data-go></button><button class="discret" data-raz>Réinitialiser</button>`;
  racine = el.firstElementChild.parentElement;
  el.querySelector('.reglage').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.t) { if (!termine) total = Math.max(minimum(), total + Number(b.dataset.t)); }
    else if (b.dataset.d) formats[i].minuteur = Math.max(15, formats[i].minuteur + Number(b.dataset.d) * (formats[i].pas || 15));
    else if (b.dataset.p) formats[i].minuteur = Number(b.dataset.p);
    if (!b.dataset.t) raz();
    dessiner();
  };
  el.querySelector('.formats').onclick = e => { if (e.target.dataset.f) { i = Number(e.target.dataset.f); raz(); dessiner(); } };
  el.querySelector('[data-go]').onclick = async () => { await basculer(); dessiner(); };
  el.querySelector('[data-raz]').onclick = () => { raz(); dessiner(); };
  dessiner();
}
