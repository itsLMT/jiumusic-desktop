'use strict';

/**
 * 同步歌词服务：网易云 / QQ 音乐歌词优先，跨平台检索兜底；LRC 时间轴解析、可选翻译合并、磁盘缓存。
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const music = require('./music-service.cjs');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ctx = { cacheDir: '', memory: new Map() };

function sha1(s) { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function init(opts = {}) {
  ctx.cacheDir = opts.cacheDir || ctx.cacheDir;
  ctx.memory.clear();
  if (ctx.cacheDir) { try { fs.mkdirSync(path.join(ctx.cacheDir, 'lyrics'), { recursive: true }); } catch (_) {} }
}
function getCacheDir() { return ctx.cacheDir; }
function setCacheDir(dir) { ctx.cacheDir = dir || ''; if (ctx.cacheDir) fs.mkdirSync(path.join(ctx.cacheDir, 'lyrics'), { recursive: true }); }
function clearMemory() { ctx.memory.clear(); }
function clearCache() {
  ctx.memory.clear();
  let removed = 0, bytes = 0;
  try {
    const dir = path.join(ctx.cacheDir, 'lyrics');
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) {
        const fp = path.join(dir, name); try { const st = fs.statSync(fp); bytes += st.size; if (st.isFile()) { fs.unlinkSync(fp); removed++; } } catch (_) {}
      }
    }
  } catch (_) {}
  return { removedFiles: removed, freedBytes: bytes };
}
function cacheStats() {
  let files = 0, bytes = 0;
  try {
    const dir = path.join(ctx.cacheDir, 'lyrics');
    if (fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) { try { const st = fs.statSync(path.join(dir, name)); if (st.isFile()) { files++; bytes += st.size; } } catch (_) {} }
  } catch (_) {}
  return { files, bytes };
}

function normText(s) { return String(s || '').toLowerCase().replace(/[\s\.\-_'’·,，。!！?？:：;；\/\\|&+()（）\[\]【】]/g, ''); }
function baseTitle(s) {
  let x = String(s || '');
  for (let i = 0; i < 3; i++) x = x.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, ' ');
  return x.replace(/\s[-–—]\s*(live|伴奏|纯音乐|钢琴版|翻唱|cover|remix|dj|现场|正式版|原唱).*$/i, '').replace(/\s+/g, ' ').trim();
}
function artistTokens(s) { return String(s || '').split(/[\/、,&，×xX]|\sfeat\.?\s|\sft\.?\s/i).map(normText).filter((t) => t.length >= 2); }
function matchScore(track, item) {
  const tb = normText(baseTitle(track.title || '')), cb = normText(baseTitle(item.title || ''));
  if (!tb || !cb) return 0;
  let score = 0;
  if (tb === cb) score += 60; else if (Math.min(tb.length, cb.length) >= 2 && (tb.includes(cb) || cb.includes(tb))) score += 30; else return 0;
  const ta = artistTokens(track.artist), ca = artistTokens(item.artist);
  if (ta.some((a) => ca.some((b) => a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)))))) score += 40;
  else if (item.artist && track.artist) return 0;
  return score;
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (_) { return ''; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch (_) { return ''; } })
    .replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
function parseLrc(lrcText, trText = '') {
  const parse = (raw, isTr) => {
    const out = [];
    if (!raw) return out;
    const timeRe = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    for (const line of String(raw).replace(/\r/g, '').split('\n')) {
      timeRe.lastIndex = 0;
      const times = []; let m;
      while ((m = timeRe.exec(line))) {
        const min = Number(m[1]) || 0, sec = Number(m[2]) || 0;
        let frac = m[3] || '0'; frac = frac.length === 3 ? Number(frac) / 1000 : frac.length === 2 ? Number(frac) / 100 : frac.length === 1 ? Number(frac) / 10 : 0;
        times.push(min * 60 + sec + frac);
      }
      if (!times.length) continue;
      const text = decodeEntities(line.replace(/\[[^\]]*\]/g, '')).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      for (const t of times) out.push({ t: Math.max(0, t), text, ...(isTr ? { _tr: true } : {}) });
    }
    return out;
  };
  const primary = parse(lrcText, false);
  const trans = parse(trText, true);
  if (!primary.length) return [];
  const trMap = new Map();
  for (const tr of trans) { if (tr.text) trMap.set(Math.round(tr.t * 100), tr.text); }
  const lines = [];
  for (const p of primary) {
    let tr = trMap.get(Math.round(p.t * 100));
    if (!tr) { for (const [k, v] of trMap) { if (Math.abs(k - Math.round(p.t * 100)) <= 3) { tr = v; break; } } }
    const prev = lines[lines.length - 1];
    if (prev && Math.abs(prev.t - p.t) < 0.005) { if (p.text.length > prev.text.length) prev.text = p.text; if (tr) prev.tr = tr; continue; }
    lines.push({ t: Math.round(p.t * 1000) / 1000, text: p.text, ...(tr ? { tr } : {}) });
  }
  lines.sort((a, b) => a.t - b.t);
  return lines;
}

async function fetchJson(url, headers, ms = 6500) {
  const ctrl = new AbortController(); const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, ms);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: ctrl.signal });
    if (!res.ok) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch (_) {
      const m = /^[^(]*\(([\s\S]*)\)\s*;?\s*$/.exec(text); if (m) { try { return JSON.parse(m[1]); } catch (_) {} }
      return null;
    }
  } catch (_) { return null; } finally { clearTimeout(timer); }
}

async function fetchNetease(id) {
  const j = await fetchJson(`https://music.163.com/api/song/lyric?id=${encodeURIComponent(id)}&lv=-1&kv=-1&tv=-1`, { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' });
  if (!j) return null;
  if (j.nolyric || j.uncollected) return { source: '网易云音乐', lines: [], instrumental: !!j.nolyric };
  const lines = parseLrc(j.lrc?.lyric || '', j.tlyric?.lyric || '');
  return { source: '网易云音乐', lines, instrumental: false };
}
async function fetchQQ(mid) {
  if (!/^[0-9A-Za-z]+$/.test(String(mid || ''))) return null;
  const j = await fetchJson(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(mid)}&format=json&nobase64=1&g_tk=5381`, { Referer: 'https://y.qq.com/' });
  if (!j) return null;
  let lyric = j.lyric || '';
  if (lyric && !/\[\d{1,3}:\d{1,2}/.test(lyric) && !/\s/.test(lyric.trim()) && lyric.length > 40) { try { lyric = Buffer.from(lyric, 'base64').toString('utf8'); } catch (_) {} }
  const lines = parseLrc(decodeEntities(lyric), '');
  return { source: 'QQ 音乐', lines, instrumental: !lines.length && /纯音乐|instrumental/i.test(String(j.lyric || '')) };
}

function cacheKey(track) {
  return sha1(`${track.originSource || track.source || ''}:${track.originId || track.id || ''}|${normText(baseTitle(track.title))}|${normText(track.artist)}`);
}
function readDisk(key) {
  try {
    const fp = path.join(ctx.cacheDir, 'lyrics', `${key}.json`);
    const j = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (j && Array.isArray(j.lines) && Date.now() - Number(j.fetchedAt || 0) < 20 * 24 * 3600 * 1000) return j;
  } catch (_) {}
  return null;
}
function writeDisk(key, data) {
  try { if (!ctx.cacheDir) return; fs.mkdirSync(path.join(ctx.cacheDir, 'lyrics'), { recursive: true }); fs.writeFileSync(path.join(ctx.cacheDir, 'lyrics', `${key}.json`), JSON.stringify({ fetchedAt: Date.now(), ...data }), 'utf8'); } catch (_) {}
}

async function resolveLyrics(track) {
  const input = track && typeof track === 'object' ? track : {};
  const title = String(input.title || '').trim();
  const artist = String(input.artist || '').trim();
  const originSource = String(input.originSource || input.source || '').toLowerCase();
  const originId = String(input.originId || input.id || '');
  if (!title) return { ok: true, lines: [], instrumental: false, source: '', cached: false };
  const key = cacheKey({ ...input, originSource, originId });
  if (ctx.memory.has(key)) return { ...ctx.memory.get(key), cached: true };
  const disk = readDisk(key);
  if (disk) { const data = { lines: disk.lines || [], instrumental: !!disk.instrumental, source: disk.source || '', lyricSource: disk.source || '' }; ctx.memory.set(key, data); return { ok: true, ...data, cached: true }; }

  const tried = [];
  const attempt = async (label, fn) => {
    if (tried.includes(label)) return null; tried.push(label);
    try { const r = await fn(); if (r && Array.isArray(r.lines) && r.lines.length >= 2) return r; } catch (_) {}
    return null;
  };
  let hit = null;
  if (originSource === 'netease' && originId) hit = await attempt('ne:' + originId, () => fetchNetease(originId));
  if (!hit && originSource === 'qq' && originId) hit = await attempt('qq:' + originId, () => fetchQQ(originId));
  if (!hit) {
    // 跨平台按歌名 + 歌手匹配原版，再按候选取同步歌词
    let res = null;
    try { res = await music.searchAll(`${baseTitle(title)} ${artist}`.trim(), 5); } catch (_) {}
    const candidates = [];
    for (const p of (res?.providers || [])) for (const it of (p.items || [])) {
      const sc = matchScore({ title, artist }, it);
      if (sc >= 70) candidates.push({ it, sc, pref: it.source === 'qq' ? 5 : it.source === 'netease' ? 4 : 0 });
    }
    candidates.sort((a, b) => (b.sc + b.pref) - (a.sc + a.pref));
    for (const c of candidates.slice(0, 6)) {
      if (hit) break;
      const it = c.it;
      if (it.source === 'netease') hit = await attempt('ne:' + it.id, () => fetchNetease(it.id));
      else if (it.source === 'qq') hit = await attempt('qq:' + it.id, () => fetchQQ(it.id));
    }
    if (!hit) {
      // 有些覆盖版/改名曲目：用不带括号的短标题再试一次
      const clean = baseTitle(title);
      if (clean && clean !== title) {
        try {
          const res2 = await music.searchAll(`${clean} ${artist}`.trim(), 4);
          for (const p of (res2?.providers || [])) for (const it of (p.items || [])) {
            if (hit) break;
            if (it.source === 'netease') hit = await attempt('ne:' + it.id, () => fetchNetease(it.id));
            else if (it.source === 'qq') hit = await attempt('qq:' + it.id, () => fetchQQ(it.id));
          }
        } catch (_) {}
      }
    }
  }
  const data = hit ? { lines: hit.lines || [], instrumental: !!hit.instrumental, source: hit.source || '', lyricSource: hit.source || '' } : { lines: [], instrumental: false, source: '', lyricSource: '' };
  if (data.lines.length) writeDisk(key, data);
  if (ctx.memory.size > 80) ctx.memory.delete(ctx.memory.keys().next().value);
  ctx.memory.set(key, data);
  return { ok: true, ...data, cached: false };
}

module.exports = { init, getCacheDir, setCacheDir, clearMemory, clearCache, cacheStats, resolveLyrics, parseLrc, _ctx: ctx };
