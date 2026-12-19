// Amitiés, calculées à partir du fichier <pseudo>/amis.json de chacun (pas de serveur).
//   ajoutes[x] : j'ai ajouté x (demande envoyée, ou demande de x acceptée), avec l'heure
//   refuses[x] : j'ai refusé x ou je l'ai retiré de mes amis, avec l'heure
// Deux personnes sont amies quand chacune a ajouté l'autre après le dernier refus.
export const vide = () => ({ ajoutes: {}, refuses: {} });
export const normal = f => ({ ajoutes: { ...(f?.ajoutes || {}) }, refuses: { ...(f?.refuses || {}) } });

export function relations(pseudo, moi, autres) {
  let nettoye = false;
  // Une demande refusée par l'autre (ou une amitié qu'il a retirée) disparaît de mon côté.
  for (const x of Object.keys(moi.ajoutes)) {
    if ((autres[x]?.refuses?.[pseudo] || 0) >= moi.ajoutes[x]) { delete moi.ajoutes[x]; nettoye = true; }
  }
  const amis = [], recues = [], envoyees = [];
  for (const [x, f] of Object.entries(autres)) {
    const a = moi.ajoutes[x], b = f.ajoutes?.[pseudo], r = moi.refuses[x] || 0;
    if (a && b && b > r) amis.push(x);
    else if (b && b > r) recues.push(x);
    else if (a) envoyees.push(x);
  }
  return { amis: amis.sort(), recues: recues.sort(), envoyees: envoyees.sort(), nettoye };
}

// Heure d'une action : toujours postérieure à ce que l'autre a déjà écrit (horloges de téléphones légèrement décalées).
export const heure = apres => Math.max(Date.now(), (apres || 0) + 1);
