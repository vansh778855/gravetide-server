/** Could this lone run have happened? Phones report their own nights, so the numbers at least have to add up. */
import { waveCount, isBossWave, DUSK_LEN, DAWN_LEN } from '../shared/rules.js';

const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** run: { w: nights held, k: kills, p: headshots, s: seconds played } */
export function plausible(run) {
  if (!run || !whole(run.w, 1, 500) || !whole(run.k, 0, 1e5) || !whole(run.p, 0, run.k) || !(run.s > 0 && run.s < 1e7)) return false;
  let most = 0, least = 0;
  for (let w = 1; w <= run.w + 1; w++) {
    const n = waveCount(w, 1);
    most += n * 1.7 + 56 + (isBossWave(w) ? 60 : 0); // swarm nights, sleepers by day, opened doors, a boss and his crew
    if (w <= run.w) least += DUSK_LEN + DAWN_LEN + Math.min(20, n * 0.42);
  }
  // nobody holds a night without most of the dead going down
  let floor = 0;
  for (let w = 1; w <= run.w; w++) floor += waveCount(w, 1) * 0.3;
  return run.k <= most && run.k >= floor && run.s >= least;
}
