'use strict';

/**
 * 全网在线曲库服务：
 *  - 四平台深度搜索（不随安装包分发，按需联网加载并写入本机缓存）
 *  - 四平台歌单搜索、歌单链接解析、歌单详情全量取歌（分页）
 *  - 导入歌单持久化到用户目录 library/playlists.json（离线可浏览元数据）
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SOURCE_META = {
  netease: { id: 'netease', name: '网易云音乐', short: '网易云', accent: '#ff5d62', initials: '网' },
  kuwo: { id: 'kuwo', name: '酷我音乐', short: '酷我', accent: '#ffb24a', initials: '酷' },
  kugou: { id: 'kugou', name: '酷狗音乐', short: '酷狗', accent: '#4aa8ff', initials: '狗' },
  qq: { id: 'qq', name: 'QQ 音乐', short: 'QQ音乐', accent: '#31d07d', initials: 'Q' },
};
const SEARCH_TTL = 10 * 60 * 1000;
const PLAYLIST_SEARCH_TTL = 15 * 60 * 1000;
const ctx = {
  cacheDir: '', libraryFile: '',
  memSearch: new Map(), memPlaylistSearch: new Map(),
  memMedia: new Map(), memArtist: new Map(),
};
const KW_COOKIE = 'Hm_Iuvt_cdb524f42f23cer9b268564v7y735ewrq2324';
let kwCookie = { val: '', at: 0 };

function init(opts = {}) {
  if (opts.cacheDir !== undefined) ctx.cacheDir = opts.cacheDir;
  if (opts.libraryFile !== undefined) ctx.libraryFile = opts.libraryFile;
  ctx.memSearch.clear(); ctx.memPlaylistSearch.clear(); ctx.memMedia.clear(); ctx.memArtist.clear(); kwCookie = { val: '', at: 0 };
}
function setCacheDir(dir) {
  ctx.cacheDir = dir || '';
  ctx.memSearch.clear(); ctx.memPlaylistSearch.clear(); ctx.memMedia.clear(); ctx.memArtist.clear();
}
function sha1(s) { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function cacheFile(kind, key) { return path.join(ctx.cacheDir, 'online', kind, sha1(key) + '.json'); }
function readJsonFile(fp) { try { return JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (_) { return null; } }
function writeJsonFile(fp, obj) { try { fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, JSON.stringify(obj), 'utf8'); } catch (_) {} }
function cleanText(s) {
  return String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
}
function safeSec(v) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; }
function toHttps(u) {
  const s = String(u || '');
  // 酷我旧图片域名 kwcdn.kuwo.cn 的 https 证书不匹配，必须保留 http
  if (/^http:\/\//i.test(s) && /kwcdn\.kuwo\.cn/i.test(s)) return s;
  return s.replace(/^http:\/\//i, 'https://');
}
function normName(s) { return String(s || '').toLowerCase().replace(/[\s\-_'’·.,，。!！?？:：;；\/\\|&+()（）\[\]【】]/g, ''); }
function baseTitle(s) {
  let x = String(s || '');
  for (let i = 0; i < 3; i++) x = x.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, ' ');
  return x.replace(/\s[-–—]\s*(live|伴奏|纯音乐|钢琴版|翻唱|cover|remix|dj|现场|正式版|原唱).*$/i, '').replace(/\s+/g, ' ').trim();
}
/** 单平台内按歌名/歌手相关度稳定排序：让正版原曲与精确匹配排在翻唱、钢琴版、Live 之前 */
function rankSearchItems(items, query) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s\-_'’·.,，。!！?？:：;；\/\\|&+()（）\[\]【】]/g, '');
  const qRaw = String(query || '').toLowerCase().trim();
  const nq = norm(qRaw);
  const tokens = qRaw.split(/\s+/).map((t) => t.trim()).filter(Boolean);
  const qHas = (word) => qRaw.includes(word);
  return (items || []).map((it, i) => {
    const titleRaw = String(it.title || '').toLowerCase(); const title = norm(it.title); const artist = norm(it.artist);
    let score = 0;
    if (nq && title === nq) score += 10;
    if (nq && title.includes(nq)) score += 6;
    if (nq && artist === nq) score += 7;
    for (const t of tokens) {
      const nt = norm(t); if (!nt) continue;
      if (title.includes(nt)) score += 3;
      if (artist.includes(nt)) score += 2;
      if (titleRaw.includes(t)) score += 1;
    }
    if (/\b(cover|karaoke)\b|翻唱|钢琴版|伴奏|演奏版|改编|dj版|纯音乐/i.test(titleRaw) && !qHas('cover') && !qHas('翻唱') && !qHas('钢琴') && !qHas('伴奏') && !qHas('dj') && !qHas('纯音乐')) score -= 6;
    if (/\blive\b|现场版|演唱会/i.test(titleRaw) && !qHas('live') && !qHas('现场') && !qHas('演唱会')) score -= 3;
    if (/\bdj\b|remix|\bmix\b|慢摇|串烧|电音版/i.test(titleRaw) && !/dj|remix|mix|慢摇|串烧|电音/.test(qRaw)) score -= 10;
    return { it, i, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.it);
}

async function fetchJson(url, { headers = {}, method = 'GET', body, timeout = 12000 } = {}) {
  const ctrl = new AbortController(); const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeout);
  try {
    const res = await fetch(url, { method, headers: { 'User-Agent': UA, ...headers }, body, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    try { return JSON.parse(text); } catch (_) { throw new Error('接口返回格式异常'); }
  } finally { clearTimeout(timer); }
}
async function fetchText(url, { headers = {}, timeout = 12000 } = {}) {
  const ctrl = new AbortController(); const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeout);
  try { const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: ctrl.signal }); if (!res.ok) throw new Error(`HTTP ${res.status}`); return { text: await res.text(), url: res.url }; }
  finally { clearTimeout(timer); }
}

function cacheUsage() {
  let files = 0, bytes = 0;
  const walk = (dir) => {
    let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walk(fp); else { try { const st = fs.statSync(fp); if (st.isFile()) { files++; bytes += st.size; } } catch (_) {} }
    }
  };
  if (ctx.cacheDir) walk(path.join(ctx.cacheDir, 'online'));
  return { files, bytes };
}
function clearCache() {
  try { fs.rmSync(path.join(ctx.cacheDir, 'online'), { recursive: true, force: true }); } catch (_) {}
  ctx.memSearch.clear(); ctx.memPlaylistSearch.clear(); ctx.memMedia.clear(); ctx.memArtist.clear();
}

/* ----------------------------- 四平台深度歌曲搜索 ----------------------------- */
function mapNeteaseSong(s) {
  if (!s || !s.id) return null;
  const cover = s.al?.picUrl || s.album?.picUrl || s.album?.blurPicUrl || '';
  return {
    uid: `ne-${s.id}`, id: String(s.id), source: 'netease', sourceName: '网易云音乐', title: cleanText(s.name || s.name || ''),
    artist: (s.ar || s.artists || []).map((a) => a.name).filter(Boolean).join(' / ') || '未知歌手',
    album: cleanText(s.al?.name || s.album?.name || ''), duration: safeSec((s.dt || s.duration || 0) / 1000),
    cover: cover ? `${toHttps(cover)}?param=200y200` : '', qualityHint: s.fee === 1 ? 'VIP · 自动匹配' : '逐档探测', playable: true,
  };
}
async function searchNeteaseDeep(q, cap = 120) {
  const offsets = []; for (let o = 0; o < cap; o += 60) offsets.push(o);
  let total = 0; const map = new Map(); let lastErr = '';
  await Promise.all(offsets.map(async (off) => {
    try {
      const j = await fetchJson(`https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(q)}&type=1&offset=${off}&limit=${Math.min(60, cap - off)}`, { headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' }, timeout: 10000 });
      const songs = j?.result?.songs || [];
      total = Math.max(total, Number(j?.result?.songCount) || 0);
      for (const s of songs) { const it = mapNeteaseSong(s); if (it && map.size < cap) map.set(it.uid, it); }
    } catch (e) { lastErr = String(e.message || e); }
  }));
  if (!map.size && lastErr) throw new Error(lastErr);
  return { items: rankSearchItems([...map.values()], q), total, error: lastErr && map.size ? '部分分页未返回' : '' };
}
async function searchKuwoDeep(q, cap = 120) {
  const size = 60; const pages = [0, 1];
  let total = 0; const map = new Map(); let lastErr = '';
  await Promise.all(pages.map(async (pn) => {
    try {
      const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(q)}&pn=${pn}&rn=${size}&uid=0&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&mobi=1`;
      const j = await fetchJson(url, { headers: { Referer: 'https://www.kuwo.cn/' }, timeout: 10000 });
      total = Math.max(total, Number(j?.TOTAL) || 0);
      for (const s of (j?.abslist || [])) {
        const rid = String(s.MUSICRID || s.rid || '').replace(/^MUSIC_/, ''); if (!rid) continue;
        const title = cleanText(s.SONGNAME || s.NAME || ''); if (!title || map.size >= cap) continue;
        const qh = String(s.MINFO || '');
        map.set(`kw-${rid}`, { uid: `kw-${rid}`, id: rid, source: 'kuwo', sourceName: '酷我音乐', title, artist: cleanText(s.ARTIST || s.FARTIST || '未知歌手'), album: cleanText(s.ALBUM || ''), duration: safeSec(s.DURATION), cover: s.web_albumpic_short ? toHttps(`https://img1.kuwo.cn/star/albumcover/${String(s.web_albumpic_short).replace(/^\//, '')}`) : '', qualityHint: /format:flac/.test(qh) ? '标称 FLAC' : (/bitrate:320/.test(qh) ? '标称 320k' : '逐档探测'), playable: true });
      }
    } catch (e) { lastErr = String(e.message || e); }
  }));
  if (!map.size && lastErr) throw new Error(lastErr);
  return { items: rankSearchItems([...map.values()], q), total, error: lastErr && map.size ? '部分分页未返回' : '' };
}
async function searchKugouDeep(q, cap = 120) {
  const size = 30; let total = 0; const map = new Map(); let lastErr = '';
  // 酷狗搜索接口单页最多返回 30 条，并发取 4 页拿到最多 120 条
  await Promise.all([1, 2, 3, 4].map(async (page) => {
    try {
      const url = `http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=${encodeURIComponent(q)}&page=${page}&pagesize=${size}&showtype=1`;
      const j = await fetchJson(url, { headers: { Referer: 'https://m.kugou.com/' }, timeout: 10000 });
      total = Math.max(total, Number(j?.data?.total) || 0);
      for (const s of (j?.data?.info || [])) {
        const hash = String(s.hash || ''); if (!hash || map.size >= cap) continue; const title = cleanText(s.songname || ''); if (!title) continue;
        map.set(`kg-${hash}`, { uid: `kg-${hash}`, id: hash, source: 'kugou', sourceName: '酷狗音乐', title, artist: cleanText(s.singername || '未知歌手'), album: cleanText(s.album_name || ''), duration: safeSec(s.duration), cover: '', qualityHint: s.sqhash ? '标称 无损' : (s['320hash'] ? '标称 320k' : '逐档探测'), playable: true, hash, hash320: String(s['320hash'] || ''), sqhash: String(s.sqhash || ''), albumId: String(s.album_id || '') });
      }
    } catch (e) { lastErr = String(e.message || e); }
  }));
  if (!map.size && lastErr) throw new Error(lastErr);
  return { items: rankSearchItems([...map.values()], q), total, error: lastErr && map.size ? '部分分页未返回' : '' };
}
async function qqMobileSearch(query, searchType, page = 1, num = 30) {
  const param = { num_per_page: num, page_num: page, query, search_type: searchType };
  const body = JSON.stringify({ comm: { ct: 19, cv: 1859, uin: '0' }, req_0: { module: 'music.search.SearchCgiService', method: 'DoSearchForQQMusicMobile', param } });
  const j = await fetchJson('https://u.y.qq.com/cgi-bin/musicu.fcg', { method: 'POST', headers: { Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com', 'Content-Type': 'application/json' }, body, timeout: 12000 });
  const req = j?.req_0;
  if (!req || (req.code !== 0 && req.code !== 2001)) throw new Error(`QQ 接口异常${req && req.code != null ? ` (${req.code})` : ''}`);
  return { body: req.data?.body || {}, meta: req.data?.meta || {} };
}
async function searchQQDeep(q, cap = 120) {
  const map = new Map(); let total = 0; let lastErr = '';
  const size = 30; const pages = Math.ceil(cap / size);
  for (let page = 1; page <= pages; page++) {
    try {
      const r = await qqMobileSearch(q, 7, page, size);
      total = Math.max(total, Number(r.meta.sum) || 0);
      const list = Array.isArray(r.body.item_song) ? r.body.item_song : [];
      for (const s of list) {
        const mid = String(s.mid || s.songmid || ''); if (!mid || map.size >= cap) continue;
        const title = cleanText(s.name || s.title || ''); if (!title) continue;
        const albumMid = s.album?.mid || '';
        map.set(`qq-${mid}`, { uid: `qq-${mid}`, id: mid, source: 'qq', sourceName: 'QQ 音乐', title, artist: (s.singer || []).map((a) => a.name).filter(Boolean).join(' / ') || '未知歌手', album: cleanText(s.album?.name || s.album?.title || ''), duration: safeSec(s.interval), cover: albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : '', qualityHint: s.pay && s.pay.payplay ? 'VIP · 自动匹配' : '完整音源 · 自动匹配', playable: true });
      }
      if (list.length < size) break;
    } catch (e) { lastErr = String(e.message || e); if (page === 1) { try { const fb = await require('./music-service.cjs').searchQQ(q, 10); for (const it of fb) if (map.size < cap) map.set(it.uid, it); } catch (_) {} } break; }
  }
  if (!map.size && lastErr) throw new Error(lastErr);
  return { items: rankSearchItems([...map.values()], q), total, error: lastErr && map.size ? '部分分页未返回' : '' };
}

/** 深度搜索：四平台并发多页检索，最多各 120 首，共最多 480 首；结果写本机缓存，过期可联网刷新，断网回退旧缓存 */
async function searchDeep(query, opts = {}) {
  const q = String(query || '').trim().slice(0, 80);
  if (!q) return { query: '', providers: [], cached: false, at: Date.now() };
  const now = Date.now(); const fp = cacheFile('search', q);
  const prevDisk = readJsonFile(fp); const prevMem = ctx.memSearch.get(q);
  const prev = (prevMem && prevMem.at && prevMem.data) ? prevMem : (prevDisk && prevDisk.at && prevDisk.data ? { at: prevDisk.at, data: prevDisk.data } : null);
  if (!opts.force && prev && now - prev.at < SEARCH_TTL) {
    if (prevMem) prevMem.at = now; else ctx.memSearch.set(q, { at: prev.at, data: prev.data });
    return { ...prev.data, cached: true, stale: false, offline: false, at: prev.at, ttl: SEARCH_TTL };
  }
  const tasks = [
    ['netease', () => searchNeteaseDeep(q, 120)], ['kuwo', () => searchKuwoDeep(q, 120)],
    ['kugou', () => searchKugouDeep(q, 120)], ['qq', () => searchQQDeep(q, 120)],
  ];
  const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  const providers = tasks.map(([id], i) => {
    const r = settled[i]; const meta = SOURCE_META[id];
    if (r.status === 'fulfilled') return { ...meta, ok: r.value.items.length > 0, items: r.value.items, total: r.value.total || r.value.items.length, count: r.value.items.length, error: r.value.error || '' };
    return { ...meta, ok: false, items: [], total: 0, count: 0, error: String(r.reason && r.reason.message ? r.reason.message : r.reason || '请求失败') };
  });
  const anyItems = providers.some((p) => p.items.length > 0);
  if (!anyItems && prev) return { ...prev.data, cached: true, stale: true, offline: true, at: prev.at, ttl: SEARCH_TTL };
  const data = { query: q, providers };
  writeJsonFile(fp, { at: now, query: q, data });
  if (ctx.memSearch.size > 30) ctx.memSearch.delete(ctx.memSearch.keys().next().value);
  ctx.memSearch.set(q, { at: now, data });
  return { ...data, cached: false, stale: false, offline: false, at: now, ttl: SEARCH_TTL };
}

/* ----------------------------- 四平台歌单搜索 ----------------------------- */
function mapPlaylist(source, raw) {
  const meta = SOURCE_META[source];
  if (!raw || !raw.id) return null;
  return { key: `op:${source}:${raw.id}`, source, sourceName: meta.name, platformName: meta.name, id: String(raw.id), title: raw.title || '未命名歌单', creator: raw.creator || '', cover: raw.cover || '', trackCount: Number(raw.trackCount) || 0, desc: raw.desc || '' };
}
async function searchNeteasePlaylists(q) {
  const j = await fetchJson('https://music.163.com/api/cloudsearch/pc', { method: 'POST', headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7', 'Content-Type': 'application/x-www-form-urlencoded' }, body: `s=${encodeURIComponent(q)}&type=1000&limit=20&offset=0&total=true`, timeout: 12000 });
  return (j?.result?.playlists || []).map((p) => mapPlaylist('netease', { id: p.id, title: cleanText(p.name), creator: p.creator?.nickname || '', cover: toHttps(p.coverImgUrl || ''), trackCount: p.trackCount || p.playCount || 0, desc: cleanText(p.description || '').slice(0, 180) })).filter(Boolean);
}
async function searchQQPlaylists(q) {
  const r = await qqMobileSearch(q, 3, 1, 20);
  const list = Array.isArray(r.body.item_songlist) ? r.body.item_songlist : [];
  return list.map((p) => mapPlaylist('qq', { id: p.dissid || p.disstid, title: cleanText(p.dissname || ''), creator: cleanText(p.nickname || ''), cover: toHttps(p.logo || ''), trackCount: p.songnum || 0, desc: cleanText(p.description || '').slice(0, 180) })).filter(Boolean);
}
async function searchKuwoPlaylists(q) {
  const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(q)}&pn=0&rn=20&uid=0&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=playlist&cluster=0&strategy=2012&encoding=utf8&rformat=json&mobi=1`;
  const j = await fetchJson(url, { headers: { Referer: 'https://www.kuwo.cn/' }, timeout: 12000 });
  return (j?.abslist || []).filter((p) => (p.DC_TARGETTYPE === 'songlist' || p.playlistid) && String(p.DC_TARGETID || p.playlistid || '').match(/^\d+$/)).map((p) => mapPlaylist('kuwo', { id: p.playlistid || p.DC_TARGETID, title: cleanText(p.name || ''), creator: cleanText(p.nickname || ''), cover: toHttps(p.pic || p.hts_pic || ''), trackCount: p.songnum || 0, desc: cleanText(p.intro || '').slice(0, 180) })).filter(Boolean);
}
async function searchKugouPlaylists(q) {
  const url = `http://mobilecdn.kugou.com/api/v3/search/special?keyword=${encodeURIComponent(q)}&page=1&pagesize=20&showtype=1&version=9108`;
  const j = await fetchJson(url, { headers: { Referer: 'https://m.kugou.com/' }, timeout: 12000 });
  return (j?.data?.info || []).map((p) => mapPlaylist('kugou', { id: p.specialid, title: cleanText(p.specialname || ''), creator: cleanText(p.nickname || ''), cover: toHttps(String(p.imgurl || p.imgurl2 || '').replace('{size}', '400')), trackCount: p.songcount || 0, desc: cleanText(p.intro || p.description || '').slice(0, 180) })).filter(Boolean);
}
function interleave(lists) {
  const out = []; const max = Math.max(0, ...lists.map((l) => (l || []).length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l && l[i]) out.push(l[i]);
  return out;
}
async function searchPlaylists(query, opts = {}) {
  const q = String(query || '').trim().slice(0, 60);
  if (!q) return { query: '', items: [], providers: [], cached: false, at: Date.now() };
  const now = Date.now(); const fp = cacheFile('playlists', q);
  const prevDisk = readJsonFile(fp); const prevMem = ctx.memPlaylistSearch.get(q);
  const prev = (prevMem && prevMem.at && prevMem.data) ? prevMem : (prevDisk && prevDisk.at && prevDisk.data ? { at: prevDisk.at, data: prevDisk.data } : null);
  if (!opts.force && prev && now - prev.at < PLAYLIST_SEARCH_TTL) return { ...prev.data, cached: true, stale: false, offline: false, at: prev.at };
  const defs = [['netease', searchNeteasePlaylists], ['kuwo', searchKuwoPlaylists], ['kugou', searchKugouPlaylists], ['qq', searchQQPlaylists]];
  const settled = await Promise.allSettled(defs.map(([, fn]) => fn(q)));
  const lists = []; const providers = [];
  defs.forEach(([id], i) => { const meta = SOURCE_META[id]; const r = settled[i]; if (r.status === 'fulfilled' && r.value.length) { lists.push(r.value); providers.push({ id, name: meta.name, short: meta.short, ok: true, count: r.value.length, error: '' }); } else providers.push({ id, name: meta.name, short: meta.short, ok: false, count: 0, error: r.status === 'rejected' ? String(r.reason?.message || r.reason || '请求失败') : '没有结果' }); });
  const items = interleave(lists);
  if (!items.length && prev) return { ...prev.data, cached: true, stale: true, offline: true, at: prev.at };
  const data = { query: q, items, providers };
  writeJsonFile(fp, { at: now, query: q, data });
  if (ctx.memPlaylistSearch.size > 30) ctx.memPlaylistSearch.delete(ctx.memPlaylistSearch.keys().next().value);
  ctx.memPlaylistSearch.set(q, { at: now, data });
  return { ...data, cached: false, stale: false, offline: false, at: now };
}

/* ----------------------------- 歌单详情（全量分页） ----------------------------- */
async function fetchNeteasePlaylist(id) {
  const j = await fetchJson(`https://music.163.com/api/v6/playlist/detail?id=${id}&n=1000&s=8`, { headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' }, timeout: 15000 });
  const pl = j && j.playlist;
  if (!pl) throw new Error((j && j.message) || '网易云歌单不存在或未公开');
  let rawTracks = Array.isArray(pl.tracks) ? pl.tracks.slice() : [];
  const trackIds = Array.isArray(pl.trackIds) ? pl.trackIds.map((x) => String(x.id || x)) : [];
  if (trackIds.length > rawTracks.length) {
    const have = new Set(rawTracks.map((t) => String(t.id))); const missing = trackIds.filter((tid) => !have.has(tid));
    for (let i = 0; i < missing.length; i += 80) {
      const chunk = missing.slice(i, i + 80);
      try { const d = await fetchJson(`https://music.163.com/api/v3/song/detail?c=${encodeURIComponent(JSON.stringify(chunk.map((id) => ({ id: Number(id) || id })))) }`, { headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' }, timeout: 10000 }); rawTracks = rawTracks.concat(d.songs || []); } catch (_) {}
    }
  }
  const byId = new Map(rawTracks.map((t) => [String(t.id), t]));
  const ordered = trackIds.length ? trackIds.map((tid) => byId.get(tid)).filter(Boolean) : rawTracks;
  const tracks = ordered.map((s) => mapNeteaseSong(s)).filter(Boolean);
  if (!tracks.length) throw new Error('歌单为空或全部歌曲不可读取');
  const declaredCount = Number(pl.trackCount) || trackIds.length || tracks.length;
  return { title: cleanText(pl.name || ''), creator: pl.creator?.nickname || '', cover: toHttps(pl.coverImgUrl || ''), desc: cleanText(pl.description || '').slice(0, 600), trackCount: declaredCount, declaredCount, complete: tracks.length >= declaredCount, tracks };
}
async function fetchQQPlaylist(id) {
  const url = `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&disstid=${encodeURIComponent(id)}&format=json&g_tk=5381`;
  const j = await fetchJson(url, { headers: { Referer: 'https://y.qq.com/' }, timeout: 15000 });
  if (!j || j.code !== 0 || !j.cdlist || !j.cdlist.length) throw new Error((j && (j.message || j.msg)) || 'QQ 音乐歌单不存在或未公开');
  const cd = j.cdlist[0]; const songs = Array.isArray(cd.songlist) ? cd.songlist : [];
  const tracks = [];
  for (const s of songs) {
    const mid = String(s.songmid || s.mid || ''); if (!mid) continue; const title = cleanText(s.songname || s.name || ''); if (!title) continue;
    const albumMid = s.albummid || s.album?.mid || '';
    tracks.push({ uid: `qq-${mid}`, id: mid, source: 'qq', sourceName: 'QQ 音乐', title, artist: (s.singer || []).map((a) => a.name).filter(Boolean).join(' / ') || '未知歌手', album: cleanText(s.albumname || s.album?.name || ''), duration: safeSec(s.interval), cover: albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : '', qualityHint: s.pay && s.pay.payplay ? 'VIP · 自动匹配' : '完整音源 · 自动匹配', playable: true });
  }
  if (!tracks.length) throw new Error('歌单为空或全部歌曲不可读取');
  const declaredCount = Math.max(tracks.length, Number(cd.songnum || cd.song_count || cd.total) || 0);
  return { title: cleanText(cd.dissname || ''), creator: cleanText(cd.nickname || ''), cover: toHttps(cd.logo || ''), desc: cleanText(cd.desc || '').slice(0, 600), trackCount: declaredCount, declaredCount, complete: tracks.length >= declaredCount, tracks };
}
// 酷我网页端使用动态 Secret：读取 cookie 中的 Hm_Iuvt…，按站内脚本同款算法生成请求头
function kuwoSecret(t, e) {
  if (e == null || e.length <= 0) return null;
  let n = ''; for (let i = 0; i < e.length; i++) n += e.charCodeAt(i).toString();
  const o = Math.floor(n.length / 5);
  const r = parseInt(n.charAt(o) + n.charAt(2 * o) + n.charAt(3 * o) + n.charAt(4 * o) + n.charAt(5 * o), 10);
  const c = Math.ceil(e.length / 2), l = Math.pow(2, 31) - 1; if (!(r >= 2)) return null;
  let d = Math.round(1e9 * Math.random()) % 1e8;
  n += d; while (n.length > 10) n = (parseInt(n.substring(0, 10), 10) + parseInt(n.substring(10, n.length), 10)).toString();
  n = (r * n + c) % l; let h = '';
  for (let i = 0; i < t.length; i++) { const f = parseInt(t.charCodeAt(i) ^ Math.floor(n / l * 255), 10); h += f < 16 ? '0' + f.toString(16) : f.toString(16); n = (r * n + c) % l; }
  for (d = d.toString(16); d.length < 8;) d = '0' + d; return h + d;
}
async function getKuwoCookie(force = false) {
  if (!force && kwCookie.val && Date.now() - kwCookie.at < 10 * 60 * 1000) return kwCookie.val;
  const res = await fetch('https://www.kuwo.cn/', { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(10000) });
  const arr = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  let val = '';
  for (const c of arr) if (c.startsWith(KW_COOKIE + '=')) val = c.split(';')[0].slice(KW_COOKIE.length + 1);
  if (!val) throw new Error('酷我访问令牌获取失败');
  kwCookie = { val, at: Date.now() }; return val;
}
async function fetchKuwoPlaylist(id) {
  let cookie = await getKuwoCookie(); let meta = null; let total = 0; const all = []; const seen = new Set();
  for (let pn = 1; pn <= 25; pn++) {
    let j = null; let lastErr = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const sec = kuwoSecret(cookie, KW_COOKIE); const rid = Math.random().toString(36).slice(2, 12);
        const url = `https://www.kuwo.cn/api/www/playlist/playListInfo?pid=${id}&pn=${pn}&rn=100&httpsStatus=1&reqId=${rid}&plat=web_www`;
        j = await fetchJson(url, { headers: { Referer: `https://www.kuwo.cn/playlist_detail/${id}`, Cookie: `${KW_COOKIE}=${cookie}`, Secret: sec }, timeout: 12000 });
        if (j && j.code === 200 && j.data) break;
        lastErr = String((j && (j.message || j.msg)) || '酷我歌单接口异常');
      } catch (e) { lastErr = String(e.message || e); }
      j = null; if (attempt === 0) { try { cookie = await getKuwoCookie(true); } catch (_) {} }
    }
    if (!j || !j.data) throw new Error(lastErr || '酷我歌单读取失败');
    const d = j.data;
    if (!meta) { total = Number(d.total) || 0; meta = { title: cleanText(d.name || ''), creator: cleanText(d.uname || d.userName || ''), cover: toHttps(d.img700 || d.img500 || d.img || ''), desc: cleanText(d.info || d.desc || '').slice(0, 600) }; }
    const list = Array.isArray(d.musicList) ? d.musicList : [];
    for (const s of list) {
      const rid = String(s.rid || String(s.musicrid || '').replace(/^MUSIC_/, '')); if (!rid || seen.has(rid)) continue; const title = cleanText(s.name || ''); if (!title) continue; seen.add(rid);
      all.push({ uid: `kw-${rid}`, id: rid, source: 'kuwo', sourceName: '酷我音乐', title, artist: cleanText(s.artist || '未知歌手'), album: cleanText(s.album || ''), duration: safeSec(s.duration), cover: toHttps(s.pic || s.albumpic || s.pic120 || ''), qualityHint: s.hasLossless ? '标称 FLAC' : '逐档探测', playable: true });
    }
    if (!list.length || list.length < 100 || (total && all.length >= total)) break;
  }
  if (!all.length) throw new Error('歌单为空或全部歌曲不可读取');
  return { ...meta, trackCount: total || all.length, declaredCount: total || all.length, complete: !total || all.length >= total, tracks: all };
}
async function fetchKugouPlaylist(id) {
  const infoJ = await fetchJson(`http://mobilecdn.kugou.com/api/v3/special/info?specialid=${id}&version=9108`, { headers: { Referer: 'https://m.kugou.com/' }, timeout: 12000 });
  const info = infoJ && infoJ.data; if (!info) throw new Error('酷狗歌单不存在或未公开');
  const cover = toHttps(String(info.imgurl || '').replace('{size}', '400')); const total = Number(info.songcount) || 0;
  const tracks = []; const seen = new Set(); let fetchedTotal = total;
  for (let page = 1; page <= 20; page++) {
    const j = await fetchJson(`http://mobilecdn.kugou.com/api/v3/special/song?specialid=${id}&page=${page}&pagesize=100&version=9108`, { headers: { Referer: 'https://m.kugou.com/' }, timeout: 12000 });
    const d = j && j.data; const list = (d && Array.isArray(d.info)) ? d.info : [];
    if (d && Number(d.total)) fetchedTotal = Number(d.total) || fetchedTotal;
    for (const s of list) {
      const hash = String(s.hash || ''); if (!hash || seen.has(hash)) continue; seen.add(hash);
      const fn = String(s.filename || s.songname || ''); const parts = fn.split(' - '); let artist = parts.length >= 2 ? parts.shift() : ''; let title = parts.join(' - ') || fn;
      title = cleanText(s.songname || s.song_name || title); artist = cleanText(s.singername || artist || '未知歌手'); if (!title) continue;
      tracks.push({ uid: `kg-${hash}`, id: hash, source: 'kugou', sourceName: '酷狗音乐', title, artist, album: cleanText(s.album_name || s.albumname || ''), duration: safeSec(s.duration), cover: toHttps(s.cover || s.albumpic || s.pic || '') || cover, qualityHint: s.sqhash ? '标称 无损' : (s['320hash'] ? '标称 320k' : '逐档探测'), playable: true, hash, hash320: String(s['320hash'] || ''), sqhash: String(s.sqhash || ''), albumId: String(s.album_id || '') });
    }
    if (!list.length || list.length < 100 || (fetchedTotal && tracks.length >= fetchedTotal)) break;
  }
  if (!tracks.length) throw new Error('歌单为空或全部歌曲不可读取');
  const declaredCount = fetchedTotal || tracks.length;
  return { title: cleanText(info.specialname || ''), creator: cleanText(info.nickname || ''), cover, desc: cleanText(info.intro || info.description || ((info.tags || []).map((t) => t.tagname).join(' · '))).slice(0, 600), trackCount: declaredCount, declaredCount, complete: tracks.length >= declaredCount, tracks };
}
function sourcePageUrl(source, id) {
  if (source === 'netease') return `https://music.163.com/#/playlist?id=${id}`;
  if (source === 'qq') return `https://y.qq.com/n/ryqq/playlist/${id}`;
  if (source === 'kuwo') return `https://www.kuwo.cn/playlist_detail/${id}`;
  if (source === 'kugou') return `https://www.kugou.com/yy/special/single/${id}.html`;
  return '';
}
async function fetchPlaylist(source, id) {
  const src = String(source || '').toLowerCase(); const pid = String(id || '').trim();
  if (!SOURCE_META[src]) throw new Error('仅支持网易云 / QQ 音乐 / 酷我 / 酷狗歌单');
  if (!/^\d{4,20}$/.test(pid)) throw new Error('歌单 ID 格式无效');
  let data;
  if (src === 'netease') data = await fetchNeteasePlaylist(pid);
  else if (src === 'qq') data = await fetchQQPlaylist(pid);
  else if (src === 'kuwo') data = await fetchKuwoPlaylist(pid);
  else data = await fetchKugouPlaylist(pid);
  return { key: `op:${src}:${pid}`, source: src, id: pid, sourceName: SOURCE_META[src].name, platformName: SOURCE_META[src].name, accent: SOURCE_META[src].accent, initials: SOURCE_META[src].initials, sourceUrl: sourcePageUrl(src, pid), ...data, cachedAt: Date.now() };
}

/* ----------------------------- 歌单链接解析 ----------------------------- */
function parsePlaylistInput(input) {
  const raw = String(input || '').trim(); if (!raw) return null;
  let m = raw.match(/^op:(netease|qq|kuwo|kugou):(\d{4,20})$/i);
  if (m) return { source: m[1].toLowerCase(), id: m[2] };
  m = raw.match(/^(netease|qq|kuwo|kugou)\s*[:：]\s*(\d{4,20})$/i);
  if (m) return { source: m[1].toLowerCase(), id: m[2] };
  m = raw.match(/https?:\/\/[^\s<>"']+/i); const url = m ? m[0].replace(/[),，。；;]+$/g, '') : '';
  if (url) {
    const u = url.toLowerCase();
    if (/music\.163\.com|163\.com\/playlist|163cn\.tv/.test(u)) { let q = ''; try { const x = new URL(url); q = x.searchParams.get('id') || x.searchParams.get('playlistId') || ''; if (!q && x.hash && x.hash.includes('?')) { const hp = new URLSearchParams(x.hash.split('?').slice(1).join('?')); q = hp.get('id') || hp.get('playlistId') || ''; } } catch (_) {} const id = q && /^\d{4,20}$/.test(q) ? q : ((u.includes('playlist') || u.includes('taoge')) ? ((url.match(/playlist\/(\d{4,20})/) || url.match(/[?&#](?:id|playlistId)=(\d{4,20})/) || [])[1]) : ''); if (id) return { source: 'netease', id }; }
    if (/y\.qq\.com|i\.y\.qq\.com|qq\.com/.test(u) && /playlist|taoge|disstid|dissid|songlist/i.test(u)) { let q = ''; try { const x = new URL(url); q = x.searchParams.get('id') || x.searchParams.get('disstid') || x.searchParams.get('dissid') || x.searchParams.get('playlistId') || ''; } catch (_) {} const id = q && /^\d{4,20}$/.test(q) ? q : (url.match(/playlist\/(\d{4,20})/) || url.match(/taoge\/detail\/(\d{4,20})/) || [])[1]; if (id) return { source: 'qq', id }; }
    if (/kuwo\.cn/.test(u)) { let q = ''; try { const x = new URL(url); q = x.searchParams.get('pid') || x.searchParams.get('playlistId') || x.searchParams.get('id') || ''; } catch (_) {} const id = q && /^\d{4,20}$/.test(q) ? q : (url.match(/playlist_detail\/(\d{4,20})/) || [])[1]; if (id) return { source: 'kuwo', id }; }
    if (/kugou\.com/.test(u)) { let q = ''; try { const x = new URL(url); q = x.searchParams.get('specialid') || x.searchParams.get('plid') || x.searchParams.get('playlistId') || x.searchParams.get('id') || ''; } catch (_) {} const id = q && /^\d{4,20}$/.test(q) ? q : (url.match(/special\/single\/(\d{4,20})/) || url.match(/\/(\d{4,20})\.html/) || [])[1]; if (id) return { source: 'kugou', id }; }
  }
  return null;
}
async function resolveShortInput(raw) {
  const m = String(raw || '').match(/https?:\/\/[^\s<>"']+/i); if (!m) return null;
  try { const r = await fetchText(m[0], { timeout: 10000 }); const parsed = parsePlaylistInput(r.url); if (parsed) return parsed; if (r.text) { const hit = parsePlaylistInput(r.text.slice(0, 20000)); if (hit) return hit; } } catch (_) {}
  return null;
}

/* ----------------------------- 已导入歌单持久化 ----------------------------- */
function libraryRead() {
  if (!ctx.libraryFile) return [];
  const j = readJsonFile(ctx.libraryFile); return j && Array.isArray(j.items) ? j.items : [];
}
function libraryWrite(items) {
  if (!ctx.libraryFile) return;
  try { fs.mkdirSync(path.dirname(ctx.libraryFile), { recursive: true }); fs.writeFileSync(ctx.libraryFile, JSON.stringify({ version: 1, updatedAt: Date.now(), items }, null, 2), 'utf8'); } catch (_) {}
}
function listImportedPlaylists() { return libraryRead(); }
async function importPlaylist(payload = {}) {
  let parsed = null;
  if (payload.input) {
    parsed = parsePlaylistInput(payload.input);
    if (!parsed && /https?:\/\//i.test(String(payload.input))) parsed = await resolveShortInput(payload.input);
    if (!parsed) return { ok: false, reason: '无法识别歌单链接。请粘贴网易云 / QQ 音乐 / 酷我 / 酷狗的歌单分享链接，或使用“平台:歌单ID”，例如 kuwo:2867496601' };
  } else parsed = { source: String(payload.source || '').toLowerCase(), id: String(payload.id || '') };
  if (!SOURCE_META[parsed.source]) return { ok: false, reason: '仅支持网易云、QQ 音乐、酷我、酷狗歌单' };
  let pl;
  try { pl = await fetchPlaylist(parsed.source, parsed.id); } catch (e) { return { ok: false, reason: `导入失败：${e.message || e}` }; }
  const items = libraryRead(); const now = Date.now(); const idx = items.findIndex((x) => x.key === pl.key);
  if (idx >= 0) { pl.importedAt = items[idx].importedAt || now; pl.updatedAt = now; items[idx] = pl; } else { pl.importedAt = now; pl.updatedAt = now; items.push(pl); }
  libraryWrite(items);
  return { ok: true, playlist: pl, updated: idx >= 0, total: items.length };
}
async function refreshImportedPlaylist(key) {
  const m = String(key || '').match(/^op:(netease|qq|kuwo|kugou):(\d{4,20})$/); if (!m) return { ok: false, reason: '歌单标识无效' };
  let pl; try { pl = await fetchPlaylist(m[1], m[2]); } catch (e) { return { ok: false, reason: `刷新失败：${e.message || e}` }; }
  const items = libraryRead(); const idx = items.findIndex((x) => x.key === key);
  if (idx < 0) return { ok: false, reason: '该歌单已不在我的歌单中' };
  const now = Date.now(); pl.importedAt = items[idx].importedAt || now; pl.updatedAt = now; items[idx] = pl; libraryWrite(items);
  return { ok: true, playlist: pl, total: items.length };
}
function removeImportedPlaylist(key) {
  const items = libraryRead(); const idx = items.findIndex((x) => x.key === key); if (idx < 0) return { ok: false, reason: '歌单不存在' };
  items.splice(idx, 1); libraryWrite(items); return { ok: true, total: items.length };
}

/* ----------------------------- 高清封面与歌手写真（最高可用分辨率） ----------------------------- */
const MEDIA_TTL = 7 * 24 * 60 * 60 * 1000;
function upgradeCoverUrl(input) {
  let s = String(input || '').trim(); if (!s) return '';
  if (/^(data:|file:|blob:|\.\.\/|\.\/)/i.test(s)) return s;
  s = s.replace(/^http:\/\//i, 'https://');
  // 酷我旧图床证书不匹配的域名回退到 http
  if (/^https:\/\/img\d*\.kwcdn\.kuwo\.cn\//i.test(s)) s = s.replace(/^https:/i, 'http:');
  if (/126\.net|music\.163\.com/i.test(s)) {
    if (/[?&]param=\d+y\d+/i.test(s)) s = s.replace(/([?&]param=)\d+y\d+/i, '$11080y1080');
    else s += (s.includes('?') ? '&' : '?') + 'param=1080y1080';
  } else if (/gtimg\.cn|y\.qq\.com|qpic\.y\.qq\.com/i.test(s)) {
    s = s.replace(/T002R\d+x\d+M/gi, 'T002R1200x1200M').replace(/T001R\d+x\d+M/gi, 'T001R800x800M');
    if (/qpic\.y\.qq\.com\/music_cover\//i.test(s)) s = s.replace(/\/(\d{2,4})(\?|$)/, '/1000$2');
  } else if (/kwcdn\.kuwo\.cn|img\d*\.kuwo\.cn/i.test(s)) {
    s = s.split('?')[0];
    if (/\/star\/albumcover\//i.test(s)) s = s.replace(/(\/star\/albumcover\/)\d+(\/)/i, '$11000$2');
    else if (/\/star\/userpl/i.test(s)) s = s.replace(/\/(\d{2,3})(?=\.(?:jpg|jpeg|png|webp))/i, '/700');
  } else if (/kugou\.com/i.test(s)) {
    s = s.replace(/(\/collection\/)(?:\d+|\{size\})(\/)/i, '$11200$2').replace(/(\/stdmusic\/)(?:\d+|\{size\})(\/)/i, '$11200$2');
  }
  return s;
}
function cleanArtistName(name) {
  const raw = cleanText(name || '');
  const first = raw.split(/\s*(?:\/|、|,|&|feat\.?|ft\.?)\s*/i).map((x) => x.trim()).filter(Boolean)[0] || raw;
  return first.slice(0, 40);
}
async function fetchArtistImages(name, opts = {}) {
  const artist = cleanArtistName(name); if (!artist) return [];
  const now = Date.now(); const fp = cacheFile('artists', artist.toLowerCase());
  const mem = ctx.memArtist.get(artist);
  if (!opts.force) {
    if (mem && now - mem.at < MEDIA_TTL) return mem.images.slice();
    const disk = readJsonFile(fp);
    if (disk && Array.isArray(disk.images) && disk.at && now - disk.at < MEDIA_TTL) { ctx.memArtist.set(artist, { at: disk.at, images: disk.images }); return disk.images.slice(); }
  }
  const target = normName(artist); const images = []; const add = (u) => { const x = upgradeCoverUrl(u); if (x && !images.includes(x)) images.push(x); };
  await Promise.all([
    (async () => {
      try {
        const j = await fetchJson('https://music.163.com/api/cloudsearch/pc', { method: 'POST', headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7', 'Content-Type': 'application/x-www-form-urlencoded' }, body: `s=${encodeURIComponent(artist)}&type=100&limit=8&offset=0`, timeout: 9000 });
        const list = j && j.result && Array.isArray(j.result.artists) ? j.result.artists : [];
        const hit = list.find((a) => normName(a.name) === target) || list.find((a) => { const n = normName(a.name); return n && n.length >= 2 && (target.includes(n) || n.includes(target)); });
        if (hit) { add(hit.picUrl); add(hit.img1v1Url); }
      } catch (_) {}
    })(),
    (async () => {
      try {
        const r = await qqMobileSearch(artist, 1, 1, 8);
        const list = Array.isArray(r.body.singer) ? r.body.singer : [];
        const hit = list.find((s) => normName(cleanText(s.singerName)) === target) || list.find((s) => { const n = normName(cleanText(s.singerName)); return n && n.length >= 2 && (target.includes(n) || n.includes(target)); });
        if (hit && hit.singerPic) add(hit.singerPic);
      } catch (_) {}
    })(),
  ]);
  const result = images.slice(0, 5);
  ctx.memArtist.set(artist, { at: now, images: result });
  if (ctx.memArtist.size > 80) ctx.memArtist.delete(ctx.memArtist.keys().next().value);
  writeJsonFile(fp, { at: now, artist, images: result });
  return result.slice();
}
async function fetchTrackMedia(track, opts = {}) {
  if (!track || typeof track !== 'object') return { ok: false, cover: '', artistImages: [], slides: [] };
  const source = String(track.originSource || track.source || '').toLowerCase();
  const id = String(track.originId || track.id || '').trim();
  const key = sha1([track.uid || '', source, id, track.title || '', track.artist || '', track.cover || ''].join('|').slice(0, 600));
  const now = Date.now(); const fp = cacheFile('media', key);
  if (!opts.force) {
    const mem = ctx.memMedia.get(key);
    if (mem && now - mem.at < MEDIA_TTL) return { ...mem.data, cached: true };
    const disk = readJsonFile(fp);
    if (disk && disk.data && disk.at && now - disk.at < MEDIA_TTL) { ctx.memMedia.set(key, { at: disk.at, data: disk.data }); return { ...disk.data, cached: true }; }
  }
  const originalCover = String(track.cover || '');
  let hiCover = upgradeCoverUrl(originalCover);
  if (SOURCE_META[source] && id) {
    if (source === 'netease' && /^\d+$/.test(id)) {
      try {
        const j = await fetchJson(`https://music.163.com/api/v3/song/detail?c=${encodeURIComponent(JSON.stringify([{ id: Number(id) || id }]))}`, { headers: { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' }, timeout: 8000 });
        const pic = j && j.songs && j.songs[0] && j.songs[0].al && j.songs[0].al.picUrl;
        if (pic) hiCover = upgradeCoverUrl(pic);
      } catch (_) {}
    } else if (source === 'qq' && /^[0-9A-Za-z]{8,}$/.test(id)) {
      try {
        const j = await fetchJson(`https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${encodeURIComponent(id)}&format=json&platform=yqq`, { headers: { Referer: 'https://y.qq.com/' }, timeout: 8000 });
        const albumMid = j && j.data && j.data[0] && j.data[0].album && j.data[0].album.mid;
        if (albumMid) hiCover = `https://y.gtimg.cn/music/photo_new/T002R1200x1200M000${albumMid}.jpg`;
      } catch (_) {}
    } else if (source === 'kugou' && /^[0-9A-Fa-f]{16,}$/.test(id)) {
      try {
        const j = await fetchJson(`http://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(id)}`, { headers: { Referer: 'https://m.kugou.com/', Cookie: 'kg_mid=1' }, timeout: 8000 });
        const img = j && j.album_img;
        if (img) hiCover = upgradeCoverUrl(String(img).replace('{size}', '1200'));
      } catch (_) {}
    }
  }
  // 下载记录里可能是 base64 缩略图，或旧平台图片缺封面：用四平台小批量搜索兜底查专辑封面
  if ((!hiCover || /^data:/i.test(hiCover)) && SOURCE_META[source] && track.title) {
    try {
      const music = require('./music-service.cjs');
      const res = await music.searchAll(`${baseTitle(track.title)} ${track.artist || ''}`.trim(), 4);
      const items = (res.providers || []).flatMap((p) => p.items || []);
      const hit = items.find((x) => x.source === source && String(x.id) === id) || items.find((x) => x.source === source && normName(baseTitle(x.title)) === normName(baseTitle(track.title)));
      if (hit && hit.cover) hiCover = upgradeCoverUrl(hit.cover);
    } catch (_) {}
  }
  if (!hiCover) hiCover = originalCover;
  let artistImages = [];
  try { artistImages = await fetchArtistImages(track.artist || '', { force: !!opts.force }); } catch (_) {}
  const slides = []; if (hiCover) slides.push(hiCover);
  for (const u of artistImages) if (u && !slides.includes(u)) slides.push(u);
  const data = { ok: true, cover: hiCover, artistImages, slides, artist: cleanArtistName(track.artist || ''), album: track.album || '', source, at: now };
  ctx.memMedia.set(key, { at: now, data });
  if (ctx.memMedia.size > 120) ctx.memMedia.delete(ctx.memMedia.keys().next().value);
  writeJsonFile(fp, { at: now, data });
  return { ...data, cached: false };
}

module.exports = {
  init, setCacheDir, cacheUsage, clearCache, searchDeep, searchPlaylists, fetchPlaylist, parsePlaylistInput,
  listImportedPlaylists, importPlaylist, refreshImportedPlaylist, removeImportedPlaylist, kuwoSecret,
  upgradeCoverUrl, fetchArtistImages, fetchTrackMedia,
  _ctx: ctx,
};
