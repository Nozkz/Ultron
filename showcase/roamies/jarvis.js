// ULTRON's look: an original mechanical core of LED points (rings, segments, orbits and a glowing heart) that
// reacts to the voice and to thinking. The cursor form is a HUD reticle, and the moments the goo blob acts out
// (heart, bolt, alarm, anger, flame) become HUD read-outs here. (The look's internal id is still 'jarvis'.)
// Everything else (following, bubbles, tools, sizes) is the same sidekick; 10-dither.js calls into this when
// the look is 'jarvis'. Pure drawing: it only writes LED cells through the kit it's given.
(() => {
  const R = window.Roamie;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

  // HUD glyphs for the blob's moments, drawn as read-outs beside the globe: heart, bolt, alarm, anger, flame.
  const GLYPH = {
    heart: ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'],
    bolt: ['...##', '..##.', '.##..', '#####', '..##.', '.##..', '##...'],
    excl: ['##', '##', '##', '##', '..', '##'],
    clock: ['..###..', '.#...#.', '#..#..#', '#..##.#', '#.....#', '.#...#.', '..###..'],
    anger: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
    flame: ['..#...', '..##..', '.###.#', '.#####', '######', '##.###', '#...##', '.####.'],
  };

  R.jarvis = {
    // Voice level: rises while it talks or hears you, settles to a slow breath otherwise.
    level(st) {
      const t = st.t;
      if (st.mode === 'talk' && st.voice != null) return clamp(0.3 + st.voice * 0.9, 0, 1); // the real voice
      if (st.mode === 'talk') return clamp(0.45 + 0.35 * Math.abs(Math.sin(t * 11.3)) * Math.abs(Math.sin(t * 2.9 + 1)) + 0.2 * Math.sin(t * 23), 0, 1);
      if (st.mode === 'listen') return clamp(st.heard ?? 0.35 + 0.3 * Math.abs(Math.sin(t * 4.1)), 0, 1);
      if (st.mode === 'think') return 0.25;
      return 0.12 + 0.05 * Math.sin(t * 1.4);
    },

    // ULTRON's core (an original design): concentric rings of LED points around a glowing heart. An outer ring of
    // fine ticks turns slowly; a ring of bright segments counter-rotates and speeds up while it thinks; a solid
    // metallic ring sits inside; two orbits carry small indicators; the heart swells with the voice.
    // st: { t, mode, act, actA, open, look:[x,y], speed, sq, wide, dizzy, sleepy }. cx, cy cells; rad in cells.
    body(k, cx, cy, rad, st) {
      const { put, L } = k, t = st.t, dt = st.dt ?? 0.016;
      const v = this.level(st), mode = st.mode, A = st.act, sleepy = st.sleepy > 0.5;
      const rate = mode === 'think' ? 1.8 : mode === 'talk' || mode === 'listen' ? 0.9 : A === 'hype' ? 2.6 : sleepy ? 0.05 : 0.25;
      st.spin = (st.spin ?? 0) + rate * dt;
      const sp = st.spin;
      const shake = A === 'upset' && st.actA % 0.9 < 0.32 ? Math.sin(t * 48) * 0.6 : st.feel === 'angry' || st.feel === 'shout' ? Math.sin(t * 48) * 0.35 : 0;
      const ox = cx + st.look[0] * rad * 0.06 + shake, oy = cy + st.look[1] * rad * 0.05;
      const breath = 1 + (mode === 'talk' || mode === 'listen' ? v * 0.05 : 0.012 * Math.sin(t * 1.4));
      const ring = (r, n, lvl, rot = 0, keep = null) => {
        for (let i = 0; i < n; i++) {
          if (keep && !keep(i)) continue;
          const a = (i / n) * TAU + rot;
          put(ox + Math.cos(a) * r, oy + Math.sin(a) * r * 0.98, lvl);
        }
      };
      const R0 = rad * breath;
      // Outer instrument ring: fine ticks, every fifth one longer and brighter.
      const ticks = Math.max(36, Math.round(R0 * 4));
      for (let i = 0; i < ticks; i++) {
        const a = (i / ticks) * TAU + sp * 0.4, long = i % 5 === 0;
        put(ox + Math.cos(a) * R0, oy + Math.sin(a) * R0, long ? 3 : 1);
        if (long && R0 > 8) put(ox + Math.cos(a) * (R0 - 1), oy + Math.sin(a) * (R0 - 1), 2);
      }
      // Segment ring: 12 arcs, every third one long and hot. It counter-rotates; thinking makes it race.
      const rs = R0 * 0.84, seg = Math.max(48, Math.round(rs * 6));
      ring(rs, seg, L, -sp * 1.3, (i) => { const s = (i / seg) * 12, f = s - Math.floor(s), big = Math.floor(s) % 3 === 0; return sleepy ? false : f > 0.1 && f < (big ? 0.75 : 0.42); });
      // The metallic ring: a solid band, lit from the top left.
      const rm = R0 * 0.68, mn = Math.max(60, Math.round(rm * 7));
      for (let i = 0; i < mn; i++) {
        const a = (i / mn) * TAU, lit = Math.cos(a + 2.3);
        if ((i + Math.round(sp * 8)) % Math.max(6, Math.round(mn / 24)) === 0) continue; // machined notches
        put(ox + Math.cos(a) * rm, oy + Math.sin(a) * rm, lit > 0.4 ? 3 : 2);
      }
      // Two tilted orbits with a small indicator riding each.
      for (const [tilt, speed, lvl] of [[0.5, 1, 3], [-0.6, -0.8, 2]]) {
        const ct = Math.cos(tilt), st2 = Math.sin(tilt), rx = R0 * 0.6, ry = R0 * 0.22;
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
          if (i % 2) put(ox + x * ct - y * st2, oy + x * st2 + y * ct, 1);
        }
        const a = sp * 2.2 * speed + tilt * 3, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
        put(ox + x * ct - y * st2, oy + x * st2 + y * ct, lvl === 3 ? L : lvl);
      }
      // Thinking or researching: a scanner sweeps inside the metal ring.
      if (mode === 'think') for (let i = 0; i < 14; i++) {
        const a = t * 3.4 - i * 0.06, r2 = rm - 1.5;
        put(ox + Math.cos(a) * r2, oy + Math.sin(a) * r2, i < 4 ? L : i < 9 ? L - 1 : 2);
      }
      // The heart: a hot core that swells with the voice, shrinks when sad, dims to a dot asleep, closes on a blink.
      const low = st.feel === 'sad' || st.feel === 'cry' || st.feel === 'tired';
      const hr = Math.max(1, Math.round(rad * (sleepy ? 0.08 : 0.2 + v * 0.1) * (A === 'hype' ? 1.25 : low ? 0.75 : 1)));
      const hh = Math.max(0, Math.round(hr * (st.wide > 0.5 ? 1.2 : Math.min(1, st.open))));
      const hx = Math.round(ox + st.look[0] * rad * 0.12), hy = Math.round(oy + st.look[1] * rad * 0.1);
      for (let y = -hr - 2; y <= hr + 2; y++) for (let x = -hr - 2; x <= hr + 2; x++) {
        const d = Math.hypot(x / (hr + 0.5), y / (hh + 0.5 || 0.5));
        if (d > 1.6) continue;
        put(hx + x, hy + y, d < 0.5 ? L : d < 1 ? L - 1 : d < 1.3 ? 2 : 1);
      }
      if (hh === 0) for (let x = -hr; x <= hr; x++) put(hx + x, hy, L);
      // A thin halo ring around the heart that pulses with the voice.
      ring(hr + 3 + v * 2, Math.max(24, (hr + 3) * 6), 2, sp);
    },

    // Cursor form: a HUD reticle round the body point (cx, cy), its lit heart in the middle and a tick at the
    // hotspot (hx, hy), where the arrow's tip would be. It holds still at rest (the native follower shows a still
    // picture of it while it follows); it turns while it thinks or talks.
    cursor(k, cx, cy, hx, hy, st) {
      const { put, L } = k, t = st.t, v = this.level(st), A = st.act;
      const busy = st.mode === 'think' || st.mode === 'talk' || st.mode === 'listen' || !!A;
      const spin = busy ? (st.spin = (st.spin ?? 0) + (st.mode === 'think' ? 2.4 : 0.9) * (st.dt ?? 0.016)) : (st.spin ?? 0);
      // Four ring arcs with gaps; the voice pushes them out a touch.
      const r = 4.6 + (st.mode === 'talk' || st.mode === 'listen' ? v * 1.1 : 0) + (A === 'hype' ? 0.8 * Math.abs(Math.sin(t * 6.5)) : 0);
      for (let i = 0; i < 64; i++) {
        if (((i + 4) % 16) < 3) continue;
        const a = (i / 64) * TAU + spin;
        put(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3);
      }
      // Bracket ticks at the diagonals.
      for (let q = 0; q < 4; q++) {
        const a = q * (TAU / 4) + TAU / 8 - spin * 0.3;
        for (let d = 6.4; d <= 7.4; d += 0.5) put(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2);
      }
      // The heart: a dot that closes to a line on a blink and dims asleep; a cross while it talks.
      const sleepy = st.sleepy > 0.5;
      if (sleepy) put(cx, cy, 2);
      else if (st.open < 0.35) { put(cx - 1, cy, L - 1); put(cx, cy, L); put(cx + 1, cy, L - 1); }
      else {
        put(cx, cy, L); put(cx + 1, cy, L - 1); put(cx - 1, cy, L - 1); put(cx, cy + 1, L - 1); put(cx, cy - 1, L - 1);
        if (st.mode === 'talk' && v > 0.55) for (const [dx, dy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) put(cx + dx, cy + dy, 2);
      }
      // Dizzy: the heart wanders; happy: a little arc of light over it.
      if (st.happy > 0.5) for (let i = -2; i <= 2; i++) put(cx + i, cy - 2 - (Math.abs(i) === 2 ? 0 : 1), 3);
      // The hotspot: a short bright tick from the tip toward the ring, so it still reads as a pointer.
      const dx = cx - hx, dy = cy - hy, n = Math.hypot(dx, dy) || 1;
      for (let i = 0; i <= 2; i++) put(hx + (dx / n) * i, hy + (dy / n) * i, i === 0 ? L : L - 1);
      // Thinking: one bright dot chasing round the ring.
      if (st.mode === 'think') { const a = t * 5; put(cx + Math.cos(a) * r, cy + Math.sin(a) * r, L); }
    },

    // The blob's moments as HUD read-outs: a bracketed panel with the glyph, a pulsing ring and a short label.
    // Returns nothing; draws with put. gx, gy: the panel's bottom-centre cell.
    readout(k, gx, gy, icon, a, dur, small) {
      const { put, L } = k;
      const rows = GLYPH[icon];
      if (!rows) return;
      const sc = small ? 1 : 2, w = rows[0].length * sc, h = rows.length * sc;
      // Brackets fly out from the glyph and settle; they close again at the end.
      const open = smooth(a / 0.22) * (1 - smooth((a - (dur - 0.2)) / 0.2));
      if (open < 0.02) return;
      const pad = Math.round(2 + 2 * open), x0 = gx - Math.ceil(w / 2) - pad, x1 = gx + Math.floor(w / 2) + pad, y0 = gy - h - pad * 2, y1 = gy;
      const arm = Math.max(1, Math.round(3 * open));
      for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
        for (let i = 0; i <= arm; i++) { put(x + dx * i, y, L - 1); put(x, y + dy * i, L - 1); }
      }
      // A scan line drops through the panel as it opens.
      if (a < 0.4) { const sy = Math.round(y0 + (y1 - y0) * (a / 0.4)); for (let x = x0 + 1; x < x1; x++) put(x, sy, 2); }
      // The glyph: hot cells, flickering in like a projector for its first moment.
      if (a > 0.12) rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (row[i] === '#') {
          if (a < 0.3 && ((i * 7 + j * 3 + Math.floor(a * 40)) % 3) === 0) continue;
          for (let p = 0; p < sc; p++) for (let q = 0; q < sc; q++) put(gx - Math.ceil(w / 2) + i * sc + q, y0 + pad + j * sc + p, L);
        }
      });
      // A small bar under the panel fills over the moment, like a HUD timer.
      const fill = Math.round((x1 - x0 - 2) * clamp(a / dur, 0, 1));
      for (let x = 0; x <= x1 - x0 - 2; x++) put(x0 + 1 + x, y1 + 2, x <= fill ? 2 : 1);
    },
  };
})();
