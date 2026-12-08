// Chrono travail / repos. Pas de repos après le dernier tour.
let formats = [], i = 0, total = 10, tour = 1, repos = false, reste = 0, fin = 0, timer = null, termine = false;
let audio, verrou, racine;

const duree = () => repos ? formats[i].repos : formats[i].travail;

function bip(freq, sec = .15) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = freq; g.gain.value = .4;
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + sec);
}
function arreter() { clearInterval(timer); timer = null; verrou?.release().catch(() => {}); verrou = null; }
function raz() { arreter(); tour = 1; repos = false; termine = false; reste = formats[i].travail; }

function tic() {
  const r = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
  if (r === reste) return;
  reste = r;
  if (reste > 0) { if (reste <= 3) bip(660); }
  else if (!repos && tour >= total) { termine = true; arreter(); bip(990, .8); }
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

function dessiner() {
  if (!racine?.querySelector('.rond')) return;
  const min = repos ? tour + 1 : tour;
  total = Math.max(total, min);
  racine.querySelector('.puces').innerHTML = formats.map((f, n) => `<button class="puce ${n === i ? 'on' : ''}" data-f="${n}">${f.nom}</button>`).join('');
  racine.querySelector('[data-total]').textContent = total;
  racine.querySelector('.rond').classList.toggle('repos', repos);
  racine.querySelector('.rond').innerHTML = `<b>${termine ? 'Terminé !' : repos ? 'Pause' : 'Travail'}</b>
    <strong>${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}</strong><span>Tour ${tour} / ${total}</span>`;
  racine.querySelector('[data-go]').textContent = termine ? 'Recommencer' : timer ? 'Pause' : 'Démarrer';
}

export function afficherChrono(el, config) {
  if (!formats.length) { formats = config; reste = formats[0].travail; }
  el.innerHTML = `<div><h1>Chrono</h1></div><div class="puces"></div>
    <div class="carte ligne"><span>Nombre de tours</span><span>
      <button class="puce" data-t="-1" aria-label="Un tour de moins">−</button> <b data-total></b>
      <button class="puce" data-t="1" aria-label="Un tour de plus">+</button></span></div>
    <div class="rond"></div><button class="gros" data-go></button><button class="discret" data-raz>Réinitialiser</button>`;
  racine = el.firstElementChild.parentElement;
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    if (!termine) total = Math.max(repos ? tour + 1 : tour, total + Number(b.dataset.t));
    dessiner();
  });
  el.querySelector('.puces').onclick = e => { if (e.target.dataset.f) { i = Number(e.target.dataset.f); raz(); dessiner(); } };
  el.querySelector('[data-go]').onclick = async () => { await basculer(); dessiner(); };
  el.querySelector('[data-raz]').onclick = () => { raz(); dessiner(); };
  dessiner();
}
