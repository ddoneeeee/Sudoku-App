// Sudoku-Erkennung: Raster finden, entzerren, Zellen ausschneiden, Ziffern lesen.
// Läuft komplett im Browser, ohne Internet.
'use strict';
const Vision = (() => {

  // ---------- Grundfunktionen ----------
  function toGray(rgba, n) {
    const g = new Uint8ClampedArray(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
    return g;
  }

  // Adaptive Schwelle (Mittelwert im Fenster), 1 = Tinte
  function adaptive(g, w, h, block, C) {
    const W = w + 1, I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
    }
    const r = block >> 1, out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
        const m = s / ((y1 - y0) * (x1 - x0));
        out[y * w + x] = g[y * w + x] < m - C ? 1 : 0;
      }
    }
    return out;
  }

  function dilate(b, w, h) {
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!b[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < w) o[yy * w + xx] = 1; } }
    }
    return o;
  }

  // Zusammenhängende Flächen (8er-Nachbarschaft)
  function components(b, w, h, wantLabels) {
    const lab = new Int32Array(w * h), comps = [], stack = new Int32Array(w * h);
    let id = 0;
    for (let s = 0; s < w * h; s++) {
      if (!b[s] || lab[s]) continue;
      id++;
      const c = { id, n: 0, minx: w, miny: h, maxx: 0, maxy: 0, tl: [0, 0, 1e9], tr: [0, 0, -1e9], br: [0, 0, -1e9], bl: [0, 0, 1e9] };
      let sp = 0; stack[sp++] = s; lab[s] = id;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p - x) / w;
        c.n++;
        if (x < c.minx) c.minx = x; if (x > c.maxx) c.maxx = x; if (y < c.miny) c.miny = y; if (y > c.maxy) c.maxy = y;
        const sm = x + y, df = x - y;
        if (sm < c.tl[2]) c.tl = [x, y, sm]; if (sm > c.br[2]) c.br = [x, y, sm];
        if (df > c.tr[2]) c.tr = [x, y, df]; if (df < c.bl[2]) c.bl = [x, y, df];
        for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx; if (b[q] && !lab[q]) { lab[q] = id; stack[sp++] = q; } } }
      }
      comps.push(c);
    }
    return wantLabels ? { comps, lab } : { comps };
  }

  // ---------- Perspektive ----------
  // Homographie, die das Quadrat [0,N]² auf das Viereck q (tl,tr,br,bl) abbildet
  function homography(q, N) {
    const src = [[0, 0], [N, 0], [N, N], [0, N]], A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
    }
    return B.map((b, i) => b / A[i][i]).concat(1);
  }

  // Entzerrt das Viereck q aus img (ImageData) auf N×N, mit 2-fachem Supersampling
  function warp(img, q, N) {
    const ss = 2, M = N * ss, H = homography(q, M), { width: w, height: h, data: d } = img;
    const big = new Float32Array(M * M * 3);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const X = x + .5, Y = y + .5, z = H[6] * X + H[7] * Y + 1;
      let u = (H[0] * X + H[1] * Y + H[2]) / z - .5, v = (H[3] * X + H[4] * Y + H[5]) / z - .5;
      u = Math.min(w - 1.001, Math.max(0, u)); v = Math.min(h - 1.001, Math.max(0, v));
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, o = (y * M + x) * 3;
      for (let c = 0; c < 3; c++) {
        const a = d[(y0 * w + x0) * 4 + c], b = d[(y0 * w + x0 + 1) * 4 + c],
              e = d[((y0 + 1) * w + x0) * 4 + c], f = d[((y0 + 1) * w + x0 + 1) * 4 + c];
        big[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
      }
    }
    const out = new ImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) {
      let s = 0; for (let dy = 0; dy < ss; dy++) for (let dx = 0; dx < ss; dx++) s += big[((y * ss + dy) * M + x * ss + dx) * 3 + c];
      out.data[(y * N + x) * 4 + c] = s / (ss * ss); out.data[(y * N + x) * 4 + 3] = 255;
    }
    return out;
  }

  // Bewertet, ob ein entzerrtes Bild wie ein 9×9-Raster aussieht (Linien an den richtigen Stellen)
  function gridScore(img) {
    const N = img.width, g = toGray(img.data, N * N), b = adaptive(g, N, N, 15, 6), cs = N / 9;
    const frac = (pos, vertical) => {
      let hit = 0;
      for (let t = 2; t < N - 2; t++) {
        let any = 0;
        for (let k = -2; k <= 2; k++) { const p = Math.round(pos) + k; if (p < 0 || p >= N) continue;
          if (vertical ? b[t * N + p] : b[p * N + t]) { any = 1; break; } }
        hit += any;
      }
      return hit / (N - 4);
    };
    let on = 0, off = 0;
    for (let i = 1; i <= 8; i++) { on += frac(i * cs, true) + frac(i * cs, false); }
    for (let i = 0; i < 9; i++) { off += frac(i * cs + cs / 2, true) + frac(i * cs + cs / 2, false); }
    return { on: on / 16, off: off / 18 };
  }

  // ---------- Raster finden ----------
  function findGrids(full) {
    const W0 = full.width, H0 = full.height, k = Math.min(1, 1000 / Math.max(W0, H0));
    const w = Math.round(W0 * k), h = Math.round(H0 * k);
    const cv = new OffscreenCanvasOr(w, h), cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(full.canvas, 0, 0, w, h);
    const small = cx.getImageData(0, 0, w, h), g = toGray(small.data, w * h);
    const bin = dilate(adaptive(g, w, h, 25, 7), w, h);
    const { comps } = components(bin, w, h);
    const cand = [];
    for (const c of comps) {
      const bw = c.maxx - c.minx + 1, bh = c.maxy - c.miny + 1;
      if (bw * bh < 0.02 * w * h || bw < 80 || bh < 80) continue;
      if (c.minx <= 2 || c.miny <= 2 || c.maxx >= w - 3 || c.maxy >= h - 3) continue; // angeschnitten
      if (bw / bh > 2 || bh / bw > 2) continue;
      if (c.n / (bw * bh) > 0.5) continue; // zu voll für Linien
      const q = [c.tl, c.tr, c.br, c.bl].map(p => [p[0], p[1]]);
      const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const s = [side(q[0], q[1]), side(q[1], q[2]), side(q[2], q[3]), side(q[3], q[0])];
      if (Math.max(...s) / Math.min(...s) > 1.7) continue;
      const area = Math.abs((q[0][0] * q[1][1] - q[1][0] * q[0][1]) + (q[1][0] * q[2][1] - q[2][0] * q[1][1]) + (q[2][0] * q[3][1] - q[3][0] * q[2][1]) + (q[3][0] * q[0][1] - q[0][0] * q[3][1])) / 2;
      if (area < 0.6 * bw * bh) continue;
      const sc = gridScore(warp(small, q, 270));
      if (sc.on < 0.55 || sc.on - sc.off < 0.25) continue;
      cand.push({ q: q.map(p => [p[0] / k, p[1] / k]), area, score: sc.on - sc.off });
    }
    cand.sort((a, b) => b.area - a.area);
    const inside = (q, p) => { // Punkt in konvexem Viereck?
      let sgn = 0;
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], cr = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        if (cr !== 0) { if (sgn && Math.sign(cr) !== sgn) return false; sgn = Math.sign(cr); } }
      return true;
    };
    const center = q => [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];
    const out = [];
    for (const c of cand) {
      if (out.some(o => inside(o.q, center(c.q)) || inside(c.q, center(o.q)))) continue;
      out.push(c);
    }
    // Lesereihenfolge: oben vor unten, bei gleicher Höhe links vor rechts
    out.sort((a, b) => { const A = center(a.q), B = center(b.q), hgt = Math.abs(a.q[3][1] - a.q[0][1]);
      return Math.abs(A[1] - B[1]) < hgt / 2 ? A[0] - B[0] : A[1] - B[1]; });
    return out.map(o => o.q);
  }
  function OffscreenCanvasOr(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---------- Zellen ----------
  function resize(src, sw, sh, dw, dh) {
    const out = new Float32Array(dw * dh);
    if (dw >= sw && dh >= sh) { // vergrößern: bilinear
      for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
        const u = Math.max(0, Math.min(sw - 1, (x + .5) * sw / dw - .5)), v = Math.max(0, Math.min(sh - 1, (y + .5) * sh / dh - .5));
        const x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), fx = u - x0, fy = v - y0;
        out[y * dw + x] = (src[y0 * sw + x0] * (1 - fx) + src[y0 * sw + x1] * fx) * (1 - fy) + (src[y1 * sw + x0] * (1 - fx) + src[y1 * sw + x1] * fx) * fy;
      }
      return out;
    }
    const fx = sw / dw, fy = sh / dh; // verkleinern: Flächenmittel
    for (let y = 0; y < dh; y++) {
      const ya = y * fy, yb = ya + fy;
      for (let x = 0; x < dw; x++) {
        const xa = x * fx, xb = xa + fx; let s = 0, a = 0;
        for (let yy = Math.floor(ya); yy < Math.min(sh, Math.ceil(yb)); yy++) {
          const wy = Math.min(yb, yy + 1) - Math.max(ya, yy);
          for (let xx = Math.floor(xa); xx < Math.min(sw, Math.ceil(xb)); xx++) {
            const wx = Math.min(xb, xx + 1) - Math.max(xa, xx); s += src[yy * sw + xx] * wx * wy; a += wx * wy;
          }
        }
        out[y * dw + x] = a ? s / a : 0;
      }
    }
    return out;
  }

  function norm28(soft, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (soft[y * w + x] > .25) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, crop = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) crop[y * cw + x] = soft[(y + y0) * w + x + x0];
    const k = 20 / Math.max(cw, ch), nw = Math.max(1, Math.round(cw * k)), nh = Math.max(1, Math.round(ch * k));
    const r = resize(crop, cw, ch, nw, nh), out = new Float32Array(784), ox = (28 - nw) >> 1, oy = (28 - nh) >> 1;
    let mx = 1e-3;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const v = r[y * nw + x]; out[(y + oy) * 28 + x + ox] = v; if (v > mx) mx = v; }
    for (let i = 0; i < 784; i++) out[i] = Math.min(1, out[i] / mx);
    return out;
  }

  // Findet die tatsächlichen Positionen der 10 Rasterlinien (Spalten oder Zeilen)
  function linePos(th, N, vertical) {
    const prof = new Float32Array(N);
    for (let a = 0; a < N; a++) { let s = 0; for (let t = 0; t < N; t++) s += vertical ? th[t * N + a] : th[a * N + t]; prof[a] = s; }
    const sm = new Float32Array(N); for (let a = 0; a < N; a++) { let s = 0; for (let k = -1; k <= 1; k++) { const q = a + k; if (q >= 0 && q < N) s += prof[q]; } sm[a] = s; }
    const S = N / 9, pos = [];
    for (let k = 0; k <= 9; k++) {
      const e = k * S, lo = Math.max(0, Math.round(e - (k === 0 ? 0 : 12))), hi = Math.min(N - 1, Math.round(e + (k === 9 ? 0 : 12)));
      let best = Math.round(Math.min(N - 1, e)), bv = -1;
      for (let q = lo; q <= hi; q++) if (sm[q] > bv) { bv = sm[q]; best = q; }
      pos.push(bv > N * 0.25 ? best : Math.round(e));
    }
    return pos;
  }

  function cells(img) {
    const N = img.width, d = img.data, m = 5;
    const g = toGray(d, N * N), th = adaptive(g, N, N, 31, 15), weak = adaptive(g, N, N, 31, 5), res = [];
    const xs = linePos(th, N, true), ys = linePos(th, N, false);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const X = xs[c] + m, Y = ys[r] + m, cw = Math.max(10, xs[c + 1] - m - X), ch = Math.max(10, ys[r + 1] - m - Y);
      const b = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) b[y * cw + x] = th[Math.min(N - 1, Y + y) * N + Math.min(N - 1, X + x)];
      // Reste von Rasterlinien entfernen: lange gerade Stücke am Zellrand, die bis an den Rand reichen
      const kill = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) { if (y > ch * .3 && y < ch * .7) continue; let s = 0;
        for (let x = 0; x <= cw; x++) { if (x < cw && b[y * cw + x]) continue; if (x - s >= cw * .6 && (s === 0 || x === cw)) for (let k = s; k < x; k++) kill[y * cw + k] = 1; s = x + 1; } }
      for (let x = 0; x < cw; x++) { if (x > cw * .3 && x < cw * .7) continue; let s = 0;
        for (let y = 0; y <= ch; y++) { if (y < ch && b[y * cw + x]) continue; if (y - s >= ch * .6 && (s === 0 || y === ch)) for (let k = s; k < y; k++) kill[k * cw + x] = 1; s = y + 1; } }
      for (let i = 0; i < cw * ch; i++) if (kill[i]) b[i] = 0;
      const { comps, lab } = components(b, cw, ch, true), keep = new Uint8Array(cw * ch), ok = new Set();
      for (const k of comps) {
        const W = k.maxx - k.minx + 1, H = k.maxy - k.miny + 1;
        if (k.n < 10) continue;
        const cx = k.minx + W / 2, cy = k.miny + H / 2;
        if (!(cx > .15 * cw && cx < .85 * cw && cy > .15 * ch && cy < .85 * ch)) continue;
        if ((W > .9 * cw && H < .15 * ch) || (H > .9 * ch && W < .15 * cw)) continue;
        ok.add(k.id);
      }
      let ink = 0; const st = [], strong = new Uint8Array(cw * ch);
      for (let i = 0; i < cw * ch; i++) if (ok.has(lab[i])) { keep[i] = 1; strong[i] = 1; ink++; st.push(i); }
      // Helle Tinte, die an kräftige Striche anschließt, mitnehmen (schwache Schwelle)
      while (st.length) { const p = st.pop(), px = p % cw, py = (p - px) / cw;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = px + dx, yy = py + dy;
          if (xx < 0 || yy < 0 || xx >= cw || yy >= ch) continue; const q = yy * cw + xx;
          if (keep[q] || kill[q] || !weak[Math.min(N - 1, Y + yy) * N + Math.min(N - 1, X + xx)]) continue;
          if (xx < 1 || yy < 1 || xx >= cw - 1 || yy >= ch - 1) continue;
          keep[q] = 1; ink++; st.push(q); } }
      if (ink < 25) { res.push(null); continue; }
      const bgv = [], inkv = [], darkSat = []; const hues = [];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const i = y * cw + x, pi = Math.min(N - 1, Y + y) * N + Math.min(N - 1, X + x), gv = g[pi];
        if (keep[i]) {
          inkv.push(gv);
          if (!strong[i]) continue;
          const o = pi * 4, R = d[o], G = d[o + 1], B = d[o + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
          darkSat.push([gv, mx ? (mx - mn) / mx * 255 : 0, Math.max(B - (R + G) / 2, R - (G + B) / 2 - 10)]);
          let hu = 0; if (mx !== mn) { if (mx === R) hu = 60 * (G - B) / (mx - mn); else if (mx === G) hu = 120 + 60 * (B - R) / (mx - mn); else hu = 240 + 60 * (R - G) / (mx - mn); }
          if (hu < 0) hu += 360; hues.push(hu / 2);
        } else bgv.push(gv);
      }
      bgv.sort((a, b) => a - b); inkv.sort((a, b) => a - b); hues.sort((a, b) => a - b);
      const bg = bgv.length ? bgv[bgv.length >> 1] : 255, dark = inkv[Math.floor(inkv.length * .1)];
      const keepD = dilate(keep, cw, ch), soft = new Float32Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const i = y * cw + x; if (!keepD[i]) continue;
        soft[i] = Math.max(0, Math.min(1, (bg - g[Math.min(N - 1, Y + y) * N + Math.min(N - 1, X + x)]) / Math.max(bg - dark, 1)));
      }
      const im = norm28(soft, cw, ch);
      if (!im) { res.push(null); continue; }
      darkSat.sort((a, b) => a[0] - b[0]);
      const nd = Math.max(1, Math.round(darkSat.length * .3)); let sat = 0, blu = 0; for (let k = 0; k < nd && k < darkSat.length; k++) { sat += darkSat[k][1]; blu += darkSat[k][2]; } sat /= Math.min(nd, darkSat.length) || 1; blu /= Math.min(nd, darkSat.length) || 1;
      res.push({ img: im, sat, blu, hue: hues[hues.length >> 1], area: ink });
    }
    return res;
  }

  // ---------- Ziffern-Netz ----------
  let net = null;
  async function loadNet(base = '') {
    if (net) return net;
    const meta = await (await fetch(base + 'model.json')).json();
    const buf = new Float32Array(await (await fetch(base + 'model.bin')).arrayBuffer());
    net = {}; let o = 0;
    for (const [name, shape] of meta.layers) { const n = shape.reduce((a, b) => a * b, 1); net[name] = buf.subarray(o, o + n); o += n; }
    return net;
  }
  function conv(inp, H, W, Ci, w, b, Co) { // SAME, 3×3, HWIO
    const out = new Float32Array(H * W * Co);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * Co;
      for (let c = 0; c < Co; c++) out[o + c] = b[c];
      for (let ky = 0; ky < 3; ky++) { const yy = y + ky - 1; if (yy < 0 || yy >= H) continue;
        for (let kx = 0; kx < 3; kx++) { const xx = x + kx - 1; if (xx < 0 || xx >= W) continue;
          const ib = (yy * W + xx) * Ci, wb = (ky * 3 + kx) * Ci * Co;
          for (let i = 0; i < Ci; i++) { const v = inp[ib + i]; if (!v) continue; const wo = wb + i * Co;
            for (let c = 0; c < Co; c++) out[o + c] += v * w[wo + c]; } } }
      for (let c = 0; c < Co; c++) if (out[o + c] < 0) out[o + c] = 0;
    }
    return out;
  }
  function pool(inp, H, W, C) {
    const h = H >> 1, w = W >> 1, out = new Float32Array(h * w * C);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < C; c++) {
      let m = -1e9; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) m = Math.max(m, inp[((2 * y + dy) * W + 2 * x + dx) * C + c]);
      out[(y * w + x) * C + c] = m;
    }
    return out;
  }
  function predict(img) {
    const n = net;
    let a = pool(conv(img, 28, 28, 1, n.c1, n.b1, 16), 28, 28, 16);
    a = pool(conv(a, 14, 14, 16, n.c2, n.b2, 32), 14, 14, 32);
    const hid = new Float32Array(64);
    for (let j = 0; j < 64; j++) { let s = n.e1[j]; for (let i = 0; i < 1568; i++) s += a[i] * n.d1[i * 64 + j]; hid[j] = s > 0 ? s : 0; }
    const o = new Float32Array(10);
    for (let j = 0; j < 10; j++) { let s = n.e2[j]; for (let i = 0; i < 64; i++) s += hid[i] * n.d2[i * 10 + j]; o[j] = s; }
    let mx = -1e9; for (let j = 0; j < 9; j++) mx = Math.max(mx, o[j]);
    const p = []; let z = 0; for (let j = 0; j < 9; j++) { p[j] = Math.exp(o[j] - mx); z += p[j]; }
    for (let j = 0; j < 9; j++) p[j] /= z;
    let best = 0; for (let j = 1; j < 9; j++) if (p[j] > p[best]) best = j;
    return { digit: best + 1, prob: p[best], probs: p, hand: 1 / (1 + Math.exp(-o[9])), emb: hid };
  }

  return { findGrids, warp, cells, loadNet, predict };
})();
if (typeof module !== 'undefined') module.exports = Vision;
