// Aurora Post renderer: a hand-rolled pseudo-3D canvas scene.
// The camera sits behind (or inside) the mail plane; every world object is
// projected with a simple pinhole model and drawn far-to-near. The sky,
// aurora, moon and far ridges are painted first, then the fjord in
// perspective bands, then villages, pines, spires, storm cells and rings
// interleaved by depth, then the aircraft and the instrument HUD.
import { riverCentre, groundHeight, clamp, lerp, ease, COURSE_END } from './world.js';

const TAU = Math.PI * 2;

export function makeProjector(W, H, plane, camera) {
  const horizon = H * 0.455 - plane.pitch * H * 0.16;
  const camY = plane.y + (camera === 'cockpit' ? 1.6 : 7.5);
  const camZ = plane.z - (camera === 'cockpit' ? 0 : 17);
  const f = H * 0.94;
  return {
    horizon,
    camY,
    project(x, y, z) {
      const dz = z - camZ;
      if (dz < 3) return null;
      const s = f / dz;
      return {
        x: W / 2 + (x - plane.x) * s,
        y: horizon + (camY - y) * s,
        s,
        dz,
      };
    },
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function mix(c1, c2, t) {
  const a = parseInt(c1.slice(1), 16);
  const b = parseInt(c2.slice(1), 16);
  const r = Math.round(lerp(a >> 16, b >> 16, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

// ---------------------------------------------------------------- sky
function drawSky(ctx, W, H, state, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#03061a');
  g.addColorStop(0.42, '#0a1738');
  g.addColorStop(0.78, '#17365e');
  g.addColorStop(1, '#2a5a7d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Stars, twinkling, drifting slowly against the heading.
  const drift = -state.plane.x * 1.4 - state.plane.z * 0.004;
  for (const star of state.course.stars) {
    const sx = ((star.a / TAU) * W * 1.6 + drift) % (W + 40);
    const x = sx < -20 ? sx + W + 40 : sx;
    const y = (1 - star.e) * H * 0.52;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.1 + star.tw);
    ctx.globalAlpha = tw * (0.35 + star.e * 0.65);
    ctx.fillStyle = '#eaf2ff';
    ctx.beginPath();
    ctx.arc(x, y, star.s, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawAurora(ctx, W, H, t, state.plane.x);
  drawMoon(ctx, W, H, state.plane.x);
}

function drawAurora(ctx, W, H, t, planeX) {
  // Three translucent ribbons, each a sine curtain with vertical rays.
  const ribbons = [
    { base: 0.10, amp: 0.05, hue: '64,255,170', a: 0.17, sp: 0.16, ph: 0 },
    { base: 0.18, amp: 0.06, hue: '64,220,255', a: 0.12, sp: 0.11, ph: 2.1 },
    { base: 0.05, amp: 0.04, hue: '170,110,255', a: 0.10, sp: 0.08, ph: 4.4 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const r of ribbons) {
    const pts = [];
    const steps = 46;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = u * (W + 160) - 80 - planeX * 2.2;
      const y = H * (r.base
        + Math.sin(u * 5.2 + t * r.sp + r.ph) * r.amp
        + Math.sin(u * 11.7 - t * r.sp * 1.7 + r.ph) * r.amp * 0.35);
      pts.push({ x, y, u });
    }
    // Curtain body: a soft gradient hanging below the ribbon line.
    const grad = ctx.createLinearGradient(0, H * (r.base - 0.03), 0, H * (r.base + 0.30));
    grad.addColorStop(0, `rgba(${r.hue},0)`);
    grad.addColorStop(0.3, `rgba(${r.hue},${r.a})`);
    grad.addColorStop(0.62, `rgba(${r.hue},${r.a * 0.4})`);
    grad.addColorStop(1, `rgba(${r.hue},0)`);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      const hang = H * (0.16 + 0.09 * Math.sin(p.u * 9 + t * r.sp * 2 + r.ph));
      ctx.lineTo(p.x, p.y + hang);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    // Bright lower edge and faint vertical rays.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = `rgba(${r.hue},${r.a + 0.13})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 5;
    for (let i = 2; i < pts.length - 2; i += 2) {
      const p = pts[i];
      const ray = 0.5 + 0.5 * Math.sin(p.u * 40 + t * 0.7 + r.ph);
      ctx.strokeStyle = `rgba(${r.hue},${0.02 + ray * 0.035})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 3);
      ctx.lineTo(p.x - 6, p.y + H * 0.10);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMoon(ctx, W, H, planeX) {
  const x = W * 0.82 - planeX * 1.1;
  const y = H * 0.135;
  const r = H * 0.038;
  const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 5.2);
  glow.addColorStop(0, 'rgba(220,235,255,0.5)');
  glow.addColorStop(0.35, 'rgba(170,200,255,0.16)');
  glow.addColorStop(1, 'rgba(170,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 5.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f2f6ff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,190,225,0.55)';
  for (const [dx, dy, cr] of [[-0.32, -0.18, 0.2], [0.24, 0.3, 0.15], [0.42, -0.34, 0.11], [-0.08, 0.44, 0.12]]) {
    ctx.beginPath();
    ctx.arc(x + dx * r, y + dy * r, cr * r, 0, TAU);
    ctx.fill();
  }
}

// Far mountain ridges: two silhouette layers with snow-lit crests.
function drawRidges(ctx, W, H, state, horizon) {
  const layers = [
    { base: horizon + H * 0.012, amp: H * 0.125, col: '#12264a', snow: 'rgba(190,215,250,0.5)', par: 0.012, seed: 3.1 },
    { base: horizon + H * 0.03, amp: H * 0.085, col: '#0b1a36', snow: 'rgba(165,200,245,0.65)', par: 0.03, seed: 7.7 },
  ];
  for (const L of layers) {
    const off = state.plane.z * L.par + state.plane.x * (L.par * 26);
    const pts = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = u * W;
      const n = Math.pow(Math.abs(Math.sin(u * 9.4 + L.seed + off * 0.05)), 1.6)
        * 0.68 + Math.pow(Math.abs(Math.sin(u * 27.7 + L.seed * 2 + off * 0.11)), 2.2) * 0.32;
      pts.push({ x, y: L.base - n * L.amp });
    }
    ctx.beginPath();
    ctx.moveTo(-4, H);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(W + 4, H);
    ctx.closePath();
    ctx.fillStyle = L.col;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = L.snow;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- ground
function drawGround(ctx, W, H, state, proj) {
  const plane = state.plane;
  // Perspective bands from the far shore to under the camera.
  const bands = 58;
  let prev = null;
  for (let i = bands; i >= 0; i--) {
    const dz = 24 * Math.pow(1.125, i); // exponential spacing
    const z = plane.z + dz;
    const c = riverCentre(z);
    const slice = {
      z,
      waterL: proj.project(c - 30, 0, z),
      waterR: proj.project(c + 30, 0, z),
      bankL: proj.project(c - 62, groundHeight(c - 62, z), z),
      bankR: proj.project(c + 62, groundHeight(c + 62, z), z),
      midL: proj.project(c - 92, groundHeight(c - 92, z), z),
      midR: proj.project(c + 92, groundHeight(c + 92, z), z),
      wallL: proj.project(c - 132, groundHeight(c - 132, z) + 7, z),
      wallR: proj.project(c + 132, groundHeight(c + 132, z) + 7, z),
      fog: clamp(1.06 - dz / 1750, 0, 1),
    };
    if (prev && slice.waterL && prev.waterL) {
      const fog = slice.fog;
      // Mountain walls.
      poly(ctx, [slice.wallL, slice.midL, prev.midL, prev.wallL],
        mix('#33567f', '#102644', 1 - fog));
      poly(ctx, [slice.midR, slice.wallR, prev.wallR, prev.midR],
        mix('#2f4f78', '#0f2442', 1 - fog));
      poly(ctx, [slice.midL, slice.bankL, prev.bankL, prev.midL],
        mix('#5d81a8', '#18304f', 1 - fog));
      poly(ctx, [slice.bankR, slice.midR, prev.midR, prev.bankR],
        mix('#5578a0', '#162c4a', 1 - fog));
      // Snowy pine slopes.
      poly(ctx, [slice.bankL, slice.waterL, prev.waterL, prev.bankL],
        mix('#86aac9', '#1d3559', 1 - fog));
      poly(ctx, [slice.waterR, slice.bankR, prev.bankR, prev.waterR],
        mix('#7a9fc2', '#1a3052', 1 - fog));
      // The fjord itself: deep blue with a moonlit sheen.
      poly(ctx, [slice.waterL, slice.waterR, prev.waterR, prev.waterL],
        mix('#25648f', '#0d2a4e', 1 - fog));
    }
    prev = slice;
  }
  drawWaterSheen(ctx, W, H, state, proj);
}

function drawWaterSheen(ctx, W, H, state, proj) {
  const plane = state.plane;
  const t = state.t;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Aurora reflections: shimmering green streaks on the water.
  for (let i = 0; i < 26; i++) {
    const dz = 60 + i * 52 + ((t * 14 + i * 37) % 40);
    const z = plane.z + dz;
    const c = riverCentre(z) + Math.sin(i * 7.3 + t * 0.8) * 15;
    const p = proj.project(c, 0.15, z);
    if (!p) continue;
    const wdt = (7 + 9 * Math.sin(i * 3.1 + t * 1.7)) * p.s * 0.55;
    const alpha = clamp(0.20 - dz / 5200, 0.02, 0.2);
    ctx.fillStyle = i % 3 === 0
      ? `rgba(90,220,255,${alpha})`
      : `rgba(70,255,175,${alpha})`;
    ctx.fillRect(p.x - wdt / 2, p.y, wdt, Math.max(1, p.s * 0.35));
  }
  // Moon glitter path.
  for (let i = 0; i < 18; i++) {
    const dz = 80 + i * 68;
    const z = plane.z + dz;
    const c = riverCentre(z) + 13 + Math.sin(i * 5.7 + t * 2.2) * 4;
    const p = proj.project(c, 0.15, z);
    if (!p) continue;
    ctx.fillStyle = `rgba(225,240,255,${clamp(0.24 - dz / 4200, 0.02, 0.24)})`;
    ctx.fillRect(p.x - p.s * 2.2, p.y, p.s * 4.4, Math.max(1, p.s * 0.3));
  }
  ctx.restore();
}

// ---------------------------------------------------------------- objects
function drawPine(ctx, p, pine, fog) {
  const h = pine.s * p.s * 1.5;
  if (h < 2.5) return;
  const w = h * 0.34;
  const col = mix('#123524', '#0a1c30', 1 - fog);
  ctx.fillStyle = col;
  for (let tier = 0; tier < 3; tier++) {
    const ty = p.y - h * (0.28 + tier * 0.26);
    const tw = w * (1 - tier * 0.27);
    ctx.beginPath();
    ctx.moveTo(p.x - tw, ty);
    ctx.lineTo(p.x, ty - h * 0.42);
    ctx.lineTo(p.x + tw, ty);
    ctx.closePath();
    ctx.fill();
  }
  // Snow dusting on the top tier.
  ctx.fillStyle = `rgba(220,238,255,${0.35 * fog})`;
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.2, p.y - h * 0.86);
  ctx.lineTo(p.x, p.y - h * 1.02);
  ctx.lineTo(p.x + w * 0.2, p.y - h * 0.86);
  ctx.closePath();
  ctx.fill();
}

function drawHouse(ctx, p, house, fog, t) {
  const w = house.w * p.s;
  const h = house.h * p.s;
  if (w < 2) return;
  const wall = house.hue < 0.5 ? mix('#7a4a3a', '#14263f', 1 - fog) : mix('#8a6a44', '#162a45', 1 - fog);
  ctx.fillStyle = wall;
  ctx.fillRect(p.x - w / 2, p.y - h, w, h);
  // Snowy pitched roof.
  ctx.fillStyle = mix('#d9e9fb', '#28456e', 1 - fog);
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.62, p.y - h);
  ctx.lineTo(p.x, p.y - h - w * 0.34);
  ctx.lineTo(p.x + w * 0.62, p.y - h);
  ctx.closePath();
  ctx.fill();
  // Lit windows, warm against the blue night.
  const flicker = 0.85 + 0.15 * Math.sin(t * 3 + house.dx * 8);
  ctx.fillStyle = `rgba(255,196,92,${house.lit * flicker * fog})`;
  const ww = Math.max(1, w * 0.16);
  ctx.fillRect(p.x - w * 0.3, p.y - h * 0.68, ww, ww * 1.25);
  ctx.fillRect(p.x + w * 0.14, p.y - h * 0.68, ww, ww * 1.25);
  if (w > 16) ctx.fillRect(p.x - ww / 2, p.y - h * 0.34, ww, h * 0.34);
  // Window glow spilling on the snow.
  if (fog > 0.45) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(p.x, p.y - h * 0.4, 1, p.x, p.y - h * 0.4, w * 1.15);
    glow.addColorStop(0, `rgba(255,180,80,${0.16 * fog})`);
    glow.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y - h * 0.4, w * 1.15, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawSpire(ctx, p, spire, fog) {
  const h = spire.h * p.s;
  const w = spire.w * p.s;
  if (h < 3) return;
  const lean = Math.sin(spire.seed) * w * 0.22;
  ctx.fillStyle = mix('#33465e', '#0d1e38', 1 - fog);
  ctx.beginPath();
  ctx.moveTo(p.x - w, p.y);
  ctx.lineTo(p.x - w * 0.34, p.y - h * 0.55);
  ctx.lineTo(p.x + lean, p.y - h);
  ctx.lineTo(p.x + w * 0.4, p.y - h * 0.48);
  ctx.lineTo(p.x + w, p.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mix('#20344d', '#0a1830', 1 - fog);
  ctx.beginPath();
  ctx.moveTo(p.x + lean, p.y - h);
  ctx.lineTo(p.x + w * 0.4, p.y - h * 0.48);
  ctx.lineTo(p.x + w, p.y);
  ctx.lineTo(p.x + w * 0.12, p.y);
  ctx.closePath();
  ctx.fill();
  // Snow cap and a red warning beacon.
  ctx.fillStyle = `rgba(225,240,255,${0.8 * fog})`;
  ctx.beginPath();
  ctx.moveTo(p.x + lean - w * 0.17, p.y - h * 0.88);
  ctx.lineTo(p.x + lean, p.y - h);
  ctx.lineTo(p.x + lean + w * 0.17, p.y - h * 0.88);
  ctx.closePath();
  ctx.fill();
}

function drawStorm(ctx, p, storm, fog, t) {
  const r = storm.r * p.s;
  if (r < 4) return;
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const a = storm.seed + i * 0.9 + t * 0.05;
    const cx = p.x + Math.cos(a) * r * 0.52;
    const cy = p.y + Math.sin(a * 1.3) * r * 0.26;
    const cr = r * (0.42 + 0.16 * Math.sin(storm.seed * 3 + i * 2.4));
    const g = ctx.createRadialGradient(cx, cy - cr * 0.3, cr * 0.1, cx, cy, cr);
    g.addColorStop(0, `rgba(86,96,128,${0.85 * fog})`);
    g.addColorStop(0.7, `rgba(52,62,94,${0.8 * fog})`);
    g.addColorStop(1, 'rgba(24,34,58,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, TAU);
    ctx.fill();
  }
  // Occasional lightning flicker inside the cell.
  const flash = Math.sin(t * 1.7 + storm.seed * 9) > 0.965;
  if (flash) {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * 0.9);
    g.addColorStop(0, 'rgba(200,220,255,0.55)');
    g.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.9, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawRing(ctx, p, ring, fog, t) {
  const r = ring.r * p.s;
  if (r < 2.5) return;
  const isNext = ring.state === 'next';
  const passed = ring.state === 'passed';
  const missed = ring.state === 'missed';
  const pulse = isNext ? 1 + Math.sin(t * 4.2) * 0.045 : 1;
  const rr = r * pulse;

  // Mooring balloons at the top and sides, with guy ropes to the water.
  ctx.strokeStyle = `rgba(180,205,240,${0.4 * fog})`;
  ctx.lineWidth = Math.max(1, p.s * 0.14);
  for (const a of [-Math.PI / 2, Math.PI * 0.82, Math.PI * 0.18]) {
    const bx = p.x + Math.cos(a) * rr * 1.14;
    const by = p.y + Math.sin(a) * rr * 1.14;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
    ctx.lineTo(bx, by);
    ctx.stroke();
    const br = Math.max(2, p.s * 1.5);
    const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.2, bx, by, br);
    bg.addColorStop(0, passed ? '#7dffb0' : '#ffd98a');
    bg.addColorStop(1, passed ? '#1d7a44' : '#b06a1e');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(bx, by, br * 0.82, br, 0, 0, TAU);
    ctx.fill();
  }

  // Glow halo for the target ring.
  if (isNext) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x, p.y, rr * 0.55, p.x, p.y, rr * 1.65);
    g.addColorStop(0, 'rgba(255,190,70,0)');
    g.addColorStop(0.72, 'rgba(255,190,70,0.20)');
    g.addColorStop(1, 'rgba(255,190,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr * 1.65, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // The hoop itself: a thick golden torus with chasing lamps.
  const tube = Math.max(1.6, p.s * 0.85);
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr, 0, TAU);
  ctx.strokeStyle = missed ? `rgba(120,130,150,${0.75 * fog})`
    : passed ? `rgba(80,230,150,${0.9 * fog})`
      : `rgba(255,176,52,${0.95 * fog})`;
  ctx.lineWidth = tube;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr, 0, TAU);
  ctx.strokeStyle = missed ? 'rgba(200,210,225,0.5)' : 'rgba(255,240,200,0.85)';
  ctx.lineWidth = Math.max(1, tube * 0.34);
  ctx.stroke();

  const lamps = 18;
  for (let i = 0; i < lamps; i++) {
    const a = (i / lamps) * TAU + ring.spin + (isNext ? t * 0.9 : 0);
    const on = isNext ? (Math.floor(t * 6) + i) % 3 !== 0 : true;
    ctx.fillStyle = missed ? 'rgba(150,160,180,0.7)'
      : passed ? 'rgba(160,255,200,0.95)'
        : on ? 'rgba(255,230,150,1)' : 'rgba(190,120,40,0.8)';
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr,
      Math.max(1.1, p.s * 0.42), 0, TAU);
    ctx.fill();
  }

  // Village name banner under the next ring, when it is close enough to read.
  if (isNext && p.dz < 430 && r > 15) {
    ctx.font = `600 ${clamp(p.s * 2.6, 12, 24)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,16,34,0.55)';
    const label = `${ring.index + 1} · ${ring.village}`;
    const wdt = ctx.measureText(label).width + 22;
    roundRect(ctx, p.x - wdt / 2, p.y + rr + 10, wdt, clamp(p.s * 3.6, 20, 34), 9);
    ctx.fill();
    ctx.fillStyle = '#ffe3a3';
    ctx.fillText(label, p.x, p.y + rr + 10 + clamp(p.s * 2.6, 12, 24) * 0.92);
  }
}

function drawLighthouse(ctx, p, lh, fog, t) {
  const h = lh.h * p.s;
  const w = 3.4 * p.s;
  if (h < 4) return;
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 === 0
      ? mix('#e8eef7', '#2a4468', 1 - fog)
      : mix('#b03a3a', '#331f33', 1 - fog);
    const y0 = p.y - (h / 5) * i;
    const taper = 1 - i * 0.09;
    ctx.fillRect(p.x - (w * taper) / 2, y0 - h / 5, w * taper, h / 5 + 1);
  }
  ctx.fillStyle = '#1b2a44';
  ctx.fillRect(p.x - w * 0.42, p.y - h - w * 0.5, w * 0.84, w * 0.55);
  // Rotating beam.
  const beamA = t * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const dir of [0, Math.PI]) {
    const a = beamA + dir;
    const len = p.s * 95;
    const ex = p.x + Math.cos(a) * len;
    const ey = p.y - h + Math.sin(a) * len * 0.16;
    const g = ctx.createLinearGradient(p.x, p.y - h, ex, ey);
    g.addColorStop(0, `rgba(255,240,190,${0.34 * fog})`);
    g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(ex, ey - p.s * 5);
    ctx.lineTo(ex, ey + p.s * 5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(p.x, p.y - h - w * 0.22, Math.max(1.6, w * 0.2), 0, TAU);
  ctx.fill();
}

function drawRunway(ctx, state, proj) {
  const z0 = COURSE_END - 60;
  const z1 = COURSE_END + 340;
  const c = riverCentre(COURSE_END);
  const a = proj.project(c - 13, 0.4, z0);
  const b = proj.project(c + 13, 0.4, z0);
  const d = proj.project(c + 13, 0.4, z1);
  const e = proj.project(c - 13, 0.4, z1);
  if (!a || !b || !d || !e) return;
  poly(ctx, [a, b, d, e], '#1a2436');
  // Centreline dashes and edge lights.
  for (let i = 0; i < 12; i++) {
    const z = z0 + i * 32;
    const p1 = proj.project(c, 0.5, z);
    const p2 = proj.project(c, 0.5, z + 15);
    if (p1 && p2) {
      ctx.strokeStyle = 'rgba(240,246,255,0.85)';
      ctx.lineWidth = Math.max(1, p1.s * 0.5);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (const side of [-13.5, 13.5]) {
      const lp = proj.project(c + side, 0.6, z);
      if (!lp) continue;
      ctx.fillStyle = i % 2 ? '#ffd98a' : '#9fe8ff';
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, Math.max(1.2, lp.s * 0.42), 0, TAU);
      ctx.fill();
    }
  }
  // Threshold chevrons.
  ctx.fillStyle = 'rgba(255,214,120,0.9)';
  for (let i = -2; i <= 2; i++) {
    const p = proj.project(c + i * 4.6, 0.5, z0 + 8);
    if (p) ctx.fillRect(p.x - p.s * 0.8, p.y - p.s * 0.4, p.s * 1.6, Math.max(1, p.s * 0.8));
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- aircraft
// The mail plane from behind: a cream-and-crimson high-wing monoplane with
// a spinning prop, lit cabin windows, nav lights and a mail satchel.
function drawPlaneChase(ctx, W, H, state, t) {
  const plane = state.plane;
  const cx = W / 2;
  const cy = H * 0.715 - plane.pitch * H * 0.05;
  const S = H / 720; // design scale
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  ctx.scale(S, S);

  // Soft shadow-glow beneath, as if moonlit mist catches the plane.
  ctx.fillStyle = 'rgba(120,180,255,0.10)';
  ctx.beginPath();
  ctx.ellipse(0, 58, 190, 26, 0, 0, TAU);
  ctx.fill();

  // Tailplane and fin, behind the fuselage.
  ctx.fillStyle = '#8e2434';
  ctx.beginPath();
  ctx.moveTo(-86, 30); ctx.lineTo(-30, 18); ctx.lineTo(30, 18); ctx.lineTo(86, 30);
  ctx.lineTo(78, 42); ctx.lineTo(-78, 42);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a82c40';
  ctx.beginPath();
  ctx.moveTo(-9, 26); ctx.lineTo(-4, -34); ctx.lineTo(10, -40); ctx.lineTo(15, 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e3c2';
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 3, -12);

  // Main wing, gently dihedral, crimson tips.
  const wingGrad = ctx.createLinearGradient(-215, 0, 215, 0);
  wingGrad.addColorStop(0, '#7e1f30');
  wingGrad.addColorStop(0.16, '#e8d9b8');
  wingGrad.addColorStop(0.5, '#f7ecd2');
  wingGrad.addColorStop(0.84, '#e8d9b8');
  wingGrad.addColorStop(1, '#7e1f30');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-218, -6);
  ctx.quadraticCurveTo(-110, -26, -34, -24);
  ctx.lineTo(34, -24);
  ctx.quadraticCurveTo(110, -26, 218, -6);
  ctx.quadraticCurveTo(214, 8, 196, 10);
  ctx.quadraticCurveTo(90, -2, 30, 0);
  ctx.lineTo(-30, 0);
  ctx.quadraticCurveTo(-90, -2, -196, 10);
  ctx.quadraticCurveTo(-214, 8, -218, -6);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,30,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Wing ribs.
  ctx.strokeStyle = 'rgba(120,90,60,0.28)';
  for (const rx of [-180, -140, -100, -62, 62, 100, 140, 180]) {
    ctx.beginPath();
    ctx.moveTo(rx, -16 + Math.abs(rx) * 0.045);
    ctx.lineTo(rx * 0.985, 3 + Math.abs(rx) * 0.02);
    ctx.stroke();
  }
  // Struts down to the fuselage.
  ctx.strokeStyle = '#5d4632';
  ctx.lineWidth = 4;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 118, -4);
    ctx.lineTo(sx * 26, 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx * 66, -8);
    ctx.lineTo(sx * 22, 44);
    ctx.stroke();
  }

  // Fuselage: a rounded teardrop seen from astern.
  const body = ctx.createRadialGradient(-14, -34, 8, 0, 6, 86);
  body.addColorStop(0, '#fff6df');
  body.addColorStop(0.55, '#eeddb9');
  body.addColorStop(1, '#b99a6e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.bezierCurveTo(34, -56, 44, -26, 42, 8);
  ctx.bezierCurveTo(40, 44, 24, 66, 0, 68);
  ctx.bezierCurveTo(-24, 66, -40, 44, -42, 8);
  ctx.bezierCurveTo(-44, -26, -34, -56, 0, -58);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,35,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Crimson cheatline.
  ctx.fillStyle = '#a82c40';
  ctx.beginPath();
  ctx.moveTo(-42, 14);
  ctx.quadraticCurveTo(0, 26, 42, 14);
  ctx.lineTo(40, 30);
  ctx.quadraticCurveTo(0, 42, -40, 30);
  ctx.closePath(); ctx.fill();

  // Cabin windows glowing amber, pilot silhouette in the middle.
  for (const wx of [-24, 0, 24]) {
    const wg = ctx.createLinearGradient(0, -46, 0, -16);
    wg.addColorStop(0, '#ffe9b0');
    wg.addColorStop(1, '#e89a3c');
    ctx.fillStyle = wg;
    roundRect(ctx, wx - 10, -46, 20, 27, 7);
    ctx.fill();
    ctx.strokeStyle = '#6b4c2e';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70,40,25,0.85)';
  ctx.beginPath();
  ctx.arc(0, -32, 6.4, 0, TAU);
  ctx.fill();
  ctx.fillRect(-7, -27, 14, 8);
  // Scarf fluttering from the cabin.
  ctx.strokeStyle = '#c9405a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(26, -14);
  const flut = Math.sin(t * 11) * 5;
  ctx.quadraticCurveTo(46, -8 + flut, 68, 2 + flut * 1.6);
  ctx.stroke();

  // Mail satchel slung under the belly, letters peeking out.
  ctx.fillStyle = '#7a5230';
  roundRect(ctx, -21, 40, 42, 30, 6);
  ctx.fill();
  ctx.fillStyle = '#96683e';
  roundRect(ctx, -21, 40, 42, 13, 6);
  ctx.fill();
  ctx.fillStyle = '#f7ecd2';
  ctx.save();
  ctx.translate(-9, 38); ctx.rotate(-0.16);
  ctx.fillRect(-8, -9, 16, 11);
  ctx.restore();
  ctx.save();
  ctx.translate(10, 39); ctx.rotate(0.2);
  ctx.fillRect(-8, -9, 16, 11);
  ctx.restore();
  ctx.fillStyle = '#f3e3c2';
  ctx.font = '700 13px Georgia, serif';
  ctx.fillText('POST', 0, 64);

  // Fixed landing gear with spatted wheels and skis for the snow strip.
  ctx.strokeStyle = '#4c3a28';
  ctx.lineWidth = 5;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 20, 56);
    ctx.lineTo(sx * 44, 88);
    ctx.stroke();
    ctx.fillStyle = '#2c2c34';
    ctx.beginPath();
    ctx.ellipse(sx * 46, 94, 11, 15, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#a82c40';
    ctx.beginPath();
    ctx.ellipse(sx * 46, 90, 12.5, 9, 0, Math.PI, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx * 46 - 30, 108);
    ctx.quadraticCurveTo(sx * 46, 100, sx * 46 + 34, 104);
    ctx.stroke();
  }

  // Propeller blur ahead of the nose, peeking past the fuselage.
  ctx.save();
  ctx.globalAlpha = 0.07 + 0.04 * Math.sin(t * 40);
  ctx.strokeStyle = '#dfeaf8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(0, -30, 62, 62, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Navigation lights: red port, green starboard, white tail strobe.
  const strobe = (t * 1.4) % 1 < 0.07;
  navLight(ctx, -218, -2, '#ff4455', 1);
  navLight(ctx, 218, -2, '#37ff8b', 1);
  navLight(ctx, 0, 68, '#ffffff', strobe ? 1.6 : 0.35);
  // Exhaust puffs drifting back.
  ctx.fillStyle = 'rgba(200,215,235,0.16)';
  for (let i = 0; i < 4; i++) {
    const ph = (t * 2.4 + i * 0.25) % 1;
    ctx.beginPath();
    ctx.arc(-30 - ph * 26, 52 + ph * 30, 4 + ph * 9, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function navLight(ctx, x, y, colour, strength) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, 17 * strength);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 17 * strength, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, 3.4, 0, TAU);
  ctx.fill();
}

// Cockpit view: windshield pillars, a lit instrument panel with working
// gauges, the nose and prop ahead, and a brass gunsight ring.
function drawCockpit(ctx, W, H, state, t) {
  const plane = state.plane;
  const S = H / 720;
  // Nose and propeller.
  ctx.save();
  ctx.translate(W / 2, H * 0.70 - plane.pitch * H * 0.04);
  ctx.rotate(plane.roll * 0.35);
  ctx.scale(S, S);
  ctx.save();
  ctx.globalAlpha = 0.07 + 0.03 * Math.sin(t * 42);
  ctx.strokeStyle = '#e6f0fc';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(0, -58, 96, 96, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
  const nose = ctx.createLinearGradient(0, -84, 0, 30);
  nose.addColorStop(0, '#a82c40');
  nose.addColorStop(0.5, '#7e1f30');
  nose.addColorStop(1, '#4c1220');
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(-66, 34);
  ctx.quadraticCurveTo(-58, -58, 0, -70);
  ctx.quadraticCurveTo(58, -58, 66, 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e3c2';
  ctx.beginPath();
  ctx.ellipse(0, -62, 17, 11, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Panel.
  const panelY = H * 0.755;
  const panel = ctx.createLinearGradient(0, panelY, 0, H);
  panel.addColorStop(0, '#2b2118');
  panel.addColorStop(0.25, '#1d1610');
  panel.addColorStop(1, '#0f0b08');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, panelY + H * 0.05);
  ctx.quadraticCurveTo(W * 0.5, panelY - H * 0.045, W, panelY + H * 0.05);
  ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + H * 0.05);
  ctx.quadraticCurveTo(W * 0.5, panelY - H * 0.045, W, panelY + H * 0.05);
  ctx.stroke();

  // Windshield pillars and top frame.
  ctx.fillStyle = 'rgba(24,18,12,0.96)';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + sx * W * 0.5, 0);
    ctx.lineTo(W / 2 + sx * W * 0.452, 0);
    ctx.lineTo(W / 2 + sx * W * 0.405, panelY + H * 0.03);
    ctx.lineTo(W / 2 + sx * W * 0.5, panelY + H * 0.07);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(0, 0, W, H * 0.035);
  ctx.fillRect(W / 2 - 3, 0, 6, H * 0.09);

  // Gauges: airspeed, altimeter, artificial horizon, compass, fuel, RPM.
  const gy = H * 0.885;
  const gr = H * 0.062;
  gauge(ctx, W * 0.30, gy, gr, 'KNOTS', (plane.speed - 30) / 110, `${Math.round(plane.speed)}`);
  gauge(ctx, W * 0.415, gy, gr, 'ALT FT', (plane.y * 38) / 4000, `${Math.round(plane.y * 38)}`);
  horizonGauge(ctx, W * 0.53, gy, gr, plane.roll, plane.pitch);
  gauge(ctx, W * 0.645, gy, gr, 'RPM x100', plane.speed / 150, `${Math.round(plane.speed * 0.16)}`);
  gauge(ctx, W * 0.185, gy, gr * 0.8, 'FUEL', state.fuel, '');
  // Brass plaque.
  ctx.fillStyle = '#8a6a34';
  roundRect(ctx, W * 0.735, gy - gr * 0.42, W * 0.13, gr * 0.84, 6);
  ctx.fill();
  ctx.fillStyle = '#2b1d0c';
  ctx.font = `700 ${Math.round(H * 0.021)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('AURORA POST', W * 0.80, gy - 2);
  ctx.font = `${Math.round(H * 0.016)}px Georgia, serif`;
  ctx.fillText('night mail · est. 1927', W * 0.80, gy + H * 0.024);
  // Yoke.
  ctx.strokeStyle = '#3a2a1a';
  ctx.lineWidth = H * 0.016;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W * 0.5, H * 1.01);
  ctx.lineTo(W * 0.5 + plane.roll * W * 0.02, H * 0.955);
  ctx.stroke();
  ctx.save();
  ctx.translate(W * 0.5 + plane.roll * W * 0.02, H * 0.95);
  ctx.rotate(plane.roll * 0.8);
  ctx.strokeStyle = '#54391f';
  ctx.lineWidth = H * 0.013;
  ctx.beginPath();
  ctx.moveTo(-W * 0.055, 0);
  ctx.quadraticCurveTo(0, -H * 0.02, W * 0.055, 0);
  ctx.stroke();
  ctx.restore();
  // Gunsight ring.
  ctx.strokeStyle = 'rgba(255,214,130,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.47, H * 0.045, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - H * 0.07, H * 0.47);
  ctx.lineTo(W / 2 + H * 0.07, H * 0.47);
  ctx.moveTo(W / 2, H * 0.47 - H * 0.07);
  ctx.lineTo(W / 2, H * 0.47 + H * 0.07);
  ctx.stroke();
}

function gauge(ctx, x, y, r, label, frac, value) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
  g.addColorStop(0, '#fdf6e0');
  g.addColorStop(1, '#d9c9a3');
  ctx.fillStyle = '#0d0d10';
  ctx.beginPath(); ctx.arc(x, y, r * 1.09, 0, TAU); ctx.fill();
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#8a6a34';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(x, y, r * 1.04, 0, TAU); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i > 8 ? '#b03a3a' : '#3a3126';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#a82c40';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * r * 0.18, y - Math.sin(na) * r * 0.18);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#241c12';
  ctx.beginPath(); ctx.arc(x, y, r * 0.1, 0, TAU); ctx.fill();
  ctx.font = `700 ${Math.round(r * 0.3)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  if (value) {
    ctx.font = `700 ${Math.round(r * 0.36)}px Georgia, serif`;
    ctx.fillText(value, x, y - r * 0.34);
  }
}

function horizonGauge(ctx, x, y, r, roll, pitch) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-roll);
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r * 1.4, -r * 1.4 + pitch * r * 0.8, r * 2.8, r * 1.4);
  ctx.fillStyle = '#7a5a38';
  ctx.fillRect(-r * 1.4, pitch * r * 0.8, r * 2.8, r * 1.4);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-r * 1.4, pitch * r * 0.8 - 1.2, r * 2.8, 2.4);
  ctx.restore();
  ctx.strokeStyle = '#8a6a34';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(x, y, r * 1.04, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.16, y);
  ctx.lineTo(x, y + r * 0.16); ctx.lineTo(x + r * 0.16, y);
  ctx.lineTo(x + r * 0.55, y);
  ctx.stroke();
}

// ---------------------------------------------------------------- HUD
function drawHud(ctx, W, H, state, t) {
  const plane = state.plane;
  ctx.save();
  // Compass tape across the top.
  const tapeW = Math.min(W * 0.44, 560);
  const tapeX = W / 2 - tapeW / 2;
  ctx.fillStyle = 'rgba(6,12,28,0.55)';
  roundRect(ctx, tapeX, 14, tapeW, 40, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,250,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, tapeX, 14, tapeW, 40, 10);
  ctx.clip();
  const heading = ((plane.heading % 360) + 360) % 360;
  ctx.font = '600 14px Georgia, serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const hd = Math.round((heading + d) / 5) * 5;
    const x = W / 2 + (hd - heading) * (tapeW / 110);
    const norm = ((hd % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(210,230,255,0.75)';
    ctx.lineWidth = norm % 30 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 44);
    ctx.lineTo(x, norm % 30 === 0 ? 32 : 38);
    ctx.stroke();
    if (norm % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] || String(norm / 10).padStart(2, '0');
      ctx.fillStyle = norm === 0 ? '#ffd98a' : '#dbeafe';
      ctx.fillText(label, x, 29);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 14);
  ctx.lineTo(W / 2 + 7, 14);
  ctx.lineTo(W / 2, 24);
  ctx.closePath(); ctx.fill();
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, 72);

  // Left instrument stack: altitude and speed tapes as readouts.
  readout(ctx, 18, 18, 'ALTITUDE', `${Math.round(plane.y * 38)} ft`,
    clamp(plane.y / 95, 0, 1), '#9fe8ff');
  readout(ctx, 18, 96, 'AIRSPEED', `${Math.round(plane.speed)} kt`,
    clamp((plane.speed - 30) / 115, 0, 1), '#ffd98a');
  readout(ctx, 18, 174, 'HULL', `${Math.max(0, Math.round(state.hull))}%`,
    clamp(state.hull / 100, 0, 1), state.hull > 45 ? '#7dffb0' : '#ff7a6b');

  // Right stack: score, rings, clock.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(6,12,28,0.55)';
  roundRect(ctx, W - 196, 18, 178, 118, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,250,0.35)';
  ctx.stroke();
  ctx.fillStyle = '#ffe3a3';
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText(String(state.score).padStart(5, '0'), W - 34, 56);
  ctx.font = '600 13px Georgia, serif';
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText('SCORE', W - 34, 76);
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = '#eaf2ff';
  const mins = Math.max(0, Math.floor(state.timeLeft / 60));
  const secs = Math.max(0, Math.floor(state.timeLeft % 60));
  ctx.fillText(`✉ ${state.ringsDone}/10   ${mins}:${String(secs).padStart(2, '0')}`, W - 34, 106);
  ctx.font = '600 12px Georgia, serif';
  ctx.fillStyle = state.timeLeft < 30 ? '#ff9a8a' : '#bcd6f7';
  ctx.fillText(state.timeLeft < 30 ? 'DAWN IS COMING' : 'UNTIL DAWN', W - 34, 126);

  drawRouteStrip(ctx, W, H, state);
  drawNextRingArrow(ctx, W, H, state, t);

  // Centre message banner.
  if (state.message && state.messageT > 0) {
    const a = clamp(state.messageT / 0.5, 0, 1) * clamp((3.2 - state.messageT) / 0.4 + 1, 0, 1);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(H * 0.042)}px Georgia, serif`;
    ctx.fillStyle = 'rgba(6,12,28,0.45)';
    const wdt = ctx.measureText(state.message).width + 52;
    roundRect(ctx, W / 2 - wdt / 2, H * 0.155, wdt, H * 0.075, 14);
    ctx.fill();
    ctx.fillStyle = state.messageColour || '#ffe3a3';
    ctx.fillText(state.message, W / 2, H * 0.155 + H * 0.052);
    ctx.globalAlpha = 1;
  }

  // Controls hint, fading after the first seconds.
  if (state.elapsed < 9 && state.mode === 'flying') {
    ctx.globalAlpha = clamp((9 - state.elapsed) / 2.5, 0, 1) * 0.92;
    ctx.textAlign = 'center';
    ctx.font = '600 15px Georgia, serif';
    ctx.fillStyle = 'rgba(6,12,28,0.55)';
    const hint = '← → bank · ↑ ↓ climb & dive · Shift boost · C cockpit · mouse steers too';
    const wdt = ctx.measureText(hint).width + 40;
    roundRect(ctx, W / 2 - wdt / 2, H - 52, wdt, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#dbeafe';
    ctx.fillText(hint, W / 2, H - 30);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function readout(ctx, x, y, label, value, frac, colour) {
  ctx.fillStyle = 'rgba(6,12,28,0.55)';
  roundRect(ctx, x, y, 164, 66, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,250,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '600 11.5px Georgia, serif';
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText(label, x + 14, y + 21);
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = '#f2f7ff';
  ctx.fillText(value, x + 14, y + 49);
  ctx.fillStyle = 'rgba(160,200,250,0.25)';
  roundRect(ctx, x + 14, y + 55, 136, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = colour;
  roundRect(ctx, x + 14, y + 55, 136 * clamp(frac, 0, 1), 5, 2.5);
  ctx.fill();
}

// A vertical route strip: the fjord, the rings, and where you are.
function drawRouteStrip(ctx, W, H, state) {
  const x = W - 44;
  const y0 = 168;
  const y1 = H - 96;
  ctx.fillStyle = 'rgba(6,12,28,0.5)';
  roundRect(ctx, x - 17, y0 - 16, 34, y1 - y0 + 32, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,190,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const z = (i / 24) * COURSE_END;
    const px = x + riverCentre(z) * 0.16;
    const py = y1 - (z / COURSE_END) * (y1 - y0);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  for (const ring of state.course.rings) {
    const py = y1 - (ring.z / COURSE_END) * (y1 - y0);
    ctx.fillStyle = ring.state === 'passed' ? '#37ff8b'
      : ring.state === 'missed' ? '#7787a0'
        : ring.state === 'next' ? '#ffd166' : '#dbeafe';
    ctx.beginPath();
    ctx.arc(x + riverCentre(ring.z) * 0.16, py, ring.state === 'next' ? 5 : 3.6, 0, TAU);
    ctx.fill();
  }
  const py = y1 - clamp(state.plane.z / COURSE_END, 0, 1) * (y1 - y0);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(x, py - 8);
  ctx.lineTo(x + 6, py + 6);
  ctx.lineTo(x - 6, py + 6);
  ctx.closePath(); ctx.fill();
  ctx.font = '600 10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText('ROUTE', x, y0 - 22);
}

function drawNextRingArrow(ctx, W, H, state, t) {
  const ring = state.course.rings.find((r) => r.state === 'next');
  if (!ring || state.mode !== 'flying') return;
  const dx = ring.x - state.plane.x;
  const dy = ring.y - state.plane.y;
  const dz = Math.max(1, ring.z - state.plane.z);
  const dist = Math.round(Math.hypot(dx, dy, dz));
  // Direction indicator around the centre reticle.
  const ang = Math.atan2(-dy, dx);
  const offCentre = clamp(Math.hypot(dx, dy) / 42, 0, 1);
  const rx = W / 2 + Math.cos(ang) * H * 0.16 * offCentre;
  const ry = H * 0.46 + Math.sin(ang) * H * 0.16 * offCentre;
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(ang);
  ctx.fillStyle = `rgba(255,209,102,${0.75 + 0.25 * Math.sin(t * 5)})`;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-9, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '700 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe3a3';
  ctx.fillText(`${dist} m`, rx, ry + 32);
}

// ---------------------------------------------------------------- overlays
function panel(ctx, W, H, w, h) {
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(5,11,26,0.70)';
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,200,250,0.25)';
  roundRect(ctx, x + 9, y + 9, w - 18, h - 18, 16);
  ctx.stroke();
  return { x, y };
}

function drawTitle(ctx, W, H, state, t) {
  ctx.fillStyle = 'rgba(3,7,20,0.34)';
  ctx.fillRect(0, 0, W, H);
  const { y } = panel(ctx, W, H, Math.min(W * 0.72, 760), Math.min(H * 0.78, 560));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = `700 ${Math.round(H * 0.026)}px Georgia, serif`;
  ctx.fillText('✉  THE NIGHT MAIL SERVICE  ✉', W / 2, y + H * 0.075);
  ctx.fillStyle = '#f7ecd2';
  ctx.font = `700 ${Math.round(H * 0.093)}px Georgia, serif`;
  ctx.fillText('AURORA POST', W / 2, y + H * 0.175);
  ctx.font = `italic ${Math.round(H * 0.03)}px Georgia, serif`;
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText('ten villages wait for their letters under the northern lights', W / 2, y + H * 0.225);

  ctx.font = `${Math.round(H * 0.0245)}px Georgia, serif`;
  ctx.fillStyle = '#eaf2ff';
  const lines = [
    'Thread all ten golden rings over the moonlit fjord',
    'and land at Aurora Field before dawn. Mind the rock',
    'spires and storm cells — your hull is not young.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + H * (0.295 + i * 0.042)));

  ctx.font = `600 ${Math.round(H * 0.023)}px Georgia, serif`;
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText('← → / A D bank      ↑ ↓ / W S climb & dive', W / 2, y + H * 0.465);
  ctx.fillText('Shift boost · Space brake · C cockpit · P pause · M mute', W / 2, y + H * 0.51);
  ctx.fillText('or simply steer with the mouse', W / 2, y + H * 0.555);

  const pulse = 0.72 + 0.28 * Math.sin(t * 3.4);
  ctx.fillStyle = `rgba(255,209,102,${pulse})`;
  ctx.font = `700 ${Math.round(H * 0.034)}px Georgia, serif`;
  ctx.fillText('Press ENTER or click to take off', W / 2, y + H * 0.655);
  if (state.best > 0) {
    ctx.font = `600 ${Math.round(H * 0.022)}px Georgia, serif`;
    ctx.fillStyle = '#bcd6f7';
    ctx.fillText(`best delivery so far: ${state.best} points`, W / 2, y + H * 0.71);
  }
}

function drawEnd(ctx, W, H, state, t) {
  ctx.fillStyle = state.mode === 'won' ? 'rgba(6,20,16,0.4)' : 'rgba(20,6,8,0.45)';
  ctx.fillRect(0, 0, W, H);
  const { y } = panel(ctx, W, H, Math.min(W * 0.66, 680), Math.min(H * 0.72, 520));
  ctx.textAlign = 'center';
  const won = state.mode === 'won';
  ctx.fillStyle = won ? '#7dffb0' : '#ff9a8a';
  ctx.font = `700 ${Math.round(H * 0.062)}px Georgia, serif`;
  ctx.fillText(won ? 'MAIL DELIVERED' : state.endTitle || 'DOWN IN THE FJORD', W / 2, y + H * 0.13);
  ctx.font = `italic ${Math.round(H * 0.027)}px Georgia, serif`;
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText(won
    ? 'every letter home before the sun, pilot. The villages toast you.'
    : state.endLine || 'the letters will have to wait for the thaw.', W / 2, y + H * 0.185);

  const rows = [
    ['Rings threaded', `${state.ringsDone} / 10`],
    ['Bullseyes', String(state.bullseyes)],
    ['Hull remaining', `${Math.max(0, Math.round(state.hull))}%`],
    ['Time to spare', `${Math.max(0, Math.floor(state.timeLeft / 60))}:${String(Math.max(0, Math.floor(state.timeLeft % 60))).padStart(2, '0')}`],
    ['Final score', String(state.score)],
    ['Postmaster’s grade', state.grade || '—'],
  ];
  ctx.font = `${Math.round(H * 0.027)}px Georgia, serif`;
  rows.forEach(([label, value], i) => {
    const ry = y + H * (0.27 + i * 0.062);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#bcd6f7';
    ctx.fillText(label, W / 2 - Math.min(W * 0.24, 240), ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = i === rows.length - 1 ? '#ffd166' : '#f2f7ff';
    ctx.font = `700 ${Math.round(H * 0.03)}px Georgia, serif`;
    ctx.fillText(value, W / 2 + Math.min(W * 0.24, 240), ry);
    ctx.font = `${Math.round(H * 0.027)}px Georgia, serif`;
  });
  const pulse = 0.72 + 0.28 * Math.sin(t * 3.4);
  ctx.textAlign = 'center';
  ctx.fillStyle = `rgba(255,209,102,${pulse})`;
  ctx.font = `700 ${Math.round(H * 0.03)}px Georgia, serif`;
  ctx.fillText('Press ENTER to fly the route again', W / 2, y + H * 0.685);
}

function drawPaused(ctx, W, H) {
  ctx.fillStyle = 'rgba(3,7,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f7ecd2';
  ctx.font = `700 ${Math.round(H * 0.06)}px Georgia, serif`;
  ctx.fillText('HOLDING PATTERN', W / 2, H * 0.46);
  ctx.font = `${Math.round(H * 0.026)}px Georgia, serif`;
  ctx.fillStyle = '#bcd6f7';
  ctx.fillText('the aurora waits. Press P to resume.', W / 2, H * 0.53);
}

// Snow, speed streaks, ring-burst particles and the damage vignette.
function drawAtmosphere(ctx, W, H, state, t) {
  const plane = state.plane;
  ctx.save();
  ctx.fillStyle = 'rgba(235,245,255,0.75)';
  for (const flake of state.snow) {
    const x = ((flake.x * W + t * flake.drift - plane.x * 3) % W + W) % W;
    const y = ((flake.y * H + t * flake.fall * H * 0.06) % H + H) % H;
    ctx.globalAlpha = flake.a;
    ctx.beginPath();
    ctx.arc(x, y, flake.s, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (state.boosting && state.mode === 'flying') {
    ctx.strokeStyle = 'rgba(200,230,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + Math.sin(t * 3 + i) * 0.2;
      const r0 = H * (0.34 + 0.1 * Math.sin(i * 7 + t * 9));
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H * 0.47 + Math.sin(a) * r0 * 0.72);
      ctx.lineTo(W / 2 + Math.cos(a) * (r0 + H * 0.09),
        H * 0.47 + Math.sin(a) * (r0 + H * 0.09) * 0.72);
      ctx.stroke();
    }
  }
  for (const p of state.particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.s, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Vignette, plus a red edge when the hull is hurting.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,10,0)');
  vg.addColorStop(1, 'rgba(0,0,12,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  if (state.hurtFlash > 0) {
    const hg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
    hg.addColorStop(0, 'rgba(255,60,40,0)');
    hg.addColorStop(1, `rgba(255,60,40,${0.4 * state.hurtFlash})`);
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------- scene
export function drawScene(ctx, W, H, state) {
  const t = state.t;
  ctx.save();
  if (state.shake > 0.01) {
    ctx.translate(
      (Math.random() * 2 - 1) * state.shake * 9,
      (Math.random() * 2 - 1) * state.shake * 7,
    );
  }
  const proj = makeProjector(W, H, state.plane, state.camera);
  drawSky(ctx, W, H, state, t);
  drawRidges(ctx, W, H, state, proj.horizon);
  drawGround(ctx, W, H, state, proj);
  drawRunway(ctx, state, proj);

  // Depth-sorted world objects.
  const plane = state.plane;
  const drawables = [];
  const add = (x, y, z, fn) => {
    const dz = z - plane.z;
    if (dz < -30 || dz > 1750) return;
    const p = proj.project(x, y, z);
    if (!p) return;
    if (p.x < -W * 0.45 || p.x > W * 1.45 || p.y < -H * 0.6 || p.y > H * 1.5) return;
    drawables.push({ dz, p, fn });
  };
  for (const pine of state.course.pines) {
    add(pine.x, groundHeight(pine.x, pine.z), pine.z,
      (p, fog) => drawPine(ctx, p, pine, fog));
  }
  for (const village of state.course.villages) {
    for (const house of village.houses) {
      const hx = village.x + house.dx;
      const hz = village.z + house.dz;
      add(hx, groundHeight(hx, hz) + 0.4, hz,
        (p, fog) => drawHouse(ctx, p, house, fog, t));
    }
  }
  for (const spire of state.course.spires) {
    add(spire.x, groundHeight(spire.x, spire.z), spire.z,
      (p, fog) => drawSpire(ctx, p, spire, fog));
  }
  const lh = state.course.lighthouse;
  add(lh.x, groundHeight(lh.x, lh.z), lh.z, (p, fog) => drawLighthouse(ctx, p, lh, fog, t));
  for (const storm of state.course.storms) {
    add(storm.x, storm.y, storm.z, (p, fog) => drawStorm(ctx, p, storm, fog, t));
  }
  for (const ring of state.course.rings) {
    add(ring.x, ring.y, ring.z, (p, fog) => drawRing(ctx, p, ring, fog, t));
  }
  drawables.sort((a, b) => b.dz - a.dz);
  for (const d of drawables) {
    const fog = clamp(1.15 - d.dz / 1500, 0.12, 1);
    d.fn(d.p, fog);
  }

  if (state.camera === 'cockpit' && state.mode !== 'title') {
    drawCockpit(ctx, W, H, state, t);
  } else {
    drawPlaneChase(ctx, W, H, state, t);
  }
  drawAtmosphere(ctx, W, H, state, t);
  ctx.restore();

  if (state.mode === 'flying' || state.mode === 'paused') drawHud(ctx, W, H, state, t);
  if (state.mode === 'title') drawTitle(ctx, W, H, state, t);
  if (state.mode === 'paused') drawPaused(ctx, W, H);
  if (state.mode === 'won' || state.mode === 'crashed') drawEnd(ctx, W, H, state, t);
}
