// Photos de séance : réduites sur le téléphone, rangées à part des séances (IndexedDB), jamais dans le code.
import { ENV } from './store.js';

const ouvrir = () => new Promise((ok, ko) => {
  const r = indexedDB.open(`veine-photos-${ENV}`, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('p');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
const tx = async (mode, f) => {
  const base = await ouvrir();
  return new Promise((ok, ko) => { const t = base.transaction('p', mode), r = f(t.objectStore('p')); t.oncomplete = () => ok(r?.result); t.onerror = () => ko(t.error); });
};
export const locale = id => tx('readonly', s => s.get(id)).catch(() => null);   // la photo de MA séance, sur ce téléphone
export const garder = (id, blob) => tx('readwrite', s => s.put(blob, id));
export const retirer = id => tx('readwrite', s => s.delete(id)).catch(() => {});

// Une photo de téléphone pèse 3 à 6 Mo : on la ramène à 1280 px de large au plus, environ 150 Ko.
export async function reduire(fichier, max = 1280) {
  let image;
  try { image = await createImageBitmap(fichier, { imageOrientation: 'from-image' }); } catch { image = await createImageBitmap(fichier); }
  const k = Math.min(1, max / Math.max(image.width, image.height));
  const toile = document.createElement('canvas');
  toile.width = Math.round(image.width * k); toile.height = Math.round(image.height * k);
  toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
  let blob;
  for (const q of [0.75, 0.6, 0.5, 0.4]) { blob = await new Promise(ok => toile.toBlob(ok, 'image/jpeg', q)); if (blob.size < 220000) break; }
  return blob;
}

// Photos des amis : identifiées par leur empreinte GitHub, donc jamais périmées. Gardées pour être lues hors ligne.
const CACHE = 'veine-photos';
export async function enCache(sha) { try { return await (await (await caches.open(CACHE)).match(`/photo/${sha}`))?.blob() ?? null; } catch { return null; } }
export async function mettreEnCache(sha, blob) { try { await (await caches.open(CACHE)).put(`/photo/${sha}`, new Response(blob)); } catch {} }
