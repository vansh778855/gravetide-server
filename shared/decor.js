/**
 * What makes four walls a home: paint and paper, pictures, the heads of the great ones on
 * the wall, and how much comfort all of it adds up to. Codes travel over the wire and lie
 * in saved camps, so new entries only ever go to the end of a list.
 */
import { BOSS_ORDER, PIECES } from './rules.js';

/** Paint by code. 0 is the bare material. From PAPER on they are wallpapers. */
export const PAINTS = [
  { name: 'Bare', hex: '' },
  { name: 'Limewash', hex: '#cfc8b6' }, { name: 'Cream', hex: '#cdb88a' }, { name: 'Ochre', hex: '#b07f2e' }, { name: 'Terracotta', hex: '#9c5233' }, { name: 'Barn red', hex: '#7d2a20' },
  { name: 'Old rose', hex: '#a8716a' }, { name: 'Plum', hex: '#56344a' }, { name: 'Sage', hex: '#8a9574' }, { name: 'Forest', hex: '#3c5238' }, { name: 'Sea blue', hex: '#5f8a94' },
  { name: 'Navy', hex: '#2c3d57' }, { name: 'Slate', hex: '#6c7378' }, { name: 'Charcoal', hex: '#3a3a3b' }, { name: 'Soot', hex: '#1f1d1b' },
  { name: 'Red paper', hex: '#9b5046' }, { name: 'Green paper', hex: '#5d7352' }, { name: 'Blue paper', hex: '#5a7184' }, { name: 'Gold paper', hex: '#b09555' },
];
export const PAPER = 15;
/** Dollars for one side of one piece. Going back to bare costs nothing. */
export const paintCost = (c) => (c <= 0 ? 0 : c >= PAPER ? 10 : 5);
/** What takes colour: everything made of a building material, and cloth. */
export const takesPaint = (t) => !!PIECES[t] && (!PIECES[t].fixed || !!PIECES[t].dye);
const walls = (t) => PIECES[t]?.slot === 'E' && t !== 'fence' && t !== 'gate' && t !== 'barricade';
/** Two faces, each with a colour of its own? A wall has two sides, a floor is a ceiling from below. */
export const twoFaced = (t) => t === 'floor' || walls(t);
/** Paper is for walls. */
export const goodPaint = (t, c) => Number.isInteger(c) && c >= 0 && c < PAINTS.length && takesPaint(t) && (c < PAPER || walls(t));

export const PICTURES = ['The Light', 'Low Tide', 'Saltmercy', 'The Grand Ebbing', 'Captain Morrow', 'Mother Rot', 'The Pale Widow', 'Before the Storm', 'By the Fire'];
/** How many kinds of a thing there are to choose from. */
export const variants = (t) => (t === 'picture' ? PICTURES.length : t === 'trophy' ? BOSS_ORDER.length : 1);
/** The great ones a camp has beaten by this wave: one every tenth night. */
export const beaten = (wave) => Math.min(BOSS_ORDER.length, Math.max(0, Math.floor((wave - 1) / 10)));

export const COMFORT = ['Bare', 'Simple', 'Homely', 'Cosy', 'Grand'];
/** How homely the room round a point is, 0 to 4: a roof, different things in it, colour on the walls. */
export function comfort(build, x, y, z) {
  const kinds = new Set();
  let colour = 0;
  build.around(x - 7, z - 7, x + 7, z + 7, (p) => {
    if (Math.abs(p.cy - y) > 1.8 || Math.hypot(p.cx - x, p.cz - z) > 7) return;
    const h = PIECES[p.t].home;
    if (h === 'deco' || h === 'home') kinds.add(p.t);
    colour += (p.c ? 1 : 0) + (p.c2 ? 1 : 0);
  });
  if (build.ceiling(x, z, y + 1) > 1e8) return 0;
  const n = kinds.size + Math.min(3, Math.floor(colour / 3));
  return n >= 12 ? 4 : n >= 8 ? 3 : n >= 5 ? 2 : n >= 2 ? 1 : 0;
}
