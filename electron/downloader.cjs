'use strict';

/**
 * 完整曲目取链 + 下载到本机曲库。
 * 取链顺序：原平台 → 跨平台检索候选（只接受歌名/歌手匹配的版本）。
 * 音质顺序：FLAC 无损 → 320k → 128k；所有链接都会嗅探文件头并按完整时长复核，试听片段直接剔除。
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const music = require('./music-service.cjs');
const lx = require('./lx-engine.cjs');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SOURCE_NAMES = { netease: '网易云音乐', kuwo: '酷我音乐', kugou: '酷狗音乐', qq: 'QQ 音乐' };
const DEFAULT_PRELOAD = path.join(__dirname, '..', 'assets', 'preloaded');

const ctx = {
  downloadDir: '', coversDir: '', registryFile: '', preloadDir: DEFAULT_PRELOAD, cacheDir: '',
  registry: { version: 1, items: [], hiddenPreload: [] },
  preload: [],
};
const streamCache = new Map();

// 音质偏好：standard(128k) / medium(320k，默认) / high(FLAC) / lossless(无损·最高)；未指定时沿用 best 以兼容旧调用
const QUALITY_ALIASES = {
  standard: 'standard', low: 'standard', '128k': 'standard', '128': 'standard',
  medium: 'medium', normal: 'medium', '320k': 'medium', '320': 'medium',
  high: 'high', flac: 'high',
  lossless: 'lossless', master: 'lossless', hires: 'lossless', 'flac24bit': 'lossless', best: 'best',
};
function normalizeQualityTier(value) {
  const key = String(value == null ? '' : value).trim().toLowerCase();
  return QUALITY_ALIASES[key] || 'best';
}
function qualityTierLabel(tier) {
  const t = normalizeQualityTier(tier);
  return t === 'standard' ? '标准 128k' : t === 'medium' ? '中等 320k' : t === 'high' ? '高品质 FLAC' : t === 'lossless' ? '无损 · 最高音质' : '最佳可用音质';
}
function streamCacheKey(target, tier) { return `${target.source}:${target.id}|${target.duration || 0}|${normalizeQualityTier(tier)}`; }

function sha1(s) { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function baseTitle(s) {
  let x = String(s || '');
  for (let i = 0; i < 3; i++) x = x.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, ' ');
  return x.replace(/\s[-–—]\s*(live|伴奏|纯音乐|钢琴版|翻唱|cover|remix|dj|现场|正式版|原唱).*$/i, '').replace(/\s+/g, ' ').trim();
}
function normText(s) { return String(s || '').toLowerCase().replace(/[\s\.\-_'’·,，。!！?？:：;；\/\\|&+]/g, ''); }
function artistTokens(s) {
  return String(s || '').split(/[\/、,&，×xX]|\sfeat\.?\s|\sft\.?\s/i).map((t) => normText(t)).filter((t) => t.length >= 2);
}
function matchScore(target, cand) {
  const tb = normText(baseTitle(target.title)); const cb = normText(baseTitle(cand.title));
  let titleScore = 0;
  if (tb && cb) {
    if (tb === cb) titleScore = 60;
    else if (Math.min(tb.length, cb.length) >= 2 && (tb.includes(cb) || cb.includes(tb))) titleScore = 34;
  }
  if (!titleScore) return 0;
  let artistScore = 0;
  const ta = artistTokens(target.artist); const ca = artistTokens(cand.artist);
  if (ta.some((a) => ca.some((b) => a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)))))) artistScore = 38;
  if (!artistScore) return 0;
  let score = titleScore + artistScore;
  const td = Number(target.duration) || 0, cd = Number(cand.duration) || 0;
  if (td > 20 && cd > 20) {
    const diff = Math.abs(td - cd);
    if (diff <= 8) score += 18; else if (diff <= 20) score += 10; else if (diff > 70) score -= 28;
  }
  return score;
}
function isFullMatch(target, cand) { return matchScore(target, cand) >= 70; }

function init(options = {}) {
  ctx.downloadDir = options.downloadDir || ctx.downloadDir;
  ctx.coversDir = path.join(ctx.downloadDir, 'covers');
  ctx.registryFile = options.registryFile || path.join(ctx.downloadDir, 'index.json');
  ctx.preloadDir = options.preloadDir !== undefined ? options.preloadDir : DEFAULT_PRELOAD;
  ctx.cacheDir = options.cacheDir !== undefined ? options.cacheDir : (ctx.cacheDir || '');
  fs.mkdirSync(ctx.downloadDir, { recursive: true });
  fs.mkdirSync(ctx.coversDir, { recursive: true });
  try { ctx.registry = JSON.parse(fs.readFileSync(ctx.registryFile, 'utf8')) || ctx.registry; } catch (_) { ctx.registry = { version: 1, items: [], hiddenPreload: [] }; }
  if (!Array.isArray(ctx.registry.items)) ctx.registry.items = [];
  if (!Array.isArray(ctx.registry.hiddenPreload)) ctx.registry.hiddenPreload = [];
  try {
    const idx = JSON.parse(fs.readFileSync(path.join(ctx.preloadDir, 'index.json'), 'utf8'));
    ctx.preload = Array.isArray(idx.items) ? idx.items : [];
  } catch (_) { ctx.preload = []; }
  loadPersistedStreamCache();
}

function saveRegistry() {
  try {
    fs.mkdirSync(path.dirname(ctx.registryFile), { recursive: true });
    fs.writeFileSync(ctx.registryFile, JSON.stringify(ctx.registry, null, 2), 'utf8');
  } catch (_) { /* 忽略写入失败 */ }
}

function hydrateRecord(rec, extra = {}) {
  const merged = { ...rec, ...extra };
  const filePath = merged.filePath || merged._absPath;
  return {
    ...merged, filePath: filePath || undefined,
    audioUrl: filePath ? pathToFileURL(filePath).href : merged.audioUrl,
    uid: merged.uid || `dl:${sha1(`${merged.originSource}:${merged.originId}`).slice(0, 14)}`,
    source: 'downloaded', sourceName: merged.originSourceName ? `已下载 · ${merged.originSourceName}` : '已下载', isLocal: true, isDownloaded: true,
  };
}

function getDownloads() {
  const out = [];
  const seenKeys = new Set();
  for (const rec of ctx.registry.items) {
    const fp = path.join(ctx.downloadDir, rec.file || '');
    if (!rec.file || !fs.existsSync(fp)) continue;
    const key = `${rec.originSource}:${rec.originId}`;
    seenKeys.add(key); seenKeys.add(`name:${normText(baseTitle(rec.title))}|${normText(rec.artist)}`);
    out.push(hydrateRecord(rec, { _absPath: fp, isPreloaded: false }));
  }
  const hidden = new Set(ctx.registry.hiddenPreload || []);
  for (const p of ctx.preload) {
    if (!p.file) continue;
    const fp = path.join(ctx.preloadDir, p.file);
    if (!fs.existsSync(fp)) continue;
    const key = `${p.originSource}:${p.originId}`;
    const nameKey = `name:${normText(baseTitle(p.title))}|${normText(p.artist)}`;
    if (hidden.has(p.uid) || seenKeys.has(key) || seenKeys.has(nameKey)) continue;
    out.push(hydrateRecord(p, { _absPath: fp, isPreloaded: true }));
  }
  return out;
}

function downloadedFor(track) {
  if (!track) return null;
  const key = `${track.source}:${track.id}`;
  return getDownloads().find((d) => (d.originSource === track.source && String(d.originId) === String(track.id)) || (d.uid === track.uid)) || null;
}

/* ----------------------------- 取链 ----------------------------- */

function headersForUrl(url) {
  const h = { 'User-Agent': UA };
  if (/126\.net|163\.com/.test(url)) h.Referer = 'https://music.163.com/';
  else if (/kuwo\.cn/.test(url)) h.Referer = 'https://www.kuwo.cn/';
  else if (/kugou\.com/.test(url)) h.Referer = 'https://www.kugou.com/';
  else if (/qq\.com|gtimg\.cn/.test(url)) h.Referer = 'https://y.qq.com/';
  return h;
}

function kbpsLabel(kbps) {
  if (kbps >= 280) return '320k 高品质';
  if (kbps >= 170) return `${Math.round(kbps / 32) * 32 || Math.round(kbps)}k 较高`;
  return `${Math.round(kbps)}k 标准`;
}

function verifyStream(target, url, requestedQuality, candidateMeta = {}) {
  return (async () => {
    const sniff = await music._internals.sniffAudioUrl(url, headersForUrl(url));
    if (!sniff || !sniff.buf || sniff.buf.length < 512) return null;
    const expected = Number(target.duration) || 0;
    let quality = null, estDur = 0, lossless = false, codec = '';
    if (sniff.kind === 'flac' && sniff.parsed) {
      const p = sniff.parsed; const bits = p.bitDepth || 16; const sr = p.sampleRate || 44100;
      if (p.totalSamples && sr) estDur = p.totalSamples / sr;
      const bitrate = estDur && sniff.total ? Math.round(sniff.total * 8 / estDur) : null;
      lossless = true; codec = 'FLAC';
      const hiRes = bits >= 24 || sr >= 88200;
      quality = {
        label: `${hiRes ? (bits >= 24 && sr >= 88200 ? '母带' : 'Hi-Res') : '无损'} FLAC · ${bits}bit/${(sr / 1000).toString().replace(/\.0$/, '')}kHz`,
        codec: 'FLAC', bitDepth: bits, sampleRate: sr, bitrate, lossless: true, level: requestedQuality,
        detail: `${bits}bit / ${(sr / 1000).toString().replace(/\.0$/, '')}kHz / FLAC${bitrate ? ` / ${Math.round(bitrate / 1000)}kbps` : ''}`,
        tier: hiRes ? 'hires' : 'lossless',
      };
    } else if (sniff.kind === 'mp3' && sniff.parsed) {
      const p = sniff.parsed; const br = p.bitrate || 0; const sr = p.sampleRate || 44100;
      if (!br) return null;
      estDur = sniff.total ? sniff.total * 8 / br : 0;
      const kbps = br / 1000;
      codec = 'MP3';
      quality = {
        label: kbpsLabel(kbps), codec: 'MP3', bitDepth: null, sampleRate: sr, bitrate: br, lossless: false, level: requestedQuality,
        detail: `${Math.round(kbps)}kbps / ${(sr / 1000).toString().replace(/\.0$/, '')}kHz / MP3`, tier: kbps >= 280 ? 'high' : (kbps >= 160 ? 'medium' : 'standard'),
      };
    } else if (sniff.kind === 'wav' && sniff.parsed) {
      const p = sniff.parsed; const bits = p.bitDepth || 16; const sr = p.sampleRate || 44100;
      lossless = true; codec = 'WAV';
      quality = { label: `无损 WAV · ${bits}bit/${(sr / 1000).toString().replace(/\.0$/, '')}kHz`, codec: 'WAV', bitDepth: bits, sampleRate: sr, bitrate: null, lossless: true, level: requestedQuality, detail: `${bits}bit / ${sr / 1000}kHz / WAV`, tier: bits >= 24 ? 'hires' : 'lossless' };
    } else {
      return null;
    }
    // 音质门槛：请求无损时只接受无损；请求 320k 时拒绝低于 256k 的流
    if (requestedQuality === 'flac' && !lossless) return null;
    if (requestedQuality === 'flac24bit' && (!lossless || quality.bitDepth < 24)) return null;
    if (requestedQuality === '320k' && quality.lossless) return null;
    if (requestedQuality === '320k' && !lossless && (quality.bitrate || 0) < 256000) return null;
    // 完整时长校验：拦截试听片段（时长未知的候选按 90 秒与文件体积双门槛）
    const total = Number(sniff.total) || 0;
    if (lossless && sniff.kind === 'flac' && estDur > 0) {
      if (expected > 45) { if (estDur < expected * 0.74 || estDur > expected * 1.55) return null; }
      else if (expected > 0 && estDur < Math.max(10, expected * 0.6)) return null;
      else if (!expected && estDur < 90) return null;
    } else {
      if (expected > 45) {
        if (total > 0 && total < Math.max(650 * 1024, expected * 10000 * 0.74)) return null;
        if (estDur > 0 && estDur < expected * 0.74) return null;
      } else {
        if (expected > 0) {
          if (estDur > 0 && estDur < Math.max(10, expected * 0.6)) return null;
          if (total > 0 && total < Math.max(350 * 1024, expected * 12000 * 0.6)) return null;
        } else {
          if (estDur > 0 && estDur < 90) return null;
          if (total > 0 && total < 1400 * 1024) return null;
          if (!estDur && !total) return null;
        }
      }
    }
    if (total > 0 && total < 500 * 1024 && expected > 45) return null;
    const dur = estDur || expected || 0;
    const rawScore = lossless ? (1000 + (quality.bitDepth || 16) * 10 + (quality.sampleRate || 44100) / 1000) : (100 + (quality.bitrate || 0) / 1000);
    const proximity = expected > 0 && estDur > 0 ? Math.max(0, 30 - Math.abs(estDur - expected) * 0.5) : 0;
    return {
      ok: true, url, quality, estDuration: Math.round(estDur), totalBytes: total,
      source: candidateMeta.source || target.source, sourceName: candidateMeta.sourceName || SOURCE_NAMES[candidateMeta.source || target.source] || '',
      candidateTitle: candidateMeta.title || target.title, candidateArtist: candidateMeta.artist || target.artist,
      score: rawScore + proximity + (candidateMeta.direct ? 6 : 0),
    };
  })().catch(() => null);
}

async function lxTry(candidate, quality) {
  const t0 = Date.now();
  try {
    const url = await lx.resolveWithEngine(candidate, quality);
    return { ok: true, url, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || '取链失败').slice(0, 240), ms: Date.now() - t0 };
  }
}

async function buildCandidates(track) {
  const list = [{ ...track, __direct: true }];
  const keys = new Set([`${track.source}:${track.id}`]);
  const queries = [`${baseTitle(track.title)} ${track.artist || ''}`.trim()];
  const q2 = `${track.title || ''} ${track.artist || ''}`.trim();
  if (q2 && q2 !== queries[0]) queries.push(q2);
  let results = [];
  try {
    const res = await music.searchAll(queries[0], 4);
    results = res.providers.flatMap((p) => p.items || []);
  } catch (_) {}
  if (results.length < 2 && queries[1]) {
    try { const res = await music.searchAll(queries[1], 4); results = results.concat(res.providers.flatMap((p) => p.items || [])); } catch (_) {}
  }
  const extra = [];
  for (const item of results) {
    if (!item || !item.source || !item.id) continue;
    const key = `${item.source}:${item.id}`;
    if (keys.has(key)) continue;
    const sc = matchScore(track, item);
    if (sc < 70) continue;
    keys.add(key);
    extra.push({ ...item, __match: sc, __direct: false });
  }
  extra.sort((a, b) => b.__match - a.__match);
  // 原平台优先，再取最匹配的跨平台候选，控制总耗时
  return list.concat(extra.slice(0, 5));
}

async function findFullStreams(target, opts = {}) {
  if (!target || !target.source || !target.id) return [];
  const tier = normalizeQualityTier(opts.quality);
  const cacheKey = streamCacheKey(target, tier);
  const hit = streamCache.get(cacheKey);
  if (!opts.force && hit && hit.expiresAt > Date.now()) return hit.data;
  const candidates = await buildCandidates(target);
  const verified = []; const seenUrls = new Set();
  const addVerified = (v) => { if (v && v.url && !seenUrls.has(v.url)) { seenUrls.add(v.url); verified.push(v); } };
  const tiers = tier === 'standard' ? ['128k'] : tier === 'medium' ? ['320k', '128k'] : ['flac', '320k', '128k'];
  for (const q of tiers) {
    if (q === 'flac') {
      for (const c of candidates) {
        const r = await lxTry(c, 'flac'); if (!r.ok) continue;
        const v = await verifyStream(target, r.url, 'flac', { source: c.source, sourceName: SOURCE_NAMES[c.source], title: c.title, artist: c.artist, direct: !!c.__direct });
        if (!v) continue; addVerified(v);
        if (v.quality.bitDepth >= 24 && v.quality.sampleRate >= 88200) break;
        if (tier === 'high') break;
      }
    } else if (q === '320k') {
      const need = tier === 'medium' ? 1 : 2;
      for (const c of candidates) {
        const r = await lxTry(c, '320k'); if (!r.ok) continue;
        const v = await verifyStream(target, r.url, '320k', { source: c.source, sourceName: SOURCE_NAMES[c.source], title: c.title, artist: c.artist, direct: !!c.__direct });
        if (v) addVerified(v);
        if (verified.length >= need) break;
      }
    } else {
      for (const c of candidates.slice(0, 4)) {
        const r = await lxTry(c, '128k'); if (!r.ok) continue;
        const v = await verifyStream(target, r.url, '128k', { source: c.source, sourceName: SOURCE_NAMES[c.source], title: c.title, artist: c.artist, direct: !!c.__direct });
        if (v) addVerified(v);
        if (verified.length >= 1) break;
      }
    }
    if (verified.length) { verified.sort((a, b) => b.score - a.score); streamCache.set(cacheKey, { expiresAt: Date.now() + 100000, data: verified }); return verified; }
  }
  // 第四轮：直连公开接口兜底（只接受完整流；试听标记直接剔除）
  if (!verified.length && ['netease', 'kuwo', 'kugou'].includes(target.source)) {
    try {
      const direct = await music.resolveStream(target);
      if (direct.ok && !direct.trial) {
        const v = await verifyStream(target, direct.url, '128k', { source: target.source, sourceName: SOURCE_NAMES[target.source], title: target.title, artist: target.artist, direct: true });
        if (v) addVerified(v);
      }
    } catch (_) {}
  }
  verified.sort((a, b) => b.score - a.score);
  if (verified.length) streamCache.set(cacheKey, { expiresAt: Date.now() + 80000, data: verified });
  return verified;
}

const fastCache = new Map();
const fastInFlight = new Map();
function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, error: 'timeout', ms }), ms); }),
  ]);
}
function streamToResponse(v) {
  return { ok: true, url: v.url, quality: v.quality, source: v.source, sourceName: v.sourceName, estDuration: v.estDuration, totalBytes: v.totalBytes, expiresIn: 240, fullVerified: true, fast: true, alternatives: [] };
}
/** 并发请求的“抢先返回”收集器：第一条成功后只多等 graceMs 收更优结果，避免把时间耗在慢线路上 */
function collectFirst(tasks, graceMs, overallMs) {
  return new Promise((resolve) => {
    const out = [];
    let pending = tasks.length;
    let finished = false;
    let graceTimer = null;
    const finish = () => { if (finished) return; finished = true; clearTimeout(overallTimer); if (graceTimer) clearTimeout(graceTimer); resolve(out); };
    const overallTimer = setTimeout(finish, overallMs);
    if (!pending) { finish(); return; }
    const kickGrace = () => { if (!graceTimer) graceTimer = setTimeout(finish, graceMs); };
    for (const t of tasks) {
      Promise.resolve(t.promise).then((r) => { if (r && r.ok && r.url) { out.push({ q: t.q, candidate: t.candidate, r }); kickGrace(); } }).catch(() => {}).finally(() => { pending--; if (pending === 0) finish(); });
    }
  });
}

/** 播放用快速取链：按用户选择的播放品质分层并发抢跑；未指定品质时沿用最佳音质（FLAC/320k 抢跑） */
async function resolveFullFast(target, opts = {}) {
  if (!target || !target.source || !target.id) return { ok: false, reason: '缺少曲目信息' };
  const tier = normalizeQualityTier(opts.quality);
  const cacheKey = streamCacheKey(target, tier);
  const cached = fastCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 8000) return cached.data;
  if (fastInFlight.has(cacheKey)) return fastInFlight.get(cacheKey);
  const work = (async () => {
    const metaFor = (c, direct) => ({ source: c.source || target.source, sourceName: SOURCE_NAMES[c.source || target.source], title: c.title || target.title, artist: c.artist || target.artist, direct: !!direct });
    const verifyEntries = async (entries, direct) => {
      if (!entries.length) return [];
      const verified = [];
      const seen = new Set();
      const checks = await Promise.allSettled(entries.map(async (e) => {
        const v = await withTimeout(verifyStream(target, e.r.url, e.q, metaFor(e.candidate || target, direct)), 1900);
        return v || null;
      }));
      for (const x of checks) { if (x.status === 'fulfilled' && x.value && x.value.url && !seen.has(x.value.url)) { seen.add(x.value.url); verified.push(x.value); } }
      verified.sort((a, b) => b.score - a.score);
      return verified;
    };
    const markDone = (verified) => {
      if (!verified.length) return null;
      streamCache.set(cacheKey, { expiresAt: Date.now() + 90000, data: verified });
      const result = streamToResponse(verified[0]);
      fastCache.set(cacheKey, { expiresAt: Date.now() + 150000, data: result });
      while (fastCache.size > 120) fastCache.delete(fastCache.keys().next().value);
      persistStreamCache();
      return result;
    };
    const directBase = { ...target, __direct: true };
    let candidates = [];
    try { candidates = (await buildCandidates(target)).filter((c) => !c.__direct).slice(0, 4); } catch (_) {}
    const makeTasks = (qs, cands, timeout) => {
      const tasks = [];
      for (const q of qs) {
        tasks.push({ q, candidate: directBase, promise: withTimeout(lxTry(directBase, q), timeout) });
        for (const c of cands) tasks.push({ q, candidate: c, promise: withTimeout(lxTry(c, q), timeout) });
      }
      return tasks;
    };
    if (tier === 'best') {
      // 兼容旧调用：FLAC / 320k 抢跑，最后 128k 完整流兜底
      const tasks = ['flac', '320k'].map((q) => ({ q, candidate: directBase, promise: withTimeout(lxTry(directBase, q), 2700) }));
      for (const c of candidates) tasks.push({ q: 'flac', candidate: c, promise: withTimeout(lxTry(c, 'flac'), 2700) });
      for (const c of candidates.slice(0, 2)) tasks.push({ q: '320k', candidate: c, promise: withTimeout(lxTry(c, '320k'), 2500) });
      let good = await verifyEntries(await collectFirst(tasks, 160, 2900), false);
      if (good.length) return markDone(good);
      const fallback = [{ q: '128k', candidate: directBase, promise: withTimeout(lxTry(directBase, '128k'), 1500) }];
      for (const c of candidates.slice(0, 2)) fallback.push({ q: '128k', candidate: c, promise: withTimeout(lxTry(c, '128k'), 1500) });
      good = await verifyEntries(await collectFirst(fallback, 90, 1550), false);
      if (good.length) return markDone(good);
      return { ok: false, reason: '已尝试多平台，暂未找到完整音源' };
    }
    let good = [];
    if (tier === 'medium') {
      good = await verifyEntries(await collectFirst(makeTasks(['320k'], candidates.slice(0, 2), 2500), 130, 2500), false);
      if (good.length) return markDone(good);
      good = await verifyEntries(await collectFirst(makeTasks(['128k'], candidates.slice(0, 2), 1500), 100, 1500), false);
      if (good.length) return markDone(good);
    } else if (tier === 'standard') {
      good = await verifyEntries(await collectFirst(makeTasks(['128k'], candidates.slice(0, 2), 1700), 100, 1900), false);
      if (good.length) return markDone(good);
      good = await verifyEntries(await collectFirst(makeTasks(['320k'], candidates.slice(0, 1), 1700), 100, 1500), false);
      if (good.length) return markDone(good);
    } else {
      // high / lossless：先只请求 FLAC，避免选中高品质却先返回 320k；失败再逐级降级
      good = await verifyEntries(await collectFirst(makeTasks(['flac'], candidates, 2700), 190, 3000), false);
      if (good.length) return markDone(good);
      good = await verifyEntries(await collectFirst(makeTasks(['320k'], candidates.slice(0, 2), 2200), 110, 2200), false);
      if (good.length) return markDone(good);
      good = await verifyEntries(await collectFirst(makeTasks(['128k'], candidates.slice(0, 2), 1400), 90, 1400), false);
      if (good.length) return markDone(good);
    }
    return { ok: false, reason: '已尝试多平台，暂未找到完整音源' };
  })();
  fastInFlight.set(cacheKey, work);
  try { return await work; } finally { fastInFlight.delete(cacheKey); }
}

async function resolveFull(target, opts = {}) {
  if (opts && opts.fast) return resolveFullFast(target, opts);
  const list = await findFullStreams(target, opts);
  if (!list.length) return { ok: false, reason: '已检索多个平台，未找到完整音源（试听片段已跳过）' };
  const v = list[0];
  return { ok: true, url: v.url, quality: v.quality, source: v.source, sourceName: v.sourceName, estDuration: v.estDuration, totalBytes: v.totalBytes, expiresIn: 300, fullVerified: true, alternatives: list.slice(1, 3).map((x) => ({ url: x.url, source: x.source, sourceName: x.sourceName, quality: x.quality })) };
}

/* ----------------------------- 下载 ----------------------------- */

async function fetchCoverDataUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: headersForUrl(url).Referer || '' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return '';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!/image\//.test(ct)) return '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 350 * 1024) return '';
    return `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch (_) { return ''; }
}

async function downloadOneUrl(url, destPart, onProgress, signal) {
  const res = await fetch(url, { headers: headersForUrl(url), redirect: 'follow', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (/text\/|json|html/.test(ct)) throw new Error('返回内容不是音频');
  const total = Number(res.headers.get('content-length') || 0);
  const ws = fs.createWriteStream(destPart);
  const reader = res.body.getReader();
  let received = 0, lastTick = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (signal && signal.aborted) throw new Error('下载已取消');
      received += value.length;
      if (received > 250 * 1024 * 1024) throw new Error('文件超出大小限制');
      if (!ws.write(Buffer.from(value))) await new Promise((r) => ws.once('drain', r));
      const now = Date.now();
      if (onProgress && now - lastTick > 120) { lastTick = now; onProgress({ received, total, percent: total ? Math.min(99, Math.round(received / total * 100)) : 0 }); }
    }
    await new Promise((resolve, reject) => { ws.once('error', reject); ws.end(() => resolve()); });
    return { received, total };
  } catch (e) {
    try { ws.destroy(); } catch (_) {}
    try { await fsp.unlink(destPart); } catch (_) {}
    throw e;
  }
}

function qualityFromProbed(probed, fallback) {
  if (!probed || !probed.quality) return fallback || { label: '在线音源', codec: 'AUDIO', lossless: false, detail: '' };
  const codec = probed.quality.codec || fallback?.codec || 'AUDIO';
  const bits = probed.quality.bitDepth || fallback?.bitDepth || null;
  const sr = probed.quality.sampleRate || fallback?.sampleRate || null;
  const br = fallback?.bitrate || probed.quality.bitrate || null;
  let label = probed.quality.label;
  if (codec === 'FLAC') label = fallback?.label || label;
  else if (codec === 'MP3') label = fallback?.label && !/无损/.test(fallback.label) ? fallback.label : (br ? kbpsLabel(br / 1000) : label);
  return { ...probed.quality, ...fallback, label, codec, bitDepth: bits, sampleRate: sr, bitrate: br, lossless: codec === 'FLAC' || probed.quality.lossless };
}

async function downloadTrack(track, opts = {}) {
  if (!track || !track.source || !track.id) return { ok: false, reason: '缺少曲目信息' };
  const existing = downloadedFor(track);
  if (existing && !opts.force) return { ok: true, existing: true, track: existing };
  const tier = normalizeQualityTier(opts.quality);
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
  const onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : () => {};
  onStatus({ phase: 'resolve', text: tier === 'best' ? '正在多平台寻找完整高音质音源…' : `正在按「${qualityTierLabel(tier)}」匹配完整音源…` });
  let streams = await findFullStreams(track, { quality: tier });
  if (!streams.length) return { ok: false, reason: '没有找到完整音源（试听与短片段已跳过，可尝试配置平台凭证或换一首）' };
  const originKey = `${track.source}:${track.id}`;
  const uid = `dl:${sha1(originKey).slice(0, 14)}`;
  const coverData = await fetchCoverDataUrl(track.cover || '');
  const errors = [];
  const attempts = streams.slice(0, 3);
  for (let ai = 0; ai < attempts.length; ai++) {
    const stream = attempts[ai];
    const ext = stream.quality.codec === 'FLAC' ? 'flac' : stream.quality.codec === 'WAV' ? 'wav' : 'mp3';
    const fileName = `${uid.replace(':', '-')}.${ext}`;
    const dest = path.join(ctx.downloadDir, fileName);
    const part = dest + '.part';
    onStatus({ phase: 'download', text: `正在下载 ${stream.quality.label} · ${SOURCE_NAMES[stream.source] || stream.source}`, sourceName: SOURCE_NAMES[stream.source] || stream.source });
    try {
      await downloadOneUrl(stream.url, part, (p) => onProgress({ ...p, uid: track.uid || track.id, title: track.title }), opts.signal);
      const probed = await music.probeAudioFile(part);
      const actualDur = Number(probed.duration) || 0;
      const expected = Number(track.duration) || 0;
      if (expected > 45 && actualDur < expected * 0.74) throw new Error(`下载完成但时长仅 ${actualDur} 秒，判定为片段`);
      if (expected > 0 && expected <= 45 && actualDur < Math.max(10, expected * 0.6)) throw new Error('下载完成但时长过短，判定为片段');
      if (!expected && actualDur > 0 && actualDur < 90) throw new Error('下载完成但时长过短，判定为片段');
      if (probed.quality && probed.quality.lossless === false && stream.quality.lossless) throw new Error('下载文件格式与预期不符');
      await fsp.rename(part, dest);
      const stat = await fsp.stat(dest);
      const actualQuality = qualityFromProbed(probed, stream.quality);
      if (actualDur > 0) actualQuality.detail = `${actualQuality.detail || ''}`.trim();
      const record = {
        uid, originSource: track.source, originId: String(track.id), originKey, originSourceName: SOURCE_NAMES[track.source] || track.sourceName || '',
        title: track.title, artist: track.artist || '未知歌手', album: track.album || '', duration: Math.round(actualDur || expected), file: fileName,
        size: stat.size, quality: actualQuality, cover: coverData || track.cover || '', downloadedAt: Date.now(), isPreloaded: false,
      };
      // 同一原曲/同名歌曲已存在时替换旧记录
      ctx.registry.items = ctx.registry.items.filter((r) => {
        if (r.uid === uid) return false;
        const sameName = `name:${normText(baseTitle(r.title))}|${normText(r.artist)}` === `name:${normText(baseTitle(record.title))}|${normText(record.artist)}`;
        if (sameName) { try { fs.unlinkSync(path.join(ctx.downloadDir, r.file)); } catch (_) {} return false; }
        return true;
      });
      ctx.registry.hiddenPreload = (ctx.registry.hiddenPreload || []).filter((x) => x !== uid);
      ctx.registry.items.push(record);
      saveRegistry();
      onProgress({ uid: track.uid || track.id, title: track.title, received: stat.size, total: stat.size, percent: 100 });
      const hydrated = hydrateRecord(record, { _absPath: dest, isPreloaded: false });
      onStatus({ phase: 'done', text: '已保存到我的下载' });
      return { ok: true, track: hydrated, quality: actualQuality, sourceName: SOURCE_NAMES[stream.source] || stream.source, usedSource: stream.source, size: stat.size, replacedUid: track.uid };
    } catch (e) {
      errors.push(String((e && e.message) || e));
      try { await fsp.unlink(part); } catch (_) {}
      // 当前链接失败，继续下一候选
    }
  }
  // 所有候选下载失败时，清缓存强制重新取链最多一次
  if (!opts._retried) {
    streamCache.delete(streamCacheKey(track, tier));
    return downloadTrack(track, { ...opts, _retried: true });
  }
  return { ok: false, reason: `下载失败：${errors.slice(-2).join('；') || '网络异常'}` };
}

async function deleteDownload(uid) {
  const idx = ctx.registry.items.findIndex((r) => r.uid === uid);
  if (idx >= 0) {
    const rec = ctx.registry.items[idx];
    try { await fsp.unlink(path.join(ctx.downloadDir, rec.file)); } catch (_) {}
    ctx.registry.items.splice(idx, 1);
    saveRegistry();
    return { ok: true, removed: 'user' };
  }
  if (ctx.preload.some((p) => p.uid === uid)) {
    if (!ctx.registry.hiddenPreload.includes(uid)) ctx.registry.hiddenPreload.push(uid);
    saveRegistry();
    return { ok: true, removed: 'preload' };
  }
  return { ok: false, reason: '未找到该下载记录' };
}

/** 把一批在构建阶段抓取好的歌曲写入内置热歌包（仅构建脚本使用） */
function buildPreloadIndex(records) {
  return { version: 1, generatedAt: new Date().toISOString(), items: records };
}

function getDownloadDir() { return ctx.downloadDir; }

/** 用户更换下载目录：把已有用户下载文件复制到新目录并合并索引；内置热歌包始终从应用资源读取 */
async function changeDownloadDir(newDir) {
  const target = path.resolve(String(newDir || ''));
  if (!newDir || !path.isAbsolute(target)) return { ok: false, reason: '目录路径无效' };
  try {
    fs.mkdirSync(target, { recursive: true });
    const probe = path.join(target, '.jiu-write-test');
    fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe);
  } catch (e) { return { ok: false, reason: `目标目录无法写入：${e.message || e}` }; }
  const oldDir = path.resolve(ctx.downloadDir || target);
  if (oldDir.toLowerCase() === target.toLowerCase()) return { ok: true, changed: false, dir: target, moved: 0 };
  const oldRegistry = ctx.registry || { items: [], hiddenPreload: [] };
  let newRegistry = { version: 1, items: [], hiddenPreload: [] };
  try { const j = JSON.parse(fs.readFileSync(path.join(target, 'index.json'), 'utf8')); if (j && Array.isArray(j.items)) newRegistry = j; } catch (_) {}
  if (!Array.isArray(newRegistry.items)) newRegistry.items = [];
  if (!Array.isArray(newRegistry.hiddenPreload)) newRegistry.hiddenPreload = [];
  const existingUid = new Set(newRegistry.items.map((r) => r.uid));
  let moved = 0;
  for (const rec of (oldRegistry.items || [])) {
    if (!rec || !rec.file) continue;
    const src = path.join(oldDir, rec.file);
    const dst = path.join(target, rec.file);
    try {
      if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.copyFileSync(src, dst); moved++; }
    } catch (_) { continue; }
    if (!existingUid.has(rec.uid)) { newRegistry.items.push(rec); existingUid.add(rec.uid); }
  }
  for (const h of (oldRegistry.hiddenPreload || [])) if (!newRegistry.hiddenPreload.includes(h)) newRegistry.hiddenPreload.push(h);
  try { fs.writeFileSync(path.join(target, 'index.json'), JSON.stringify(newRegistry, null, 2), 'utf8'); } catch (e) { return { ok: false, reason: `写入索引失败：${e.message || e}` }; }
  init({ downloadDir: target, preloadDir: ctx.preloadDir, cacheDir: ctx.cacheDir });
  return { ok: true, changed: true, dir: target, moved };
}
function streamCacheFile() { return ctx.cacheDir ? path.join(ctx.cacheDir, 'stream-cache.json') : ''; }
function persistStreamCache() {
  try {
    const fp = streamCacheFile(); if (!fp) return;
    fs.mkdirSync(ctx.cacheDir, { recursive: true });
    const entries = {};
    for (const [k, v] of fastCache) if (v && v.expiresAt > Date.now() + 8000 && v.data && v.data.url) entries[k] = v;
    fs.writeFileSync(fp, JSON.stringify({ version: 1, updatedAt: Date.now(), entries }), 'utf8');
  } catch (_) {}
}
function loadPersistedStreamCache() {
  try {
    fastCache.clear();
    const fp = streamCacheFile(); if (!fp || !fs.existsSync(fp)) return;
    const j = JSON.parse(fs.readFileSync(fp, 'utf8'));
    for (const [k, v] of Object.entries((j && j.entries) || {})) {
      if (v && v.expiresAt > Date.now() + 8000 && v.data && v.data.url) fastCache.set(k, v);
    }
  } catch (_) {}
}
function clearResolutionCache() {
  streamCache.clear(); fastCache.clear(); fastInFlight.clear();
  try { const fp = streamCacheFile(); if (fp && fs.existsSync(fp)) fs.unlinkSync(fp); } catch (_) {}
}

module.exports = {
  init, getDownloads, downloadedFor, findFullStreams, resolveFull, downloadTrack, deleteDownload,
  buildPreloadIndex, matchScore, baseTitle, getDownloadDir, changeDownloadDir, clearResolutionCache,
  normalizeQualityTier, qualityTierLabel, _ctx: ctx,
};
