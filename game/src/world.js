// Aurora Post world data: the fjord, its villages and the ring course.
// Everything is generated from a seed so a run is reproducible, and every
// object lives in "course space": x across the fjord (-70..70), y altitude
// above the water (0..100), z distance along the route from the start.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The fjord bends gently; this is the centreline of the water at distance z.
export function riverCentre(z) {
  return Math.sin(z * 0.0016) * 33 + Math.sin(z * 0.00043 + 1.7) * 21;
}

// Snowy bank height at a point: flat water near the centreline, rising
// pine slopes, then the mountain walls that box the course in.
export function groundHeight(x, z) {
  const d = Math.abs(x - riverCentre(z));
  if (d < 30) return 0; // open water
  const slope = (d - 30) / 72;
  const ridge = Math.sin(z * 0.011 + x * 0.13) * 2.0 + Math.sin(z * 0.004 - x * 0.05) * 2.6;
  return Math.min(38, Math.max(0, Math.pow(slope, 1.55) * 38 + ridge * slope));
}

export const RING_COUNT = 10;
export const RING_RADIUS = 11;
export const COURSE_END = 5200;

// The ten delivery rings, each moored over a village that is waiting for
// its mail. Names are invented hamlets along the fjord.
const VILLAGES = [
  'Skerrywick', 'Lomvik', 'Tern Holm', 'Brineford', 'Kittiwake',
  'Ostervik', 'Marrow Bay', 'Helle Sound', 'Grimsby Holm', 'Aurora Field',
];

export function buildCourse(seed = 7) {
  const rng = makeRng(seed);
  const rings = [];
  let x = 0;
  let y = 42;
  for (let i = 0; i < RING_COUNT; i++) {
    const z = 520 + i * 460 + rng() * 60;
    // Wander, but never so far that the next ring is unreachable.
    x = clamp(x + (rng() * 2 - 1) * 34, -44, 44);
    y = clamp(y + (rng() * 2 - 1) * 22, 24, 68);
    rings.push({
      index: i,
      x: x + riverCentre(z) * 0.35,
      y,
      z,
      r: RING_RADIUS,
      village: VILLAGES[i],
      state: 'waiting', // waiting | next | passed | missed
      spin: rng() * Math.PI * 2,
    });
  }
  rings[0].state = 'next';

  // Rock spires and storm cells to thread between the rings.
  const spires = [];
  for (let i = 0; i < 26; i++) {
    const z = 340 + i * 185 + rng() * 90;
    const side = rng() < 0.5 ? -1 : 1;
    spires.push({
      x: riverCentre(z) + side * (36 + rng() * 34),
      z,
      h: 26 + rng() * 34,
      w: 5 + rng() * 5,
      seed: rng() * 10,
    });
  }
  const storms = [];
  for (let i = 0; i < 9; i++) {
    const z = 800 + i * 500 + rng() * 220;
    storms.push({
      x: (rng() * 2 - 1) * 42,
      y: 34 + rng() * 34,
      z,
      r: 17 + rng() * 7,
      seed: rng() * 10,
    });
  }

  // Villages: clusters of lit houses on both banks, plus a lighthouse.
  const villages = [];
  for (let i = 0; i < 14; i++) {
    const z = 260 + i * 380 + rng() * 140;
    const side = i % 2 === 0 ? -1 : 1;
    const cx = riverCentre(z) + side * (37 + rng() * 10);
    const houses = [];
    const n = 5 + Math.floor(rng() * 6);
    for (let h = 0; h < n; h++) {
      houses.push({
        dx: (rng() * 2 - 1) * 13,
        dz: (rng() * 2 - 1) * 26,
        w: 5.2 + rng() * 3.4,
        h: 4.0 + rng() * 3.0,
        lit: 0.55 + rng() * 0.45,
        hue: rng(),
      });
    }
    villages.push({ x: cx, z, houses, side });
  }
  const lighthouse = { x: riverCentre(3050) - 34, z: 3050, h: 30 };

  // Pine trees scattered on the slopes, precomputed for cheap drawing.
  const pines = [];
  for (let i = 0; i < 420; i++) {
    const z = rng() * COURSE_END;
    const side = rng() < 0.5 ? -1 : 1;
    const x = riverCentre(z) + side * (33 + rng() * 42);
    pines.push({ x, z, s: 2.6 + rng() * 3.4, tone: rng() });
  }
  pines.sort((a, b) => a.z - b.z);

  // Stars, fixed in the sky dome.
  const stars = [];
  for (let i = 0; i < 340; i++) {
    stars.push({
      a: rng() * Math.PI * 2,
      e: Math.pow(rng(), 1.6) * 0.95 + 0.04,
      s: 0.6 + rng() * 1.7,
      tw: rng() * Math.PI * 2,
    });
  }

  return { rings, spires, storms, villages, lighthouse, pines, stars, end: COURSE_END };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Smoothstep easing used all over the renderer.
export function ease(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}
