// Aurora Post — night mail over the fjord.
// Fly the little cream-and-crimson mail plane through ten golden rings
// moored over ten villages, then land at Aurora Field before dawn.
// Steering: arrow keys / WASD bank and pitch, Shift boosts, Space brakes,
// C swaps chase and cockpit views, P pauses, M mutes, and the mouse
// steers gently toward wherever you point it. ?shot=title|flight|cockpit|win
// poses the game for its screenshots; ?autopilot=1 flies the route itself.
import { buildCourse, clamp, lerp, groundHeight, COURSE_END } from './world.js';
import { drawScene } from './render.js';
import { Sound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shotMode = params.get('shot');
const autopilot = params.get('autopilot') === '1';
const sound = new Sound();

let W = 1280;
let H = 720;
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
}
window.addEventListener('resize', resize);
resize();

const TIME_LIMIT = 210; // seconds until dawn
const state = {
  mode: 'title', // title | flying | paused | won | crashed
  camera: 'chase',
  t: 0,
  elapsed: 0,
  course: buildCourse(seed),
  plane: freshPlane(),
  score: 0,
  ringsDone: 0,
  bullseyes: 0,
  hull: 100,
  fuel: 0.92,
  timeLeft: TIME_LIMIT,
  message: '',
  messageColour: '#ffe3a3',
  messageT: 0,
  shake: 0,
  hurtFlash: 0,
  boosting: false,
  particles: [],
  snow: makeSnow(),
  best: Number(localStorage.getItem('aurora-post-best') || 0),
  grade: '',
  endTitle: '',
  endLine: '',
  stormCooldown: 0,
  scrapeCooldown: 0,
};

function freshPlane() {
  return {
    x: 0, y: 44, z: 0,
    vx: 0, vy: 0,
    speed: 74, // knots, for the HUD; world speed derives from it
    roll: 0, pitch: 0,
    heading: 352,
  };
}

function makeSnow() {
  const flakes = [];
  for (let i = 0; i < 130; i++) {
    flakes.push({
      x: Math.random(), y: Math.random(),
      s: 0.8 + Math.random() * 2.1,
      fall: 0.5 + Math.random() * 1.1,
      drift: (Math.random() * 2 - 1) * 14,
      a: 0.25 + Math.random() * 0.6,
    });
  }
  return flakes;
}

function reset() {
  state.course = buildCourse(seed);
  state.plane = freshPlane();
  state.score = 0;
  state.ringsDone = 0;
  state.bullseyes = 0;
  state.hull = 100;
  state.fuel = 0.92;
  state.timeLeft = TIME_LIMIT;
  state.elapsed = 0;
  state.message = '';
  state.messageT = 0;
  state.shake = 0;
  state.hurtFlash = 0;
  state.particles = [];
  state.grade = '';
}

function announce(text, colour = '#ffe3a3') {
  state.message = text;
  state.messageColour = colour;
  state.messageT = 3.0;
  statusEl.textContent = text;
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false, seen: -10 };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter' || k === ' ') {
    if (state.mode === 'title' || state.mode === 'won' || state.mode === 'crashed') startFlight();
  }
  if (k === 'c' && state.mode === 'flying') {
    state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    announce(state.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', '#9fe8ff');
  }
  if (k === 'p') {
    if (state.mode === 'flying') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'flying';
  }
  if (k === 'm') announce(sound.toggleMute() ? 'Sound off' : 'Sound on', '#9fe8ff');
  if (k === 'r' && state.mode !== 'title') startFlight();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX / W;
  mouse.y = e.clientY / H;
  mouse.active = true;
  mouse.seen = state.t;
});
canvas.addEventListener('pointerdown', () => {
  sound.ensure();
  if (state.mode === 'title' || state.mode === 'won' || state.mode === 'crashed') startFlight();
});

function startFlight() {
  reset();
  state.mode = 'flying';
  sound.ensure();
  sound.click();
  announce('✉ Skerrywick is waiting — thread the golden ring!', '#ffd166');
}

// ---------------------------------------------------------------- flying
function steer(dt) {
  const plane = state.plane;
  let bank = 0;
  let climb = 0;
  if (keys.has('arrowleft') || keys.has('a')) bank -= 1;
  if (keys.has('arrowright') || keys.has('d')) bank += 1;
  if (keys.has('arrowup') || keys.has('w')) climb += 1;
  if (keys.has('arrowdown') || keys.has('s')) climb -= 1;

  if (autopilot) {
    const target = nextTarget();
    bank = clamp((target.x - plane.x) / 26, -1, 1);
    climb = clamp((target.y - plane.y) / 18, -1, 1);
  } else if (bank === 0 && climb === 0 && mouse.active && state.t - mouse.seen < 4) {
    bank = clamp((mouse.x - 0.5) * 2.6, -1, 1);
    climb = clamp((0.46 - mouse.y) * 2.4, -1, 1);
  }

  state.boosting = keys.has('shift') || (autopilot && state.timeLeft < 60);
  const braking = keys.has(' ');
  const targetSpeed = state.boosting ? 128 : braking ? 46 : 78;
  plane.speed = lerp(plane.speed, targetSpeed, 1 - Math.exp(-dt * 0.9));

  const authority = clamp(plane.speed / 80, 0.55, 1.5);
  plane.vx = lerp(plane.vx, bank * 34 * authority, 1 - Math.exp(-dt * 2.6));
  plane.vy = lerp(plane.vy, climb * 21 * authority, 1 - Math.exp(-dt * 2.8));
  plane.roll = lerp(plane.roll, bank * 0.62, 1 - Math.exp(-dt * 4.2));
  plane.pitch = lerp(plane.pitch, climb * 0.34 - (state.boosting ? 0.05 : 0),
    1 - Math.exp(-dt * 3.6));
  plane.heading = 352 + plane.vx * 0.55;
  return { bank, climb };
}

function nextTarget() {
  const ring = state.course.rings.find((r) => r.state === 'next');
  if (ring) return ring;
  return { x: 0, y: 16, z: COURSE_END + 120 };
}

function update(dt) {
  state.t += dt;
  if (state.messageT > 0) state.messageT -= dt;
  state.shake = Math.max(0, state.shake - dt * 1.8);
  state.hurtFlash = Math.max(0, state.hurtFlash - dt * 1.6);
  updateParticles(dt);

  if (state.mode === 'title') {
    // A gentle idle drift behind the title panel.
    state.plane.z += dt * 26;
    state.plane.x = Math.sin(state.t * 0.24) * 13;
    state.plane.y = 46 + Math.sin(state.t * 0.4) * 4;
    state.plane.roll = Math.cos(state.t * 0.24) * 0.16;
    if (state.plane.z > 2600) state.plane.z = 0;
    return;
  }
  if (state.mode !== 'flying') return;

  state.elapsed += dt;
  state.timeLeft -= dt;
  state.fuel = Math.max(0, state.fuel - dt * (state.boosting ? 0.0045 : 0.0022));
  const plane = state.plane;
  const prevZ = plane.z;
  steer(dt);
  const worldSpeed = plane.speed * 1.02; // knots to course units per second
  plane.z += worldSpeed * dt;
  plane.x = clamp(plane.x + plane.vx * dt, -78, 78);
  plane.y += plane.vy * dt;
  plane.y = clamp(plane.y, 3, 96);

  // Gentle turbulence near the mountain walls.
  const wallDist = Math.abs(plane.x);
  if (wallDist > 64) {
    plane.x += Math.sin(state.t * 7) * dt * 3;
    if (state.scrapeCooldown <= 0) {
      announce('Too close to the mountain wall!', '#ff9a8a');
      state.scrapeCooldown = 4;
    }
  }
  state.scrapeCooldown -= dt;
  state.stormCooldown -= dt;

  checkRings(prevZ);
  checkHazards(dt);
  checkGround();
  sound.update(clamp((plane.speed - 40) / 95, 0, 1), true);

  if (state.timeLeft <= 0 && state.mode === 'flying') {
    finish(false, 'DAWN BROKE FIRST', 'the last villages will get their letters tomorrow night.');
  }
  if (plane.z >= COURSE_END + 160 && state.mode === 'flying') {
    if (state.ringsDone >= 7) finish(true);
    else finish(false, 'LANDED, BUT LIGHT',
      `only ${state.ringsDone} of ten villages got their mail tonight.`);
  }
}

function checkRings(prevZ) {
  const plane = state.plane;
  for (const ring of state.course.rings) {
    if (ring.state !== 'next' && ring.state !== 'waiting') continue;
    if (prevZ < ring.z && plane.z >= ring.z) {
      const d = Math.hypot(plane.x - ring.x, plane.y - ring.y);
      if (d <= ring.r) {
        const bullseye = d <= ring.r * 0.38;
        ring.state = 'passed';
        state.ringsDone += 1;
        if (bullseye) state.bullseyes += 1;
        const points = bullseye ? 300 : 180;
        state.score += points;
        sound.ring(bullseye);
        burst(W / 2 + (ring.x - plane.x) * 6, H * 0.46 - (ring.y - plane.y) * 6,
          bullseye ? '#ffd166' : '#7dffb0', bullseye ? 46 : 30);
        announce(bullseye
          ? `✉ Bullseye over ${ring.village}! +${points}`
          : `✉ ${ring.village} has its mail! +${points}`,
        bullseye ? '#ffd166' : '#7dffb0');
      } else {
        ring.state = 'missed';
        sound.miss();
        announce(`Missed ${ring.village} — the ring fades behind you`, '#ff9a8a');
      }
      const next = state.course.rings.find((r) => r.state === 'waiting');
      if (next) next.state = 'next';
      else if (state.ringsDone === 10) {
        announce('All ten delivered! Land at Aurora Field ✈', '#7dffb0');
      }
    }
  }
}

function checkHazards(dt) {
  const plane = state.plane;
  // Rock spires: a scrape costs hull and throws you sideways.
  for (const spire of state.course.spires) {
    if (Math.abs(spire.z - plane.z) < 7
      && Math.abs(spire.x - plane.x) < spire.w + 2.4
      && plane.y < groundHeight(spire.x, spire.z) + spire.h) {
      if (state.scrapeCooldown <= 0) {
        hurt(16, 'You clipped a rock spire!');
        plane.vx += plane.x < spire.x ? -22 : 22;
        state.scrapeCooldown = 2.2;
      }
    }
  }
  // Storm cells: turbulence, hull strain, and a shove off course.
  for (const storm of state.course.storms) {
    const d = Math.hypot(storm.x - plane.x, storm.y - plane.y, (storm.z - plane.z) * 0.7);
    if (d < storm.r) {
      plane.x += Math.sin(state.t * 13) * dt * 26;
      plane.y += Math.cos(state.t * 11) * dt * 17;
      state.shake = Math.max(state.shake, 0.55);
      if (state.stormCooldown <= 0) {
        hurt(7, 'Storm cell! The airframe groans…');
        state.stormCooldown = 1.6;
      }
    }
  }
}

function checkGround() {
  const plane = state.plane;
  const ground = groundHeight(plane.x, plane.z);
  const floor = Math.max(2.5, ground + 2);
  if (plane.y <= floor) {
    if (plane.z > COURSE_END - 80 && Math.abs(plane.vy) < 9) {
      plane.y = floor; // rolling out on the strip
      return;
    }
    if (ground > 6 || plane.vy < -7) {
      hurt(34, ground > 6 ? 'You struck the snowy slope!' : 'You ditched in the fjord!');
      plane.y = floor + 9;
      plane.vy = 12;
    } else {
      plane.y = floor;
      plane.vy = Math.max(plane.vy, 2);
      if (state.scrapeCooldown <= 0) {
        announce('Skimming the water — climb!', '#9fe8ff');
        state.scrapeCooldown = 3;
      }
    }
  }
}

function hurt(amount, why) {
  state.hull -= amount;
  state.shake = Math.max(state.shake, 0.9);
  state.hurtFlash = 1;
  sound.thud();
  announce(why, '#ff9a8a');
  if (state.hull <= 0) {
    finish(false, 'DOWN IN THE FJORD', 'the mail plane rests under the ice; the letters will keep.');
  }
}

function finish(won, title = '', line = '') {
  state.mode = won ? 'won' : 'crashed';
  state.endTitle = title;
  state.endLine = line;
  if (won) {
    state.score += Math.round(state.timeLeft) * 4 + Math.round(state.hull) * 3;
    sound.fanfare();
    burst(W / 2, H * 0.4, '#ffd166', 90);
    burst(W / 2 - 160, H * 0.5, '#7dffb0', 50);
    burst(W / 2 + 160, H * 0.5, '#9fe8ff', 50);
  } else {
    sound.sadTrombone();
  }
  const s = state.score;
  state.grade = s >= 3600 ? 'S — Postmaster General'
    : s >= 2900 ? 'A — Aurora Ace'
      : s >= 2200 ? 'B — Reliable Postie'
        : s >= 1400 ? 'C — Fair-Weather Flyer'
          : s >= 700 ? 'D — Letters Mostly Dry'
            : 'E — The Fjord Keeps Them';
  if (s > state.best) {
    state.best = s;
    localStorage.setItem('aurora-post-best', String(s));
  }
  sound.update(0, false);
  statusEl.textContent = won ? 'Mail delivered.' : title;
}

function burst(x, y, colour, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 230;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 40,
      s: 1.6 + Math.random() * 3.2,
      life: 0.7 + Math.random() * 0.7,
      colour,
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 190 * dt;
    p.life -= dt * 0.85;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------- shots
// Deterministic poses for the dossier screenshots: real renders of the
// game itself, framed on the moments that show it best.
function poseShot(kind) {
  reset();
  const plane = state.plane;
  if (kind === 'title') {
    state.mode = 'title';
    plane.z = 260; plane.x = -6; plane.y = 47; plane.roll = 0.12;
    state.t = 14;
  } else if (kind === 'flight') {
    state.mode = 'flying';
    const ring = state.course.rings[2];
    state.course.rings[0].state = 'passed';
    state.course.rings[1].state = 'passed';
    ring.state = 'next';
    plane.x = ring.x - 7; plane.y = ring.y + 2; plane.z = ring.z - 152;
    plane.roll = -0.24; plane.pitch = 0.08; plane.speed = 96; plane.heading = 358;
    state.ringsDone = 2; state.bullseyes = 1; state.score = 480;
    state.elapsed = 40; state.timeLeft = 168; state.t = 22;
    announce(`✉ ${state.course.rings[1].village} has its mail! +180`, '#7dffb0');
    state.messageT = 2.4;
  } else if (kind === 'cockpit') {
    state.mode = 'flying';
    state.camera = 'cockpit';
    const ring = state.course.rings[5];
    for (let i = 0; i < 5; i++) state.course.rings[i].state = i === 3 ? 'missed' : 'passed';
    ring.state = 'next';
    plane.x = ring.x + 4; plane.y = ring.y - 2; plane.z = ring.z - 188;
    plane.roll = 0.14; plane.pitch = -0.05; plane.speed = 104; plane.heading = 4;
    state.ringsDone = 4; state.bullseyes = 2; state.score = 1020;
    state.hull = 83; state.elapsed = 96; state.timeLeft = 112; state.t = 31;
  } else if (kind === 'win') {
    state.mode = 'flying';
    for (const ring of state.course.rings) ring.state = 'passed';
    plane.x = 2; plane.y = 30; plane.z = COURSE_END - 980;
    plane.roll = 0.06; plane.speed = 82; plane.heading = 352;
    state.ringsDone = 10; state.bullseyes = 4; state.score = 2760;
    state.hull = 88; state.elapsed = 158; state.timeLeft = 52; state.t = 47;
    finish(true);
    state.t = 47;
  }
}
if (shotMode) poseShot(shotMode);
if (autopilot && !shotMode) startFlight();

// Exposed for playtesting: drive the game and read its state.
window.__aurora = { state, startFlight, poseShot };

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) update(dt);
  else state.t += dt * 0.25; // screenshots breathe, but stay posed
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScene(ctx, W, H, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
