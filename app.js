(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const { lat, analyze } = window.MN;
const WRE = /([A-Za-zА-ЯЁӨҮа-яёөү0-9]+(?:[-'][A-Za-zА-ЯЁӨҮа-яёөү0-9]+)*)/;
const CYR = /[А-ЯЁӨҮа-яёөү]/;
const fmt = t => { t = Math.floor(t || 0); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };

/* ---------- sample lesson (written for this app, no video) ---------- */
const SAMPLE = { id: 'sample', title: 'Sample bit — Traffic in UB', yt: '', sample: true, lines: [
  { t: 0, e: 4, mn: 'Сайн байцгаана уу! Намайг Болд гэдэг.' },
  { t: 4, e: 10, mn: 'Би Улаанбаатарт амьдардаг, тиймээс би түгжрэлд амьдардаг гэсэн үг.' },
  { t: 10, e: 15, mn: 'Өглөө ажилдаа явахаар гарсан, орой нь гэртээ хүрсэн.' },
  { t: 15, e: 18, mn: 'Ажил дээрээ огт очоогүй.' },
  { t: 18, e: 24, mn: 'Ээж минь "Хүүхэд минь, чи хэзээ гэрлэх вэ?" гэж асуудаг.' },
  { t: 24, e: 29, mn: 'Би "Ээжээ, эхлээд машинаасаа буучихъя" гэсэн.' }] };
const SAMPLE_EN = ['Hello everyone! My name is Bold.', 'I live in Ulaanbaatar — which means I live in traffic.', 'I left for work in the morning and got home in the evening.', 'Never actually made it to work.', 'My mom keeps asking, "My child, when are you getting married?"', 'I said, "Mom, let me get out of the car first."'];

/* ---------- state ---------- */
let lessons = LS.get('sm.lessons', null) || [JSON.parse(JSON.stringify(SAMPLE))];
const cache = LS.get('sm.cache', {});
SAMPLE.lines.forEach((l, i) => { if (!cache['l:' + l.mn]) cache['l:' + l.mn] = { en: SAMPLE_EN[i], lit: '', notes: [], src: 'sample' }; });
let deck = LS.get('sm.deck', []);
const set = Object.assign({ email: '', key: '', model: 'claude-haiku-5-5' }, LS.get('sm.set', {}));
const ui = Object.assign({ lat: false, en: false, pause: true, rate: 1, rep: 1 }, LS.get('sm.ui', {}));
if (!ui.v2) { ui.pause = true; ui.rep = 1; ui.v2 = 1; }
let cur = Math.max(0, lessons.findIndex(l => l.id === LS.get('sm.cur', '')));
const writeAll = () => [['sm.lessons', lessons], ['sm.deck', deck], ['sm.set', set], ['sm.ui', ui], ['sm.cur', lessons[cur] && lessons[cur].id], ['sm.cache', cache]].map(([k, v]) => LS.set(k, v)).every(Boolean);
let fullWarned = false;
const save = () => {
  if (writeAll()) return;
  // storage is full: drop the older half of the cached translations (they can be fetched again) and try once more
  const ks = Object.keys(cache); ks.slice(0, Math.ceil(ks.length / 2)).forEach(k => delete cache[k]);
  if (!writeAll() && !fullWarned) { fullWarned = true; toast('Storage is full — your latest change may not be saved. Download a backup in Settings.', 6000); }
};
const L = () => lessons[cur];
const SLOW = 0.75; // YouTube only plays at set speeds (0.25, 0.5, 0.75, 1 …)
const REPS = [1, 2, 3, 5, 0]; // 0 = loop
const nextRep = () => REPS[(REPS.indexOf(ui.rep) + 1) % REPS.length] ?? 1;

/* ---------- parsing subtitles ---------- */
function parse(text) {
  const out = []; let t = null, e = null, lastT;
  const sec = s => s.split(':').reduce((a, b) => a * 60 + (+b), 0);
  for (let s of String(text).replace(/\r/g, '').replace(/^﻿/, '').split('\n')) {
    s = s.trim(); let m;
    if (!s || /^#SUMONGOL /.test(s) || /^WEBVTT/.test(s) || /^(NOTE|Kind:|Language:|STYLE|REGION)/.test(s) || /^\d+$/.test(s)) continue;
    if (/^\d+\s+(seconds?|minutes?|hours?)/i.test(s)) continue;
    if ((m = s.match(/^((?:\d+:)?\d{1,2}:\d{2})[,.](\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2})[,.](\d{1,3})/))) {
      t = sec(m[1]) + (+m[2].padEnd(3, '0')) / 1000; e = sec(m[3]) + (+m[4].padEnd(3, '0')) / 1000; continue;
    }
    if (/^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(s)) { t = sec(s); e = null; continue; }
    if ((m = s.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/))) { t = sec(m[1]); e = null; s = m[2]; }
    s = s.replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').replace(/\[[^\]]*\]/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) continue;
    const last = out[out.length - 1];
    if (last && last.mn === s) { if (e != null) last.e = e; continue; }
    if (last && t != null && lastT === t && last.mn.length < 200) last.mn += ' ' + s;
    else out.push({ t, e, mn: s });
    lastT = t;
  }
  for (let i = 0; i < out.length; i++) if (out[i].e == null && out[i + 1] && out[i + 1].t != null) out[i].e = out[i + 1].t;
  return out;
}
const ytId = u => (String(u).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || String(u).match(/\[([\w-]{11})\]/) || String(u).match(/^([\w-]{11})$/) || [])[1] || '';

/* ---------- translation providers ---------- */
const decode = s => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
async function memory(q) {
  q = q.slice(0, 240);
  const u = 'https://api.mymemory.translated.net/get?langpair=mn|en&q=' + encodeURIComponent(q) + (set.email ? '&de=' + encodeURIComponent(set.email) : '');
  const r = await fetch(u); const j = await r.json();
  const txt = decode((j.responseData && j.responseData.translatedText) || '');
  if (+j.responseStatus === 429 || /MYMEMORY WARNING|QUOTA/i.test(txt)) throw new Error('quota');
  if (+j.responseStatus !== 200 || !txt) throw new Error('mymemory');
  return txt;
}
async function claude(prompt, max) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': set.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: set.model, max_tokens: max || 900, messages: [{ role: 'user', content: prompt }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('Claude error ' + r.status));
  const t = (j.content || []).map(c => c.text || '').join('');
  const a = Math.min(...['{', '['].map(c => { const i = t.indexOf(c); return i < 0 ? 1e9 : i; }));
  return JSON.parse(t.slice(a, Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')) + 1));
}
const errText = e => e && e.message === 'quota' ? 'Free translation limit reached for today. Add an email or a Claude key in Settings.' : e && /api key|authentication|401/i.test(e.message) ? 'Your Claude key was refused — check it in Settings.' : 'Couldn’t translate right now — check your connection and try again.';
const TUTOR = 'You are a Mongolian (Khalkha, Cyrillic) tutor for an English speaker learning from stand-up comedy.';

/* ---------- players: a YouTube video, or a video file from this device ---------- */
let player = null, ready = false, apiReady = false, wantId = '';
let ytP = null, ytReady = false, ytStarted = false;
window.onYouTubeIframeAPIReady = () => { apiReady = true; if (wantId) makePlayer(wantId); };
(function loadApi() { const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); })();
function useYT() {
  player = ytP; ready = ytReady;
  try { lv.pause(); } catch (e) {} lv.hidden = true; $('#ph').hidden = true; $('#yt').hidden = false;
  document.body.classList.toggle('started', ytStarted);
}
function makePlayer(id) {
  if (ytP && ytReady) { useYT(); ytP.cueVideoById(id); return; }
  player = null; ready = false; lv.hidden = true; $('#ph').hidden = true; $('#yt').hidden = false;
  if (ytP) return;
  ytP = new YT.Player('yt', {
    videoId: id, playerVars: { playsinline: 1, rel: 0, modestbranding: 1, cc_load_policy: 0, disablekb: 1 },
    events: {
      onReady: () => { ytReady = true; try { ytP.setPlaybackRate(ui.rate); } catch (e) {} if (L().yt) { useYT(); if (L().yt !== id) ytP.cueVideoById(L().yt); } },
      onStateChange: e => { if (e.data === 1) { ytStarted = true; if (player === ytP) document.body.classList.add('started'); } if (player === ytP) onState(e); }
    }
  });
}
// a video (or audio) file the person chose; kept in this browser's storage so it survives reloads
const lv = document.createElement('video');
lv.id = 'lv'; lv.setAttribute('playsinline', ''); lv.playsInline = true; lv.preload = 'auto'; lv.hidden = true;
$('#frame').insertBefore(lv, $('#tapv'));
const lvControls = () => { lv.controls = !matchMedia('(max-width:860px)').matches; };
lvControls(); matchMedia('(max-width:860px)').addEventListener('change', lvControls);
const LOCAL = {
  getCurrentTime: () => lv.currentTime,
  getPlayerState: () => lv.ended ? 0 : lv.paused ? 2 : 1,
  seekTo: t => { try { lv.currentTime = t; } catch (e) {} },
  playVideo: () => { const p = lv.play(); if (p && p.catch) p.catch(() => {}); },
  pauseVideo: () => lv.pause(),
  setPlaybackRate: r => { lv.playbackRate = r; },
  getVideoData: () => ({}), cueVideoById: () => {}
};
lv.addEventListener('playing', () => { if (player === LOCAL) onState({ data: 1 }); });
lv.addEventListener('pause', () => { if (player === LOCAL) onState({ data: 2 }); });
lv.addEventListener('loadedmetadata', () => { if (player === LOCAL) { ready = true; lv.playbackRate = ui.rate; } });
const memVideos = new Map();
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('standup-mongolian', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('videos', mode), q = fn(t.objectStore('videos')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
  return { get: k => run('readonly', s => s.get(k)), put: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)) };
})();
function keepVideo(id, file) {
  memVideos.set(id, file);
  return idb.put(id, file).catch(() => toast('This video plays now, but there wasn’t room to keep it — you’ll choose it again next time'));
}
let lvURL = null;
async function useLocal(v) {
  try { if (ytP && ytReady) ytP.pauseVideo(); } catch (e) {}
  player = LOCAL; ready = false; $('#yt').hidden = true; document.body.classList.add('started');
  let blob = memVideos.get(v.id);
  if (!blob) { try { blob = await idb.get(v.id); } catch (e) {} }
  if (L() !== v) return;
  if (!blob) {
    lv.hidden = true; $('#ph').hidden = false;
    $('#ph').innerHTML = '<div><p style="margin:0 0 12px">This lesson’s video isn’t saved on this device.</p><label class="chip go" style="cursor:pointer">Choose the video file<input type="file" id="relink" accept="video/*,audio/*" hidden></label></div>';
    $('#relink').onchange = e => { const f = e.target.files[0]; if (f) { keepVideo(v.id, f); useLocal(v); } };
    return;
  }
  if (lvURL) URL.revokeObjectURL(lvURL);
  lvURL = URL.createObjectURL(blob);
  $('#ph').hidden = true; lv.src = lvURL; lv.hidden = false;
}
function showVideo() {
  const v = L();
  if (v.local) { useLocal(v); return; }
  try { lv.pause(); } catch (e) {} lv.hidden = true;
  if (!v.yt) { player = null; ready = false; $('#ph').hidden = false; $('#yt').hidden = true; try { if (ytReady) ytP.pauseVideo(); } catch (e) {} $('#ph').textContent = v.sample ? 'This sample has no video — tap the lines below to try it. Add a real set on the Add video tab.' : 'No video for this lesson — add a YouTube link or a video file on the Add video tab.'; return; }
  wantId = v.yt;
  if (apiReady) makePlayer(v.yt); else { player = null; ready = false; $('#yt').hidden = true; $('#ph').hidden = false; $('#ph').textContent = 'Loading the video…'; }
}
/* The clock. YouTube reports its time late: it refreshes only every few hundred ms, and right after a seek
   it can still return the old time. So (1) between refreshes we count forward from the last reported time,
   and (2) after a seek, line-end checks wait until the reported time has caught up with the seek. */
const playing = () => { try { return ready && player.getPlayerState() === 1; } catch (e) { return false; } };
const rateNow = () => (seg && seg.rate) || ui.rate;
let clk = { raw: NaN, at: 0 }, guard = null;
function rawTime() { try { return ready ? player.getCurrentTime() : 0; } catch (e) { return 0; } }
function now() {
  const r = rawTime();
  if (player !== ytP) return r; // a local <video> reports its time exactly
  const p = performance.now();
  if (r !== clk.raw) { clk.raw = r; clk.at = p; }
  return playing() ? r + Math.min(0.4, (p - clk.at) / 1000 * rateNow()) : r;
}
function seek(t, play) {
  if (!ready) return; t = Math.max(0, t);
  const from = rawTime();
  player.seekTo(t, true); if (play) player.playVideo();
  guard = { t, from, until: performance.now() + 1000 }; dbg('seek ' + t.toFixed(2));
}
function pauseP(why) { player.pauseVideo(); dbg('pause ' + why + ' @' + rawTime().toFixed(2)); }
// still waiting for the reported time to reach the last seek?
function seeking() {
  if (!guard) return false;
  const r = rawTime();
  const moved = r !== guard.from || Math.abs(guard.from - guard.t) < 0.05;
  if (performance.now() > guard.until || (moved && r >= guard.t - 0.3 && r <= guard.t + 0.6)) { guard = null; clk.raw = NaN; return false; }
  return true;
}
/* debug readout: triple-tap the line counter (or add ?debug to the address) */
const dbgLog = [];
let dbgOn = /[?&]debug\b/.test(location.search);
function dbg(m) { dbgLog.push((performance.now() / 1000).toFixed(2) + ' ' + m); if (dbgLog.length > 8) dbgLog.shift(); }
function dbgDraw() {
  const el = $('#dbg'); el.hidden = !dbgOn; if (!dbgOn) return;
  el.textContent = `reported ${rawTime().toFixed(2)}  smoothed ${now().toFixed(2)}  rate ${rateNow()}  ${playing() ? 'playing' : 'paused'}  line ${active + 1}${guard ? '  (waiting for seek)' : ''}\n` + dbgLog.join('\n');
}

/* ---------- sync ---------- */
let active = -1, pausedFor = -1, lastUserScroll = 0, stopAt = null;
const EARLY = 0.08; // stop this much before the next line starts, so its first sound doesn't slip out
function lineAt(t) {
  const ls = L().lines; let lo = 0, hi = ls.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if ((ls[m].t ?? 0) <= t + 0.02) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}
const endOf = i => { const ls = L().lines; return ls[i + 1] && ls[i + 1].t != null ? ls[i + 1].t : (ls[i].e ?? Infinity); };
function onState(ev) {
  if (ev.data === 1 && pausedFor === active) pausedFor = -2;
  const pi = $('#bPlayI'); if (pi) pi.textContent = ev.data === 1 || ev.data === 3 ? '❚❚' : '▶';
  playState(ev.data === 1 || ev.data === 3);
  try { const d = player.getVideoData(), v = L(); if (d && d.title && v.yt === d.video_id && (v.title === 'YouTube video' || v.title === 'Untitled set')) { v.title = d.title; save(); $('#vTitle').textContent = v.title; renderPick(); renderLib(); } } catch (e) {}
}
/* segment playback (one line or one word, repeated ui.rep times) */
let seg = null, repFor = -1, repLeft = 0;
let toastT = 0;
function toast(m, ms) { const el = $('#toast'); el.textContent = m; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms || 1400); }
function playSeg(s0, e0, i, kind, rate) {
  if (!ready) return;
  if (seg && seg.rate) try { player.setPlaybackRate(ui.rate); } catch (e) {}
  seg = { s: s0, e: e0, left: reps() - 1, i, kind, rate }; repFor = -1; pausedFor = -1;
  if (rate) try { player.setPlaybackRate(rate); } catch (e) {}
  seek(s0, true);
}
setInterval(() => {
  if (!ready || !(L().yt || L().local)) return;
  if (dbgOn) dbgDraw();
  if (seeking()) return;
  const t = now(), pl = playing();
  playhead(t);
  if (seg) {
    if (pl && t >= seg.e - EARLY) {
      if (seg.left > 0) { seg.left--; seek(seg.s, true); }
      else {
        const k = seg; seg = null;
        if (k.rate) try { player.setPlaybackRate(ui.rate); } catch (e) {}
        repFor = k.i; repLeft = 0;
        if (ui.pause) { pausedFor = k.i; pauseP('end of line ' + (k.i + 1)); }
      }
    }
    return;
  }
  if (!pl) return;
  const i = lineAt(t);
  // end of the active line: reached its last moment, or already crossed into the next line between checks
  if (active >= 0 && pausedFor !== -2 && pausedFor !== active && (t >= endOf(active) - EARLY || i > active)) {
    if (repFor !== active) { repFor = active; repLeft = reps() - 1; }
    if (repLeft > 0) { repLeft--; seek(L().lines[active].t ?? 0, true); return; }
    if (ui.pause) {
      pausedFor = active; pauseP('end of line ' + (active + 1));
      if (i > active) seek(Math.max(L().lines[active].t ?? 0, endOf(active) - 0.03));
      return;
    }
  }
  if (i !== active) { if (pausedFor === -2) pausedFor = -1; setActive(i, true); }
}, 50);

function playLine(i, rate, keepSel) {
  const ls = L().lines; if (!ls.length) return;
  if (i < 0 || i >= ls.length) return toast(i < 0 ? 'Already at the first line' : 'That was the last line');
  if (!keepSel) cursorMoved = false; setActive(i, 'force');
  const e = endOf(i);
  playSeg(ls[i].t ?? 0, e === Infinity ? (ls[i].t ?? 0) + 6 : e, i, 'line', rate);
  if (!ready) toast('Load a video first');
}
/* the selection ("cursor") is the line you are about to play; it follows playback until you move it */
let cursor = -1, cursorMoved = false;
const phone = matchMedia('(max-width:860px)');
// bring a line into view; on phones keep it clear of the pinned video panel
let progScroll = 0;
// centre a line inside the transcript box only (never scroll the page itself)
function showLine(el) {
  const tr = $('#tr'); if (!el || !tr.contains(el)) return;
  if (tr.scrollHeight <= tr.clientHeight + 2) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  const r = el.getBoundingClientRect(), b = tr.getBoundingClientRect();
  progScroll = Date.now();
  tr.scrollTo({ top: tr.scrollTop + (r.top - b.top) - (tr.clientHeight - r.height) / 2, behavior: 'smooth' });
}
function markCursor(scroll) {
  document.querySelectorAll('.ln.cue').forEach(x => x.classList.remove('cue'));
  const el = $('#ln' + cursor);
  if (!el) return;
  if (cursor !== active) el.classList.add('cue');
  if (scroll) showLine(el);
}
function moveCursor(d) {
  const n = L().lines.length; if (!n) return;
  const base = cursor >= 0 ? cursor : (active >= 0 ? active : -1);
  const c = Math.max(0, Math.min(n - 1, base + d));
  if (c === base && base >= 0) return toast(d < 0 ? 'Top of the list' : 'End of the list');
  cursor = c; cursorMoved = true; markCursor(true);
  toast(`Line ${c + 1} selected — press Enter to play`);
}
const playCursor = () => playLine(cursor >= 0 ? cursor : (active >= 0 ? active : 0));
const repeatActive = () => playLine(active >= 0 ? active : 0, 0, true);
function cursorHome() { cursor = active; cursorMoved = false; markCursor(true); toast('Back to the active line'); }
function peekCursor() { const i = cursor >= 0 ? cursor : active; if (i >= 0) translateLine(i).catch(() => {}); }
const reps = () => ui.rep || Infinity;
const repLabel = () => ui.rep ? 'Repeat ' + ui.rep + '×' : 'Repeat ∞';
function setRep(n) {
  ui.rep = n; save(); setTimeout(hud); $('#cRepN').textContent = repLabel(); $('#cRepN').setAttribute('aria-pressed', n !== 1);
  toast(n ? `Each line plays ${n}×` : 'Loop the line until you move on');
  const cap = l => ui.rep ? Math.min(l, ui.rep - 1) : Infinity;
  if (seg) seg.left = cap(seg.left); repLeft = cap(repLeft);
}
function togglePlay() {
  if (!ready) return toast('Load a video first');
  if (playing()) { player.pauseVideo(); return; }
  if (active < 0) { playCursor(); return; }
  player.playVideo();
}
/* playhead: a text cursor that moves through the current line in reading order.
   Position is estimated from the line's time span, weighted by syllables (vowel groups),
   with small pauses for punctuation. Words already reached light up. */
const VOW = /[аэиоуөүыяеёюАЭИОУӨҮЫЯЕЁЮaeiouAEIOU]/, PUN = /[,.!?;:…—–]/;
const flows = new WeakMap();
function flow(mn) {
  let f = flows.get(mn); if (f) return f;
  const chars = []; let total = 0, prevV = false, n;
  const tw = document.createTreeWalker(mn, NodeFilter.SHOW_TEXT);
  while ((n = tw.nextNode())) {
    const txt = n.nodeValue;
    for (let k = 0; k < txt.length; k++) {
      const c = txt[k], v = VOW.test(c);
      const w = v ? (prevV ? 0.25 : 1) : PUN.test(c) ? 0.6 : /\s/.test(c) ? 0.1 : 0.2;
      prevV = v; chars.push({ n, k, a: total, w }); total += w;
    }
  }
  const words = [...mn.querySelectorAll('.w')].map(b => { const c = chars.find(x => x.n === b.firstChild); return { b, a: c ? c.a : 0 }; });
  f = { chars, total, words }; flows.set(mn, f); return f;
}
function caretIn(host, frac) {
  const mn = host && host.querySelector('.mn'); if (!mn) return;
  const f = flow(mn); if (!f.chars.length) return;
  const target = Math.max(0, Math.min(1, frac)) * f.total;
  let lo = 0, hi = f.chars.length - 1, ix = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (f.chars[m].a <= target) { ix = m; lo = m + 1; } else hi = m - 1; }
  const c = f.chars[ix], r = document.createRange();
  r.setStart(c.n, c.k); r.setEnd(c.n, c.k + 1);
  const rr = r.getClientRects()[0] || r.getBoundingClientRect();
  const hb = host.getBoundingClientRect();
  const x = rr.left + rr.width * Math.min(1, (target - c.a) / c.w) - hb.left - host.clientLeft;
  let cr = host.querySelector(':scope > .caret');
  if (!cr) { cr = document.createElement('i'); cr.className = 'caret'; host.appendChild(cr); }
  cr.style.height = rr.height + 'px';
  cr.style.transform = `translate(${x - 1.5}px,${rr.top - hb.top - host.clientTop}px)`;
  for (const o of f.words) o.b.classList.toggle('sd', target > 0 && o.a <= target);
}
function playhead(t) {
  if (active < 0) return;
  const l = L().lines[active]; if (!l) return;
  const s0 = l.t ?? 0, e0 = endOf(active), f = e0 === Infinity ? 0 : (t - s0) / (e0 - s0);
  caretIn($('#ln' + active + ' .body'), f);
  caretIn($('#cur'), f);
}
function togglePause() { ui.pause = !ui.pause; pausedFor = -1; save(); $('#cPause').setAttribute('aria-pressed', ui.pause); toast('Pause each line: ' + (ui.pause ? 'on' : 'off')); hud(); }
const RATES = [1, 0.75, 0.5];
function setRate(r) { ui.rate = r; save(); $('#cRate').value = String(r); try { player.setPlaybackRate(r); } catch (e) {} toast('Speed ' + r + '×'); hud(); }
function hud() {
  const n = L().lines.length;
  $('#hLine').textContent = active >= 0 ? `Line ${active + 1} / ${n}` : `${n} lines`;
  $('#hPause').setAttribute('aria-pressed', ui.pause); $('#hPause').textContent = ui.pause ? 'Pause each line ✓' : 'Pause each line ✗';
  $('#hRep').textContent = ui.rep ? 'Each line ' + ui.rep + '×' : 'Loop line ∞'; $('#hRep').classList.toggle('on', ui.rep !== 1);
  $('#hRate').textContent = ui.rate + '× speed'; $('#hRate').classList.toggle('on', ui.rate !== 1);
  document.querySelectorAll('#more [data-m]').forEach(b => {
    const m = b.dataset.m;
    if (m === 'pause') { b.textContent = 'Pause each line: ' + (ui.pause ? 'on' : 'off'); b.setAttribute('aria-pressed', ui.pause); }
    if (m === 'rep') b.textContent = 'Repeat: ' + (ui.rep ? ui.rep + '×' : 'loop');
    if (m === 'rate') b.textContent = 'Speed: ' + ui.rate + '×';
    if (m === 'lat') b.setAttribute('aria-pressed', ui.lat);
    if (m === 'en') b.setAttribute('aria-pressed', ui.en);
  });
}
function playState(on) {
  document.querySelectorAll('.ln.playing,.ln.paused').forEach(x => x.classList.remove('playing', 'paused', 'done'));
  const el = $('#ln' + active); if (el) { el.classList.add(on ? 'playing' : 'paused'); el.classList.toggle('done', !on && pausedFor === active); }
}
function setActive(i, follow) {
  document.querySelectorAll('.ln.on').forEach(x => x.classList.remove('on'));
  document.querySelectorAll('#tr .w.sd').forEach(x => x.classList.remove('sd'));
  active = i; setTimeout(hud);
  const el = $('#ln' + i);
  document.querySelectorAll('#tr .body[data-n]').forEach(x => delete x.dataset.n);
  if (el) { el.classList.add('on'); const bd = el.querySelector('.body'); if (bd) bd.dataset.n = `${i + 1} / ${L().lines.length}`; if (follow === 'force' || follow && Date.now() - lastUserScroll > 3000) showLine(el); }
  const l = L().lines[i];
  $('#tr').classList.toggle('has-on', i >= 0);
  $('#cur').innerHTML = l ? `<span class="lab">NOW · line ${i + 1} of ${L().lines.length}</span><p class="mn">${tokens(l.mn, i)}</p>${ui.lat ? `<p class="lat">${esc(lat(l.mn))}</p>` : ''}${enHTML(l, true)}` : '<p class="note">The line being spoken shows here.</p>';
  if (!cursorMoved) cursor = i;
  markCursor(false);
  playState(playing());
}
['wheel', 'touchmove'].forEach(ev => addEventListener(ev, () => { lastUserScroll = Date.now(); }, { passive: true }));

/* ---------- rendering ---------- */
function tokens(mn, i) {
  const sw = new Set(deck.map(d => d.w.toLowerCase()));
  let k = 0;
  return mn.split(WRE).map((p, j) => j % 2 ? `<button class="w${sw.has(p.toLowerCase()) ? ' saved' : ''}" data-l="${i}" data-k="${k++}" data-w="${esc(p)}">${esc(p)}</button>` : esc(p)).join('');
}
function enHTML(l, force) {
  const c = cache['l:' + l.mn];
  if (!c || !(ui.en || c.open || force && ui.en)) return '';
  return `<div class="en">${esc(c.en)}${c.lit ? `<i>Literally: ${esc(c.lit)}</i>` : ''}${c.notes && c.notes.length ? '<ul>' + c.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>' : ''}</div>`;
}
function lineHTML(l, i) {
  const c = cache['l:' + l.mn], shown = c && (ui.en || c.open);
  return `<div class="ln${i === active ? ' on' : ''}${i === cursor && i !== active ? ' cue' : ''}" id="ln${i}"><button class="ts" data-seek="${i}" aria-label="Play from ${fmt(l.t)}">${l.t == null ? '' : fmt(l.t)}</button><div class="body"><p class="mn">${tokens(l.mn, i)}</p>${ui.lat ? `<p class="lat">${esc(lat(l.mn))}</p>` : ''}${enHTML(l)}<div class="en" data-st="${i}"></div></div><button class="trb dk" data-tr="${i}">${shown ? 'Hide' : 'English'}</button><button class="trb mb" data-play="${i}" aria-label="Play this line">▶</button></div>`;
}
function render() {
  const v = L(); editing = -1;
  $('#vTitle').textContent = v.title;
  renderPick();
  $('#cPause').setAttribute('aria-pressed', ui.pause); $('#cRepN').textContent = repLabel(); $('#cRepN').setAttribute('aria-pressed', ui.rep !== 1); $('#cLat').setAttribute('aria-pressed', ui.lat); $('#cEn').setAttribute('aria-pressed', ui.en);
  $('#cRate').value = String(ui.rate);
  $('#tr').innerHTML = (v.sample ? '<p class="note" style="padding:8px">Sample: a short bit written for this app. Tap any word or press English.</p>' : '') + v.lines.map(lineHTML).join('');
  if (active >= 0) setActive(active, false);
  renderLib(); hud();
}
function renderPick() { $('#pick').innerHTML = lessons.map((x, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(x.title)}</option>`).join(''); }
function redrawLine(i) { if (i === editing) return; const el = $('#ln' + i); if (el) el.outerHTML = lineHTML(L().lines[i], i); if (i === active) setActive(i, false); }
function renderLib() {
  $('#libList').innerHTML = lessons.map((x, i) => `<li><span><b style="font-size:16px">${esc(x.title)}</b><br><small>${x.lines.length} lines${x.yt ? '' : x.local ? ' · your video' : ' · no video'}</small></span><button class="chip" data-open="${i}" style="width:auto">Open</button><button data-del="${i}" aria-label="Delete ${esc(x.title)}">×</button></li>`).join('');
}

/* ---------- line translation ---------- */
async function translateLine(i, quiet) {
  const v = L(), l = v.lines[i], k = 'l:' + l.mn;
  if (cache[k] && !quiet) { cache[k].open = !(ui.en || cache[k].open); if (ui.en && !cache[k].open) { ui.en = false; save(); render(); } else { save(); redrawLine(i); } return; }
  const st = document.querySelector(`[data-st="${i}"]`);
  if (st) st.innerHTML = '<span class="spin"></span>Translating…';
  try {
    if (set.key) {
      const r = await claude(`${TUTOR} Translate the target line into natural English that keeps the comic tone. Line before: ${JSON.stringify(v.lines[i - 1]?.mn || '')}. Target line: ${JSON.stringify(l.mn)}. Line after: ${JSON.stringify(v.lines[i + 1]?.mn || '')}. Reply with JSON only: {"en":"natural translation","lit":"literal word-by-word rendering","notes":["up to 3 short notes on slang, grammar or why it is funny"]}`);
      cache[k] = { en: String(r.en || ''), lit: String(r.lit || ''), notes: (Array.isArray(r.notes) ? r.notes : []).slice(0, 3).map(String), src: 'claude', open: !quiet };
    } else {
      cache[k] = { en: await memory(l.mn), lit: '', notes: [], src: 'mm', open: !quiet };
    }
    save(); redrawLine(i);
  } catch (e) { if (st) st.textContent = errText(e); throw e; }
}
let allBusy = false;
async function translateAll() {
  if (allBusy) return; allBusy = true;
  const b = $('#cAll'), v = L(), todo = v.lines.map((l, i) => i).filter(i => !cache['l:' + v.lines[i].mn]);
  try {
    if (set.key) {
      for (let s = 0; s < todo.length; s += 25) {
        const ch = todo.slice(s, s + 25); b.textContent = `Translating ${Math.min(s + 25, todo.length)}/${todo.length}…`;
        const r = await claude(`Translate each line of this Mongolian stand-up transcript into natural English, keeping the comic tone and using neighbouring lines as context. Lines (JSON array): ${JSON.stringify(ch.map(i => v.lines[i].mn))}. Reply with JSON only: an array of English strings, same length and order.`, 4000);
        if (Array.isArray(r)) ch.forEach((i, j) => { if (r[j] != null) cache['l:' + v.lines[i].mn] = { en: String(r[j]), lit: '', notes: [], src: 'claude' }; });
        save();
      }
    } else {
      for (let n = 0; n < todo.length; n++) {
        b.textContent = `Translating ${n + 1}/${todo.length}…`;
        await translateLine(todo[n], true);
        await new Promise(r => setTimeout(r, 250));
      }
    }
    ui.en = true; save(); render();
  } catch (e) { b.textContent = 'Translate all'; allBusy = false; return; }
  b.textContent = 'Translate all'; allBusy = false;
}

/* ---------- word card ---------- */
let gw = null;
async function gloss(btn) {
  document.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel'));
  document.querySelectorAll(`.w[data-l="${btn.dataset.l}"][data-w="${CSS.escape(btn.dataset.w)}"]`).forEach(x => x.classList.add('sel'));
  if (playing()) player.pauseVideo();
  const i = +btn.dataset.l, w = btn.dataset.w, line = L().lines[i].mn, k = 'w:' + line + '|' + w, g = $('#gloss');
  gw = k; g.hidden = false; if (phone.matches) $('#scrim').hidden = false;
  const a = analyze(w);
  const rule = cache['wr:' + w.toLowerCase()];
  draw();
  if (set.key && !(cache[k] && cache[k].src === 'claude')) {
    try {
      const r = await claude(`${TUTOR} Line: ${JSON.stringify(line)}. Word: ${JSON.stringify(w)}. Explain this word as used in this line. Reply with JSON only: {"lemma":"dictionary form","pos":"part of speech","gloss":"short English meaning in this context","parts":[{"m":"stem or suffix in Cyrillic","g":"its meaning"}],"note":"one short sentence on usage, slang or register, or empty"}`);
      cache[k] = { src: 'claude', lemma: String(r.lemma || w), pos: String(r.pos || ''), gloss: String(r.gloss || ''), parts: (Array.isArray(r.parts) ? r.parts : []).map(p => ({ m: String(p.m || ''), g: String(p.g || '') })), note: String(r.note || '') };
      save(); if (gw === k) draw();
    } catch (e) { if (gw === k) { cache['err:' + k] = errText(e); draw(); delete cache['err:' + k]; } }
  } else if (!set.key && !rule && !a.known) {
    try { cache['wr:' + w.toLowerCase()] = await memory(w); save(); } catch (e) { cache['err:' + k] = errText(e); }
    if (gw === k) draw(); delete cache['err:' + k];
  }
  function draw() {
    if (gw !== k) return;
    const c = cache[k], mm = cache['wr:' + w.toLowerCase()], err = cache['err:' + k];
    const saved = deck.some(d => d.w.toLowerCase() === w.toLowerCase());
    let h = `<button class="x" aria-label="Close">×</button><h3>${esc(w)}</h3><p class="sub"><i>${esc(lat(w))}</i></p>`;
    if (c && c.src === 'claude') {
      h += `<p class="sub">${esc(c.pos)}${c.lemma && c.lemma.toLowerCase() !== w.toLowerCase() ? ' · from <b>' + esc(c.lemma) + '</b>' : ''}</p><p class="mean">${esc(c.gloss)}</p>`;
      if (c.parts.length) h += '<h4>Breakdown</h4><div class="parts">' + c.parts.map(p => `<span><b>${esc(p.m)}</b><i>${esc(p.g)}</i></span>`).join('') + '</div>';
      if (c.note) h += `<p class="note" style="margin-top:10px">${esc(c.note)}</p>`;
    } else {
      const mean = a.gloss || mm || '';
      h += `<p class="sub">${esc(a.pos || 'word')}${a.lemma && a.lemma !== w.toLowerCase() && a.known ? ' · from <b>' + esc(a.lemma) + '</b>' : ''}</p>`;
      h += mean ? `<p class="mean">${esc(mean)}</p>` : (err ? '' : '<p class="sub"><span class="spin"></span>Looking it up…</p>');
      if (a.gloss && mm && mm.toLowerCase() !== a.gloss.toLowerCase()) h += `<p class="note">Machine translation of the whole word: ${esc(mm)}</p>`;
      if (a.parts.length) h += '<h4>Breakdown (approximate)</h4><div class="parts">' + `<span><b>${esc(a.stem)}</b><i>${esc(a.known ? a.gloss.split(/[;,]/)[0] : 'stem')}</i></span>` + a.parts.map(p => `<span><b>-${esc(p.s)}</b><i>${esc(p.g)}</i></span>`).join('') + '</div>';
      if (set.key && !err) h += '<p class="note" style="margin-top:8px"><span class="spin"></span>Getting Claude’s breakdown…</p>';
    }
    if (err) h += `<p class="note" style="margin-top:8px">${esc(err)}</p>`;
    const lem = (c && c.lemma) || a.lemma || w;
    const le = cache['l:' + line];
    h += `<p class="ctx">${esc(line)}</p>` + (le ? `<p class="note" style="color:#ffe6a6;font-size:15px;margin:-4px 0 10px">${esc(le.en)}</p>` : `<button class="chip" data-lineen style="margin:-4px 0 10px">Show this line in English</button>`);
    h += `<div class="links"><a target="_blank" rel="noopener" href="https://translate.google.com/?sl=mn&tl=en&text=${encodeURIComponent(line)}">Google Translate</a><a target="_blank" rel="noopener" href="https://en.wiktionary.org/wiki/${encodeURIComponent(lem.toLowerCase())}#Mongolian">Wiktionary</a></div>`;
    h += `<button class="save"${saved ? ' disabled' : ''}>${saved ? 'Saved to My words' : 'Save to My words'}</button>`;
    g.innerHTML = h;
    const lb = g.querySelector('[data-lineen]'); if (lb) lb.onclick = async () => { lb.textContent = 'Translating…'; try { await translateLine(i, true); } catch (e) { lb.textContent = errText(e); return; } draw(); };
    g.querySelector('.save').onclick = e => {
      const cc = cache[k] && cache[k].src === 'claude' ? cache[k] : null;
      deck.push({ w, lemma: cc ? cc.lemma : a.lemma, gloss: cc ? cc.gloss : (a.gloss || mm || ''), ctx: line, due: Date.now(), ivl: 0 });
      save(); e.target.disabled = true; e.target.textContent = 'Saved to My words';
      document.querySelectorAll('#tr .w, #cur .w').forEach(x => { if (x.dataset.w.toLowerCase() === w.toLowerCase()) x.classList.add('saved'); }); renderWords();
    };
  }
}

/* ---------- line editing ----------
   Phone: hold a line away from its words, an Edit button shows under the thumb, let go on it.
   Desktop: E edits the selected line.
   The line's Mongolian turns into a text box; the cursor goes where the line was held (between two words) or at the end.
   Enter or Save keeps it, Esc or Cancel drops it. The first edit keeps the file's text in l.orig ("Restore original").
   English and word notes are cached by the line's text, so an edited line is translated again when asked. */
let editing = -1;
function wordEnd(mn, k) { // character offset just after word number k (counted as tokens() counts them)
  const ps = mn.split(WRE); let pos = 0, n = 0;
  for (let j = 0; j < ps.length; j++) { pos += ps[j].length; if (j % 2 && n++ === k) return pos; }
  return mn.length;
}
function caretAt(i, x, y) { // the word boundary nearest a point on line i, or the end of the line
  const l = L().lines[i], mn = document.querySelector(`#ln${i} .body > .mn`); if (!l || !mn) return l ? l.mn.length : 0;
  const ws = [...mn.querySelectorAll('.w')]; let best = l.mn.length, bd = 40;
  ws.forEach((b, j) => {
    const r = b.getBoundingClientRect(); if (y < r.top - 6 || y > r.bottom + 6) return;
    const end = wordEnd(l.mn, +b.dataset.k), start = end - b.dataset.w.length;
    [[r.left, start], [r.right, j === ws.length - 1 ? l.mn.length : end]].forEach(([px, off]) => { const d = Math.abs(px - x); if (d < bd) { bd = d; best = off; } });
  });
  return best;
}
function showPop(x, y) {
  let p = $('#editPop'); if (!p) { p = document.createElement('div'); p.id = 'editPop'; p.className = 'editpop'; p.textContent = '✎ Edit line'; document.body.append(p); }
  x = Math.max(POP_W / 2 + 6, Math.min(innerWidth - POP_W / 2 - 6, x)); // keep it on screen near the edges
  p.style.left = x + 'px'; p.style.top = y + 'px'; p.hidden = false;
  return x;
}
const hidePop = () => { const p = $('#editPop'); if (p) p.hidden = true; };
function editLine(i, at) {
  closeGloss(); if (editing >= 0) endEdit();
  const l = L().lines[i], el = $('#ln' + i); if (!l || !el) return;
  try { if (playing()) player.pauseVideo(); } catch (e) {}
  editing = i; el.classList.add('editing');
  const box = document.createElement('div'); box.className = 'edit';
  box.innerHTML = `<textarea rows="2" enterkeyhint="done" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Edit line ${i + 1}"></textarea><div class="eb"><button class="chip" data-ed="cancel">Cancel</button>${l.orig != null ? '<button class="chip" data-ed="orig">Restore original</button>' : ''}<button class="chip gold" data-ed="save">Save</button></div>`;
  el.querySelector('.body').prepend(box);
  const ta = box.querySelector('textarea'), fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.value = l.mn; fit();
  ta.focus({ preventScroll: true }); // in the tap's own click, so the iPhone keyboard opens
  ta.setSelectionRange(at, at);
  setTimeout(() => { if (editing === i && document.activeElement === ta) ta.setSelectionRange(at, at); }, 60); // a late click must not move it
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); endEdit(ta.value); }
    if (e.key === 'Escape') { e.preventDefault(); endEdit(); }
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-ed]'); if (!b) return;
    if (b.dataset.ed === 'save') endEdit(ta.value);
    if (b.dataset.ed === 'cancel') endEdit();
    if (b.dataset.ed === 'orig') endEdit(l.orig);
  });
  // keep the line near the top of the transcript, above the phone keyboard
  const top = () => { const tr = $('#tr'), r = el.getBoundingClientRect(), b = tr.getBoundingClientRect(); progScroll = Date.now(); tr.scrollTo({ top: tr.scrollTop + r.top - b.top - 8, behavior: 'instant' }); };
  top(); setTimeout(() => { if (editing === i) top(); }, 350);
}
function endEdit(text) { // no text: cancel
  const i = editing; if (i < 0) return; editing = -1;
  const l = L().lines[i];
  if (l && text != null) {
    const t = String(text).replace(/\s+/g, ' ').trim();
    if (t && t !== l.mn) {
      if (l.orig == null) l.orig = l.mn;
      l.mn = t; if (l.orig === t) delete l.orig;
      save(); toast(l.orig == null ? 'Back to the original line' : 'Line saved');
    }
  }
  const el = $('#ln' + i); if (el) el.classList.remove('editing');
  redrawLine(i);
}

/* ---------- flashcards ---------- */
let showBack = false;
function renderWords() {
  const t = Date.now(), due = deck.filter(d => d.due <= t);
  $('#dueBadge').textContent = due.length ? `(${due.length})` : '';
  $('#wlist').innerHTML = deck.length ? deck.map((d, i) => `<li><b>${esc(d.w)}</b><button data-wdel="${i}" aria-label="Remove ${esc(d.w)}">×</button><small>${esc(d.gloss)} — ${esc(d.ctx)}</small></li>`).join('') : '<li><small>Tap a word in a transcript, then Save, to start your deck.</small></li>';
  const f = $('#flash'), c = due[0];
  if (!c) { f.innerHTML = `<h2 style="font-size:26px">${deck.length ? 'All caught up' : 'No cards yet'}</h2><p class="note">${deck.length ? 'Next card is due ' + new Date(Math.min(...deck.map(d => d.due))).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'Words you save appear here for review.'}</p>`; return; }
  f.dataset.w = c.w;
  f.innerHTML = `<p class="note">${due.length} to review</p><div class="big">${esc(c.w)}</div><p class="lat">${esc(lat(c.w))}</p>` + (showBack
    ? `<p style="font-size:20px;margin:0">${esc(c.gloss || '—')}</p>${c.lemma && c.lemma !== c.w.toLowerCase() ? `<p class="note">from ${esc(c.lemma)}</p>` : ''}<p class="note" style="text-align:left;border-left:3px solid var(--gold);padding-left:10px">${esc(c.ctx)}</p><div class="row"><button class="chip" data-g="0">Again</button><button class="chip go" data-g="1">Got it</button></div>`
    : `<p class="note" style="text-align:left;border-left:3px solid var(--gold);padding-left:10px">${esc(c.ctx)}</p><div class="row"><button class="chip go" id="flip">Show meaning</button></div>`);
}
$('#flash').addEventListener('click', e => {
  if (e.target.id === 'flip') { showBack = true; renderWords(); return; }
  const g = e.target.dataset.g; if (g == null) return;
  const d = deck.find(x => x.w === $('#flash').dataset.w); if (!d) return;
  if (g === '1') { d.ivl = d.ivl ? Math.round(d.ivl * 2.5 * 10) / 10 : 1; d.due = Date.now() + d.ivl * 864e5; } else { d.ivl = 0; d.due = Date.now() + 60e3; }
  showBack = false; save(); renderWords();
});
// a card marked "Again" is due a minute later: keep the deck screen current
setInterval(() => { if (!showBack && !$('#tab-words').hidden) renderWords(); else $('#dueBadge').textContent = (n => n ? `(${n})` : '')(deck.filter(d => d.due <= Date.now()).length); }, 15000);
$('#wlist').addEventListener('click', e => { const i = e.target.dataset.wdel; if (i == null) return; deck.splice(+i, 1); save(); renderWords(); render(); });

/* ---------- tabs & controls ---------- */
function tab(n) {
  $('#more').hidden = true;
  $('#scrim').hidden = !(phone.matches && n !== 'watch');
  document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === n));
  ['watch', 'words', 'add', 'settings'].forEach(x => { $('#tab-' + x).hidden = x !== n; });
  if (n !== 'watch') $('#gloss').hidden = true;
  if (n === 'words') { showBack = false; renderWords(); }
  if (n === 'settings') { $('#sEmail').value = set.email; $('#sKey').value = set.key ? '••••••••' + set.key.slice(-4) : ''; $('#sModel').value = set.model; }
}
document.querySelector('nav').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) tab(b.dataset.tab); });
function openLesson(i) { cur = i; active = -1; cursor = -1; cursorMoved = false; pausedFor = -1; seg = null; save(); render(); showVideo(); $('#gloss').hidden = true; tab('watch'); window.scrollTo(0, 0); }
$('#pick').onchange = e => openLesson(+e.target.value);
/* phone gestures on the transcript. The app owns vertical scrolling here (touch-action:none), so it can tell
   a short flick from a long one:
   - tap a line: play it · tap the playing line: pause / resume / replay
   - hold a word: its meaning
   - hold a line away from its words and let go: repeat it from the start
   - hold a line, then drag up/down: move one line at a time; let go to play the line you land on
   - short swipe up / down: play the next / previous line
   - drag slowly and let go: play the line in the middle
   - long or fast swipe: glide through the transcript (the middle line is highlighted; tap to play)
   - swipe left: show this line in English · swipe right: Mongolian only */
let holdT = null, held = false;
const HOLD_MS = 450, SHORT_PX = 140, SHORT_MS = 400, STEP_PX = 40, POP_W = 150, POP_H = 64, DBL_MS = 320;
let lastTap = { i: -1, t: 0 };
function phoneTap(i) {
  if (i === active && ready) {
    if (playing()) { player.pauseVideo(); return; }
    if (pausedFor === active || now() >= endOf(active) - 0.15) { playLine(i); return; }
    player.playVideo(); return;
  }
  playLine(i);
}
// English under one line (left swipe) or back to Mongolian only (right swipe)
/* play a line after a swipe or drag, showing where playback goes:
   1. the target line gets the blue "selected" outline and playback pauses;
   2. the gold highlight (a .spot overlay, same gold all the way) hops there one line at a time, each hop a short
      slide; hops start quick and slow down near the end; the screen follows;
   3. it lands on the blue line, a ripple marks the selection, the blue fades;
   4. then the line plays. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let slide = null;
function stopSlide() {
  if (!slide) return;
  slide.timers.forEach(clearTimeout);
  document.querySelectorAll('.ln.tgt,.ln.leaving').forEach(x => x.classList.remove('tgt', 'tgt-out', 'landed', 'leaving'));
  document.querySelectorAll('#tr .spot').forEach(x => x.remove());
  delete $('#tr').dataset.to; slide = null;
}
function playSlide(i) {
  stopSlide();
  const tr = $('#tr'), n = L().lines.length, from = active, a = $('#ln' + from), t = $('#ln' + i);
  if (!a || !t || from === i || calm.matches) { playLine(i); return; }
  if (playing()) player.pauseVideo();
  const dir = i > from ? 1 : -1, dist = Math.abs(i - from), hops = Math.min(dist, 12), path = [];
  for (let k = 1; k <= hops; k++) path.push(from + dir * Math.round(k * dist / hops));
  // hop durations: quick at first, slowing down towards the target (ease-out); about 2 s at most in all
  const w = path.map((_, k) => 1 + 2.2 * Math.pow((k + 1) / hops, 2)), total = Math.min(2000, 260 + 190 * hops), sum = w.reduce((x, y) => x + y, 0);
  const durs = w.map(x => Math.max(110, Math.round(total * x / sum)));
  slide = { timers: [] }; tr.dataset.to = i;
  t.classList.add('tgt');                       // 1. the target is marked blue
  const sp = document.createElement('div'); sp.className = 'spot';
  const top0 = Math.max(tr.scrollTop - a.offsetHeight, Math.min(tr.scrollTop + tr.clientHeight, a.offsetTop));
  sp.style.cssText = `top:${top0}px;height:${a.offsetHeight}px;left:${a.offsetLeft}px;width:${a.offsetWidth}px;transition:none`;
  tr.appendChild(sp); a.classList.add('leaving'); // the gold is now the moving spot
  sp.getBoundingClientRect();
  let at = 0;
  path.forEach((j, k) => {                      // 2. hop line by line
    slide.timers.push(setTimeout(() => {
      const el = $('#ln' + j); if (!el) return;
      const d = Math.round(durs[k] * 0.75);
      sp.style.transition = `top ${d}ms cubic-bezier(.3,.7,.4,1),height ${d}ms cubic-bezier(.3,.7,.4,1)`;
      sp.style.top = el.offsetTop + 'px'; sp.style.height = el.offsetHeight + 'px';
      showLine(el);
    }, at));
    at += durs[k];
  });
  slide.timers.push(setTimeout(() => {          // 3. landed: ripple, then the blue fades
    t.classList.add('landed');
    slide.timers.push(setTimeout(() => t.classList.add('tgt-out'), 250));
    slide.timers.push(setTimeout(() => { stopSlide(); playLine(i); }, 650)); // 4. play
  }, at));
}
async function lineEnglish(i, show) {
  const l = L().lines[i]; if (!l) return;
  const c = cache['l:' + l.mn];
  if (!show) {
    if (ui.en) { ui.en = false; Object.values(cache).forEach(x => { if (x && typeof x === 'object' && 'open' in x) x.open = false; }); save(); render(); toast('Mongolian only'); return; }
    if (c && c.open) { c.open = false; save(); redrawLine(i); }
    toast('Mongolian only'); return;
  }
  toast('English');
  if (c) { if (!ui.en && !c.open) { c.open = true; save(); redrawLine(i); } return; }
  try { await translateLine(i); } catch (e) {}
}
let glideRAF = 0;
function glide(v) { // v in px per ms; positive = content moves up (scroll down)
  cancelAnimationFrame(glideRAF);
  const tr = $('#tr'); let last = performance.now();
  const step = t => {
    const dt = Math.min(40, t - last); last = t;
    tr.scrollTo({ top: tr.scrollTop + v * dt, behavior: 'instant' }); v *= Math.pow(0.996, dt);
    if (Math.abs(v) > 0.03 && tr.scrollTop > 0 && tr.scrollTop < tr.scrollHeight - tr.clientHeight) glideRAF = requestAnimationFrame(step);
  };
  glideRAF = requestAnimationFrame(step);
}
const unhold = () => { clearTimeout(holdT); holdT = null; hidePop(); document.querySelectorAll('.w.hold,.ln.lhold').forEach(x => x.classList.remove('hold', 'lhold')); };
let g = null; // the gesture in progress
$('#tr').addEventListener('touchstart', e => {
  held = false; g = null;
  if (e.target.closest('.edit')) return; // typing in the edit box: leave its touches alone
  cancelAnimationFrame(glideRAF); stopSlide();
  if (!phone.matches || e.touches.length > 1) return;
  const p = e.touches[0], w = e.target.closest('.w'), row = e.target.closest('.ln');
  g = { mode: 'pending', x0: p.clientX, y0: p.clientY, t0: performance.now(), top0: $('#tr').scrollTop, row, i: row ? +row.id.slice(2) : -1, w, pts: [[performance.now(), p.clientY]] };
  if (w) { w.classList.add('hold'); holdT = setTimeout(() => { held = true; unhold(); if (g) g.mode = 'done'; gloss(w); }, HOLD_MS); return; }
  if (row) holdT = setTimeout(() => { holdT = null; if (!g || g.mode !== 'pending') return; g.mode = 'hold'; g.at = caretAt(g.i, g.x0, g.y0); row.classList.add('lhold'); g.px = showPop(g.x0, g.y0); }, HOLD_MS);
}, { passive: true });
$('#tr').addEventListener('touchmove', e => {
  if (!g || !phone.matches) return;
  e.preventDefault();
  const p = e.touches[0], dx = p.clientX - g.x0, dy = p.clientY - g.y0, far = Math.abs(dx) > 8 || Math.abs(dy) > 8;
  g.pts.push([performance.now(), p.clientY]); if (g.pts.length > 6) g.pts.shift();
  if (g.mode === 'pending' && far) { unhold(); g.mode = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'; }
  if (g.mode === 'hold' && (Math.abs(p.clientX - g.px) > POP_W / 2 || Math.abs(dy) > POP_H / 2)) { hidePop(); g.mode = 'scrub'; g.to = g.i; } // slid off the Edit button
  if (g.mode === 'v') $('#tr').scrollTo({ top: g.top0 - dy, behavior: 'instant' }); // the transcript scrolls smoothly by default: follow the finger exactly
  if (g.mode === 'scrub') {
    const n = L().lines.length, to = Math.max(0, Math.min(n - 1, g.i + Math.trunc(-dy / STEP_PX)));
    if (to !== g.to) { g.to = to; cursor = to; cursorMoved = to !== active; markCursor(true); }
  }
}, { passive: false });
$('#tr').addEventListener('touchend', e => {
  const k = g; g = null; unhold(); if (!k || !phone.matches) return;
  const p = e.changedTouches[0], dx = p.clientX - k.x0, dy = p.clientY - k.y0, dt = performance.now() - k.t0;
  if (k.mode === 'pending' || k.mode === 'done') return; // a tap (handled by click) or a word card
  held = true; // anything else is not a tap
  if (k.mode === 'hold') { e.preventDefault(); editLine(k.i, k.at); return; } // let go on the Edit button (no mouse events after, or they'd take the focus away)
  if (k.mode === 'scrub') { if (k.to === k.i) phoneTap(k.i); else playSlide(k.to); return; }
  if (k.mode === 'h') { if (Math.abs(dx) >= 50 && k.i >= 0) lineEnglish(k.i, dx < 0); return; }
  // vertical
  const a = k.pts[0], b = k.pts[k.pts.length - 1], v = b[0] > a[0] ? -(b[1] - a[1]) / (b[0] - a[0]) : 0;
  if (Math.abs(dy) < SHORT_PX && dt < SHORT_MS && Math.abs(dy) > 12) {
    const base = active >= 0 ? active : (cursor >= 0 ? cursor : 0), i = base + (dy < 0 ? 1 : -1);
    if (i >= 0 && i < L().lines.length) toast(dy < 0 ? 'Next line' : 'Previous line');
    playSlide(i); return;
  }
  if (Math.abs(v) > 0.4) { glide(v); return; }
  // a plain drag: play the line it landed on (the one in the middle)
  const i = middleLine(); if (i >= 0) playSlide(i);
}, { passive: false });
$('#tr').addEventListener('touchcancel', () => { g = null; unhold(); }, { passive: true });
$('#tr').addEventListener('contextmenu', e => { if (phone.matches) e.preventDefault(); });
let pickRAF = 0;
function middleLine() {
  const tr = $('#tr'), b = tr.getBoundingClientRect(), mid = b.top + tr.clientHeight / 2;
  let best = -1, bd = 1e9;
  for (const el of tr.querySelectorAll('.ln')) { const r = el.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid); if (d < bd) { bd = d; best = +el.id.slice(2); } }
  return best;
}
$('#tr').addEventListener('scroll', () => {
  if (!phone.matches || Date.now() - progScroll < 600) return;
  cancelAnimationFrame(pickRAF);
  pickRAF = requestAnimationFrame(() => {
    const best = middleLine();
    if (best >= 0 && best !== cursor) { cursor = best; cursorMoved = best !== active; markCursor(false); }
  });
}, { passive: true });
$('#tr').addEventListener('click', e => {
  if (e.target.closest('.edit')) return;
  if (phone.matches) {
    if (held) { held = false; return; }
    const row = e.target.closest('.ln'); if (!row) return;
    const i = +row.id.slice(2), t = Date.now();
    // a single tap acts at once; a second tap on the same line soon after plays it from the start
    if (lastTap.i === i && t - lastTap.t < DBL_MS) { lastTap = { i: -1, t: 0 }; playLine(i); return; }
    lastTap = { i, t }; phoneTap(i);
    return;
  }
  const w = e.target.closest('.w'); if (w) return gloss(w);
  const s = e.target.closest('[data-seek]'); if (s) { playLine(+s.dataset.seek); return; }
  const pb = e.target.closest('[data-play]'); if (pb) { playLine(+pb.dataset.play); return; }
  const t = e.target.dataset.tr; if (t != null) { translateLine(+t).catch(() => {}); return; }
  const row = e.target.closest('.ln'); if (!row || e.target.closest('button,a')) return;
  const i = +row.id.slice(2);
  if (i === cursor && cursorMoved) playCursor();
  else if (i === active && !cursorMoved) repeatActive();
  else { cursor = i; cursorMoved = true; markCursor(true); }
});
$('#cur').addEventListener('click', e => { const w = e.target.closest('.w'); if (w) gloss(w); });
function closeGloss() { $('#gloss').hidden = true; gw = null; document.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel')); if ($('#more').hidden && $('#tab-watch').hidden === false) $('#scrim').hidden = true; }
$('#gloss').addEventListener('click', e => { if (e.target.classList.contains('x')) closeGloss(); });
$('#scrim').addEventListener('click', () => { closeGloss(); $('#more').hidden = true; tab('watch'); });
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => tab('watch')));
// swipe down on a sheet's top area to close it
document.querySelectorAll('.gl,.sheet,.pane').forEach(el => {
  let y0 = null;
  el.addEventListener('touchstart', e => { y0 = el.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  el.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 70) { if (el.id === 'gloss') closeGloss(); else { $('#more').hidden = true; tab('watch'); } } y0 = null; }, { passive: true });
});

/* ---------- phone controls ---------- */
function placePicker() { const p = $('#pick'); if (phone.matches) { if (p.parentNode.tagName !== 'HEADER') $('header').prepend(p); } else if (p.parentNode.tagName === 'HEADER') $('.ttl').append(p); }
placePicker(); phone.addEventListener('change', placePicker);
function playTap() {
  togglePlay();
  if (player === ytP && !ytStarted) setTimeout(() => { if (!ytStarted && !playing()) toast('Tap the video once to start it — iPhone needs that the first time'); }, 1500);
}
$('#bPlay').onclick = playTap;
$('#tapv').onclick = togglePlay;
$('#bPrev').onclick = () => playLine(active - 1);
$('#bNext').onclick = () => playLine(active + 1);
$('#bMore').onclick = $('#hMore').onclick = () => { hud(); $('#more').hidden = false; $('#scrim').hidden = false; };
(() => {
  // Repeat: tap = repeat line, double-tap = previous line, hold = slow replay
  const b = $('#bRep'); let t0 = 0, hold = null, held = false, lastTap = 0, lastLine = -1;
  b.addEventListener('pointerdown', () => { held = false; t0 = Date.now(); b.classList.add('held'); hold = setTimeout(() => { held = true; playLine(active >= 0 ? active : 0, SLOW, true); toast('Slow replay'); }, 550); });
  const end = () => { clearTimeout(hold); b.classList.remove('held'); };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('pointerleave', end);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', () => {
    if (held) return;
    const t = Date.now();
    if (t - lastTap < 400 && lastLine >= 0) { lastTap = 0; playLine(lastLine - 1); toast('Previous line'); }
    else { lastTap = t; lastLine = active; repeatActive(); }
  });
})();
$('#hPause').onclick = togglePause;
{ let taps = [];
  $('#hRate').addEventListener('click', () => { const t = Date.now(); taps = taps.filter(x => t - x < 700).concat(t); if (taps.length >= 3) { taps = []; dbgOn = !dbgOn; dbgDraw(); toast('Debug readout ' + (dbgOn ? 'on' : 'off')); } }); }
$('#hRep').onclick = () => setRep(nextRep());
$('#hRate').onclick = () => setRate(RATES[(RATES.indexOf(ui.rate) + 1) % RATES.length] || 1);
$('#more').addEventListener('click', e => {
  const m = e.target.dataset && e.target.dataset.m; if (!m) return;
  if (m === 'pause') togglePause();
  if (m === 'rep') setRep(nextRep());
  if (m === 'rate') setRate(RATES[(RATES.indexOf(ui.rate) + 1) % RATES.length] || 1);
  if (m === 'slow') { $('#more').hidden = true; $('#scrim').hidden = true; playLine(active >= 0 ? active : 0, SLOW, true); }
  if (m === 'lat') $('#cLat').click();
  if (m === 'en') $('#cEn').click();
  if (m === 'words' || m === 'add' || m === 'settings') { tab(m); return; }
  if (m === 'prev' || m === 'next') { $('#more').hidden = true; $('#scrim').hidden = true; playLine(active + (m === 'next' ? 1 : -1)); return; }
  if (m === 'all') { $('#more').hidden = true; $('#scrim').hidden = true; translateAll(); toast('Translating all lines…'); }
  hud();
});
// offer "Add to Home Screen" once there's a real lesson to keep, not on the very first screen
function maybeInstall() {
  try {
    const ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !navigator.standalone && !LS.get('sm.instx', false) && phone.matches && lessons.some(l => !l.sample)) $('#install').hidden = false;
  } catch (e) {}
}
maybeInstall();
if (phone.matches && !LS.get('sm.tip1', false)) setTimeout(() => { toast('Tap a line to play · hold a word for its meaning', 4500); LS.set('sm.tip1', true); }, 1200);
$('#instX').onclick = () => { $('#install').hidden = true; LS.set('sm.instx', true); };
$('#cRep').onclick = () => playLine(active >= 0 ? active : 0);
$('#cPrev').onclick = () => playLine(Math.max(0, active - 1));
$('#cNext').onclick = () => playLine(Math.min(L().lines.length - 1, active + 1));
$('#cPause').onclick = togglePause;
$('#cRepN').onclick = () => setRep(nextRep());
$('#cKeys').onclick = () => { const k = $('#keys'); k.hidden = !k.hidden; $('#cKeys').setAttribute('aria-pressed', !k.hidden); };
$('#cRate').onchange = e => setRate(+e.target.value);
$('#cLat').onclick = () => { ui.lat = !ui.lat; save(); render(); };
$('#cEn').onclick = () => { ui.en = !ui.en; Object.values(cache).forEach(c => { if (c && typeof c === 'object' && 'open' in c) c.open = false; }); save(); render(); };
$('#cAll').onclick = translateAll;
let last1 = 0, last1Line = -1;
const KEYS = {
  Numpad5: () => moveCursor(-1), Numpad2: () => moveCursor(1),
  Numpad0: togglePlay,
  NumpadEnter: playCursor,
  Numpad1: () => {
    // one tap repeats the active line; a quick second tap jumps to the line before it
    const t = Date.now();
    if (t - last1 < 400 && last1Line >= 0) { last1 = 0; playLine(last1Line - 1); toast('Previous line'); }
    else { last1 = t; last1Line = active; repeatActive(); }
  },
  Numpad3: () => playLine(active + 1), Numpad4: () => playLine(active - 1),
  Numpad6: peekCursor, Numpad7: cursorHome,
  Numpad8: togglePause,
  Numpad9: () => { playLine(active >= 0 ? active : 0, SLOW, true); toast('Slow replay'); },
  KeyE: () => { const i = cursor >= 0 ? cursor : active; if (i >= 0) editLine(i, L().lines[i].mn.length); }
};
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea,select') || $('#tab-watch').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  // Shift + 1…9 above the letters: play each line that many times; Shift + 0: loop forever
  if (e.shiftKey && /^Digit\d$/.test(e.code)) { e.preventDefault(); if (!e.repeat) setRep(+e.code.slice(5)); return; }
  const f = KEYS[e.code];
  if (f) { e.preventDefault(); if (!e.repeat) f(); return; }
  const onBtn = e.target.closest && e.target.closest('button,a');
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(-1); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(1); }
  else if (e.key === 'Enter' && !onBtn) { e.preventDefault(); playCursor(); }
  else if (e.key === 'r' || e.key === 'R') repeatActive();
  else if (e.key === 'ArrowLeft') playLine(active - 1); else if (e.key === 'ArrowRight') playLine(active + 1);
  else if (e.key === '?') $('#cKeys').click();
});
// clicking the video moves keyboard focus into YouTube's frame; take it back so the keys keep working
addEventListener('blur', () => setTimeout(() => { const a = document.activeElement; if (a && a.tagName === 'IFRAME') { a.blur(); window.focus(); } }, 0));

/* ---------- add lessons ---------- */
$('#addForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = m => { $('#aMsg').textContent = m; };
  const files = [...$('#aFile').files], url = $('#aUrl').value.trim(), title = $('#aTitle').value.trim();
  const items = [];
  if ($('#aText').value.trim()) items.push({ text: $('#aText').value, name: '' });
  for (const f of files) items.push({ text: await f.text(), name: f.name.replace(/\.(srt|vtt|txt)$/i, '') });
  if (!items.length) return msg('Paste subtitles or choose an .srt file first.');
  const vid = $('#aVid').files[0];
  if (vid && items.length > 1) return msg('With a video file, add one subtitle file — the one that goes with that video.');
  if (vid && url) return msg('Use either a YouTube link or a video file, not both.');
  const added = []; let bad = 0;
  for (const it of items) {
    const lines = parse(it.text);
    if (!lines.length || !CYR.test(lines.map(l => l.mn).join(''))) { bad++; continue; }
    const yt = vid ? '' : (items.length === 1 ? ytId(url) : '') || ytId(it.name) || '';
    const nm = (items.length === 1 && title) || (vid && vid.name.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ').trim()) || it.name.replace(/\s*\[[\w-]{11}\]\s*/, ' ').replace(/[._]+/g, ' ').trim() || (yt ? 'YouTube video' : 'Untitled set');
    const ex = yt ? lessons.findIndex(l => l.yt === yt) : -1;
    const obj = { id: 'v' + Date.now() + Math.random().toString(36).slice(2, 6), title: nm, yt, lines };
    if (vid) { obj.local = true; obj.file = vid.name; await keepVideo(obj.id, vid); }
    if (ex >= 0) { obj.id = lessons[ex].id; lessons[ex] = obj; added.push(ex); } else { lessons.push(obj); added.push(lessons.length - 1); }
  }
  if (!added.length) return msg(bad ? 'No Mongolian (Cyrillic) text found — check that you downloaded the Mongolian subtitles.' : 'Nothing to import.');
  if (items.length === 1 && !lessons[added[0]].yt && url) return msg('That link doesn’t look like a YouTube video link.');
  $('#aText').value = ''; $('#aFile').value = ''; $('#aVid').value = ''; $('#aUrl').value = ''; $('#aTitle').value = ''; msg(bad ? `${bad} file(s) skipped: no Mongolian text.` : '');
  save(); openLesson(added[0]); maybeInstall();
});
$('#libList').addEventListener('click', e => {
  const o = e.target.dataset.open, d = e.target.dataset.del;
  if (o != null) openLesson(+o);
  if (d != null) {
    const i = +d, b = e.target;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '?'; b.setAttribute('aria-label', 'Tap again to delete'); setTimeout(() => { b.dataset.sure = ''; b.textContent = '×'; }, 3000); return; }
    if (lessons[i].local) { memVideos.delete(lessons[i].id); idb.del(lessons[i].id).catch(() => {}); }
    lessons.splice(i, 1); if (!lessons.length) lessons.push(JSON.parse(JSON.stringify(SAMPLE)));
    if (cur >= lessons.length) cur = lessons.length - 1; save(); render(); showVideo();
  }
});

/* ---------- settings & backup ---------- */
$('#setForm').addEventListener('submit', e => {
  e.preventDefault();
  set.email = $('#sEmail').value.trim();
  const k = $('#sKey').value.trim(); if (k && !k.startsWith('••')) set.key = k;
  set.model = $('#sModel').value; save();
  $('#sMsg').textContent = set.key ? 'Saved. Word cards now use Claude for exact breakdowns.' : 'Saved.';
});
$('#sClear').onclick = () => { set.key = ''; save(); $('#sKey').value = ''; $('#sMsg').textContent = 'Key removed from this browser.'; };
$('#bCopy').onclick = () => {
  const t = JSON.stringify({ lessons, deck, cache, ui, set: backupSet() });
  navigator.clipboard.writeText(t).then(() => { $('#bMsg').textContent = 'Copied — paste it somewhere safe.'; }).catch(() => { $('#bText').value = t; $('#bMsg').textContent = 'Copy blocked — the backup is in the box; select and copy it.'; });
};
// settings travel with a backup, except the Claude key (a backup file shouldn't carry a secret)
const backupSet = () => ({ email: set.email, model: set.model });
function restoreSettings(d) {
  if (d.ui && typeof d.ui === 'object') Object.assign(ui, d.ui);
  if (d.set && typeof d.set === 'object') { if (typeof d.set.email === 'string') set.email = d.set.email; if (typeof d.set.model === 'string') set.model = d.set.model; }
}
function restore(txt, out) {
  try { const d = JSON.parse(txt); if (!Array.isArray(d.lessons)) throw 0; lessons = d.lessons.length ? d.lessons : lessons; deck = d.deck || []; Object.assign(cache, d.cache || {}); restoreSettings(d); cur = 0; save(); render(); showVideo(); renderWords(); out.textContent = `Restored ${d.lessons.length} lessons and ${deck.length} words.`; }
  catch (e) { out.textContent = 'That doesn’t look like a backup from this app.'; }
}
$('#bFile').onclick = () => {
  const blob = new Blob([JSON.stringify({ app: 'standup-mongolian', saved: new Date().toISOString(), lessons, deck, cache, ui, set: backupSet() })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  const d = new Date(); a.download = `standup-mongolian-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $('#bMsg').textContent = 'Backup file saved — on iPhone it’s in Files → Downloads.';
};
$('#bIn').onchange = async e => { const f = e.target.files[0]; if (f) restore(await f.text(), $('#bMsg')); e.target.value = ''; };
$('#bLoad').onclick = () => {
  try { const d = JSON.parse($('#bText').value); if (!Array.isArray(d.lessons)) throw 0; lessons = d.lessons; deck = d.deck || []; Object.assign(cache, d.cache || {}); restoreSettings(d); cur = 0; save(); render(); showVideo(); renderWords(); $('#bMsg').textContent = 'Restored.'; }
  catch (e) { $('#bMsg').textContent = 'That doesn’t look like a backup from this app.'; }
};

/* ---------- start ---------- */
const hashV = ytId(location.hash.slice(1));
if (hashV) { const i = lessons.findIndex(l => l.yt === hashV); if (i >= 0) cur = i; else { tab('add'); $('#aUrl').value = 'https://www.youtube.com/watch?v=' + hashV; } }
render(); showVideo(); renderWords(); hud();
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
})();
