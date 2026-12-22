'use strict';
{
const $ = s => document.querySelector(s);
const U = [];
for (let k = 0; k < 9; k++) { const r = [], c = [], b = []; for (let j = 0; j < 9; j++) { r.push(k * 9 + j); c.push(j * 9 + k); b.push((Math.floor(k / 3) * 3 + Math.floor(j / 3)) * 9 + (k % 3) * 3 + j % 3); } U.push(r, c, b); }

let uid = 1;
const blank = () => ({ id: uid++, vals: Array(81).fill(0), given: Array(81).fill(false), unsure: Array(81).fill(false), show: false, editGiven: false, img: null, showImg: false, emb: null, pred: null });
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let state = { sudokus: [] };
let memory = store.get('sudoku-memory', []); // gelernte Korrekturen: {e:[64], d}

// ---------- Prüfen ----------
function solve(vals, limit) {
  const g = vals.slice(), R = Array(9).fill(0), C = Array(9).fill(0), B = Array(9).fill(0);
  const bi = i => Math.floor(i / 27) * 3 + Math.floor(i % 9 / 3);
  for (let i = 0; i < 81; i++) { const v = g[i]; if (!v) continue; const m = 1 << v, r = Math.floor(i / 9), c = i % 9, b = bi(i); if (R[r] & m || C[c] & m || B[b] & m) return { count: 0 }; R[r] |= m; C[c] |= m; B[b] |= m; }
  let count = 0, sol = null, steps = 0;
  const rec = () => {
    if (++steps > 200000) return;
    let best = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) { if (g[i]) continue; const m = ~(R[Math.floor(i / 9)] | C[i % 9] | B[bi(i)]) & 0x3FE; let n = 0, t = m; while (t) { t &= t - 1; n++; } if (n < bc) { bc = n; best = i; bm = m; if (!n) return; } }
    if (best < 0) { count++; if (!sol) sol = g.slice(); return; }
    const r = Math.floor(best / 9), c = best % 9, b = bi(best);
    for (let v = 1; v <= 9; v++) { const m = 1 << v; if (!(bm & m)) continue; g[best] = v; R[r] |= m; C[c] |= m; B[b] |= m; rec(); g[best] = 0; R[r] &= ~m; C[c] &= ~m; B[b] &= ~m; if (count >= limit) return; }
  };
  rec(); return { count, sol };
}
function check(s) {
  const v = s.vals, conflict = new Set(), wrong = new Set();
  for (const u of U) { const seen = {}; for (const i of u) { if (!v[i]) continue; (seen[v[i]] ??= []).push(i); } for (const k in seen) if (seen[k].length > 1) seen[k].forEach(i => conflict.add(i)); }
  const filled = v.filter(Boolean).length, gc = s.given.filter((g, i) => g && v[i]).length;
  let mode = 'rules', sol = null, dead = false;
  if (gc >= 17) { const r = solve(v.map((x, i) => s.given[i] ? x : 0), 2); if (r.count === 1) { mode = 'sol'; sol = r.sol; for (let i = 0; i < 81; i++) if (v[i] && !s.given[i] && v[i] !== sol[i]) wrong.add(i); } else if (r.count === 0) mode = 'badgiven'; else mode = 'multi'; }
  if (mode !== 'sol' && !conflict.size && filled < 81) dead = solve(v, 1).count === 0;
  return { conflict, wrong, sol, mode, empty: 81 - filled, dead };
}
function status(r) {
  const n = r.wrong.size, e = r.empty, leer = e === 1 ? '1 Feld' : e + ' Felder';
  if (r.mode === 'badgiven') return ['bad', 'Die Vorgaben passen nicht zusammen', 'Wahrscheinlich wurde eine gedruckte Zahl falsch gelesen oder als Handschrift erkannt. Vergleiche mit dem Foto.'];
  if (r.mode === 'sol') {
    if (n) return ['bad', n === 1 ? '1 falsche Zahl' : n + ' falsche Zahlen', (r.conflict.size ? 'Rot umrandet: doppelte Zahlen. ' : '') + (e ? 'Außerdem noch ' + leer + ' leer.' : 'Alle Felder sind ausgefüllt.')];
    return e ? ['info', 'Bisher alles richtig', 'Noch ' + leer + ' leer.'] : ['ok', 'Richtig gelöst!', 'Jede Zahl stimmt mit der Lösung überein.'];
  }
  if (r.conflict.size) return ['bad', 'Doppelte Zahlen gefunden', r.conflict.size + ' Felder rot umrandet: gleiche Zahl in Zeile, Spalte oder Block.'];
  if (!e) return ['ok', 'Richtig gelöst!', 'Alle Regeln sind erfüllt.'];
  if (r.dead) return ['bad', 'Irgendwo steckt ein Fehler', 'Keine doppelte Zahl, aber so ist das Sudoku nicht mehr lösbar.'];
  return ['info', 'Bisher kein Fehler gefunden', 'Noch ' + leer + ' leer.' + (r.mode === 'multi' ? ' Die Vorgaben erlauben mehrere Lösungen, daher nur Regelprüfung.' : '')];
}

// ---------- Anzeige ----------
const cellIdx = (b, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + k % 3;
function render() {
  const L = $('#list');
  L.innerHTML = state.sudokus.map((s, n) => `
  <section class="card" data-id="${s.id}">
    <div class="top"><h2>Sudoku ${n + 1}</h2>
      <button class="ghost sm" data-a="show">Lösung</button>
      ${s.img ? '<button class="ghost sm" data-a="img">Foto</button>' : ''}
      <button class="ghost sm" data-a="del" aria-label="Sudoku ${n + 1} entfernen">✕</button></div>
    <p class="stat"></p><p class="sub"></p>
    <div class="board">${[...Array(9)].map((_, b) => `<div class="box">${[...Array(9)].map((_, k) => { const i = cellIdx(b, k); return `<div class="c" data-i="${i}"><input id="c${s.id}-${i}" inputmode="numeric" pattern="[1-9]*" autocomplete="off" aria-label="Zeile ${Math.floor(i / 9) + 1}, Spalte ${i % 9 + 1}"><i></i></div>`; }).join('')}</div>`).join('')}</div>
    <div class="foto" hidden><img alt="Entzerrtes Foto von Sudoku ${n + 1}"></div>
    <div class="row2"><button class="ghost sm" data-a="given"></button></div>
    <div class="legend"><span class="lg">Vorgabe</span><span class="lh">Deine Zahl</span><span class="lw">Fehler</span><span class="lu">Unsicher gelesen</span></div>
  </section>`).join('') + (state.sudokus.length < 2 ? `<div class="add"><p>${state.sudokus.length ? 'Ein zweites Sudoku gleichzeitig prüfen?' : 'Noch kein Sudoku. Fotografiere eins oder tippe die Zahlen selbst ein.'}</p><button class="ghost" data-a="new">Leeres Raster</button></div>` : '');
  state.sudokus.forEach(update);
}
function update(s) {
  const el = document.querySelector(`.card[data-id="${s.id}"]`); if (!el) return;
  const r = check(s), [cls, t, sub] = status(r);
  const st = el.querySelector('.stat'); st.className = 'stat ' + cls; st.textContent = t; el.querySelector('.sub').textContent = sub;
  el.querySelectorAll('.c').forEach(c => {
    const i = +c.dataset.i, inp = c.firstElementChild, v = s.vals[i];
    if (document.activeElement !== inp) inp.value = v || '';
    inp.readOnly = s.editGiven;
    c.className = 'c' + (s.given[i] && v ? ' g' : '') + (s.unsure[i] ? ' u' : '') + (r.conflict.has(i) ? ' x' : '') + (r.wrong.has(i) ? ' w' : '') + (!v && s.show && r.sol ? ' e' : '');
    c.lastElementChild.textContent = s.show && r.sol && (r.wrong.has(i) || !v) ? r.sol[i] : '';
  });
  const sb = el.querySelector('[data-a=show]'); sb.textContent = s.show ? 'Lösung aus' : 'Lösung'; sb.disabled = !r.sol;
  el.querySelector('[data-a=given]').textContent = s.editGiven ? 'Fertig: Vorgaben markiert' : 'Vorgaben falsch erkannt? Antippen zum Umschalten';
  el.querySelector('.board').classList.toggle('editg', s.editGiven);
  const f = el.querySelector('.foto'); f.hidden = !(s.img && s.showImg); if (s.img && s.showImg) f.firstElementChild.src = s.img;
  save();
}
function save() { store.set('sudoku-state', state.sudokus.map(({ img, showImg, emb, pred, ...r }) => r)); }

const find = el => state.sudokus.find(s => s.id === +el.closest('.card')?.dataset.id);
$('#list').addEventListener('input', e => {
  const s = find(e.target); if (!s) return; const i = +e.target.parentElement.dataset.i;
  const d = (e.target.value.match(/[1-9]/g) || []).pop() || ''; e.target.value = d;
  s.vals[i] = +d || 0; s.unsure[i] = false; if (!d) s.given[i] = false;
  learn(s, i); update(s);
});
$('#list').addEventListener('focusout', e => { const s = find(e.target); if (s) update(s); });
$('#list').addEventListener('click', e => {
  const cell = e.target.closest('.c');
  if (cell) { const s = find(cell); if (s && s.editGiven) { const i = +cell.dataset.i; if (s.vals[i]) { s.given[i] = !s.given[i]; update(s); } } }
  const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'new') { state.sudokus.push(blank()); render(); return; }
  const s = find(b); if (!s) return;
  if (a === 'del') { state.sudokus = state.sudokus.filter(x => x !== s); render(); save(); }
  else if (a === 'show') { s.show = !s.show; update(s); }
  else if (a === 'img') { s.showImg = !s.showImg; update(s); }
  else if (a === 'given') { s.editGiven = !s.editGiven; update(s); }
});

// ---------- Lernen aus Korrekturen ----------
function learn(s, i) {
  if (!s.emb || !s.emb[i] || !s.vals[i]) return;
  if (s.pred && s.pred[i] === s.vals[i]) return;
  memory.push({ e: Array.from(s.emb[i], x => Math.round(x * 1000) / 1000), d: s.vals[i] });
  if (memory.length > 400) memory = memory.slice(-400);
  store.set('sudoku-memory', memory); memInfo();
}
function recall(emb) {
  let best = 0, d = 0; const na = Math.hypot(...emb) || 1;
  for (const m of memory) { let dot = 0, nb = 0; for (let k = 0; k < 64; k++) { dot += emb[k] * m.e[k]; nb += m.e[k] * m.e[k]; }
    const sim = dot / (na * (Math.sqrt(nb) || 1)); if (sim > best) { best = sim; d = m.d; } }
  return best > 0.93 ? d : 0;
}
function memInfo() {
  $('#mem').textContent = memory.length ? `Die App hat aus ${memory.length} Korrektur${memory.length === 1 ? '' : 'en'} deine Handschrift dazugelernt.` : 'Wenn du eine falsch gelesene Zahl korrigierst, merkt sich die App das für deine Handschrift.';
  $('#memreset').hidden = !memory.length;
}
$('#memreset').addEventListener('click', () => { if ($('#memreset').dataset.sure) { memory = []; store.set('sudoku-memory', memory); delete $('#memreset').dataset.sure; $('#memreset').textContent = 'Gelerntes löschen'; memInfo(); } else { $('#memreset').dataset.sure = 1; $('#memreset').textContent = 'Wirklich löschen?'; } });

// ---------- Foto verarbeiten ----------
const msg = t => $('#msg').textContent = t || '';
const busy = (on, t) => { $('#busy').classList.toggle('on', on); $('#busyT').textContent = t || ''; $('#cam').disabled = $('#gal').disabled = on; };
const tick = () => new Promise(r => setTimeout(r, 30));

async function openImage(file) {
  try { const b = await createImageBitmap(file, { imageOrientation: 'from-image' }); if (b.width) return b; } catch (e) {}
  try { const b = await createImageBitmap(file); if (b.width) return b; } catch (e) {}
  return await new Promise((ok, bad) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('Das Foto ließ sich nicht öffnen (' + (file.type || 'unbekanntes Format') + ').')); im.src = u; });
}

async function readPhoto(file) {
  const bmp = await openImage(file);
  const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight, k = Math.min(1, 2200 / Math.max(W, H));
  const cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const data = cx.getImageData(0, 0, cv.width, cv.height);
  busy(true, 'Suche Sudokus…'); await tick();
  const quads = Vision.findGrids({ canvas: cv, width: cv.width, height: cv.height });
  const out = [];
  for (const q of quads.slice(0, 2)) {
    busy(true, `Lese Sudoku ${out.length + 1}…`); await tick();
    const w = Vision.warp(data, q, 450), cs = Vision.cells(w), s = blank();
    const pc = document.createElement('canvas'); pc.width = pc.height = 450; pc.getContext('2d').putImageData(w, 0, 0); s.img = pc.toDataURL('image/jpeg', 0.8);
    s.emb = Array(81).fill(null); s.pred = Array(81).fill(0);
    // Druck oder Handschrift? Bei farbiger Tinte (blau, rot) trennt der Farbanteil, sonst (Bleistift) entscheidet das Netz.
    const sats = cs.filter(Boolean).map(c => c.blu).sort((a, b) => a - b);
    let split = -1, bestV = 0;
    for (let k = 1; k < sats.length; k++) {
      const A = sats.slice(0, k), B = sats.slice(k), ma = A.reduce((x, y) => x + y, 0) / A.length, mb = B.reduce((x, y) => x + y, 0) / B.length;
      const v = A.length * B.length * (mb - ma) ** 2; if (v > bestV) { bestV = v; split = (sats[k - 1] + sats[k]) / 2; var gap = mb - ma, nb = B.length; }
    }
    const byColor = split > 0 && gap > 7 && nb >= 3;
    cs.forEach((c, i) => {
      if (!c) return;
      const p = Vision.predict(c.img);
      let d = p.digit; const mem = recall(p.emb); if (mem) d = mem;
      s.vals[i] = d; s.pred[i] = d; s.emb[i] = p.emb;
      s.unsure[i] = !mem && p.prob < 0.85;
      s.given[i] = byColor ? c.blu < split : p.hand < 0.5;
    });
    out.push(s);
  }
  return out;
}

async function onFiles(e) {
  const files = [...e.target.files].slice(0, 2); e.target.value = ''; if (!files.length) return;
  msg(''); busy(true, 'Lade Erkennung…');
  try {
    await Vision.loadNet();
    const found = [];
    for (const f of files) found.push(...await readPhoto(f));
    busy(false);
    if (!found.length) { msg('Kein vollständiges Sudoku gefunden. Fotografiere möglichst gerade von oben, mit allen vier Ecken des Rasters im Bild und gutem Licht.'); return; }
    let keep = state.sudokus.filter(s => s.vals.some(Boolean));
    if (keep.length + found.length > 2) keep = [];
    state.sudokus = keep.concat(found).slice(0, 2);
    render();
    if (found.length > 2) msg('Mehr als zwei Sudokus gefunden, die ersten zwei werden geprüft.');
  } catch (err) { busy(false); msg('Fehler: ' + (err && err.message || err)); }
}
$('#cam').addEventListener('change', onFiles);
$('#gal').addEventListener('change', onFiles);

// ---------- Start ----------
const saved = store.get('sudoku-state', null);
state.sudokus = Array.isArray(saved) && saved.length ? saved.map(s => ({ ...blank(), ...s, id: uid++, show: false, editGiven: false })) : [blank()];
render(); memInfo();
Vision.loadNet().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
