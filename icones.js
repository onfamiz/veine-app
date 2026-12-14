// Icônes en trait fin (viewBox 48×48), partagées par les tuiles et les trophées.
export const ICONES = {
  haltere: 'M6 20v8M12 15v18M36 15v18M42 20v8M12 24h24',
  venus: 'M24 6a10 10 0 1 0 0 20a10 10 0 0 0 0-20zM24 26v16M17 35h14',
  dos: 'M10 8c4 4 8 4 14 4s10 0 14-4c0 14-6 20-8 32H18C16 28 10 22 10 8zM24 12v28',
  epaules: 'M18 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M8 40c0-12 7-18 16-18s16 6 16 18M15 40v-8M33 40v-8',
  bras: 'M10 40c8 4 22 2 28-8 2-6-4-12-10-8l-8 2-2-14 6-4-8-2-6 6c-2 10-2 20 0 28z',
  jambes: 'M18 6l-2 18 4 18M30 6l2 18-4 18M18 6h12M14 42h6M28 42h6',
  abdos: 'M14 8h20v26c-4 6-16 6-20 0zM24 8v32M14 18h20M14 28h20',
  boxe: 'M14 30V16a8 8 0 0 1 8-8h8a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H14zM14 32h18v8H14zM14 18h-3a5 5 0 0 0 0 10h3',
  cardio: 'M6 26h8l5-12 9 24 5-12h9',
  course: 'M27 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 22l10-6 8 6 8 2M22 16l-2 14 10 6-2 8M20 30l-6 8H8',
  circuit: 'M12 18a14 14 0 0 1 24 0M36 8v10H26M36 30a14 14 0 0 1-24 0M12 40V30h10',
  reeduc: 'M18 8h12v10h10v12H30v10H18V30H8V18h10z',
  communaute: 'M16 22a6 6 0 1 0 0-12a6 6 0 0 0 0 12zM4 40c0-8 5-12 12-12s12 4 12 12M32 20a5 5 0 1 0 0-10M34 28c6 1 10 5 10 12',
  pilier: 'M14 10h20M16 14h16M18 14v22M30 14v22M14 38h20M12 42h24',
  centurion: 'M24 6l14 5v12c0 9-6 15-14 19C16 38 10 32 10 23V11zM24 16v14M18 22l6-6 6 6',
  triple: 'M8 40V30M20 40V20M32 40V10M6 42h38',
  metronome: 'M16 42L20 8h8l4 34zM24 34L32 14M14 42h20',
  increvable: 'M24 24C20 18 18 16 14 16a8 8 0 0 0 0 16c4 0 6-2 10-8C28 30 30 32 34 32a8 8 0 0 0 0-16c-4 0-6 2-10 8z',
  binome: 'M15 20a5 5 0 1 0 0-10a5 5 0 0 0 0 10zM33 20a5 5 0 1 0 0-10a5 5 0 0 0 0 10zM5 40c0-7 4-11 10-11s10 4 10 11M23 40c0-7 4-11 10-11s10 4 10 11',
  bande: 'M24 22a6 6 0 1 0 0-12a6 6 0 0 0 0 12zM12 40c0-8 5-12 12-12s12 4 12 12M8 24a4 4 0 1 0 0-8M40 24a4 4 0 1 0 0-8M4 36c0-5 2-8 6-9M44 36c0-5-2-8-6-9',
  calendrier: 'M10 12h28v28H10zM10 20h28M17 8v8M31 8v8M24 26v10M19 31h10',
  piscine: 'M10 14a4 4 0 1 0 8 0a4 4 0 1 0-8 0M16 20l12-3 8 7M4 32c4-4 8-4 12 0s8 4 12 0 8-4 12 0M4 41c4-4 8-4 12 0s8 4 12 0 8-4 12 0',
  escalade: 'M3 42L17 14l9 16 6-9 13 21zM13 25l4 3 5-4M33 21l3 4',
  flocon: 'M24 6v36M8 15l32 18M8 33l32-18M19 8l5 5l5-5M19 40l5-5l5 5'
};

export const svgIcone = (nom, taille = 46) => `<svg aria-hidden="true" width="${taille}" height="${taille}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONES[nom] || ICONES.haltere}"/></svg>`;
