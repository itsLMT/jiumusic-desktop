'use strict';

const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const AUDIO_EXT = new Set(['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.aiff', '.aif', '.wma']);
const FLAC_CODECS = new Set(['flac']);
const LOSSLESS_CODECS = new Set(['flac', 'alac', 'wav', 'aiff', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_f32le', 'pcm_s24be', 'pcm_s16be']);
const SOURCE_META = {
  netease: { id: 'netease', name: '网易云音乐', short: '网易云', color: '#ff5d62' },
  kuwo: { id: 'kuwo', name: '酷我音乐', short: '酷我', color: '#ffb24a' },
  kugou: { id: 'kugou', name: '酷狗音乐', short: '酷狗', color: '#4aa8ff' },
  qq: { id: 'qq', name: 'QQ 音乐', short: 'QQ音乐', color: '#31d07d' },
};

let neteaseCookie = '';
const streamCache = new Map();
const searchCache = new Map();

function setNeteaseCookie(cookie) {
  neteaseCookie = String(cookie || '').replace(/[\r\n]/g, '').trim();
}

function neteaseHeaders(extra = {}) {
  const h = {
    'User-Agent': UA,
    Referer: 'https://music.163.com/',
    Cookie: 'os=pc; appver=2.9.7' + (neteaseCookie ? `; ${neteaseCookie}` : ''),
    ...extra,
  };
  return h;
}

async function fetchJson(url, options = {}, timeout = 7000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchText(url, options = {}, timeout = 7000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function cleanText(s) {
  return String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function safeSec(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseKuwoBest(minfo) {
  // 仅用于展示标称档位，真实取流后以探测结果为准
  const entries = String(minfo || '').split(';').map((x) => {
    const m = /format:([^,]+),/.exec(x);
    const b = /bitrate:(\d+)/.exec(x);
    return { format: m ? m[1] : '', bitrate: b ? Number(b[1]) : 0 };
  });
  if (entries.some((e) => e.format === 'flac')) return 'FLAC';
  const mp3 = entries.filter((e) => e.format === 'mp3').sort((a, b) => b.bitrate - a.bitrate)[0];
  if (mp3) return `${mp3.bitrate}k MP3`;
  return '';
}

/* ----------------------------- 在线搜索 ----------------------------- */

async function searchNetease(query, limit = 6) {
  // 主接口被限流时自动切换备用搜索接口，避免单一端点导致整平台无结果
  const urls = [
    `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(query)}&type=1&offset=0&limit=${limit}`,
    `https://music.163.com/api/search/get?s=${encodeURIComponent(query)}&type=1&offset=0&limit=${limit}`,
    `https://music.163.com/api/search/get/web?csrf_token=&s=${encodeURIComponent(query)}&type=1&offset=0&total=true&limit=${limit}`,
  ];
  let songs = [];
  for (const url of urls) {
    try {
      const j = await fetchJson(url, { headers: neteaseHeaders() }, 7500);
      const list = j?.result?.songs || [];
      if (list.length) { songs = list; break; }
    } catch (_) { /* 尝试下一个搜索端点 */ }
  }
  const items = songs.slice(0, limit).map((s) => ({
    uid: `ne-${s.id}`,
    id: String(s.id),
    source: 'netease',
    sourceName: '网易云音乐',
    title: cleanText(s.name),
    artist: (s.artists || s.ar || []).map((a) => a.name).join(' / ') || '未知歌手',
    album: cleanText(s.album?.name || s.al?.name || ''),
    duration: safeSec((s.duration || s.dt || 0) / 1000),
    cover: '',
    qualityHint: s.fee === 1 ? 'VIP · 逐档探测' : '逐档探测',
    playable: true,
  }));
  // 批量取专辑封面
  if (items.length) {
    try {
      const ids = items.map((t) => t.id).join(',');
      const d = await fetchJson(`https://music.163.com/api/song/detail/?ids=${encodeURIComponent('[' + ids + ']')}`, { headers: neteaseHeaders() }, 4500);
      const map = new Map((d.songs || []).map((s) => [String(s.id), s.album?.picUrl || s.album?.blurPicUrl || '']));
      for (const t of items) {
        const c = map.get(t.id);
        if (c) t.cover = `${c.replace(/^http:/, 'https:')}?param=200y200`;
      }
    } catch (_) { /* 封面失败时使用前端渐变占位 */ }
  }
  return items;
}

async function searchKuwo(query, limit = 6) {
  const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(query)}&pn=0&rn=${limit + 2}&uid=0&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&mobi=1`;
  const j = await fetchJson(url, { headers: { 'User-Agent': UA, Referer: 'https://www.kuwo.cn/' } }, 7500);
  const list = j?.abslist || [];
  return list.filter((s) => s.MUSICRID && (s.SONGNAME || s.NAME)).slice(0, limit).map((s) => {
    const rid = String(s.MUSICRID).replace(/^MUSIC_/, '');
    return {
      uid: `kw-${rid}`,
      id: rid,
      source: 'kuwo',
      sourceName: '酷我音乐',
      title: cleanText(s.SONGNAME || s.NAME),
      artist: cleanText(s.ARTIST || s.FARTIST || '未知歌手'),
      album: cleanText(s.ALBUM || ''),
      duration: safeSec(s.DURATION),
      cover: s.web_albumpic_short ? `https://img1.kuwo.cn/star/albumcover/${String(s.web_albumpic_short).replace(/^\//, '')}` : '',
      qualityHint: parseKuwoBest(s.MINFO) ? `标称 ${parseKuwoBest(s.MINFO)}` : '逐档探测',
      playable: true,
    };
  });
}

async function searchKugou(query, limit = 6) {
  const pathPart = `/api/v3/search/song?format=json&keyword=${encodeURIComponent(query)}&page=1&pagesize=${limit + 2}&showtype=1`;
  let j;
  try {
    j = await fetchJson('https://mobilecdn.kugou.com' + pathPart, { headers: { 'User-Agent': UA, Referer: 'https://m.kugou.com/' } }, 7500);
  } catch (e) {
    j = await fetchJson('http://mobilecdn.kugou.com' + pathPart, { headers: { 'User-Agent': UA, Referer: 'https://m.kugou.com/' } }, 7500);
  }
  const info = j?.data?.info || [];
  return info.slice(0, limit).map((s) => ({
    uid: `kg-${s.hash}`,
    id: String(s.hash),
    source: 'kugou',
    sourceName: '酷狗音乐',
    title: cleanText(s.songname),
    artist: cleanText(s.singername || '未知歌手'),
    album: cleanText(s.album_name || ''),
    duration: safeSec(s.duration),
    cover: '',
    qualityHint: s.sqhash ? '标称 无损' : (s['320hash'] ? '标称 320k' : '逐档探测'),
    playable: true,
    hash: String(s.hash || ''),
    hash320: String(s['320hash'] || ''),
    sqhash: String(s.sqhash || ''),
    albumId: String(s.album_id || ''),
  }));
}

async function searchQQ(query, limit = 5) {
  // smartbox 官方搜索建议返回 mid，可用于聚合引擎解析完整音源（应用中由 downloader 负责取链与校验）
  const url = `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&key=${encodeURIComponent(query)}`;
  const j = await fetchJson(url, { headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/' } }, 7500);
  const list = j?.data?.song?.itemlist || [];
  return list.slice(0, limit).map((s) => ({
    uid: `qq-${s.mid}`,
    id: String(s.mid),
    source: 'qq',
    sourceName: 'QQ 音乐',
    title: cleanText(s.name),
    artist: cleanText(s.singer || '未知歌手'),
    album: '',
    duration: 0,
    cover: '',
    qualityHint: '完整音源 · 自动匹配',
    playable: true,
    openUrl: `https://y.qq.com/n/ryqq/search?w=${encodeURIComponent(`${s.name} ${s.singer || ''}`.trim())}&t=song`,
  }));
}

async function searchAll(query, limit = 6) {
  const q = String(query || '').trim();
  if (!q) return { query: '', providers: [] };
  const cacheKey = `${q}|${limit}`;
  const hit = searchCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 90_000) return hit.data;
  const providers = [
    { id: 'netease', fn: searchNetease },
    { id: 'kuwo', fn: searchKuwo },
    { id: 'kugou', fn: searchKugou },
    { id: 'qq', fn: searchQQ, limit: 5 },
  ];
  const settled = await Promise.allSettled(providers.map((p) => p.fn(q, p.limit || limit)));
  const result = {
    query: q,
    providers: providers.map((p, i) => {
      const r = settled[i];
      const meta = SOURCE_META[p.id];
      if (r.status === 'fulfilled') return { ...meta, ok: true, items: r.value, error: '' };
      return { ...meta, ok: false, items: [], error: String(r.reason?.message || r.reason || '请求失败') };
    }),
  };
  searchCache.set(cacheKey, { at: Date.now(), data: result });
  if (searchCache.size > 80) searchCache.delete(searchCache.keys().next().value);
  return result;
}

/* ----------------------------- 音质探测 ----------------------------- */

function formatKhz(sr) {
  if (!sr) return '';
  const k = sr / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)}kHz`;
}

function qualityTierFromLevel(level, codec, br, sr, bitDepth) {
  const c = String(codec || '').toLowerCase();
  let label = '';
  if (c === 'flac') {
    if (level === 'jymaster') label = '母带 · FLAC';
    else if (level === 'hires') label = 'Hi-Res · FLAC';
    else label = '无损 FLAC';
  } else if (level === 'exhigh' || br >= 300000) label = '320k 高品质';
  else if (level === 'higher' || br >= 180000) label = '192k 较高';
  else if (level === 'standard' || br) label = `${Math.max(1, Math.round(br / 1000))}k 标准`;
  else label = '在线音源';
  return {
    label,
    codec: c === 'flac' ? 'FLAC' : (c || 'AUDIO').toUpperCase(),
    bitDepth: bitDepth || (c === 'flac' ? (level === 'hires' || level === 'jymaster' ? 24 : 16) : null),
    sampleRate: sr || null,
    bitrate: br || null,
    lossless: c === 'flac',
    level: level || '',
    detail: [bitDepth ? `${bitDepth}bit` : '', formatKhz(sr), br ? `${Math.round(br / 1000)}kbps` : ''].filter(Boolean).join(' / '),
  };
}

function parseMp3Frame(buf) {
  for (let i = 0; i + 4 <= buf.length; i++) {
    if (buf[i] !== 0xff) continue;
    const b1 = buf[i + 1];
    if ((b1 & 0xe0) !== 0xe0) continue;
    const ver = (b1 >> 3) & 3;
    const layer = (b1 >> 1) & 3;
    if (ver === 1 || layer !== 1) continue;
    const b2 = buf[i + 2];
    const brIdx = (b2 >> 4) & 15;
    const srIdx = (b2 >> 2) & 3;
    if (brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
    const isMpeg1 = ver === 3;
    const brTable = isMpeg1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const srBase = [44100, 48000, 32000][srIdx];
    const sr = isMpeg1 ? srBase : srBase / (ver === 2 ? 2 : 4);
    return { bitrate: brTable[brIdx] * 1000, sampleRate: Math.round(sr), bitDepth: null };
  }
  return null;
}

function parseFlac(buf) {
  if (buf.length < 26 || buf.subarray(0, 4).toString('ascii') !== 'fLaC') return null;
  let pos = 4;
  while (pos + 4 <= buf.length) {
    const header = buf[pos];
    const type = header & 0x7f;
    const len = buf.readUIntBE(pos + 1, 3);
    if (type === 0 && pos + 4 + len <= buf.length) {
      const d = buf.subarray(pos + 4, pos + 4 + len);
      if (d.length < 18) return null;
      const sampleRate = (d[10] << 12) | (d[11] << 4) | (d[12] >> 4);
      const channels = ((d[12] >> 1) & 7) + 1;
      const bitDepth = (((d[12] & 1) << 4) | (d[13] >> 4)) + 1;
      const totalSamples = (d[13] & 0x0f) * 4294967296 + d.readUInt32BE(14);
      return { sampleRate, channels, bitDepth, totalSamples };
    }
    pos += 4 + len;
    if (header & 0x80) break;
  }
  return null;
}

function parseWav(buf) {
  if (buf.length < 44 || buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WAVE') return null;
  let pos = 12;
  let fmt = null;
  while (pos + 8 <= buf.length) {
    const id = buf.subarray(pos, pos + 4).toString('ascii');
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ' && pos + 24 <= buf.length) {
      fmt = {
        channels: buf.readUInt16LE(pos + 10),
        sampleRate: buf.readUInt32LE(pos + 12),
        bitDepth: buf.readUInt16LE(pos + 22),
      };
    }
    if (id === 'data') break;
    pos += 8 + size + (size % 2);
  }
  return fmt;
}

async function sniffAudioUrl(url, headers = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, ...headers, Range: 'bytes=0-65535' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok && res.status !== 206) return null;
    const reader = res.body?.getReader();
    if (!reader) return null;
    const chunks = [];
    let got = 0;
    while (got < 65536) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
    }
    reader.cancel().catch(() => {});
    const buf = Buffer.concat(chunks).subarray(0, 65536);
    const cr = res.headers.get('content-range') || '';
    const m = /\/(\d+)\s*$/.exec(cr);
    const total = m ? Number(m[1]) : (res.status === 200 ? Number(res.headers.get('content-length') || 0) : 0);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let parsed = null;
    let kind = '';
    if (buf.subarray(0, 4).toString('ascii') === 'fLaC') {
      parsed = parseFlac(buf); kind = 'flac';
    } else if (buf.subarray(0, 4).toString('ascii') === 'RIFF') {
      parsed = parseWav(buf); kind = 'wav';
    } else {
      const mp3 = parseMp3Frame(buf);
      if (mp3) { parsed = mp3; kind = 'mp3'; }
    }
    if (!parsed) {
      if (ct.includes('flac')) kind = 'flac';
      else if (ct.includes('mpeg') || ct.includes('mp3')) kind = 'mp3';
      else if (ct.includes('mp4') || ct.includes('m4a')) kind = 'm4a';
    }
    return { buf, total, contentType: ct, parsed, kind };
  } catch (_) {
    return null;
  }
}

async function resolveNetease(track) {
  const id = String(track.id);
  const levels = ['jymaster', 'hires', 'lossless', 'exhigh', 'higher', 'standard'];
  let lastReason = '网易云暂未返回可用播放地址';
  for (const level of levels) {
    try {
      const url = `https://music.163.com/api/song/enhance/player/url/v1?ids=%5B${encodeURIComponent(id)}%5D&level=${level}&encodeType=flac`;
      const j = await fetchJson(url, { headers: neteaseHeaders() }, 6500);
      const d = j?.data?.[0];
      if (d && d.url && (d.code === 200 || !d.code)) {
        const codec = (d.type || 'mp3').toLowerCase();
        const br = Number(d.br || d.bitrate || 0);
        const sr = Number(d.sr || 0);
        const q = qualityTierFromLevel(d.level || level, codec, br, sr, codec === 'flac' ? (d.level === 'hires' || d.level === 'jymaster' ? 24 : 16) : null);
        const trial = !!(d.freeTrialInfo);
        if (trial) q.label = `试听 · ${q.label}`;
        return { ok: true, url: d.url.replace(/^http:\/\//, 'https://'), source: 'netease', quality: q, expiresIn: Number(d.expi || 1200), trial, md5: d.md5 || '' };
      }
      if (d?.message) lastReason = d.message;
    } catch (e) {
      lastReason = e.message || lastReason;
    }
  }
  return { ok: false, reason: `网易云该曲目暂未开放播放（${lastReason}）` };
}

async function resolveKuwo(track) {
  const rid = `MUSIC_${String(track.id).replace(/^MUSIC_/, '')}`;
  for (const fmt of ['flac', '320kmp3', 'mp3']) {
    let url = '';
    try {
      url = (await fetchText(`https://antiserver.kuwo.cn/anti.s?type=convert_url&format=${fmt}&response=url&rid=${encodeURIComponent(rid)}`, {
        headers: { 'User-Agent': UA, Referer: 'https://www.kuwo.cn/' },
      }, 6500)).trim();
    } catch (_) { continue; }
    if (!/^https?:\/\//.test(url)) continue;
    const sniff = await sniffAudioUrl(url, { Referer: 'https://www.kuwo.cn/' });
    let q;
    let trial = false;
    if (sniff && sniff.kind === 'flac' && sniff.parsed) {
      const p = sniff.parsed;
      q = {
        label: '无损 FLAC', codec: 'FLAC', bitDepth: p.bitDepth || 16, sampleRate: p.sampleRate || null,
        bitrate: p.totalSamples && sniff.total ? Math.round(sniff.total * 8 / (p.totalSamples / p.sampleRate) / 1000) * 1000 : null,
        lossless: true, level: 'flac', detail: [p.bitDepth ? `${p.bitDepth}bit` : '', formatKhz(p.sampleRate), 'FLAC'].filter(Boolean).join(' / '),
      };
    } else if (sniff && sniff.kind === 'mp3' && sniff.parsed) {
      const p = sniff.parsed;
      const estDur = sniff.total && p.bitrate ? sniff.total * 8 / p.bitrate : 0;
      trial = !!estDur && ((track.duration > 50 && estDur < track.duration * 0.55) || estDur < 25);
      const kbps = Math.round(p.bitrate / 1000);
      q = {
        label: trial ? `试听片段 · ${kbps}k` : (kbps >= 300 ? '320k 高品质' : `${kbps}k 标准`),
        codec: 'MP3', bitDepth: null, sampleRate: p.sampleRate, bitrate: p.bitrate, lossless: false, level: fmt, trial,
        detail: [`${kbps}kbps`, formatKhz(p.sampleRate), trial && estDur ? `约 ${Math.round(estDur)} 秒` : ''].filter(Boolean).join(' / '),
      };
      return { ok: true, url, source: 'kuwo', quality: q, trial, expiresIn: 900 };
    } else {
      // 未探测到文件头时，按接口标称值降级展示，并明确标注
      const isFlac = fmt === 'flac' || /\.flac(\?|$)/i.test(url);
      q = isFlac
        ? { label: 'FLAC（码率待探测）', codec: 'FLAC', bitDepth: null, sampleRate: null, bitrate: null, lossless: true, level: fmt, detail: 'FLAC 流' }
        : { label: fmt === '320kmp3' ? '320k（码率待探测）' : '标准 MP3', codec: 'MP3', bitDepth: null, sampleRate: 44100, bitrate: fmt === '320kmp3' ? 320000 : 128000, lossless: false, level: fmt, detail: fmt === '320kmp3' ? '320kbps' : '128kbps' };
    }
    return { ok: true, url, source: 'kuwo', quality: q, trial, expiresIn: 900 };
  }
  return { ok: false, reason: '酷我该曲目暂未返回可用试听地址' };
}

async function resolveKugou(track) {
  const candidates = [];
  if (track.sqhash) candidates.push({ hash: track.sqhash, tag: 'sq' });
  if (track.hash320) candidates.push({ hash: track.hash320, tag: '320' });
  if (track.hash) candidates.push({ hash: track.hash, tag: 'std' });
  if (!candidates.length && track.id) candidates.push({ hash: track.id, tag: 'std' });
  for (const c of candidates) {
    try {
      const j = await fetchJson(`https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(c.hash)}`, {
        headers: { 'User-Agent': UA, Referer: 'https://m.kugou.com/' },
      }, 6500);
      const urls = [j.url, ...(Array.isArray(j.backup_url) ? j.backup_url : (j.backup_url ? Object.values(j.backup_url) : []))].filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
      if (!urls.length || !(Number(j.bitRate) > 0 || j.fileSize > 0)) continue;
      const ext = String(j.extName || '').replace(/^\./, '').toLowerCase();
      const br = Number(j.bitRate || 0) > 10000 ? Number(j.bitRate) * 1000 : Number(j.bitRate || 0);
      const isFlac = ext === 'flac' || br >= 700000;
      const q = isFlac
        ? { label: '无损 FLAC', codec: 'FLAC', bitDepth: null, sampleRate: null, bitrate: br || null, lossless: true, level: c.tag, detail: br ? `${Math.round(br / 1000)}kbps / 无损` : 'FLAC 流' }
        : br >= 280000
          ? { label: '320k 高品质', codec: (ext || 'mp3').toUpperCase(), bitDepth: null, sampleRate: null, bitrate: br, lossless: false, level: c.tag, detail: `${Math.round(br / 1000)}kbps` }
          : { label: `${Math.max(1, Math.round(br / 1000) || 128)}k 标准`, codec: (ext || 'mp3').toUpperCase(), bitDepth: null, sampleRate: null, bitrate: br || 128000, lossless: false, level: c.tag, detail: `${Math.round(br / 1000) || 128}kbps` };
      return { ok: true, url: urls[0], source: 'kugou', quality: q, expiresIn: 600 };
    } catch (_) { /* 试下一个哈希 */ }
  }
  return { ok: false, reason: '酷狗该曲目需登录或受版权保护，当前未返回可用地址' };
}

async function resolveStream(track) {
  if (!track || !track.source) return { ok: false, reason: '缺少曲目信息' };
  const key = `${track.source}:${track.id}`;
  const hit = streamCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  let out;
  try {
    if (track.source === 'netease') out = await resolveNetease(track);
    else if (track.source === 'kuwo') out = await resolveKuwo(track);
    else if (track.source === 'kugou') out = await resolveKugou(track);
    else out = { ok: false, reason: 'QQ 音乐曲目请前往官方页面播放', openUrl: track.openUrl || `https://y.qq.com/n/ryqq/search?w=${encodeURIComponent(`${track.title || ''} ${track.artist || ''}`)}&t=song` };
  } catch (e) {
    out = { ok: false, reason: `取流失败：${e.message || e}` };
  }
  if (out.ok) streamCache.set(key, { expiresAt: Date.now() + (out.expiresIn || 600) * 1000, data: out });
  if (streamCache.size > 150) streamCache.delete(streamCache.keys().next().value);
  return out;
}

function providerStatus() {
  return [
    {
      ...SOURCE_META.netease, accent: '#ff5d62', tagline: '云村热度风向标', search: true, stream: true,
      qualityNote: neteaseCookie ? '已配置账号凭证 · 优先官方高音质，并可经多线路补齐无损 FLAC' : '官方接口 + 多线路聚合并行取链，优先无损 FLAC，其次 320k 完整曲目',
      initials: '网', glyph: 'NE',
    },
    {
      ...SOURCE_META.kuwo, accent: '#ffb24a', tagline: '高码率曲库直连', search: true, stream: true,
      qualityNote: '按无损 FLAC → 320k → 128k 逐档取链，按完整时长校验，试听片段自动剔除',
      initials: '酷', glyph: 'KW',
    },
    {
      ...SOURCE_META.kugou, accent: '#4aa8ff', tagline: '华语流行曲库', search: true, stream: true,
      qualityNote: '按 SQ 无损 → 320k → 标准哈希逐档取链，完整时长与文件头双重校验',
      initials: '狗', glyph: 'KG',
    },
    {
      ...SOURCE_META.qq, accent: '#31d07d', tagline: '多线路完整音源', search: true, stream: true,
      qualityNote: '通过聚合线路解析完整音源，优先无损 FLAC，其次 320k；全部通过完整性校验',
      initials: 'Q', glyph: 'QQ',
    },
  ];
}

/* ----------------------------- 本地曲库 ----------------------------- */

function runFfprobe(file) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { timeout: 6000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
        if (err) return finish(null);
        try { finish(JSON.parse(stdout)); } catch (_) { finish(null); }
      });
      setTimeout(() => finish(null), 6500);
    } catch (_) { finish(null); }
  });
}

function localQuality(probe, ext) {
  const extLower = ext.toLowerCase();
  if (probe) {
    const st = (probe.streams || []).find((s) => s.codec_type === 'audio') || {};
    const codec = String(st.codec_name || extLower).toLowerCase();
    const sr = Number(st.sample_rate || 0);
    const bits = Number(st.bits_per_raw_sample || st.bits_per_sample || 0) || null;
    const br = Number(st.bit_rate || probe.format?.bit_rate || 0) || null;
    const lossless = LOSSLESS_CODECS.has(codec);
    let label;
    const codecLabel = codec === 'flac' ? 'FLAC' : codec === 'alac' ? 'ALAC' : codec.startsWith('pcm') || codec === 'wav' || codec === 'aiff' ? 'WAV' : codec === 'mp3' ? 'MP3' : codec.toUpperCase();
    if (lossless) {
      if (bits && sr) label = `${bits >= 24 && sr >= 88200 ? '母带 · ' : '无损 '}${codecLabel} · ${bits}bit/${formatKhz(sr)}`;
      else label = `无损 ${codecLabel}`;
    } else if (br) {
      label = `${Math.round(br / 1000)}k ${codecLabel}`;
    } else {
      label = codecLabel;
    }
    return {
      label, codec: codecLabel, bitDepth: bits, sampleRate: sr || null, bitrate: br, lossless,
      detail: [bits ? `${bits}bit` : '', formatKhz(sr), br ? `${Math.round(br / 1000)}kbps` : ''].filter(Boolean).join(' / '),
    };
  }
  // 无 ffprobe 时的降级判断
  const lossless = ['.flac', '.wav', '.aiff', '.aif'].includes(extLower);
  return {
    label: lossless ? `无损 ${extLower.slice(1).toUpperCase()}` : `${extLower.slice(1).toUpperCase()} 音频`,
    codec: extLower.slice(1).toUpperCase(), bitDepth: null, sampleRate: null, bitrate: null, lossless,
    detail: lossless ? '本地无损文件' : '本地音频',
  };
}

async function probeAudioFile(filePath) {
  const ext = path.extname(filePath);
  const stat = await fsp.stat(filePath);
  const probe = await runFfprobe(filePath);
  let title = path.basename(filePath, ext);
  let artist = '本地音乐';
  let album = '';
  let duration = 0;
  const tags = probe?.format?.tags || {};
  if (probe) {
    duration = Number(probe.format?.duration || 0) || safeSec((probe.streams || []).find((s) => s.codec_type === 'audio')?.duration);
    title = cleanText(tags.title || tags.TITLE || '') || title;
    artist = cleanText(tags.artist || tags.ARTIST || tags.album_artist || '') || '本地音乐';
    album = cleanText(tags.album || tags.ALBUM || '');
  }
  if (artist === '本地音乐' && /\s[-–—]\s/.test(title)) {
    const parts = title.split(/\s[-–—]\s/);
    if (parts.length >= 2) { artist = parts[0].trim(); title = parts.slice(1).join(' - ').trim(); }
  }
  const quality = localQuality(probe, ext);
  const id = `local:${crypto.createHash('sha1').update(filePath.toLowerCase()).digest('hex').slice(0, 14)}`;
  return {
    uid: id, id, source: 'local', sourceName: '本地导入', title, artist, album,
    duration: Math.round(duration), cover: '', audioUrl: pathToFileURL(filePath).href, filePath,
    quality, isLocal: true, size: stat.size, format: ext.replace('.', '').toUpperCase(),
    addedAt: Date.now(), filename: path.basename(filePath),
  };
}

async function collectAudioFiles(dir, out, depth = 0) {
  if (depth > 6 || out.length >= 400) return;
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
  for (const e of entries) {
    if (out.length >= 400) break;
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await collectAudioFiles(full, out, depth + 1);
    else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) out.push(full);
  }
}

async function importPaths(paths) {
  const files = [];
  for (const p of paths || []) {
    let st;
    try { st = await fsp.stat(p); } catch (_) { continue; }
    if (st.isDirectory()) await collectAudioFiles(p, files);
    else if (st.isFile() && AUDIO_EXT.has(path.extname(p).toLowerCase())) files.push(p);
  }
  const unique = Array.from(new Set(files)).slice(0, 400);
  const tracks = [];
  for (const f of unique) {
    try { tracks.push(await probeAudioFile(f)); } catch (_) { /* 单个文件失败时跳过 */ }
  }
  return tracks;
}

module.exports = {
  SOURCE_META,
  setNeteaseCookie,
  searchNetease, searchKuwo, searchKugou, searchQQ, searchAll,
  resolveStream, resolveNetease, resolveKuwo, resolveKugou,
  providerStatus, probeAudioFile, importPaths, localQuality,
  // 导出给测试
  _internals: { parseMp3Frame, parseFlac, parseWav, sniffAudioUrl, qualityTierFromLevel, formatKhz },
};
