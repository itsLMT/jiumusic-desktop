'use strict';

/**
 * LX Music 整合音源宿主（Node 侧）
 * 音源脚本来源：https://github.com/pdone/lx-music-source （allinone/latest.js，作者 pdone）
 * 该脚本会在多个公共解析线路间自动切换并校验完整音频，本模块只提供最小 LX 运行时与真实网络请求。
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeCrypto = require('node:crypto');
const nodeZlib = require('node:zlib');

const VENDOR_FILE = path.join(__dirname, 'vendor', 'lx-allinone.js');
const UA_FOR_LX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function createUtils() {
  return {
    crypto: {
      aesEncrypt(buffer, mode, key, iv) {
        let useMode = mode;
        let useIv = iv;
        if (/ecb/i.test(mode)) { useMode = 'aes-128-ecb'; useIv = null; }
        const cipher = nodeCrypto.createCipheriv(useMode, key, useIv);
        return Buffer.concat([cipher.update(buffer), cipher.final()]);
      },
      rsaEncrypt(buffer, key) {
        const buf = Buffer.concat([Buffer.alloc(128 - buffer.length), buffer]);
        return nodeCrypto.publicEncrypt({ key, padding: nodeCrypto.constants.RSA_NO_PADDING }, buf);
      },
      randomBytes(size) { return nodeCrypto.randomBytes(size); },
      md5(str) { return nodeCrypto.createHash('md5').update(str).digest('hex'); },
    },
    buffer: {
      from(...args) { return Buffer.from(...args); },
      bufToString(buf, format) { return Buffer.from(buf, 'binary').toString(format); },
    },
    zlib: {
      inflate(buf) { return new Promise((resolve, reject) => nodeZlib.inflate(buf, (err, data) => err ? reject(new Error(err.message)) : resolve(data))); },
      deflate(data) { return new Promise((resolve, reject) => nodeZlib.deflate(data, (err, buf) => err ? reject(new Error(err.message)) : resolve(buf))); },
    },
  };
}

function createHost() {
  const state = { requestHandler: null, inited: null, updateAlert: null };
  function lxRequest(url, options, callback) {
    const opts = options || {};
    const controller = new AbortController();
    const timeout = Number(opts.timeout) > 0 ? Number(opts.timeout) : 15000;
    let timer = setTimeout(() => { try { controller.abort(new Error('request timeout')); } catch (_) {} }, timeout);
    (async () => {
      try {
        const headers = { ...(opts.headers || {}) };
        if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) headers['User-Agent'] = UA_FOR_LX;
        const init = { method: String(opts.method || 'GET').toUpperCase(), headers, redirect: 'manual', signal: controller.signal };
        if (opts.body !== undefined && opts.body !== null) init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
        const res = await fetch(String(url), init);
        const buf = Buffer.from(await res.arrayBuffer());
        const h = {};
        res.headers.forEach((v, k) => { h[k.toLowerCase()] = v; });
        const raw = buf.toString('utf8');
        let body = raw;
        const ct = h['content-type'] || '';
        if (/json|javascript|text\/plain/i.test(ct) || /^\s*[\[{]/.test(raw)) {
          try { body = JSON.parse(raw); } catch (_) { /* 保持原始文本 */ }
        }
        if (typeof callback === 'function') callback(null, { statusCode: res.status, statusMessage: res.statusText, headers: h, bytes: buf.length, raw, body }, body);
      } catch (e) {
        const msg = e && e.name === 'AbortError' ? 'request timeout' : ((e && e.message) || String(e));
        if (typeof callback === 'function') callback(new Error(msg));
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => { clearTimeout(timer); try { controller.abort(); } catch (_) {} };
  }
  const lx = {
    EVENT_NAMES: { request: 'request', inited: 'inited', updateAlert: 'updateAlert' },
    request: lxRequest,
    on(eventName, fn) {
      if (eventName === 'request') { state.requestHandler = fn; return Promise.resolve(); }
      return Promise.reject(new Error('不支持的 LX 事件：' + eventName));
    },
    send(eventName, data) {
      if (eventName === 'inited') { state.inited = data; return Promise.resolve(); }
      if (eventName === 'updateAlert') { state.updateAlert = data; return Promise.resolve(); }
      return Promise.reject(new Error('不支持的 LX 事件：' + eventName));
    },
    utils: createUtils(),
    currentScriptInfo: { name: '声澜聚合取链', version: 'v1.0.0', rawScript: '' },
    version: '2.0.0',
    env: 'desktop',
    platform: 'desktop',
  };
  return { lx, state };
}

let engine = null;

function getEngine() {
  if (engine) return engine;
  if (!fs.existsSync(VENDOR_FILE)) throw new Error('缺少 LX 聚合音源脚本');
  const code = fs.readFileSync(VENDOR_FILE, 'utf8');
  const { lx, state } = createHost();
  const sandbox = {
    lx, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams,
    TextEncoder, TextDecoder, AbortController, Buffer, Uint8Array, ArrayBuffer, DataView,
    Promise, JSON, Math, Date, RegExp, Error, TypeError, Object, Array, String, Number, Boolean, Map, Set, WeakMap, WeakSet, Symbol, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, encodeURI, decodeURI, unescape, escape,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = undefined;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'lx-allinone.js', timeout: 8000 });
  if (typeof state.requestHandler !== 'function') throw new Error('LX 音源脚本未注册 musicUrl 处理器');
  engine = {
    sources: state.inited && state.inited.sources ? state.inited.sources : {},
    async resolve(source, quality, musicInfo) {
      const fn = state.requestHandler;
      return await fn({ action: 'musicUrl', source: String(source).toLowerCase(), info: { type: quality, musicInfo: musicInfo || {} } });
    },
    getState: () => state,
  };
  return engine;
}

/** 将本应用的曲目对象转为 LX 音源所需的 musicInfo */
function toLxMusicInfo(track) {
  const src = String(track.source || '');
  const base = {
    name: track.title || '', singer: track.artist || '', interval: Number(track.duration) || 0, albumName: track.album || '',
  };
  if (src === 'netease') return { ...base, songmid: String(track.id), songId: String(track.id), id: String(track.id) };
  if (src === 'kuwo') return { ...base, songmid: String(track.id).replace(/^MUSIC_/, ''), rid: String(track.id).replace(/^MUSIC_/, ''), id: String(track.id).replace(/^MUSIC_/, '') };
  if (src === 'kugou') {
    const hash = String(track.hash || track.id || '');
    const types = {};
    if (hash) types['128k'] = { hash };
    if (track.hash320) types['320k'] = { hash: String(track.hash320) };
    if (track.sqhash) types['flac'] = { hash: String(track.sqhash) };
    return { ...base, songmid: hash, hash, albumId: String(track.albumId || ''), _types: types, _qualitys: types };
  }
  if (src === 'qq') return { ...base, songmid: String(track.id), strMediaMid: String(track.strMediaMid || track.id), songId: String(track.id) };
  return { ...base, songmid: String(track.id || '') };
}

const LX_SOURCE = { netease: 'wy', kuwo: 'kw', kugou: 'kg', qq: 'tx', migu: 'mg' };

async function resolveWithEngine(track, quality) {
  const source = LX_SOURCE[track.source];
  if (!source) throw new Error('该音源暂不支持聚合取链');
  const eng = getEngine();
  return await eng.resolve(source, quality, toLxMusicInfo(track));
}

module.exports = { getEngine, resolveWithEngine, toLxMusicInfo, LX_SOURCE, VENDOR_FILE };
