/* ==========================================================================
   啾音乐 SONORA · 应用逻辑
   ========================================================================== */
(function () {
  'use strict';

  const DATA = window.SONORA_DATA;
  const STORAGE_KEY = 'sonora_state_v1';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ----------------------------- 基础工具 ----------------------------- */
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
  }
  function fmtLong(sec) {
    const m = Math.max(0, Math.round((Number(sec) || 0) / 60));
    if (m >= 60) return `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`;
    return `${m} 分钟`;
  }
  function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1073741824) return `${(b / 1073741824).toFixed(1)} GB`;
    if (b >= 1048576) return `${(b / 1048576).toFixed(1)} MB`;
    if (b > 0) return `${Math.max(1, Math.round(b / 1024))} KB`;
    return '0 MB';
  }
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < String(str).length; i++) { h ^= String(str).charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function hexToRgba(hex, alpha) {
    const h = String(hex || '#d7ff4f').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    if (!Number.isFinite(n)) return `rgba(215,255,79,${alpha})`;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  function escapeXml(s) { return String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])); }
  function safeHttp(url) { return /^https?:\/\//i.test(String(url || '')) ? String(url) : ''; }

  const PALETTES = [
    ['#1c6a62', '#d9ff77', '#ffb169'], ['#532b86', '#ff7b62', '#ffb86b'], ['#164c76', '#66c7e8', '#ffd08a'],
    ['#c89b32', '#ff9d72', '#fff1a8'], ['#8e4320', '#ffc46b', '#ff9a62'], ['#0f5a4a', '#c8ff71', '#72e8dc'],
    ['#2c286f', '#ffab7d', '#928cff'], ['#c4513b', '#ffcf7c', '#ff9a5e']
  ];
  function getPalette(track) {
    if (!track) return { c1: '#26453d', c2: '#d7ff4f', color: '#26453d', color2: '#ffb169', glow: 'rgba(255,150,90,.35)' };
    const p = PALETTES[hashStr(`${track.uid || ''}|${track.title || ''}`) % PALETTES.length];
    const c1 = track.color || p[0];
    const c2 = track.color2 || p[2];
    return { c1, c2, color: c1, color2: track.color2 || p[1], glow: hexToRgba(track.color2 || p[1], 0.36) };
  }
  function fallbackCoverDataUri(track) {
    const p = getPalette(track);
    const ch = escapeXml((track && track.title ? track.title.trim().slice(0, 1) : '音') || '音');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.c1}"/><stop offset="1" stop-color="${p.c2}"/></linearGradient><radialGradient id="r" cx="0.25" cy="0.2" r="0.8"><stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" fill="url(#g)"/><rect width="512" height="512" fill="url(#r)"/><circle cx="410" cy="104" r="150" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/><circle cx="410" cy="104" r="102" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2"/><text x="256" y="356" text-anchor="middle" font-family="Georgia,serif" font-size="250" font-weight="700" fill="#ffffff" fill-opacity="0.9">${ch}</text><text x="28" y="482" font-family="Arial,sans-serif" font-size="16" letter-spacing="4" fill="#ffffff" fill-opacity="0.62">SONORA CLOUD</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  function coverSrc(track) {
    if (track) { const m = ui.trackMedia && ui.trackMedia.get(trackMediaKey(track)); if (m && m.cover) return m.cover; }
    if (track && track.cover) return track.cover;
    return fallbackCoverDataUri(track || {});
  }
  function trackMediaKey(track) { return track ? [track.uid || '', track.originSource || track.source || '', track.originId || track.id || '', track.title || '', track.artist || ''].join('|') : ''; }
  function smartCoverHtml(track, extraClass = '', customChar = '') {
    const p = getPalette(track);
    const ch = esc(customChar || (track && track.title ? String(track.title).trim().slice(0, 1) : '音') || '音');
    const style = `--c1:${p.c1};--c2:${p.c2};`;
    if (track && track.cover) {
      return `<div class="smart-cover ${extraClass}" style="${style}"><img src="${esc(track.cover)}" alt="" loading="lazy" decoding="async" data-fallback><span class="cover-fallback">${ch}</span></div>`;
    }
    return `<div class="smart-cover ${extraClass}" style="${style}"><span class="cover-fallback" style="display:flex">${ch}</span></div>`;
  }
  function attachImageFallbacks(root) {
    $$('img[data-fallback]', root).forEach((img) => {
      if (img.dataset.fallbackBound === '1') return;
      img.dataset.fallbackBound = '1';
      const fail = () => img.closest('.smart-cover')?.classList.add('img-failed');
      img.addEventListener('error', fail);
      if (img.complete && img.naturalWidth === 0) fail();
    });
  }

  /* ----------------------------- 图标 ----------------------------- */
  const I = (body, filled = false, viewBox = '0 0 24 24') => `<svg viewBox="${viewBox}" width="18" height="18" fill="${filled ? 'currentColor' : 'none'}" stroke="${filled ? 'none' : 'currentColor'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    compass: I('<circle cx="12" cy="12" r="9.5"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9"/>'),
    layers: I('<path d="M12 3 3 7.7l9 4.7 9-4.7L12 3Z"/><path d="m3 12.2 9 4.7 9-4.7"/><path d="m3 16.7 9 4.7 9-4.7"/>'),
    mic: I('<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0"/><path d="M12 17v4.5M8.5 21.5h7"/>'),
    radio: I('<rect x="2.5" y="5.5" width="19" height="15.5" rx="3"/><path d="m16 2.5-8.5 3"/><circle cx="8" cy="14" r="3"/><path d="M14 12h4.5M14 16h4.5"/>'),
    heart: I('<path d="M20.8 4.7a5.45 5.45 0 0 0-7.7 0L12 5.8l-1.1-1.1a5.45 5.45 0 0 0-7.7 7.7L12 21l8.8-8.6a5.45 5.45 0 0 0 0-7.7Z"/>'),
    clock: I('<circle cx="12" cy="12" r="9.5"/><path d="M12 6.8V12l3.6 2.1"/>'),
    folder: I('<path d="M3 7.2a2 2 0 0 1 2-2h4.8l2 2.1H19a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.2Z"/>'),
    download: I('<path d="M12 3.5v11.2M7.5 10.8 12 15.3l4.5-4.5M4.5 20.5h15"/>'),
    arrowUpRight: I('<path d="M7 17 17 7M8.5 7H17v8.5"/>'),
    arrowLeft: I('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
    arrowRight: I('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    search: I('<circle cx="10.8" cy="10.8" r="7.2"/><path d="m21 21-4.6-4.6"/>'),
    x: I('<path d="M18 6 6 18M6 6l12 12"/>'),
    wave: I('<path d="M2.5 12h3l2.2-6.5 4.1 13.2 3.2-9.5 1.8 4.3 1.5-1.5h3.2"/>'),
    sliders: I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    settings: I('<circle cx="12" cy="12" r="3.1"/><path d="M19.3 14.9a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.61 1Z"/>'),
    camera: I('<path d="M4 7.5h3l1.4-2h7.2l1.4 2h3a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.6"/>'),
    bell: I('<path d="M18 8.5a6 6 0 0 0-12 0c0 6.5-2.6 6.5-2.6 8.5h17.2c0-2-2.6-2-2.6-8.5Z"/><path d="M10 20.5h4"/>'),
    minus: I('<path d="M5 12h14"/>'),
    square: I('<rect x="5.5" y="5.5" width="13" height="13" rx="1.6"/>'),
    copy: I('<rect x="8.5" y="8.5" width="11" height="11" rx="1.8"/><path d="M5.5 15.5h-1v-11h11v1"/>'),
    play: I('<path d="M7.5 4.6a1 1 0 0 1 1.5-.86l10.2 6.55a1 1 0 0 1 0 1.7L9 18.53a1 1 0 0 1-1.5-.86V4.6Z"/>', true),
    pause: I('<rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/>', true),
    prev: I('<path d="M19.5 5.2v13.6a.8.8 0 0 1-1.25.66L8.2 12.66a.8.8 0 0 1 0-1.32l10.05-6.8a.8.8 0 0 1 1.25.66Z"/><rect x="4" y="4.8" width="2.4" height="14.4" rx="1.2"/>', true),
    next: I('<path d="M4.5 5.2v13.6a.8.8 0 0 0 1.25.66l10.05-6.8a.8.8 0 0 0 0-1.32L5.75 4.54A.8.8 0 0 0 4.5 5.2Z"/><rect x="17.6" y="4.8" width="2.4" height="14.4" rx="1.2"/>', true),
    shuffle: I('<path d="M3 7h3.2c5.4 0 5.8 10 11.6 10H21M18 14l3 3-3 3M3 17h3.2c1.6 0 2.8-.8 3.8-2M14 9c1-1.2 2.2-2 3.8-2H21M18 4l3 3-3 3"/>'),
    repeat: I('<path d="m17 2.8 3.8 3.8L17 10.4"/><path d="M3.5 11.2V9.4a2.8 2.8 0 0 1 2.8-2.8h14.2"/><path d="m7 21.2-3.8-3.8L7 13.6"/><path d="M20.5 12.8v1.8a2.8 2.8 0 0 1-2.8 2.8H3.5"/>'),
    repeatOne: I('<path d="m17 2.8 3.8 3.8L17 10.4"/><path d="M3.5 11.2V9.4a2.8 2.8 0 0 1 2.8-2.8h14.2"/><path d="m7 21.2-3.8-3.8L7 13.6"/><path d="M20.5 12.8v1.8a2.8 2.8 0 0 1-2.8 2.8H3.5"/><path d="M11.2 9.8h1.6v4.4"/>'),
    volume: I('<path d="M4 9.5v5h3.4l4.2 3.5V6L7.4 9.5H4Z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M17.8 6.4a7.8 7.8 0 0 1 0 11.2"/>'),
    volumeX: I('<path d="M4 9.5v5h3.4l4.2 3.5V6L7.4 9.5H4Z"/><path d="m15.5 9.5 4.8 5M20.3 9.5l-4.8 5"/>'),
    lyrics: I('<path d="M4 6.5h16M4 11h10M4 15.5h12.5M4 20h6.5"/><path d="M17.5 14.5c1.5-1.2 3.2-.4 3.2 1.4 0 1.8-2 3.3-3.2 4.3-1.2-1-3.2-2.5-3.2-4.3 0-1.8 1.7-2.6 3.2-1.4Z" fill="currentColor" stroke="none"/>'),
    queue: I('<path d="M4 6.5h11M4 11h11M4 15.5h7"/><path d="m16 13.5 5 3-5 3v-6Z" fill="currentColor" stroke="none"/>'),
    expand: I('<path d="M14.5 4H20v5.5M9.5 20H4v-5.5M20 4l-6.2 6.2M4 20l6.2-6.2"/>'),
    sparkle: I('<path d="M12 2.5c.8 5.4 2.6 7.2 8 8-5.4.8-7.2 2.6-8 8-.8-5.4-2.6-7.2-8-8 5.4-.8 7.2-2.6 8-8Z"/><path d="M19 16.2c.25 1.7.9 2.35 2.6 2.6-1.7.25-2.35.9-2.6 2.6-.25-1.7-.9-2.35-2.6-2.6 1.7-.25 2.35-.9 2.6-2.6Z" fill="currentColor" stroke="none"/>'),
    calendar: I('<rect x="3.5" y="5.5" width="17" height="15" rx="3"/><path d="M7.5 3v4M16.5 3v4M3.5 10h17"/>'),
    chevronDown: I('<path d="m6 9 6 6 6-6"/>'),
    chevronRight: I('<path d="m9 6 6 6-6 6"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    check: I('<path d="m5 12.5 4.4 4.4L19 6.8"/>'),
    info: I('<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5M12 7.6v.2"/>'),
    alert: I('<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 9.5v4.5M12 17v.2"/>'),
    disc: I('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5a9.5 9.5 0 0 1 9 6.7M4.3 17.8A9.5 9.5 0 0 0 15 21.2"/>'),
    music: I('<path d="M9 18V5.5l10-2v12.2"/><circle cx="6.2" cy="18.2" r="2.8"/><circle cx="16.2" cy="15.7" r="2.8"/>'),
    external: I('<path d="M14 4h6v6M20 4l-9 9M10 5H5.5a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 5.5 20h12a1.5 1.5 0 0 0 1.5-1.5V14"/>'),
    upload: I('<path d="M12 16V4.5M7.5 8.8 12 4.3l4.5 4.5M4.5 20.5h15"/>'),
    folderOpen: I('<path d="M3 7.2a2 2 0 0 1 2-2h4.8l2 2.1H19a2 2 0 0 1 2 2v1.2"/><path d="M3 10.5h18.2l-2 8.2a1.6 1.6 0 0 1-1.55 1.2H4.6a1.6 1.6 0 0 1-1.55-1.9L3 10.5Z"/>'),
    trash: I('<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 7M10 11v5.5M14 11v5.5"/>'),
    vinyl: I('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r=".8" fill="currentColor"/><path d="M12 2.5a9.5 9.5 0 0 1 9 6.7"/>'),
    headphones: I('<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13.2" width="4.5" height="7" rx="2"/><rect x="17" y="13.2" width="4.5" height="7" rx="2"/>'),
    bolt: I('<path d="M13.2 2.5 4.6 13.4h6.3l-1.1 8.1 9.1-11.2h-6.3l.6-7.8Z"/>'),
    shield: I('<path d="M12 2.8 4.5 5.8v5.6c0 4.6 3 8.1 7.5 9.8 4.5-1.7 7.5-5.2 7.5-9.8V5.8L12 2.8Z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>'),
    grid: I('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>'),
    palette: I('<path d="M12 3a9 9 0 1 0 0 18h1.6a2.1 2.1 0 0 0 1.5-3.5c-.8-.9-.2-2.3 1-2.3H18a3 3 0 0 0 3-3A9.2 9.2 0 0 0 12 3Z"/><circle cx="7.6" cy="10.2" r="1" fill="currentColor" stroke="none"/><circle cx="10.2" cy="6.9" r="1" fill="currentColor" stroke="none"/><circle cx="14.2" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="17.1" cy="10.3" r="1" fill="currentColor" stroke="none"/>'),
    image: I('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 15-4.8-4.6L6.5 20"/>'),
    rotate: I('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
    refresh: I('<path d="M20.2 11.2A8.2 8.2 0 1 0 18 17.3"/><path d="M20.5 4.5v6.8h-6.8"/>'),
    fullscreen: I('<path d="M8.5 3.8h-4.7v4.7M15.5 3.8h4.7v4.7M8.5 20.2h-4.7v-4.7M20.2 15.5v4.7h-4.7"/><rect x="8.6" y="7.8" width="6.8" height="8.4" rx="1.4"/>'),
    minimize2: I('<path d="M8.5 3.8v4.7H3.8M15.5 3.8v4.7h4.7M8.5 20.2v-4.7H3.8M20.2 15.5h-4.7v4.7"/>'),
    checkCircle: I('<circle cx="12" cy="12" r="9.5"/><path d="m8 12.3 2.7 2.7L16 9.6"/>'),
    imagePlus: I('<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><path d="M16 5h6M19 2v6"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m3.5 18 5-5 4 4 2.4-2.4L19 18"/>')
  };
  function icon(name, cls = '') { return `<span class="ico ${cls}">${ICONS[name] || ICONS.info}</span>`; }
  function hydrateIcons(root = document) {
    $$('[data-icon]', root).forEach((el) => {
      const name = el.dataset.icon;
      if (ICONS[name] && el.dataset.iconReady !== '1') {
        el.innerHTML = ICONS[name];
        el.dataset.iconReady = '1';
      }
    });
  }

  /* ----------------------------- 本地状态 ----------------------------- */
  const APPEARANCE_DEFAULTS = {
    name: 'Lynn', signature: '', accentId: 'brand', accent: '#ff6a2a', avatar: '',
    wallpaperId: 'desktop-current', wallpaper: '../assets/wallpapers/desktop-current.jpg', wallpaperName: '我的桌面', wallpaperLight: true,
    wallpaperCustomUrl: '', wallpaperCustomLight: false, opacity: 0.9, blur: 0,
  };
  const THEME_PRESETS = [
    { id: 'brand', name: '啾啾暖橙', color: '#ff6a2a' },
    { id: 'lime', name: '极光青柠', color: '#d7ff4f' },
    { id: 'aqua', name: '海盐冰蓝', color: '#7fe7ff' },
    { id: 'rose', name: '蔷薇莓果', color: '#ff8fb5' },
    { id: 'violet', name: '暮光紫罗兰', color: '#b7a2ff' },
    { id: 'mint', name: '薄荷汽水', color: '#8fffc9' },
  ];
  const BUILTIN_WALLPAPERS = [
    { id: 'desktop-current', name: '我的桌面', en: 'MY DESKTOP', url: '../assets/wallpapers/desktop-current.jpg', light: true },
    { id: 'cream-mist', name: '奶白晨雾', en: 'CREAM MIST', url: '../assets/wallpapers/cream-mist.svg', light: true },
    { id: 'snow-sky', name: '初雪晴空', en: 'SNOW SKY', url: '../assets/wallpapers/snow-sky.svg', light: true },
    { id: 'blush-paper', name: '樱粉纸笺', en: 'BLUSH PAPER', url: '../assets/wallpapers/blush-paper.svg', light: true },
    { id: 'mint-cloud', name: '薄荷白云', en: 'MINT CLOUD', url: '../assets/wallpapers/mint-cloud.svg', light: true },
    { id: 'aurora-night', name: '极光长夜', en: 'AURORA NIGHT', url: '../assets/wallpapers/aurora-night.svg' },
    { id: 'sunset-dunes', name: '赤霞落日', en: 'SUNSET DUNES', url: '../assets/wallpapers/sunset-dunes.svg' },
    { id: 'deep-echo', name: '深海回声', en: 'DEEP ECHO', url: '../assets/wallpapers/deep-echo.svg' },
    { id: 'sakura-mist', name: '樱雾微光', en: 'SAKURA MIST', url: '../assets/wallpapers/sakura-mist.svg' },
    { id: 'amber-dusk', name: '琥珀黄昏', en: 'AMBER DUSK', url: '../assets/wallpapers/amber-dusk.svg' },
    { id: 'star-map', name: '星图航线', en: 'STAR MAP', url: '../assets/wallpapers/star-map.svg' },
  ];
  const DEFAULT_STATE = {
    favorites: ['demo:neon-rain', 'demo:tidal-letters', 'demo:stellar-lullaby'],
    recent: [], localTracks: [], onlineSaved: [],
    volume: 0.82, muted: false, shuffle: false, repeat: 'off',
    lastPlayed: null, lastQueue: null, lastUid: null, collectedPlaylists: [],
    myPlaylists: ['city-night', 'slow-dusk', 'focus-flow'], appearanceSaved: {},
    hiddenDemo: [],
    appearance: { ...APPEARANCE_DEFAULTS },
  };
  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return { ...DEFAULT_STATE, favorites: DEFAULT_STATE.favorites.slice(), myPlaylists: DEFAULT_STATE.myPlaylists.slice(), appearance: { ...APPEARANCE_DEFAULTS } };
      const s = { ...DEFAULT_STATE, ...raw };
      s.favorites = Array.isArray(s.favorites) ? s.favorites.filter((x) => typeof x === 'string').slice(0, 300) : [];
      s.recent = Array.isArray(s.recent) ? s.recent.filter((x) => x && typeof x.uid === 'string').slice(0, 40) : [];
      s.localTracks = Array.isArray(s.localTracks) ? s.localTracks.filter((x) => x && x.uid && x.audioUrl) : [];
      s.onlineSaved = Array.isArray(s.onlineSaved) ? s.onlineSaved.filter((x) => x && x.uid && x.id && x.source) : [];
      s.hiddenDemo = Array.isArray(s.hiddenDemo) ? [...new Set(s.hiddenDemo.filter((x) => typeof x === 'string' && x.startsWith('demo:')))] : [];
      s.collectedPlaylists = Array.isArray(s.collectedPlaylists) ? s.collectedPlaylists : [];
      const validPl = new Set((DATA.playlists || []).map((p) => p.id));
      if (Array.isArray(raw.myPlaylists)) s.myPlaylists = [...new Set(raw.myPlaylists.filter((id) => typeof id === 'string' && validPl.has(id)))];
      else s.myPlaylists = [...new Set([...DEFAULT_STATE.myPlaylists, ...s.collectedPlaylists.filter((id) => validPl.has(id))])];
      s.volume = clamp(Number(s.volume), 0, 1);
      if (!Number.isFinite(s.volume)) s.volume = 0.82;
      if (!['off', 'all', 'one'].includes(s.repeat)) s.repeat = 'off';
      s.shuffle = !!s.shuffle; s.muted = !!s.muted;
      s.appearance = { ...APPEARANCE_DEFAULTS, ...(raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {}) };
      return s;
    } catch (_) {
      return { ...DEFAULT_STATE, favorites: DEFAULT_STATE.favorites.slice(), myPlaylists: DEFAULT_STATE.myPlaylists.slice(), appearance: { ...APPEARANCE_DEFAULTS } };
    }
  }
  let state = loadState();
  let saveTimer = 0;
  function saveState() {
    clearTimeout(saveTimer);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* 忽略存储配额问题 */ }
  }
  function saveStateSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 350);
  }

  const prefersReduced = false;

  /* ----------------------------- 接口层 ----------------------------- */
  const hasBridge = !!window.sonora;
  const fallbackApi = {
    window: { minimize() {}, toggleMaximize() {}, isMaximized: async () => false, close() {}, hideToTray() {}, setFullscreen: async (flag) => !!flag, isFullscreen: async () => false, onFullscreenChange() { return () => {}; }, onMaximized() { return () => {}; } },
    getAppInfo: async () => ({ version: '1.0.0' }),
    getProviders: async () => [
      { id: 'netease', name: '网易云音乐', short: '网易云', tagline: '云村热度风向标', accent: '#ff5d62', search: true, stream: true, qualityNote: '在线音源在桌面客户端内可用。', initials: '网' },
      { id: 'kuwo', name: '酷我音乐', short: '酷我', tagline: '高码率曲库直连', accent: '#ffb24a', search: true, stream: true, qualityNote: '在线音源在桌面客户端内可用。', initials: '酷' },
      { id: 'kugou', name: '酷狗音乐', short: '酷狗', tagline: '华语流行曲库', accent: '#4aa8ff', search: true, stream: true, qualityNote: '在线音源在桌面客户端内可用。', initials: '狗' },
      { id: 'qq', name: 'QQ 音乐', short: 'QQ音乐', tagline: '多线路完整音源', accent: '#31d07d', search: true, stream: true, qualityNote: '在线音源在桌面客户端内可用。', initials: 'Q' }
    ],
    search: async (q) => ({ query: q, providers: [], cached: false, at: Date.now() }),
    searchPlaylists: async () => ({ query: '', items: [], providers: [], cached: false }),
    importPlaylist: async () => ({ ok: false, reason: '请在桌面客户端内导入歌单' }),
    getImportedPlaylists: async () => [],
    refreshImportedPlaylist: async () => ({ ok: false, reason: '请在桌面客户端内刷新歌单' }),
    removeImportedPlaylist: async () => ({ ok: false, reason: '请在桌面客户端内管理歌单' }),
    resolveStream: async () => ({ ok: false, reason: '请在桌面客户端内使用在线取流' }),
    getDownloads: async () => [],
    getLyrics: async () => ({ ok: true, lines: [], instrumental: false, source: '' }),
    getTrackMedia: async (track) => ({ ok: true, cover: (track && track.cover) || '', artistImages: [], slides: (track && track.cover) ? [track.cover] : [] }),
    setPlayerState: async () => ({ ok: true }),
    downloadTrack: async () => ({ ok: false, reason: '请在桌面客户端内下载完整曲目' }),
    deleteDownload: async () => ({ ok: false, reason: '请在桌面客户端内管理下载' }),
    showItemInFolder: async () => false,
    pickImage: async () => ({ ok: false, canceled: true }),
    readDesktopWallpaper: async () => ({ ok: false, reason: '请在桌面客户端内读取当前桌面背景' }),
    onDownloadProgress: () => () => {},
    onDownloadStatus: () => () => {},
    getSettings: async () => ({ hasNeteaseCookie: false }),
    saveSettings: async () => ({ ok: true, hasNeteaseCookie: false }),
    getAppSettings: async () => ({ ok: true, version: '1.0.0', downloadDir: '', cacheDir: '', hideToTray: true, notifyDownload: true, hasNeteaseCookie: false, cacheStats: { files: 0, bytes: 0 }, playbackQuality: 'medium', downloadQuality: 'medium', autoNext: true, showTranslation: true, preventSleep: true, autoStart: false, lyricSize: 'standard' }),
    saveAppSettings: async () => ({ ok: false, reason: '请在桌面客户端内使用设置' }),
    chooseDirectory: async () => ({ ok: false, canceled: true }),
    clearAppCache: async () => ({ ok: true, cleared: { removedFiles: 0, freedBytes: 0 } }),
    openSettingsFolder: async () => false,
    onTrayCommand: () => () => {}, onNavigate: () => () => {}, quitApp: async () => true,
    openExternal: async (u) => { try { window.open(u, '_blank', 'noopener'); } catch (_) {} return true; },
    importDialog: async () => [], importPaths: async () => [], getPathForFile: () => ''
  };
  const api = window.sonora || fallbackApi;

  /* ----------------------------- 曲库映射 ----------------------------- */
  const demoByUid = new Map();
  DATA.tracks.forEach((t) => {
    demoByUid.set(`demo:${t.id}`, { ...t, uid: `demo:${t.id}`, id: t.id, source: 'demo', sourceName: '啾音乐原创曲库', isDemo: true, src: t.src, raw: t });
  });
  const demoUids = DATA.tracks.map((t) => `demo:${t.id}`);
  const demoOrderHot = ['neon-rain', 'midnight-drive', 'tidal-letters', 'cloud-radio', 'tangerine-dusk', 'stellar-lullaby'];

  function makeLocalTrack(raw) {
    return {
      ...raw, uid: raw.uid || raw.id, source: 'local', sourceName: '本地导入', isLocal: true, src: raw.audioUrl || raw.src,
      cover: '', title: raw.title || '未命名音频', artist: raw.artist || '本地音乐', album: raw.album || '',
      duration: Number(raw.duration) || 0, quality: raw.quality || { label: '本地音频', lossless: false, detail: '' },
    };
  }
  function makeDownloadedTrack(raw) {
    const originName = raw.originSourceName || ({ netease: '网易云音乐', kuwo: '酷我音乐', kugou: '酷狗音乐', qq: 'QQ 音乐' }[raw.originSource] || '在线音源');
    return {
      ...raw, uid: raw.uid, id: raw.originId || raw.id || raw.uid, source: 'local', sourceName: `已下载 · ${originName}`,
      isLocal: true, isDownloaded: true, src: raw.audioUrl || raw.src, cover: raw.cover || '',
      title: raw.title || '未命名音频', artist: raw.artist || '未知歌手', album: raw.album || '',
      duration: Number(raw.duration) || 0, quality: raw.quality || { label: '已下载音频', lossless: false, detail: '' },
      originSource: raw.originSource || '', originId: raw.originId || '', originSourceName: originName,
    };
  }
  function normalizeOnline(raw) {
    return { ...raw, uid: raw.uid || `${raw.source}-${raw.id}`, sourceName: raw.sourceName || ({ netease: '网易云音乐', kuwo: '酷我音乐', kugou: '酷狗音乐', qq: 'QQ 音乐' }[raw.source] || '在线音源') };
  }
  // 整页在线结果（最多 480 首 + 歌手页）同时进入播放队列时，用会话内内存池保存全部曲目；
  // state.onlineSaved 仍只持久化最近 80 首，避免 localStorage 膨胀，但不会再把大队列里前面的歌丢掉。
  const onlinePool = new Map();
  function rememberOnline(item) {
    if (!item || !item.uid || !item.id || !item.source) return '';
    const keep = {
      uid: item.uid, id: item.id, source: item.source, sourceName: item.sourceName, title: item.title, artist: item.artist,
      album: item.album || '', duration: Number(item.duration) || 0, cover: item.cover || '', qualityHint: item.qualityHint || '逐档探测',
      playable: item.playable !== false, hash: item.hash || '', hash320: item.hash320 || '', sqhash: item.sqhash || '', albumId: item.albumId || '', openUrl: item.openUrl || ''
    };
    onlinePool.set(keep.uid, keep);
    if (onlinePool.size > 1800) onlinePool.delete(onlinePool.keys().next().value);
    if (!state.onlineSaved.some((t) => t.uid === item.uid)) {
      state.onlineSaved.push(keep);
      if (state.onlineSaved.length > 80) state.onlineSaved.shift();
      saveStateSoon();
    }
    return item.uid;
  }
  function getBaseTrack(uid) {
    if (!uid) return null;
    if (demoByUid.has(uid)) return demoByUid.get(uid);
    const dl = ui.downloads.find((d) => d.uid === uid);
    if (dl) return makeDownloadedTrack(dl);
    const local = state.localTracks.find((t) => (t.uid || t.id) === uid);
    if (local) return makeLocalTrack(local);
    const online = state.onlineSaved.find((t) => t.uid === uid) || onlinePool.get(uid);
    if (online) return normalizeOnline(online);
    return null;
  }
  function allLibraryUids() {
    const seen = new Set();
    const out = [];
    for (const uid of [...demoUids, ...ui.downloads.map((t) => t.uid), ...state.localTracks.map((t) => t.uid || t.id), ...state.onlineSaved.map((t) => t.uid)]) {
      if (uid && !seen.has(uid) && getBaseTrack(uid)) { seen.add(uid); out.push(uid); }
    }
    return out;
  }
  function allLibraryTracks() { return allLibraryUids().map(getBaseTrack); }
  function visibleDemoUids() { const hidden = new Set(Array.isArray(state.hiddenDemo) ? state.hiddenDemo : []); return demoUids.filter((uid) => !hidden.has(uid)); }
  function demoPlayerTracks() { return visibleDemoUids().map((uid) => getBaseTrack(uid)).filter(Boolean); }

  /* ----------------------------- 播放器运行时 ----------------------------- */
  const audio = $('#audio');
  const streamRuntime = new Map();
  let qualityEpoch = 0;
  const player = {
    baseQueue: [], queue: [], index: 0, current: null, duration: 0,
    isPlaying: false, loading: false, hasStarted: false, switching: false,
    requestToken: 0, loadToken: 0, lyricsKey: '', lastLyricIndex: -1, muted: false,
    lyrics: { key: '', status: 'idle', lines: [], source: '', instrumental: false },
  };
  const ui = {
    route: 'home', param: null, playlistFilter: 'all', searchQuery: '', searchFilter: 'all',
    searchResults: null, searchLoading: false, searchError: null, searchToken: 0, searchCache: new Map(),
    searchMeta: null, importedPlaylists: [], playlistSearchResults: null, playlistSearchLoading: false, playlistSearchError: '', playlistSearchQuery: '', pickerTab: 'online', pickerImporting: '', artistCache: new Map(), artistToken: 0, onlineListContext: null,
    onlineIndex: new Map(), localSearchUids: [], providers: null, hasNeteaseCookie: false,
    importing: false, npOpen: false, queueOpen: false, npTab: 'lyrics', activeQueueEl: null,
    immersionOpen: false, apDraft: null, apBase: null, appSettings: null, settingsDraft: null, settingsBusy: false,
    downloads: [], downloadBusy: new Set(), batchActive: false, batchCancel: false, downloadRequestSeq: 0,
    trackMedia: new Map(), fullLyricsOpen: false, fullLyricsSlides: [], fullLyricsSlideIdx: 0, fullLyricsTimer: 0,
    fullLyricsTrackKey: '', fullLyricsLayer: 0, fullLyricsToken: 0, libSelection: new Set(), qualityMenuOpen: false,
    refreshBusy: false,
  };
  let appInfo = { version: '1.0.0' };
  let lastPlayerStateSent = null;

  const QUALITY_CHOICES = [
    { id: 'standard', name: '标准', short: '标准 128k', sub: '128k · 轻量省流量', desc: '优先 128k MP3，适合外放与背景听歌' },
    { id: 'medium', name: '中等', short: '中等 320k', sub: '320k · 默认品质', desc: '优先高码率 320k，日常听歌的均衡选择' },
    { id: 'high', name: '高品质', short: '高品质 FLAC', sub: 'FLAC 无损', desc: '优先无损 FLAC，保留更多声音细节' },
    { id: 'lossless', name: '无损', short: '无损 · 最高音质', sub: 'FLAC · 母带优先', desc: '优先无损并筛选更高采样率与位深的版本' },
  ];
  function normalizeTierValue(v, fallback = 'medium') { const s = String(v || '').toLowerCase(); return QUALITY_CHOICES.some((x) => x.id === s) ? s : fallback; }
  function qualityChoice(tier) { const id = normalizeTierValue(tier); return QUALITY_CHOICES.find((x) => x.id === id) || QUALITY_CHOICES[1]; }
  function currentPlaybackQuality() { return normalizeTierValue(ui.appSettings && ui.appSettings.playbackQuality, 'medium'); }
  function currentDownloadQuality() { return normalizeTierValue(ui.appSettings && ui.appSettings.downloadQuality, 'medium'); }
  function translationsEnabled() { return !ui.appSettings || ui.appSettings.showTranslation !== false; }
  function autoNextEnabled() { return !ui.appSettings || ui.appSettings.autoNext !== false; }
  function lyricScaleValue() { const s = ui.appSettings && ui.appSettings.lyricSize; return s === 'xlarge' ? 1.26 : s === 'large' ? 1.13 : 1; }
  function applyPreferenceClasses() {
    try {
      document.documentElement.style.setProperty('--lyric-scale', String(lyricScaleValue()));
      document.documentElement.dataset.lyricSize = (ui.appSettings && ui.appSettings.lyricSize) || 'standard';
    } catch (_) {}
  }

  function runtimeValid(uid) {
    const rt = streamRuntime.get(uid);
    return rt && (!rt.expiresAt || rt.expiresAt > Date.now() + 8000) ? rt : null;
  }
  function getPlayerTrack(uid) {
    const base = getBaseTrack(uid);
    if (!base) return null;
    if (base.source === 'demo' || base.source === 'local') return { ...base, src: base.src || base.audioUrl };
    const rt = runtimeValid(uid);
    if (rt) return { ...base, src: rt.url, quality: rt.quality || base.quality, isTrial: !!rt.trial, resolved: true };
    return base;
  }

  function qualityClass(q) {
    if (!q) return 'q-probe';
    if (q.trial) return 'q-trial';
    if (q.lossless) {
      const s = `${q.label || ''} ${q.level || ''}`;
      if ((q.bitDepth && q.bitDepth >= 24) || /母带|Hi-?Res|jymaster|hires|master/i.test(s)) return 'q-master';
      return 'q-lossless';
    }
    if ((Number(q.bitrate) || 0) >= 256000 || /320/.test(q.label || '')) return 'q-high';
    return 'q-standard';
  }
  function qualityBadge(q, hint = '逐档探测') {
    if (!q) return `<span class="q-badge q-probe">${ICONS.sparkle}<span>${esc(hint)}</span></span>`;
    return `<span class="q-badge ${qualityClass(q)}" title="${esc(q.detail || q.label || '')}">${ICONS.sparkle}<span>${esc(q.label || '在线音源')}</span></span>`;
  }
  function qualityShort(q, base) {
    if (!q) return base && /在线|QQ|酷我|酷狗|网易/.test(base.sourceName || '') ? '在线音源' : '音质';
    if (q.trial) return '试听';
    if (q.lossless) return /母带|Hi-?Res|jymaster|hires/i.test(`${q.label || ''} ${q.level || ''}`) ? '母带' : '无损';
    const m = /(\d{2,3})k/.exec(q.label || '');
    return m ? `${m[1]}k` : '在线';
  }
  function shortQualityMain(q, base) {
    if (!q) return { main: base && base.source !== 'demo' && base.source !== 'local' ? '在线音源' : '音质', sub: '播放时自动探测' };
    if (q.trial) return { main: q.label || '试听片段', sub: q.detail || '平台返回的试听片段' };
    if (q.lossless && /母带/.test(q.label || '') && q.bitDepth >= 24) {
      return { main: '母带', sub: [q.bitDepth ? `${q.bitDepth}bit` : '', q.sampleRate ? `${Math.round(q.sampleRate / 1000)}kHz` : ''].filter(Boolean).join(' / ') || (q.detail || 'FLAC') };
    }
    if (q.lossless && /Hi-?Res/i.test(q.label || '')) {
      return { main: 'Hi-Res', sub: [q.bitDepth ? `${q.bitDepth}bit` : '', q.sampleRate ? `${Math.round(q.sampleRate / 1000)}kHz` : ''].filter(Boolean).join(' / ') || (q.detail || 'FLAC') };
    }
    const main = q.label.replace(/^母带\s*·\s*/, '母带');
    return { main, sub: q.detail || [q.bitDepth ? `${q.bitDepth}bit` : '', q.sampleRate ? `${Math.round(q.sampleRate / 100) / 10}kHz` : ''].filter(Boolean).join(' / ') || '在线流' };
  }
  function qualityThemeClass(q, base) {
    if (q && q.trial) return 'is-trial';
    if ((!q && base && base.source !== 'demo' && base.source !== 'local') || (q && !q.lossless && base && base.source !== 'demo' && base.source !== 'local')) return 'is-online';
    return '';
  }

  function recordRecent(uid) {
    state.recent = [{ uid, playedAt: Date.now() }, ...state.recent.filter((r) => r.uid !== uid)].slice(0, 40);
    saveStateSoon();
  }
  function persistQueue() {
    state.lastQueue = player.baseQueue.slice(0, 100);
    state.lastUid = player.current ? player.current.uid : null;
    saveState();
  }
  function streamResolvePayload(base, fast) {
    return {
      source: base.source, id: base.id, uid: base.uid || '', title: base.title, artist: base.artist, album: base.album || '', duration: base.duration,
      cover: base.cover || '', hash: base.hash || '', hash320: base.hash320 || '', sqhash: base.sqhash || '', albumId: base.albumId || '', openUrl: base.openUrl || '', fast: !!fast,
      quality: currentPlaybackQuality(),
    };
  }
  const prefetching = new Set();
  function prefetchOnlineBase(base) {
    if (!base || base.source === 'demo' || base.source === 'local' || base.isLocal || runtimeValid(base.uid) || prefetching.has(base.uid)) return;
    prefetching.add(base.uid);
    const epoch = qualityEpoch;
    api.resolveStream(streamResolvePayload(base, true)).then((res) => {
      if (epoch !== qualityEpoch) return;
      if (res && res.ok && res.url && !runtimeValid(base.uid)) {
        streamRuntime.set(base.uid, { url: res.url, quality: res.quality || null, trial: false, expiresAt: Date.now() + Math.max(60, Number(res.expiresIn) || 240) * 1000, fullVerified: true });
        if (state.route === 'search' && ui.onlineIndex.has(base.uid)) updateRowQuality(base.uid, res.quality);
      }
    }).catch(() => {}).finally(() => prefetching.delete(base.uid));
  }
  function prefetchUpcoming() {
    if (!player.queue.length || !player.current) return;
    const n = player.queue.length; if (n < 2) return;
    for (const off of [1, 2, 3]) {
      const uid = player.queue[(Math.max(0, player.index) + off) % n];
      if (!uid || uid === player.current.uid) continue;
      const b = getBaseTrack(uid);
      if (b && b.source !== 'demo' && b.source !== 'local' && !b.isLocal) prefetchOnlineBase(b);
    }
  }
  async function resolveOnlineBase(base) {
    const epoch = qualityEpoch;
    const res = await api.resolveStream(streamResolvePayload(base, true));
    if (epoch !== qualityEpoch) return { ok: false, reason: '播放品质已切换' };
    if (res && res.ok && res.url) {
      const rt = { url: res.url, quality: res.quality || null, trial: false, expiresAt: Date.now() + Math.max(60, Number(res.expiresIn) || 300) * 1000, fullVerified: true };
      streamRuntime.set(base.uid, rt);
    }
    return res || { ok: false, reason: '在线音源暂未返回可用地址' };
  }
  async function preparePlayable(base) {
    if (!base) return null;
    if (base.source === 'demo' || base.source === 'local' || base.isLocal) {
      const src = base.source === 'demo' ? base.src : (base.src || base.audioUrl);
      if (!src) return null;
      return { ...base, src };
    }
    const rt = runtimeValid(base.uid);
    if (rt) {
      if (rt.quality) updateRowQuality(base.uid, rt.quality);
      return { ...base, src: rt.url, quality: rt.quality || base.quality, isTrial: !!rt.trial, resolved: true };
    }
    const res = await resolveOnlineBase(base);
    if (!res.ok) {
      toast(res.reason || '未找到完整曲目音源', 'error');
      return null;
    }
    const rt2 = runtimeValid(base.uid);
    if (rt2 && rt2.quality) updateRowQuality(base.uid, rt2.quality);
    return { ...base, src: rt2.url, quality: rt2.quality || base.quality, isTrial: !!rt2.trial, resolved: true };
  }

  function downloadedForOrigin(source, id) {
    if (!source || id == null) return null;
    return ui.downloads.find((d) => d.originSource === source && String(d.originId) === String(id)) || null;
  }
  async function refreshDownloads() {
    try {
      const list = await api.getDownloads();
      ui.downloads = Array.isArray(list) ? list : [];
    } catch (_) { ui.downloads = []; }
    updateSidebarCounts();
    updateDownloadButtons();
    if (state.route === 'downloads') renderDownloads();
  }

  /* ----------------------------- 最高清封面 / 歌手写真 / 全屏歌词素材 ----------------------------- */
  let trackMediaSeq = 0;
  async function ensureTrackMedia(track, opts = {}) {
    if (!track) return null;
    const key = trackMediaKey(track);
    const cached = ui.trackMedia.get(key);
    if (cached && !opts.force) return cached;
    const seq = ++trackMediaSeq;
    try {
      const payload = {
        uid: track.uid || '', id: track.originId || track.id || '', source: track.originSource || track.source || '',
        originSource: track.originSource || '', originId: track.originId || '', title: track.title || '', artist: track.artist || '',
        album: track.album || '', cover: track.cover || '',
      };
      const res = api.getTrackMedia ? await api.getTrackMedia(payload, { force: !!opts.force }) : null;
      if (seq < (trackMediaSeq - 6)) return cached || null;
      if (res && res.ok !== false) {
        const slides = Array.isArray(res.slides) && res.slides.length ? res.slides.filter(Boolean) : (res.cover ? [res.cover] : []);
        const media = { cover: res.cover || track.cover || '', artistImages: Array.isArray(res.artistImages) ? res.artistImages.filter(Boolean) : [], slides, artist: res.artist || track.artist || '', album: res.album || track.album || '', fetchedAt: Date.now() };
        ui.trackMedia.set(key, media);
        if (ui.trackMedia.size > 80) ui.trackMedia.delete(ui.trackMedia.keys().next().value);
        if (player.current && trackMediaKey(player.current) === key) {
          applyTrackMediaToPlayer();
        }
        return media;
      }
    } catch (_) {}
    return cached || null;
  }
  function applyTrackMediaToPlayer() {
    const cur = player.current; if (!cur) return;
    const cover = coverSrc(cur);
    const dc = $('#dockCover'); if (dc) dc.src = cover;
    const npc = $('#npCover'); if (npc) npc.src = cover;
    const nic = $('#npInfoCover'); if (nic) nic.src = cover;
    const bd = $('#npBackdrop'); if (bd) bd.style.backgroundImage = `url("${String(cover).replace(/"/g, '%22')}")`;
    if (ui.npOpen) {
      const tag = $('#npFloatingTag span:last-child'); if (tag) tag.textContent = cur.source === 'demo' ? '24bit / 96kHz · 原创母带' : (cur.quality ? `${cur.quality.label} · 最高清封面` : '最高清封面 · 在线音源');
    }
    if (ui.queueOpen) renderQueue();
    if (ui.fullLyricsOpen) updateFullLyricsVisuals(cur);
  }

  /* ----------------------------- 播放控制 ----------------------------- */
  function setLoading(on) {
    player.loading = !!on;
    $('#playSpinner').hidden = !on;
    $('#playIcon').style.display = on ? 'none' : '';
    $('#npSpinner').hidden = !on;
    $('#npPlayIcon').style.display = on ? 'none' : '';
    $('#btnPlay').classList.toggle('is-loading', !!on);
    $('#npPlay').classList.toggle('is-loading', !!on);
  }
  function setPlayingUI(on) {
    player.isPlaying = !!on;
    const appEl = $('#app');
    appEl.classList.toggle('is-playing', !!on);
    appEl.classList.toggle('is-paused', !on);
    const np = $('#nowPlaying');
    np.classList.toggle('is-playing', !!on);
    np.classList.toggle('is-paused-theme', !on);
    $('#playIcon').innerHTML = ICONS[on ? 'pause' : 'play'];
    $('#npPlayIcon').innerHTML = ICONS[on ? 'pause' : 'play'];
    $('#playIcon').style.display = player.loading ? 'none' : '';
    $('#npPlayIcon').style.display = player.loading ? 'none' : '';
    $('#btnPlay').classList.toggle('is-playing', !!on);
    $('#npPlay').classList.toggle('is-playing', !!on);
    $('#btnPlay').setAttribute('aria-label', on ? '暂停' : '播放');
    $('#npPlay').setAttribute('aria-label', on ? '暂停' : '播放');
    // 更新首页 continue 按钮图标（仅当卡片展示的正是当前曲目）
    const cc = $('.continue-card');
    const ccBtn = cc ? $('.cc-play', cc) : null;
    if (ccBtn && player.current && cc.dataset.ccUid === player.current.uid) {
      ccBtn.innerHTML = ICONS[on ? 'pause' : 'play'];
      ccBtn.setAttribute('aria-label', on ? '暂停' : '继续播放');
    }
    updateImmersionChrome();
    if (ui.fullLyricsOpen) updateFullLyricsChrome();
    if (api.setPlayerState && lastPlayerStateSent !== !!on) {
      lastPlayerStateSent = !!on;
      try { const p = api.setPlayerState(!!on); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
  }
  function updateModeUI() {
    const sh = state.shuffle;
    ['btnShuffle', 'npShuffle'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.toggle('active', sh); });
    const repIcon = state.repeat === 'one' ? ICONS.repeatOne : ICONS.repeat;
    ['btnRepeat', 'npRepeat'].forEach((id) => {
      const el = document.getElementById(id); if (!el) return;
      el.classList.toggle('active', state.repeat !== 'off');
      el.innerHTML = repIcon;
      el.title = state.repeat === 'all' ? '列表循环' : state.repeat === 'one' ? '单曲循环' : '循环关闭';
    });
  }
  function applyVolume() {
    audio.volume = clamp(state.volume, 0, 1);
    audio.muted = !!state.muted;
    const pct = state.muted ? 0 : Math.round(state.volume * 100);
    $('#volumeBar').value = pct;
    $('#volumeFill').style.width = `${pct}%`;
    $('#btnMute').innerHTML = (state.muted || state.volume <= 0.001) ? ICONS.volumeX : ICONS.volume;
    $('#btnMute').title = state.muted ? '取消静音' : '静音';
  }
  function seekBy(delta) {
    if (!player.current || !player.hasStarted) return;
    const d = player.duration || audio.duration || player.current.duration || 0;
    if (!d) return;
    audio.currentTime = clamp((audio.currentTime || 0) + delta, 0, Math.max(0, d - 0.2));
  }

  async function startPlayback(playable, opts = {}) {
    const token = player.requestToken;
    const autoplay = opts.autoplay !== false;
    const startAt = Math.max(0, Number(opts.startAt) || 0);
    player.current = playable;
    player.duration = Number(playable.duration) || 0;
    player.retried = false;
    player.hasStarted = true;
    player.lyricsKey = '';
    player.lastLyricIndex = -1;
    setLoading(true);
    player.switching = true;
    audio.src = playable.src;
    audio.load();
    applyVolume();
    player.switching = false;
    updatePlayerUI(playable);
    ensureLyrics(playable);
    ensureTrackMedia(playable).catch(() => {});
    if (ui.queueOpen) renderQueue(); else ui.queueDirty = true;
    // 不等音频缓冲完成就并行预取后面几首在线曲目，让手动/自动切歌尽早命中缓存
    setTimeout(prefetchUpcoming, 0);
    refreshContinueCard();
    syncTrackRows();
    recordRecent(playable.uid);
    persistQueue();
    updateTimeUI(startAt, player.duration);
    if (startAt > 0) {
      let applied = false;
      const apply = () => {
        if (applied) return; applied = true;
        try {
          const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : player.duration;
          audio.currentTime = clamp(startAt, 0, Math.max(0, d - 0.8));
        } catch (_) {}
      };
      if (audio.readyState >= 1) apply(); else audio.addEventListener('loadedmetadata', apply, { once: true });
    }
    if (autoplay) {
      try {
        await audio.play();
      } catch (err) {
        if (token !== player.requestToken) return false;
        setLoading(false);
        setPlayingUI(false);
        const msg = String(err && err.message ? err.message : err);
        if (!/abort|interrupted by a new load/i.test(msg)) toast(`播放启动失败：${msg}`, 'error');
        return false;
      }
    }
    setLoading(false);
    return true;
  }

  async function playCollection(refs, startIndex = 0, opts = {}) {
    const list = (refs || []).filter((uid) => getBaseTrack(uid));
    if (!list.length) { toast('播放队列为空', 'info'); return false; }
    const start = clamp(startIndex, 0, list.length - 1);
    const startUid = list[start];
    const base = getBaseTrack(startUid);
    if (!base) return false;
    const token = ++player.requestToken;
    setLoading(true);
    const playable = await preparePlayable(base);
    if (token !== player.requestToken) return false;
    if (!playable) { setLoading(false); return false; }
    if (opts.shuffleAll) { state.shuffle = true; saveState(); updateModeUI(); }
    player.baseQueue = list.slice();
    if (state.shuffle) {
      const rest = shuffleArray(list.filter((uid) => uid !== startUid));
      player.queue = [startUid, ...rest];
    } else {
      player.queue = list.slice();
    }
    player.index = Math.max(0, player.queue.indexOf(startUid));
    const ok = await startPlayback(playable, { autoplay: opts.autoplay !== false, startAt: opts.startAt || 0 });
    if (!ok) setLoading(false);
    return ok;
  }

  async function playIndex(i, opts = {}) {
    if (!player.queue.length) return false;
    const idx = ((i % player.queue.length) + player.queue.length) % player.queue.length;
    const uid = player.queue[idx];
    const base = getBaseTrack(uid);
    if (!base) { toast('曲目已不在曲库中', 'error'); return false; }
    const token = ++player.requestToken;
    setLoading(true);
    const playable = await preparePlayable(base);
    if (token !== player.requestToken) return false;
    if (!playable) { setLoading(false); return false; }
    player.index = idx;
    return await startPlayback(playable, { autoplay: opts.autoplay !== false, startAt: opts.startAt || 0 });
  }

  async function togglePlay() {
    if (player.loading) return;
    if (player.hasStarted && audio.src && player.current && player.current.src) {
      if (audio.paused) {
        try { await audio.play(); } catch (err) { toast(`播放启动失败：${err.message || err}`, 'error'); }
      } else audio.pause();
      return;
    }
    const uid = player.queue[player.index] || state.lastUid || demoUids[0];
    const base = getBaseTrack(uid) || getBaseTrack(demoUids[0]);
    if (!base) return;
    const saved = state.lastPlayed && state.lastPlayed.uid === base.uid ? Number(state.lastPlayed.progress) || 0 : (player.current && player.current.uid === base.uid ? player.current._resume || 0 : 0);
    const token = ++player.requestToken;
    setLoading(true);
    const playable = await preparePlayable(base);
    if (token !== player.requestToken) return;
    if (!playable) { setLoading(false); return; }
    await startPlayback(playable, { autoplay: true, startAt: saved });
  }

  async function next(auto = false) {
    if (!player.queue.length) return;
    if (auto && state.repeat === 'one') {
      audio.currentTime = 0;
      try { await audio.play(); } catch (_) {}
      return;
    }
    const attempts = auto ? player.queue.length : 1;
    let idx = player.index;
    for (let k = 0; k < attempts; k++) {
      idx = idx + 1;
      if (idx >= player.queue.length) {
        if (auto && state.repeat !== 'all') { setPlayingUI(false); return; }
        idx = 0;
      }
      const ok = await playIndex(idx, { autoplay: true });
      if (ok) return;
    }
    if (auto) setPlayingUI(false);
  }

  async function prev() {
    if (!player.queue.length) return;
    if (player.hasStarted && audio.currentTime > 3 && player.current) { audio.currentTime = 0; return; }
    let idx = player.index - 1;
    if (idx < 0) idx = player.queue.length - 1;
    await playIndex(idx, { autoplay: true });
  }

  function toggleShuffle() {
    state.shuffle = !state.shuffle;
    saveState();
    const currentUid = player.current ? player.current.uid : null;
    if (state.shuffle) {
      const base = player.baseQueue.length ? player.baseQueue : (player.queue.length ? player.queue : demoUids);
      const rest = currentUid ? base.filter((uid) => uid !== currentUid) : base;
      player.queue = currentUid ? [currentUid, ...shuffleArray(rest)] : shuffleArray(rest);
      player.baseQueue = base.slice();
      player.index = player.queue.indexOf(currentUid);
      if (player.index < 0) player.index = 0;
    } else {
      const base = player.baseQueue.length ? player.baseQueue : demoUids.slice();
      player.queue = base.slice();
      player.index = currentUid ? Math.max(0, player.queue.indexOf(currentUid)) : Math.min(player.index, player.queue.length - 1);
    }
    updateModeUI();
    renderQueue();
    persistQueue();
    toast(state.shuffle ? '随机播放已开启' : '随机播放已关闭，恢复列表顺序', 'info');
  }
  function cycleRepeat() {
    state.repeat = state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off';
    saveState();
    updateModeUI();
    toast(state.repeat === 'all' ? '列表循环' : state.repeat === 'one' ? '单曲循环' : '循环播放已关闭', 'info');
  }

  audio.addEventListener('play', () => { setLoading(false); setPlayingUI(true); });
  audio.addEventListener('pause', () => { setPlayingUI(false); saveLastPlayed(true); });
  audio.addEventListener('playing', () => { setLoading(false); setPlayingUI(true); });
  audio.addEventListener('waiting', () => { if (player.hasStarted && !audio.paused) setLoading(true); });
  audio.addEventListener('loadedmetadata', () => {
    if (!player.current) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) { player.duration = audio.duration; updateTimeUI(audio.currentTime || 0, player.duration); updateNpInfoDuration(); }
  });
  audio.addEventListener('durationchange', () => {
    if (player.current && Number.isFinite(audio.duration) && audio.duration > 0) { player.duration = audio.duration; updateTimeUI(audio.currentTime || 0, player.duration); }
  });
  audio.addEventListener('timeupdate', () => {
    if (!player.current) return;
    updateTimeUI(audio.currentTime || 0, player.duration || audio.duration || player.current.duration || 0);
    const now = Date.now();
    if (now - (player.lastSaveTs || 0) > 3500) { player.lastSaveTs = now; saveLastPlayed(true); refreshContinueCard(); }
  });
  audio.addEventListener('ended', () => {
    if (state.repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return; }
    if (autoNextEnabled()) next(true);
    else { setPlayingUI(false); setLoading(false); saveLastPlayed(true); toast('已播放完毕 · 自动播放下一首已关闭', 'info', 2200); }
  });
  audio.addEventListener('error', async () => {
    if (player.switching || !player.current) return;
    const cur = player.current;
    if (cur.source !== 'demo' && cur.source !== 'local' && !player.retried) {
      player.retried = true;
      streamRuntime.delete(cur.uid);
      const base = getBaseTrack(cur.uid);
      if (base) {
        toast('音频地址已过期，正在重新获取…', 'info');
        const token = player.requestToken;
        setLoading(true);
        const res = await resolveOnlineBase(base);
        if (token !== player.requestToken) return;
        if (res.ok) {
          const rt = runtimeValid(base.uid);
          const playable = { ...base, src: rt.url, quality: rt.quality || base.quality, isTrial: !!rt.trial, resolved: true };
          const at = audio.currentTime || 0;
          player.current = playable;
          updatePlayerUI(playable);
          player.switching = true; audio.src = playable.src; audio.load(); player.switching = false;
          try { audio.currentTime = at; } catch (_) {}
          try { await audio.play(); } catch (_) { setLoading(false); setPlayingUI(false); toast('音频加载失败，请切换其他曲目', 'error'); }
          return;
        }
      }
    }
    setLoading(false);
    setPlayingUI(false);
    toast('音频加载失败，请稍后重试或切换其他曲目', 'error');
  });

  function saveLastPlayed(force = false) {
    if (!player.current || !player.hasStarted) return;
    const t = Number(audio.currentTime) || 0;
    state.lastPlayed = { uid: player.current.uid, progress: Math.max(0, Math.floor(t)), duration: Math.floor(player.duration || player.current.duration || 0), at: Date.now() };
    if (force) saveStateSoon();
  }

  /* ----------------------------- 顶部 / 侧边 / 播放器界面 ----------------------------- */
  function updateSidebarCounts() {
    const lc = $('#likeCount');
    if (lc) lc.textContent = String(state.favorites.length);
    const loc = $('#localCount');
    if (loc) { loc.textContent = String(state.localTracks.length); loc.style.visibility = state.localTracks.length ? 'visible' : 'hidden'; }
    const dc = $('#downloadCount');
    if (dc) { dc.textContent = String(ui.downloads.length); dc.style.visibility = ui.downloads.length ? 'visible' : 'hidden'; }
    const sc = $('#sourceCount');
    if (sc && ui.providers) sc.textContent = String(ui.providers.length);
  }
  function setActiveNav(route) {
    const map = { home: 'home', playlist: '', appearance: '', settings: '', favorites: 'favorites', recent: 'recent', local: 'local', downloads: 'downloads' };
    const target = map[route] || '';
    $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.route === target));
  }
  function updateHistoryButtons() {
    $('#btnBack').disabled = historyIndex <= 0;
    $('#btnForward').disabled = historyIndex >= historyEntries.length - 1;
  }
  function updateQualityUI(base, q) {
    const qual = q || (base && base.quality) || null;
    const pref = currentPlaybackQuality(); const prefChoice = qualityChoice(pref);
    const shortMain = shortQualityMain(qual, base);
    const dockMain = $('#dockQualityMain'), dockSub = $('#dockQualitySub');
    if (qual) {
      dockMain.textContent = shortMain.main;
      dockSub.textContent = shortMain.sub;
    } else if (base && base.source === 'demo') {
      dockMain.textContent = '母带'; dockSub.textContent = '24bit / 96kHz';
    } else if (base && base.source === 'local') {
      dockMain.textContent = '本地音频'; dockSub.textContent = '本地文件';
    } else {
      dockMain.textContent = prefChoice.short; dockSub.textContent = '播放品质 · ' + prefChoice.sub;
    }
    const dq = $('#dockQuality');
    dq.classList.toggle('is-online', qualityThemeClass(qual, base) === 'is-online');
    dq.classList.toggle('is-trial', qualityThemeClass(qual, base) === 'is-trial');
    $('#dockQualityDot').textContent = qual ? qualityShort(qual, base) : (base && base.source === 'demo' ? '母带' : base && base.source === 'local' ? '本地' : prefChoice.name);
    const npBadge = $('#npQualityBadge');
    npBadge.textContent = qual ? (qual.label || '在线音源') : '在线音源 · 待探测';
    npBadge.classList.toggle('is-online', qualityThemeClass(qual, base) === 'is-online');
    npBadge.classList.toggle('is-trial', qualityThemeClass(qual, base) === 'is-trial');
    if (!qual) $('#npFooterQuality').textContent = `在线音源 · 播放品质 ${prefChoice.short} · 播放时按档匹配`;
    else {
      const codec = String(qual.codec || '');
      const detail = String(qual.detail || '');
      $('#npFooterQuality').textContent = detail && codec && !detail.toUpperCase().includes(codec.toUpperCase()) ? `${codec} · ${detail}` : (detail || [codec, qual.label].filter(Boolean).join(' · ') || '在线音源');
    }
    if (ui.qualityMenuOpen) syncQualityMenu();
  }
  function renderQualityMenu() {
    const box = $('#qualityMenu'); if (!box) return;
    const cur = currentPlaybackQuality();
    box.innerHTML = `<div class="qm-head"><span>播放品质</span><small>当前 ${esc(qualityChoice(cur).short)}</small></div><div class="qm-list">${QUALITY_CHOICES.map((t) => `<button class="qm-item ${t.id === cur ? 'active' : ''}" data-action="pick-playback-quality" data-quality="${t.id}" role="menuitemradio" aria-checked="${t.id === cur}"><span class="qm-ico">${t.id === cur ? ICONS.check : ''}</span><span class="qm-text"><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span><em>${esc(t.sub)}</em></button>`).join('')}</div><div class="qm-foot">${ICONS.info}<span>下载与缓存品质在「设置 → 音质偏好」中调整</span></div>`;
    hydrateIcons(box);
  }
  function syncQualityMenu() { const box = $('#qualityMenu'); if (!box) return; const cur = currentPlaybackQuality(); $$('.qm-item', box).forEach((b) => { const on = b.dataset.quality === cur; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); const ico = $('.qm-ico', b); if (ico) ico.innerHTML = on ? ICONS.check : ''; }); const small = $('.qm-head small', box); if (small) small.textContent = `当前 ${qualityChoice(cur).short}`; }
  function openQualityMenu() {
    ui.qualityMenuOpen = true; renderQualityMenu();
    const box = $('#qualityMenu'); if (box) box.classList.remove('hidden');
    const dq = $('#dockQuality'); if (dq) dq.classList.add('is-open');
    if (box && dq) {
      try {
        const r = dq.getBoundingClientRect(); const w = Math.min(352, window.innerWidth - 24);
        box.style.width = `${w}px`;
        box.style.left = `${Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
        box.style.bottom = `${Math.max(12, window.innerHeight - r.top + 12)}px`;
      } catch (_) {}
    }
  }
  function closeQualityMenu() {
    ui.qualityMenuOpen = false; const box = $('#qualityMenu'); if (box) box.classList.add('hidden');
    const dq = $('#dockQuality'); if (dq) dq.classList.remove('is-open');
  }
  async function reloadCurrentForQuality() {
    const cur = player.current; if (!cur) return;
    const base = getBaseTrack(cur.uid); if (!base) return;
    const wasPlaying = !audio.paused; const at = Number(audio.currentTime) || 0;
    qualityEpoch++; streamRuntime.clear(); prefetching.clear();
    const token = ++player.requestToken; setLoading(true);
    const playable = await preparePlayable(base);
    if (token !== player.requestToken || !player.current || player.current.uid !== base.uid) return;
    if (!playable) { setLoading(false); return; }
    player.current = playable; player.duration = Number(playable.duration) || player.duration; player.retried = false; player.hasStarted = true;
    player.switching = true; audio.src = playable.src; audio.load(); player.switching = false;
    updatePlayerUI(playable);
    const apply = () => { const d = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : player.duration; try { audio.currentTime = clamp(at, 0, Math.max(0, d - 0.5)); } catch (_) {} };
    if (audio.readyState >= 1) apply(); else audio.addEventListener('loadedmetadata', apply, { once: true });
    ensureTrackMedia(playable).catch(() => {});
    if (ui.queueOpen) renderQueue(); else ui.queueDirty = true;
    if (wasPlaying) { try { await audio.play(); } catch (_) { setLoading(false); } }
    else setLoading(false);
    setTimeout(prefetchUpcoming, 0);
  }
  async function setPlaybackQuality(tier) {
    const next = normalizeTierValue(tier); const prev = currentPlaybackQuality();
    closeQualityMenu();
    if (next === prev) return;
    const res = await api.saveAppSettings({ playbackQuality: next });
    if (!res || !res.ok) { toast((res && res.reason) || '播放品质保存失败', 'error'); return; }
    ui.appSettings = { ...(ui.appSettings || {}), ...(res.settings || {}), playbackQuality: next };
    if (ui.settingsDraft) ui.settingsDraft.playbackQuality = next;
    updateQualityUI(player.current, player.current && player.current.quality);
    if (state.route === 'settings') { if (ui.settingsDraft) updateSettingsDirtyUI(); }
    const cur = player.current;
    const online = cur && cur.source !== 'demo' && cur.source !== 'local' && !cur.isLocal && !cur.isDownloaded && player.hasStarted;
    if (online) {
      toast(`播放品质切换为「${qualityChoice(next).short}」，正在重新匹配当前歌曲…`, 'info', 2200);
      await reloadCurrentForQuality();
    } else {
      toast(`播放品质已切换为「${qualityChoice(next).short}」${cur && (cur.isDownloaded || cur.source === 'demo') ? '（本地曲目保持原音质）' : ''}`, 'success', 2400);
    }
  }
  function refreshLikeUI() {
    const cur = player.current;
    const liked = cur && state.favorites.includes(cur.uid);
    $('#dockLike').classList.toggle('liked', !!liked);
    $('#npLike').classList.toggle('liked', !!liked);
    $$('[data-like-uid]').forEach((el) => el.classList.toggle('liked', state.favorites.includes(el.dataset.likeUid)));
    updateSidebarCounts();
  }
  function toggleLike(uid) {
    if (!uid) return;
    const base = getBaseTrack(uid);
    if (!base) return;
    const idx = state.favorites.indexOf(uid);
    let liked;
    if (idx >= 0) { state.favorites.splice(idx, 1); liked = false; }
    else {
      if (base.source !== 'demo' && base.source !== 'local') rememberOnline(base);
      state.favorites.unshift(uid); liked = true;
    }
    saveState();
    refreshLikeUI();
    syncTrackRows();
    if (state.route === 'favorites') renderRoute();
    toast(liked ? `已加入我的收藏 · ${base.title}` : `已取消收藏 · ${base.title}`, liked ? 'success' : 'info');
  }

  function updatePlayerUI(cur) {
    if (!cur) return;
    const p = getPalette(cur);
    const cover = coverSrc(cur);
    $('#dockCover').src = cover;
    $('#dockTitle').textContent = cur.title || '未命名曲目';
    $('#dockArtistBtn').textContent = `${cur.artist || '未知歌手'}${cur.album ? ` · ${cur.album}` : ''}`;
    $('#npCover').src = cover;
    $('#npInfoCover').src = cover;
    $('#npTitle').textContent = cur.title || '未命名曲目';
    $('#npEn').textContent = cur.en || (cur.source === 'demo' ? '' : cur.album || (cur.isDownloaded ? 'Downloaded · Complete Track' : (cur.isLocal ? 'Local File' : `${cur.sourceName || '在线音源'} · Complete Track`)));
    $('#npHeaderAlbum').textContent = cur.album || cur.title || '';
    $('#npEyebrow').textContent = cur.source === 'demo' ? `TRACK ${pad2(cur.raw?.trackNo || 1)} · 啾音乐原创曲库` : cur.isDownloaded ? 'DOWNLOADED · 已下载完整版' : cur.source === 'local' ? 'LOCAL FILE · 本地导入' : `${cur.sourceName || '在线音源'} · 多线路完整音源`;
    const np = $('#nowPlaying');
    np.style.setProperty('--track-color', p.c1);
    np.style.setProperty('--track-color2', p.c2);
    np.style.setProperty('--track-glow', p.glow);
    $('#npBackdrop').style.backgroundImage = `url("${String(cover).replace(/"/g, '%22')}")`;
    $('#npHalo').style.setProperty('--track-glow', p.glow);
    $('#npVinylLabel').innerHTML = `<span>${esc((cur.title || '啾音乐').slice(0, 6))}</span>`;
    const q = cur.quality || null;
    $('#npFloatingText').textContent = cur.source === 'demo' ? '24bit / 96kHz · 原创母带' : cur.isDownloaded ? `${q ? q.label : '已下载音频'} · 本地离线` : cur.isLocal ? `${q ? q.label : '本地音频'} · 本地文件` : (q ? `${q.label} · 完整音源` : '在线音源 · 多线路取链');
    $('#npFooterSource').textContent = cur.source === 'demo' ? '啾音乐原创曲库 · 离线母带' : cur.isDownloaded ? `我的下载 · ${cur.originSourceName || '完整曲目'} · 本地离线` : cur.source === 'local' ? `本地导入 · ${cur.filename || cur.title}` : `${cur.sourceName || '在线音源'} · 多平台完整音源`;
    const metaHtml = [];
    metaHtml.push(`<span class="meta-chip">${ICONS.mic}<span>${esc(cur.artist || '未知歌手')}</span></span>`);
    if (cur.album) metaHtml.push(`<span class="meta-chip">${ICONS.disc}<span>${esc(cur.album)}</span></span>`);
    if (cur.source === 'demo') {
      metaHtml.push(`<span class="meta-chip">${ICONS.clock}<span>${cur.bpm} BPM</span></span>`);
      metaHtml.push(`<span class="meta-chip">${ICONS.music}<span>${esc(cur.keyName || '')}</span></span>`);
      metaHtml.push(`<span class="meta-chip accent">${ICONS.sparkle}<span>${esc(q ? q.label : '原创母带')}</span></span>`);
    } else {
      metaHtml.push(`<span class="meta-chip">${cur.isLocal ? ICONS.headphones : ICONS.radio}<span>${esc(cur.isDownloaded ? '已下载 · 完整版' : cur.isLocal ? '本地导入' : cur.sourceName || '在线聚合')}</span></span>`);
      if (q) metaHtml.push(`<span class="meta-chip ${q.lossless && !cur.isTrial ? 'accent' : ''}">${ICONS.sparkle}<span>${esc(q.label)}</span></span>`);
      else if (cur.source !== 'local') metaHtml.push(`<span class="meta-chip">${ICONS.sparkle}<span>多平台匹配完整最高音质</span></span>`);
    }
    $('#npMetaRow').innerHTML = metaHtml.join('');
    updateQualityUI(cur, cur.quality);
    if (ui.npOpen) renderNowPlayingPanels(cur);
    updateImmersionHeader(cur);
    if (ui.fullLyricsOpen) updateFullLyricsForTrack(false);
    refreshLikeUI();
    updateModeUI();
  }

  function infoCell(label, value) { return `<div class="info-cell"><small>${esc(label)}</small><b title="${esc(value)}">${esc(value || '—')}</b></div>`; }
  function updateNpInfoDuration() {
    const cur = player.current; if (!cur) return;
    const d = (cur.source === 'demo' || cur.source === 'local') ? (cur.source === 'demo' ? cur.duration : Math.round(player.duration || cur.duration || 0)) : Math.round(player.duration || cur.duration || 0);
    const el = $('#npInfoGrid [data-info="duration"] b'); if (el) el.textContent = d ? fmtTime(d) : '—';
  }
  function renderNowPlayingPanels(cur) {
    const isDemo = cur.source === 'demo';
    const q = cur.quality || null;
    $('#npInfoTitle').textContent = cur.title || '未命名曲目';
    $('#npInfoDesc').textContent = cur.desc || (cur.isDownloaded ? '完整曲目已保存到本机「我的下载」，按实际编码与采样率展示音质，离线也能完整播放。' : cur.isLocal ? '来自本机音乐文件，按文件标签与音频流探测结果展示信息。' : '来自在线音源，点击播放时由多平台匹配完整音源，并按实际编码、采样率与码率标注。');
    const cells = [
      ['歌手', cur.artist || '未知歌手'], ['专辑', cur.album || '—'],
      ['风格', cur.genre || (cur.isLocal ? '本地音频' : cur.isOnline ? '在线曲目' : '—')], ['曲速', cur.bpm ? `${cur.bpm} BPM` : '—'],
      ['调性', cur.keyName || '—'], ['发行年份', cur.year ? String(cur.year) : '—'],
      ['音源', cur.sourceName || '啾音乐原创曲库'], ['音质档位', q ? q.label : (cur.isOnline ? '播放时逐档探测' : '—')],
      ['编码格式', q ? [q.codec, q.bitDepth ? `${q.bitDepth}bit` : '', q.sampleRate ? `${Math.round(q.sampleRate / 100) / 10}kHz` : ''].filter(Boolean).join(' · ') : '—'],
      ['时长', cur.duration ? fmtTime(player.duration && player.current.uid === cur.uid ? player.duration : cur.duration) : '—']
    ];
    let html = '';
    cells.forEach(([label, val], i) => {
      const special = i === cells.length - 1 ? ' data-info="duration"' : '';
      html += `<div class="info-cell"${special}><small>${esc(label)}</small><b title="${esc(val)}">${esc(val)}</b></div>`;
    });
    $('#npInfoGrid').innerHTML = html;

    $('#npCreditsQuote').textContent = cur.raw?.desc || cur.desc || '“让每一首歌，都以它该有的音质被听见。”';
    let rows;
    if (isDemo) {
      const raw = cur.raw || cur;
      rows = [
        ['企划 / 词作', '啾音乐编辑部 · 原创企划 VOL.01'], ['编曲 / 演奏', '啾音乐声音实验室 · 纯音乐合成'],
        ['母带处理', '24bit / 96kHz FLAC · 原创母带'], ['封面视觉', 'JIU MUSIC Design · 原创矢量封面'],
        ['曲目编号', `TRACK ${pad2(raw.trackNo || 1)} / 08 · ${raw.genre || '氛围'}`],
        ['播放说明', '离线母带，可随时完整播放']
      ];
    } else if (cur.isDownloaded) {
      rows = [
        ['保存位置', cur.filePath || '我的下载'], ['原始平台', cur.originSourceName || '在线音源'], ['文件大小', fmtSize(cur.size)],
        ['音质', q ? `${q.label}${q.detail ? ` · ${q.detail}` : ''}` : '已下载音频'],
        ['下载时间', cur.downloadedAt ? new Date(cur.downloadedAt).toLocaleString('zh-CN', { hour12: false }) : '—'],
        ['播放说明', '完整曲目已落盘，可离线播放；完整时长与文件头双重校验通过']
      ];
    } else if (cur.isLocal) {
      rows = [
        ['文件名', cur.filename || cur.title], ['所在位置', cur.filePath || '本机音频文件'], ['文件大小', fmtSize(cur.size)],
        ['音质探测', q ? `${q.label}${q.detail ? ` · ${q.detail}` : ''}` : '本地文件'], ['导入时间', cur.addedAt ? new Date(cur.addedAt).toLocaleString('zh-CN', { hour12: false }) : '—'], ['版权归属', '原文件版权归原权利人所有']
      ];
    } else {
      rows = [
        ['音源平台', cur.sourceName || '在线音源'], ['曲目 ID', `${cur.source}:${cur.id}`],
        ['版权归属', '原平台及原权利人所有'], ['取流方式', '多平台聚合线路 · 完整音源匹配'],
        ['音质策略', q ? `${q.label}${q.detail ? ` · ${q.detail}` : ''}` : '按 FLAC 无损 → 320k → 128k 顺序匹配'], ['完整性校验', '文件头嗅探 + 完整时长复核，试听片段自动剔除']
      ];
    }
    $('#npCreditsList').innerHTML = rows.map(([k, v]) => `<div class="credit-row"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('');
    renderLyrics(cur, isDemo);
  }

  /* ----------------------------- 同步歌词与沉浸歌词 ----------------------------- */
  let lyricLoadToken = 0;
  const lyricCache = new Map();
  function lyricsDuration(cur) {
    return Number((player.current && player.current.uid === cur.uid && (player.duration || audio.duration)) ? (player.duration || audio.duration) : cur.duration) || 0;
  }
  function buildConceptLyrics(cur) {
    if (!cur.lyrics || !cur.lyrics.length) return [];
    const d = lyricsDuration(cur);
    const n = cur.lyrics.length;
    const start = d * 0.055, end = d * 0.9;
    return cur.lyrics.map((text, i) => ({ t: Math.round((start + (n > 1 ? (end - start) * i / (n - 1) : 0)) * 1000) / 1000, text: String(text) }));
  }
  function lyricsPromptTrack(cur) {
    const isDownloaded = !!cur.isDownloaded;
    return {
      source: isDownloaded ? (cur.originSource || '') : (cur.source || ''),
      id: String(isDownloaded ? (cur.originId || '') : (cur.id || '')),
      title: cur.title || '', artist: cur.artist || '', album: cur.album || '',
      duration: Number(cur.duration) || 0, originSource: cur.originSource || cur.source || '', originId: cur.originId || cur.id || '',
      isDownloaded, isLocal: !!cur.isLocal,
    };
  }
  function applyLyricsData(cur, data) {
    if (!cur || !player.lyrics || player.lyrics.key !== cur.uid) return;
    const lines = Array.isArray(data.lines) ? data.lines.filter((l) => l && Number.isFinite(Number(l.t)) && l.text).map((l) => ({ t: Number(l.t), text: String(l.text), ...(l.tr ? { tr: String(l.tr) } : {}) })) : [];
    player.lyrics = { key: cur.uid, status: lines.length ? 'ready' : 'empty', lines, source: data.source || '同步歌词', instrumental: !!data.instrumental };
    renderLyrics(cur, cur.source === 'demo');
    if (ui.immersionOpen) {
      renderImmersionLyrics();
      updateLyricState(audio.currentTime || 0, false);
      requestAnimationFrame(() => scrollImmersionLyric(true));
    }
    if (ui.fullLyricsOpen) {
      renderFullLyrics();
      updateLyricState(audio.currentTime || 0, false);
      updateFullLyricsChrome();
      requestAnimationFrame(() => scrollFullLyric(true));
    }
  }
  function ensureLyrics(cur, force = false) {
    if (!cur) return;
    if (!force && player.lyrics && player.lyrics.key === cur.uid && player.lyrics.status !== 'idle') return;
    if (force) lyricCache.delete(cur.uid);
    const token = ++lyricLoadToken;
    const key = cur.uid;
    // 原创母带自带概念词作，按曲目时长均匀分布时间轴；在线/下载/本地歌曲取真实 LRC 歌词
    if (cur.source === 'demo') {
      player.lyrics = { key, status: 'idle', lines: [], source: '原创概念词作', instrumental: false };
      const lines = buildConceptLyrics(cur);
      player.lastLyricIndex = -1;
      applyLyricsData(cur, { lines, source: '原创概念词作', instrumental: false });
      return;
    }
    const cached = lyricCache.get(key);
    if (cached) {
      player.lastLyricIndex = -1;
      applyLyricsData(cur, cached);
      return;
    }
    player.lyrics = { key, status: 'loading', lines: [], source: '', instrumental: false };
    player.lastLyricIndex = -1;
    renderLyrics(cur, false);
    refreshImmersionForTrack();
    if (!api.getLyrics) { applyLyricsData(cur, { lines: [], source: '' }); return; }
    Promise.resolve(api.getLyrics(lyricsPromptTrack(cur))).then((res) => {
      if (token !== lyricLoadToken || !player.current || player.current.uid !== key) return;
      const data = { lines: (res && Array.isArray(res.lines)) ? res.lines : [], source: (res && res.source) || '同步歌词', instrumental: !!(res && res.instrumental) };
      lyricCache.set(key, data);
      if (lyricCache.size > 80) lyricCache.delete(lyricCache.keys().next().value);
      applyLyricsData(player.current, data);
    }).catch(() => {
      if (token !== lyricLoadToken || !player.current || player.current.uid !== key) return;
      applyLyricsData(player.current, { lines: [], source: '', instrumental: false });
    });
  }
  function renderLyrics(cur, isDemo) {
    const cap = $('#npLyricCaption');
    const box = $('#npLyrics');
    if (!cap || !box) return;
    const lyr = player.lyrics;
    if (!lyr || lyr.key !== cur.uid) { ensureLyrics(cur); return; }
    if (lyr.status === 'idle') { ensureLyrics(cur); return; }
    if (lyr.status === 'ready' && lyr.lines.length) {
      cap.textContent = lyr.source === '原创概念词作' ? '原创概念词作 · 点击任一句可跳转' : `${lyr.source}同步歌词 · 点击任一句可跳转`;
      box.innerHTML = lyr.lines.map((l, i) => `<div class="lyric-line" data-line="${i}"><span class="ll-text">${esc(l.text)}</span>${l.tr && translationsEnabled() ? `<small class="ll-tr">${esc(l.tr)}</small>` : ''}</div>`).join('');
      player.lastLyricIndex = -1;
      updateLyricState((player.current && player.current.uid === cur.uid && player.hasStarted) ? (audio.currentTime || 0) : 0, false);
      return;
    }
    if (lyr.status === 'loading') {
      cap.textContent = '正在加载同步歌词…';
      box.innerHTML = `<div class="np-no-lyrics np-loading-lyrics"><div class="nl-ring">${ICONS.lyrics}</div><h3>正在匹配同步歌词</h3><p>按歌名与歌手自动检索，马上就好。</p></div>`;
      player.lastLyricIndex = -1;
      return;
    }
    cap.textContent = lyr.instrumental ? '纯音乐 · 请欣赏' : '暂无同步歌词';
    box.innerHTML = `<div class="np-no-lyrics"><div class="nl-ring">${ICONS.headphones}</div><h3>${lyr.instrumental ? '这是一首纯音乐' : '这首歌暂时没有同步歌词'}</h3><p>${lyr.instrumental ? '闭上眼，让旋律自己说话。' : '依然可以完整播放和下载，换一首也许有惊喜。'}</p></div>`;
    player.lastLyricIndex = -1;
  }
  function updateLyricState(t, allowScroll = true) {
    const cur = player.current;
    const lyr = player.lyrics;
    if (!cur || !lyr || !lyr.lines || !lyr.lines.length || lyr.key !== cur.uid) return;
    const times = lyr.lines.map((l) => l.t);
    let active = 0;
    for (let i = 0; i < times.length; i++) { if (t >= times[i] - 0.15) active = i; else break; }
    const mark = (el, i) => { el.classList.toggle('active', i === active); el.classList.toggle('near', Math.abs(i - active) === 1); el.classList.toggle('past', i < active - 1); };
    $$('.lyric-line', $('#npLyrics')).forEach(mark);
    $$('.imm-line', $('#immersionLyrics')).forEach(mark);
    $$('.fl-line', $('#flLyrics')).forEach(mark);
    if (active !== player.lastLyricIndex) {
      player.lastLyricIndex = active;
      if (allowScroll) {
        if (ui.npOpen && ui.npTab === 'lyrics') scrollActiveLyric(false);
        if (ui.immersionOpen) scrollImmersionLyric(false);
        if (ui.fullLyricsOpen) scrollFullLyric(false);
      }
    }
  }
  function scrollActiveLyric(instant = false) {
    const cur = player.current;
    if (!cur || !player.lyrics || !player.lyrics.lines || !player.lyrics.lines.length) return;
    const box = $('#npLyrics');
    const el = $('.lyric-line.active', box);
    if (el && box) box.scrollTo({ top: Math.max(0, el.offsetTop - box.clientHeight * 0.38), behavior: instant ? 'auto' : 'smooth' });
    if (ui.immersionOpen) scrollImmersionLyric(instant);
    if (ui.fullLyricsOpen) scrollFullLyric(instant);
  }

  /* ----------------------------- 沉浸歌词：整窗只显示歌词 ----------------------------- */
  function updateImmersionHeader(cur) {
    const el = $('#lyricsImmersion'); if (!el || !cur) return;
    const p = getPalette(cur);
    el.style.setProperty('--li-c1', p.c1); el.style.setProperty('--li-c2', p.c2); el.style.setProperty('--li-glow', p.glow);
    const label = $('#liTrackLabel'); if (label) label.textContent = `${cur.title || '未命名曲目'} · ${cur.artist || '未知歌手'}`;
    const q = $('#liQuality'); if (q) q.textContent = cur.source === 'demo' ? '原创母带' : cur.isDownloaded ? '已下载 · 完整版' : cur.isLocal ? '本地音乐' : (cur.quality ? cur.quality.label : '完整音源');
  }
  function renderImmersionLyrics() {
    const box = $('#immersionLyrics'); if (!box) return;
    const cur = player.current; const lyr = player.lyrics;
    if (!cur || !lyr || lyr.key !== cur.uid || lyr.status === 'idle') { box.innerHTML = '<div class="imm-empty"><span>正在准备歌词…</span></div>'; return; }
    if (lyr.status === 'loading') { box.innerHTML = '<div class="imm-empty"><span>正在匹配同步歌词…</span></div>'; return; }
    if (!lyr.lines || !lyr.lines.length) {
      box.innerHTML = `<div class="imm-empty"><span>${lyr.instrumental ? '纯音乐，请欣赏' : '这首歌暂时没有同步歌词'}</span><small>可以继续听歌，或点左上角退出沉浸歌词</small></div>`;
      return;
    }
    box.innerHTML = lyr.lines.map((l, i) => `<div class="imm-line" data-line="${i}"><span class="ll-text">${esc(l.text)}</span>${l.tr && translationsEnabled() ? `<small class="ll-tr">${esc(l.tr)}</small>` : ''}</div>`).join('');
  }
  function scrollImmersionLyric(instant = false) {
    if (!ui.immersionOpen) return;
    const box = $('#liScroll'); const el = $('.imm-line.active', $('#immersionLyrics'));
    if (!box || !el) return;
    const top = el.offsetTop - box.clientHeight * 0.42 + el.offsetHeight * 0.16;
    box.scrollTo({ top: Math.max(0, top), behavior: instant ? 'auto' : 'smooth' });
  }
  function updateImmersionChrome() {
    if (!ui.immersionOpen || !player.current) return;
    const cur = player.current; const d = Number(player.duration || audio.duration || cur.duration) || 0; const t = Number(audio.currentTime) || 0;
    const pct = d > 0 ? clamp(t / d * 100, 0, 100) : 0;
    const ct = $('#liCurrentTime'); if (ct) ct.textContent = fmtTime(t);
    const tt = $('#liTotalTime'); if (tt) tt.textContent = d > 0 ? fmtTime(d) : '--:--';
    const sb = $('#liSeekBar'); if (sb && document.activeElement !== sb) sb.value = String(Math.round(pct * 10));
    const fill = $('#liSeekFill'); if (fill) fill.style.width = `${pct}%`;
    const icon = $('#liPlayIcon'); if (icon) { const key = player.isPlaying ? 'pause' : 'play'; if (icon.dataset.state !== key) { icon.dataset.state = key; icon.innerHTML = ICONS[key]; } }
  }
  function refreshImmersionForTrack() {
    const cur = player.current; if (!cur) return;
    updateImmersionHeader(cur); renderImmersionLyrics(); updateLyricState(audio.currentTime || 0, false); updateImmersionChrome();
    if (ui.immersionOpen) requestAnimationFrame(() => scrollImmersionLyric(true));
    if (ui.fullLyricsOpen) { renderFullLyrics(); updateFullLyricsChrome(); requestAnimationFrame(() => scrollFullLyric(true)); }
  }
  function openImmersionLyrics() {
    if (!player.current) { toast('先播放一首歌，再进入沉浸歌词', 'info'); return; }
    if (ui.queueOpen) closeQueue();
    ui.immersionOpen = true;
    const el = $('#lyricsImmersion'); el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    refreshImmersionForTrack();
    setTimeout(() => { const sc = $('#liScroll'); if (sc && ui.immersionOpen) { try { sc.focus({ preventScroll: true }); } catch (_) {} } }, 0);
  }
  function closeImmersionLyrics() {
    ui.immersionOpen = false;
    const el = $('#lyricsImmersion'); el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
    if (ui.npOpen) requestAnimationFrame(() => scrollActiveLyric(true));
  }
  function seekToLyricLine(i) {
    const cur = player.current; const lyr = player.lyrics;
    if (!cur || !lyr || !lyr.lines || !lyr.lines[i]) return;
    if (!player.hasStarted) { toast('先开始播放这首歌曲', 'info'); return; }
    const d = Number(player.duration || audio.duration || cur.duration) || 0;
    const t = Math.max(0, Math.min(Number(lyr.lines[i].t) || 0, Math.max(0, d - 0.2)));
    try { audio.currentTime = t; } catch (_) {}
    player.lastLyricIndex = -1;
    updateLyricState(t, true);
    if (audio.paused) audio.play().catch(() => {});
  }

  /* ----------------------------- 全屏歌词：整屏专辑与歌手写真轮播背景 ----------------------------- */
  function fullLyricsSlides(cur) {
    const media = cur ? ui.trackMedia.get(trackMediaKey(cur)) : null;
    const list = [];
    const add = (u) => { if (u && !list.includes(u)) list.push(u); };
    if (media && Array.isArray(media.slides)) media.slides.forEach(add);
    add(coverSrc(cur || {}));
    if (media && Array.isArray(media.artistImages)) media.artistImages.forEach(add);
    return list;
  }
  function setupFullLyricsSlides(slides, cur) {
    const list = Array.from(new Set((slides || []).filter(Boolean)));
    if (!list.length) list.push(fallbackCoverDataUri(cur || {}));
    ui.fullLyricsSlides = list; ui.fullLyricsSlideIdx = 0;
    const pre = list.slice(0, 6);
    pre.forEach((src) => { try { const img = new Image(); img.decoding = 'async'; img.src = src; } catch (_) {} });
    showFullLyricsSlide(0);
    startFullLyricsTimer();
  }
  function showFullLyricsSlide(index) {
    const list = ui.fullLyricsSlides || []; if (!list.length) return;
    const n = list.length; const idx = ((Number(index) || 0) % n + n) % n;
    ui.fullLyricsSlideIdx = idx;
    const a = $('#flBgA'), b = $('#flBgB'); if (!a || !b) return;
    const nextLayer = ui.fullLyricsLayer === 0 ? a : b; const prevLayer = nextLayer === a ? b : a;
    nextLayer.style.backgroundImage = `url("${String(list[idx]).replace(/"/g, '%22')}")`;
    nextLayer.style.animation = 'none'; void nextLayer.offsetWidth; nextLayer.style.animation = '';
    nextLayer.classList.add('active'); prevLayer.classList.remove('active');
    ui.fullLyricsLayer = ui.fullLyricsLayer === 0 ? 1 : 0;
    const cap = $('#flSlideCaption');
    if (cap) cap.textContent = `${idx === 0 ? '专辑封面' : `歌手写真 ${idx}`} · ${idx + 1} / ${n}`;
  }
  function startFullLyricsTimer() {
    if (ui.fullLyricsTimer) { clearInterval(ui.fullLyricsTimer); ui.fullLyricsTimer = 0; }
    if (!ui.fullLyricsOpen) return;
    ui.fullLyricsTimer = setInterval(() => {
      if (!ui.fullLyricsOpen || document.hidden) return;
      const list = ui.fullLyricsSlides || []; if (list.length > 1) showFullLyricsSlide(ui.fullLyricsSlideIdx + 1);
    }, 6500);
  }
  function updateFullLyricsChrome() {
    const cur = player.current; const el = $('#lyricsFull'); if (!cur || !el) return;
    const d = Number(player.duration || audio.duration || cur.duration) || 0; const t = Number(audio.currentTime) || 0;
    const pct = d > 0 ? clamp(t / d * 100, 0, 100) : 0;
    const ct = $('#flCurrentTime'); if (ct) ct.textContent = fmtTime(t);
    const tt = $('#flTotalTime'); if (tt) tt.textContent = d > 0 ? fmtTime(d) : '--:--';
    const sb = $('#flSeekBar'); if (sb && document.activeElement !== sb) sb.value = String(Math.round(pct * 10));
    const fill = $('#flSeekFill'); if (fill) fill.style.width = `${pct}%`;
    const icon = $('#flPlayIcon'); if (icon) { const key = player.isPlaying ? 'pause' : 'play'; if (icon.dataset.state !== key) { icon.dataset.state = key; icon.innerHTML = ICONS[key]; } }
    const q = $('#flQuality'); if (q) q.textContent = cur.source === 'demo' ? '原创母带' : cur.isDownloaded ? '已下载 · 完整版' : cur.isLocal ? '本地音乐' : (cur.quality ? cur.quality.label : '在线音源');
    const tl = $('#flTrackLabel'); if (tl) tl.textContent = `${cur.title || '未命名曲目'} · ${cur.artist || '未知歌手'}`;
  }
  function updateFullLyricsVisuals(cur) {
    if (!cur) return;
    const cover = coverSrc(cur); const img = $('#flCover'); if (img) img.src = cover;
    const setT = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || ''; };
    setT('flTitle', cur.title || '未命名曲目'); setT('flArtist', cur.artist || '未知歌手'); setT('flAlbum', cur.album || '');
    updateFullLyricsChrome();
    const key = trackMediaKey(cur);
    if (ui.fullLyricsTrackKey === key) {
      const slides = fullLyricsSlides(cur);
      if (slides.length !== ui.fullLyricsSlides.length || slides.some((x, i) => x !== ui.fullLyricsSlides[i])) setupFullLyricsSlides(slides, cur);
    }
  }
  function renderFullLyrics() {
    const box = $('#flLyrics'); if (!box) return;
    const cur = player.current; const lyr = player.lyrics;
    if (!cur || !lyr || lyr.key !== cur.uid || lyr.status === 'idle') { box.innerHTML = '<div class="fl-empty">正在准备歌词…</div>'; return; }
    if (lyr.status === 'loading') { box.innerHTML = '<div class="fl-empty">正在匹配同步歌词…</div>'; return; }
    if (!lyr.lines || !lyr.lines.length) { box.innerHTML = `<div class="fl-empty"><b>${lyr.instrumental ? '纯音乐 · 请欣赏' : '这首歌暂时没有同步歌词'}</b><small>可以继续听歌，或点左上角退出全屏歌词</small></div>`; return; }
    box.innerHTML = lyr.lines.map((l, i) => `<div class="fl-line" data-line="${i}"><span class="ll-text">${esc(l.text)}</span>${l.tr && translationsEnabled() ? `<small class="ll-tr">${esc(l.tr)}</small>` : ''}</div>`).join('');
    player.lastLyricIndex = -1;
  }
  function scrollFullLyric(instant = false) {
    if (!ui.fullLyricsOpen) return;
    const box = $('#flScroll'); const el = $('.fl-line.active', $('#flLyrics')); if (!box || !el) return;
    const top = el.offsetTop - box.clientHeight * 0.4 + el.offsetHeight * 0.18;
    box.scrollTo({ top: Math.max(0, top), behavior: instant ? 'auto' : 'smooth' });
  }
  function updateFullLyricsForTrack(force = false) {
    const cur = player.current; if (!cur) return;
    const key = trackMediaKey(cur);
    if (force || ui.fullLyricsTrackKey !== key) {
      ui.fullLyricsTrackKey = key; ui.fullLyricsToken++;
      const slides = fullLyricsSlides(cur);
      setupFullLyricsSlides(slides, cur);
      updateFullLyricsVisuals(cur);
    }
    renderFullLyrics();
    updateLyricState(audio.currentTime || 0, false);
    updateFullLyricsChrome();
    requestAnimationFrame(() => scrollFullLyric(true));
    ensureLyrics(cur, force);
    if (force) ensureTrackMedia(cur, { force: true }).catch(() => {});
  }
  function openFullLyrics() {
    if (!player.current) { toast('先播放一首歌，再进入全屏歌词', 'info'); return; }
    if (ui.queueOpen) closeQueue();
    ui.fullLyricsOpen = true;
    const el = $('#lyricsFull'); if (el) { el.classList.add('open'); el.setAttribute('aria-hidden', 'false'); }
    updateFullLyricsForTrack(true);
    try { const r = api.window.setFullscreen(true); if (r && r.catch) r.catch(() => {}); } catch (_) {}
    setTimeout(() => { const sc = $('#flScroll'); if (sc && ui.fullLyricsOpen) { try { sc.focus({ preventScroll: true }); } catch (_) {} } }, 0);
  }
  function closeFullLyrics(skipIpc = false) {
    if (!ui.fullLyricsOpen) return;
    ui.fullLyricsOpen = false;
    if (ui.fullLyricsTimer) { clearInterval(ui.fullLyricsTimer); ui.fullLyricsTimer = 0; }
    const el = $('#lyricsFull'); if (el) { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); }
    ui.fullLyricsTrackKey = '';
    if (!skipIpc) { try { const r = api.window.setFullscreen(false); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
  }

  function updateTimeUI(t, d) {
    const dur = Number(d) || 0;
    const cur = Math.max(0, Math.min(Number(t) || 0, dur || Infinity));
    const pct = dur > 0 ? clamp((cur / dur) * 100, 0, 100) : 0;
    $('#currentTime').textContent = fmtTime(cur);
    $('#npCurrentTime').textContent = fmtTime(cur);
    $('#totalTime').textContent = dur > 0 ? fmtTime(dur) : '--:--';
    $('#npTotalTime').textContent = dur > 0 ? fmtTime(dur) : '--:--';
    ['seekBar', 'npSeekBar'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el && !player.scrubbing) el.value = String(Math.round(pct * 10));
    });
    $('#seekFill').style.width = `${pct}%`;
    $('#npSeekFill').style.width = `${pct}%`;
    $('#dockProgressFill').style.width = `${pct}%`;
    // 首页继续聆听卡片实时进度
    const cc = $('.continue-card');
    if (cc && player.current && cc.dataset.ccUid === player.current.uid && player.hasStarted) {
      const ccDur = dur || Number(cc.dataset.ccDuration) || 0;
      const ccPct = ccDur > 0 ? clamp((cur / ccDur) * 100, 0, 100) : 0;
      const bar = $('.cc-bar i', cc); if (bar) bar.style.width = `${ccPct}%`;
      const ct = $('#ccCurrentTime', cc); if (ct) ct.textContent = fmtTime(cur);
    }
    updateLyricState(cur);
    if (ui.immersionOpen) updateImmersionChrome();
    if (ui.fullLyricsOpen) updateFullLyricsChrome();
  }

  function continueTarget() {
    if (player.hasStarted && player.current) return getPlayerTrack(player.current.uid) || player.current;
    if (state.lastPlayed && state.lastPlayed.uid && getBaseTrack(state.lastPlayed.uid)) return getPlayerTrack(state.lastPlayed.uid);
    return getBaseTrack('demo:tidal-letters');
  }
  function continueProgressFor(track) {
    if (!track) return 0;
    if (player.hasStarted && player.current && player.current.uid === track.uid) return Number(audio.currentTime) || 0;
    if (state.lastPlayed && state.lastPlayed.uid === track.uid) return Number(state.lastPlayed.progress) || 0;
    return 0;
  }
  function continueCardHtml() {
    const cont = continueTarget();
    if (!cont) return '';
    const prog = Math.min(continueProgressFor(cont), Math.max(1, cont.duration || 1));
    const dur = (player.hasStarted && player.current && player.current.uid === cont.uid && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (cont.duration || 0);
    const pct = dur > 0 ? clamp(prog / dur * 100, 0, 100) : 0;
    const isCur = player.hasStarted && player.current && player.current.uid === cont.uid;
    const playing = isCur && player.isPlaying;
    const more = isCur ? (player.isPlaying ? '正在播放' : '已暂停') : (prog > 0 ? `上次听到 ${fmtTime(prog)}` : '为你推荐 · 从这里开始');
    return `<div class="continue-card" data-cc-uid="${esc(cont.uid)}" data-cc-duration="${Number(dur) || 0}">
      <div class="cc-top"><div class="cc-top-left">${ICONS.clock}<span>继续聆听</span></div><span class="cc-more" id="ccMore">${esc(more)}</span></div>
      <div class="cc-main" data-action="continue-play" data-uid="${esc(cont.uid)}" data-start="${Math.floor(prog)}" role="button" tabindex="0">
        <div class="cc-cover-wrap"><div class="cc-cover smart-cover" style="--c1:${getPalette(cont).c1};--c2:${getPalette(cont).c2}">${cont.cover ? `<img src="${esc(cont.cover)}" alt="" data-fallback><span class="cover-fallback">${esc((cont.title || '音').slice(0, 1))}</span>` : `<span class="cover-fallback" style="display:flex">${esc((cont.title || '音').slice(0, 1))}</span>`}</div><button class="cc-play" data-action="continue-play" data-uid="${esc(cont.uid)}" data-start="${Math.floor(prog)}" aria-label="${playing ? '暂停' : '继续播放'}">${ICONS[playing ? 'pause' : 'play']}</button></div>
        <div class="cc-info"><div class="cc-title">${esc(cont.title)}</div><div class="cc-artist">${esc(cont.artist)}${cont.album ? ` · ${esc(cont.album)}` : ''}</div><div class="cc-quality">${ICONS.wave}<span>${esc(cont.quality ? cont.quality.label : '在线音源 · 逐档探测')}</span></div></div>
      </div>
      <div class="cc-progress"><div class="cc-bar"><i style="width:${pct}%"></i></div><div class="cc-times"><span id="ccCurrentTime">${fmtTime(prog)}</span><span>${fmtTime(dur)}</span></div></div>
    </div>`;
  }
  function updateContinueButton() {
    const cc = $('.continue-card');
    if (!cc) return;
    const ccBtn = $('.cc-play', cc);
    if (!ccBtn) return;
    const same = player.current && cc.dataset.ccUid === player.current.uid && player.hasStarted;
    ccBtn.innerHTML = ICONS[same && player.isPlaying ? 'pause' : 'play'];
    ccBtn.setAttribute('aria-label', same && player.isPlaying ? '暂停' : '继续播放');
  }
  function refreshContinueCard() {
    if (state.route !== 'home') return;
    const old = $('.continue-card');
    if (!old) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = continueCardHtml();
    const fresh = tmp.firstElementChild;
    if (fresh) { old.replaceWith(fresh); attachImageFallbacks(fresh); updateContinueButton(); }
  }

  /* ----------------------------- 队列 ----------------------------- */
  function renderQueue() {
    const cur = player.current;
    const now = $('#queueNow');
    if (cur) {
      now.innerHTML = `<div class="queue-now-card"><img src="${coverSrc(cur)}" alt=""><div class="qnc-text"><b>${esc(cur.title)}</b><small>${esc(cur.artist)}${cur.album ? ` · ${esc(cur.album)}` : ''}</small></div><div class="qnc-eq" aria-hidden="true"><i></i><i></i><i></i></div></div>`;
    } else now.innerHTML = '<div class="queue-empty">尚未开始播放</div>';
    const upcoming = [];
    for (let i = player.index + 1; i < player.queue.length && upcoming.length < 40; i++) {
      const t = getPlayerTrack(player.queue[i]);
      if (t) upcoming.push({ uid: player.queue[i], t, index: i });
    }
    $('#queueCount').textContent = upcoming.length ? `${upcoming.length} 首` : '';
    const list = $('#queueList');
    if (!upcoming.length) list.innerHTML = '<div class="queue-empty">后面没有更多曲目了。<br>去发现页挑几首喜欢的歌吧。</div>';
    else list.innerHTML = upcoming.map(({ uid, t, index }, n) => `<div class="queue-item" data-action="queue-play" data-index="${index}" role="button" tabindex="0"><span class="qi-index">${pad2(n + 1)}</span><img src="${coverSrc(t)}" alt=""><div class="qi-text"><b>${esc(t.title)}</b><small>${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ''}</small></div><span class="qi-dur">${t.duration ? fmtTime(t.duration) : '--:--'}</span></div>`).join('');
    $('#queueClear').style.visibility = upcoming.length ? 'visible' : 'hidden';
  }
  function openQueue() {
    ui.queueOpen = true;
    const el = $('#queueDrawer'); el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    renderQueue();
  }
  function closeQueue() {
    ui.queueOpen = false;
    const el = $('#queueDrawer'); el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
  }

  /* ----------------------------- 全屏沉浸播放 ----------------------------- */
  function openNowPlaying(tab) {
    ui.npOpen = true;
    const np = $('#nowPlaying'); np.classList.add('open'); np.setAttribute('aria-hidden', 'false');
    if (tab) switchNpTab(tab);
    if (player.current) {
      ensureLyrics(player.current);
      ensureTrackMedia(player.current).catch(() => {});
      renderNowPlayingPanels(player.current);
      updateNpInfoDuration();
      updateLyricState(audio.currentTime || 0, false);
      requestAnimationFrame(() => scrollActiveLyric(true));
    }
  }
  function closeNowPlaying() {
    ui.npOpen = false;
    const np = $('#nowPlaying'); np.classList.remove('open'); np.setAttribute('aria-hidden', 'true');
  }
  async function refreshCurrentPage() {
    if (ui.refreshBusy) return;
    ui.refreshBusy = true; const btn = $('#npRefreshBtn'); if (btn) btn.classList.add('spinning');
    try {
      if (state.route === 'settings') {
        try { const s = await api.getAppSettings(); if (s && s.ok !== false) { ui.appSettings = s; ui.settingsDraft = freshSettingsDraft(s); applyPreferenceClasses(); renderRoute(); } } catch (_) { renderRoute(); }
      } else if (state.route === 'downloads') {
        await refreshDownloads(); renderRoute();
      } else if (state.route === 'online-artist') {
        await renderOnlineArtist(state.param, false);
      } else if (state.route === 'search') {
        renderSearch();
      } else {
        renderRoute();
      }
      const cur = player.current;
      if (cur) {
        updatePlayerUI(cur);
        await ensureTrackMedia(cur, { force: true }).catch(() => {});
        if (ui.npOpen) { renderNowPlayingPanels(cur); updateNpInfoDuration(); }
        if (ui.immersionOpen) refreshImmersionForTrack();
        if (ui.fullLyricsOpen) updateFullLyricsForTrack(true);
        updateTimeUI(audio.currentTime || 0, player.duration || audio.duration || cur.duration || 0);
      }
      toast('已刷新当前页面', 'success', 1700);
    } finally { ui.refreshBusy = false; if (btn) btn.classList.remove('spinning'); }
  }
  function switchNpTab(tab) {
    ui.npTab = ['lyrics', 'info', 'credits'].includes(tab) ? tab : 'lyrics';
    $$('.np-tab').forEach((b) => b.classList.toggle('active', b.dataset.nptab === ui.npTab));
    $('#npPanelLyrics').classList.toggle('active', ui.npTab === 'lyrics');
    $('#npPanelInfo').classList.toggle('active', ui.npTab === 'info');
    $('#npPanelCredits').classList.toggle('active', ui.npTab === 'credits');
    if (ui.npTab === 'lyrics' && ui.npOpen) requestAnimationFrame(() => scrollActiveLyric(true));
  }
  function buildWaveBars() {
    const box = $('#npWave'); if (!box) return;
    let html = '';
    const n = 64;
    for (let i = 0; i < n; i++) {
      const env = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(i * 0.37 + 1.2) * Math.cos(i * 0.19)), 0.7);
      const h = Math.round(8 + env * 26 + ((i * 7) % 6));
      const dur = (0.75 + ((i * 13) % 11) / 10).toFixed(2);
      const delay = (-((i * 17) % 14) / 10).toFixed(2);
      html += `<i style="height:${h}px;animation-duration:${dur}s;animation-delay:${delay}s"></i>`;
    }
    box.innerHTML = html;
  }

  /* ----------------------------- Toast ----------------------------- */
  function toast(message, type = 'success', ms = 3600) {
    const stack = $('#toasts'); if (!stack) return;
    // 同一句提示正在显示时不重复堆叠，避免连续操作时遮挡内容
    if ([...stack.querySelectorAll('.toast:not(.out)')].some((t) => t.dataset.msg === message)) return;
    const ico = type === 'error' ? ICONS.alert : type === 'info' ? ICONS.info : ICONS.check;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.dataset.msg = message;
    el.innerHTML = `<span class="toast-ico">${ico}</span><span>${esc(message)}</span>`;
    stack.appendChild(el);
    while (stack.children.length > 3) stack.firstElementChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
  }

  /* ----------------------------- 界面定制 ----------------------------- */
  function hexToRgbTuple(hex) {
    let h = String(hex || '').replace('#', '').trim();
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) h = 'd7ff4f';
    return `${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}`;
  }
  function accentInkFor(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return '#11150c';
    const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const r = lin(parseInt(h.slice(0, 2), 16)), g = lin(parseInt(h.slice(2, 4), 16)), b = lin(parseInt(h.slice(4, 6), 16));
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.30 ? '#11150c' : '#f8f6ee';
  }
  function normalizeAppearanceFrom(rawInput) {
    const raw = (rawInput && typeof rawInput === 'object') ? rawInput : {};
    const a = { ...APPEARANCE_DEFAULTS, ...raw };
    if (a.accentId !== 'custom') {
      const preset = THEME_PRESETS.find((p) => p.id === a.accentId) || THEME_PRESETS[0];
      a.accentId = preset.id; a.accent = preset.color;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(String(a.accent || ''))) a.accent = '#ff6a2a';
    a.accent = String(a.accent).toLowerCase();
    if (a.wallpaperId === 'custom') {
      a.wallpaper = a.wallpaperCustomUrl || '';
      a.wallpaperLight = !!a.wallpaperCustomLight;
      if (!a.wallpaper) { a.wallpaperId = 'none'; a.wallpaper = ''; a.wallpaperName = ''; a.wallpaperLight = false; }
      else if (!a.wallpaperName) a.wallpaperName = '我的图片';
    } else {
      const wp = BUILTIN_WALLPAPERS.find((w) => w.id === a.wallpaperId);
      if (wp) { a.wallpaper = wp.url; a.wallpaperName = wp.name; a.wallpaperLight = !!wp.light; }
      else { a.wallpaperId = 'none'; a.wallpaper = ''; a.wallpaperName = ''; a.wallpaperLight = false; }
    }
    a.name = String(a.name == null ? 'Lynn' : a.name).trim().slice(0, 12) || 'Lynn';
    a.signature = String(a.signature || '').slice(0, 40);
    a.opacity = Number.isFinite(Number(a.opacity)) ? clamp(Number(a.opacity), 0, 1) : 0.58;
    a.blur = Number.isFinite(Number(a.blur)) ? clamp(Number(a.blur), 0, 24) : 0;
    return a;
  }
  function normalizeAppearance() { return normalizeAppearanceFrom(state.appearance); }
  // 把外观字段渲染成 CSS/头像；预览与保存共用同一套渲染，不写入 state
  function applyAppearancePreview(rawA) {
    const a = normalizeAppearanceFrom(rawA);
    const root = document.documentElement.style;
    const rgb = hexToRgbTuple(a.accent);
    root.setProperty('--accent', a.accent);
    root.setProperty('--accent-rgb', rgb);
    root.setProperty('--accent-soft', `rgba(${rgb}, 0.12)`);
    root.setProperty('--accent-ink', accentInkFor(a.accent));
    const shell = $('.content-shell'), appEl = $('#app');
    const light = !!(a.wallpaper && a.wallpaperLight);
    appEl.classList.toggle('is-light', light);
    document.documentElement.classList.toggle('is-light', light);
    shell.classList.toggle('is-light', light);
    if (a.wallpaper) {
      root.setProperty('--wallpaper-url', `url("${String(a.wallpaper).replace(/"/g, '%22')}")`);
      root.setProperty('--wallpaper-opacity', String(clamp(a.opacity, 0, 1)));
      root.setProperty('--wallpaper-blur', `${clamp(a.blur, 0, 24)}px`);
      shell.classList.add('has-wallpaper'); appEl.classList.add('has-wallpaper');
    } else {
      root.removeProperty('--wallpaper-url'); root.removeProperty('--wallpaper-opacity'); root.removeProperty('--wallpaper-blur');
      shell.classList.remove('has-wallpaper'); appEl.classList.remove('has-wallpaper');
    }
    const av = $('#profileAvatar'), init = $('#profileInitial');
    if (a.avatar) {
      av.classList.add('has-image');
      av.style.backgroundImage = `url("${String(a.avatar).replace(/"/g, '%22')}")`;
      if (init) init.textContent = '';
    } else {
      av.classList.remove('has-image'); av.style.backgroundImage = '';
      if (init) init.textContent = (a.name || 'L').trim().slice(0, 1).toUpperCase() || 'L';
    }
    av.title = `${a.name || 'Lynn'} · 界面定制`;
    return a;
  }
  function applyAppearance() {
    const a = normalizeAppearance();
    state.appearance = a;
    return applyAppearancePreview(a);
  }
  // 界面定制的草稿：改动只做实时预览，点对应“保存”才写入本机
  function apDraft() { if (!ui.apDraft) ui.apDraft = normalizeAppearanceFrom(state.appearance); return ui.apDraft; }
  function setApDraft(patch) {
    ui.apDraft = normalizeAppearanceFrom({ ...apDraft(), ...patch });
    applyAppearancePreview(ui.apDraft);
    return ui.apDraft;
  }
  function commitAppearance(patch, msg) {
    const next = normalizeAppearanceFrom({ ...normalizeAppearance(), ...patch });
    state.appearance = next;
    applyAppearance();
    saveState();
    ui.apDraft = normalizeAppearanceFrom(state.appearance);
    if (state.route === 'appearance') renderAppearance();
    if (msg) toast(msg, 'success', 2200);
  }
  function setAppearanceField(patch, opts = {}) {
    state.appearance = normalizeAppearanceFrom({ ...normalizeAppearance(), ...patch });
    applyAppearance();
    saveState();
    if (opts.rerender) { renderAppearance(); return; }
    updateAppearancePreviewControls();
  }
  function updateAppearancePreviewControls() {
    const a = apDraft();
    const preview = $('#apAvatarPreview');
    if (preview) {
      preview.classList.toggle('has-image', !!a.avatar);
      preview.style.backgroundImage = a.avatar ? `url("${String(a.avatar).replace(/"/g, '%22')}")` : '';
      const ps = $('span', preview); if (ps) ps.textContent = (a.name || 'L').trim().slice(0, 1).toUpperCase() || 'L';
    }
    $$('.theme-swatch').forEach((el) => el.classList.toggle('active', el.dataset.id === a.accentId));
    const cur = $('#apAccentValue'); if (cur) cur.textContent = a.accent.toUpperCase();
    const cc = $('#apAccentCustom'); if (cc && cc.value.toLowerCase() !== a.accent.toLowerCase()) cc.value = a.accent;
    const wpLabel = $('#apWallpaperCurrent'); if (wpLabel) wpLabel.innerHTML = a.wallpaper ? `当前背景：<b>${esc(a.wallpaperName || '我的图片')}</b>${a.wallpaperId === 'custom' ? ' · 自定义图片' : a.wallpaperLight ? ' · 亮色系' : ' · 深色系'}` : '当前背景：<b>未设置</b> · 保持极简深色界面';
    updateApSaveState();
  }
  function updateApSaveState() {
    const base = normalizeAppearance(); const d = apDraft();
    const groups = [
      ['theme', ['accentId', 'accent'], '保存主题色', '主题色已保存'],
      ['profile', ['name', 'signature', 'avatar'], '保存资料与头像', '资料与头像已保存'],
      ['wallpaper', ['wallpaperId', 'wallpaperCustomUrl', 'wallpaperCustomLight', 'wallpaperName', 'opacity', 'blur'], '保存背景与显示', '背景与显示已保存'],
    ];
    for (const [group, keys, dirtyLabel, cleanLabel] of groups) {
      const dirty = keys.some((k) => String(base[k] ?? '') !== String(d[k] ?? ''));
      const btn = $(`.ap-save-btn[data-save-group="${group}"]`);
      if (btn) { btn.disabled = !dirty; btn.classList.toggle('is-dirty', dirty); btn.innerHTML = `<span>${dirty ? dirtyLabel : cleanLabel}</span>`; }
    }
    const av = $('#apAvatarPreview');
    if (av) { av.classList.toggle('has-image', !!d.avatar); av.style.backgroundImage = d.avatar ? `url("${String(d.avatar).replace(/"/g, '%22')}")` : ''; const ps = $('span', av); if (ps) ps.textContent = (d.name || 'L').trim().slice(0, 1).toUpperCase() || 'L'; }
    const hint = $('#apUnsavedHint'); if (hint) { const dirty = ['theme', 'profile', 'wallpaper'].some((g) => { const keys = groups.find((x) => x[0] === g)[1]; return keys.some((k) => String(base[k] ?? '') !== String(d[k] ?? '')); }); hint.textContent = dirty ? '有修改尚未保存 · 点对应保存键写入本机' : '所有修改已保存到本机'; hint.classList.toggle('is-dirty', dirty); }
  }

  /* ----------------------------- 路由与历史 ----------------------------- */
  let historyEntries = [{ route: 'home', param: null }];
  let historyIndex = 0;
  const view = $('#view');
  const viewScroll = $('#viewScroll');
  const searchInput = $('#globalSearch');

  function pushHistory(entry) {
    historyEntries = historyEntries.slice(0, historyIndex + 1);
    historyEntries.push(entry);
    historyIndex = historyEntries.length - 1;
    updateHistoryButtons();
  }
  function replaceHistory(entry) { historyEntries[historyIndex] = entry; }
  function syncSearchInput() {
    searchInput.value = ui.searchQuery || '';
    $('#searchWrap').classList.toggle('has-value', !!searchInput.value);
  }
  function setDocTitle() {
    const base = '啾音乐 JIU MUSIC';
    if (state.route === 'home') document.title = base;
    else if (state.route === 'search') document.title = `${ui.searchQuery || '搜索'} · ${base}`;
    else if (state.route === 'playlist') document.title = `${getPlaylist(state.param)?.title || '歌单'} · ${base}`;
    else if (state.route === 'online-artist') document.title = `${state.param || '歌手'} · 全网歌曲 · ${base}`;
    else if (state.route === 'artist') document.title = `${getArtist(state.param)?.name || '音乐人'} · ${base}`;
    else document.title = `${({ appearance: '界面定制', settings: '设置', favorites: '我的收藏', recent: '最近播放', local: '本地音乐', downloads: '我的下载' }[state.route] || '')} · ${base}`;
  }
  function navigate(route, param = null, opts = {}) {
    if (route === 'search') { runSearch(param && typeof param === 'object' ? param.q : (param || ''), { historyMode: opts.historyMode || 'push' }); return; }
    if (!['home', 'playlist', 'online-artist', 'appearance', 'settings', 'favorites', 'recent', 'local', 'downloads', 'search'].includes(route)) route = 'home';
    if (state.route === 'appearance' && route !== 'appearance') { ui.apDraft = null; ui.apBase = null; applyAppearance(); }
    if (route === 'appearance' && state.route !== 'appearance') ui.apDraft = null;
    if (route !== 'online-artist' && state.route === 'online-artist') ui.artistToken++;
    if (route === 'settings' && state.route !== 'settings') { ui.appSettings = null; ui.settingsDraft = null; }
    if (ui.pickerOpen) closePlaylistPicker();
    if (!opts.fromHistory) pushHistory({ route, param });
    state.route = route; state.param = param;
    setActiveNav(route);
    viewScroll.scrollTop = 0;
    setDocTitle();
    updateHistoryButtons();
    renderRoute();
  }
  function applyHistoryEntry(entry) {
    if (entry.route === 'search') {
      searchInput.value = entry.q || '';
      $('#searchWrap').classList.toggle('has-value', !!searchInput.value);
      runSearch(entry.q || '', { historyMode: 'none' });
      return;
    }
    ui.searchQuery = '';
    syncSearchInput();
    if (state.route === 'appearance' && entry.route !== 'appearance') { ui.apDraft = null; ui.apBase = null; applyAppearance(); }
    if (entry.route === 'appearance' && state.route !== 'appearance') ui.apDraft = null;
    if (entry.route === 'settings' && state.route !== 'settings') { ui.appSettings = null; ui.settingsDraft = null; }
    if (ui.pickerOpen) closePlaylistPicker();
    state.route = entry.route; state.param = entry.param;
    setActiveNav(entry.route);
    viewScroll.scrollTop = 0;
    setDocTitle();
    updateHistoryButtons();
    renderRoute();
  }
  function goBack() { if (historyIndex > 0) { historyIndex--; applyHistoryEntry(historyEntries[historyIndex]); updateHistoryButtons(); } }
  function goForward() { if (historyIndex < historyEntries.length - 1) { historyIndex++; applyHistoryEntry(historyEntries[historyIndex]); updateHistoryButtons(); } }

  function renderRoute() {
    if (state.route === 'home') renderHome();
    else if (state.route === 'playlist') renderPlaylistDetail(state.param);
    else if (state.route === 'online-artist') renderOnlineArtist(state.param);
    else if (state.route === 'appearance') renderAppearance();
    else if (state.route === 'settings') renderSettings();
    else if (state.route === 'favorites') renderFavorites();
    else if (state.route === 'recent') renderRecent();
    else if (state.route === 'local') renderLocal();
    else if (state.route === 'downloads') renderDownloads();
    else if (state.route === 'search') renderSearch();
    else renderHome();
    hydrateIcons(view);
    attachImageFallbacks(view);
    syncTrackRows();
    refreshLikeUI();
    if (ui.libSelection && ui.libSelection.size) updateLibrarySelectionUI();
  }
  function setView(html) {
    view.innerHTML = html;
    hydrateIcons(view);
    attachImageFallbacks(view);
    syncTrackRows();
    refreshLikeUI();
    updateModeUI();
  }
  function syncTrackRows() {
    const uid = player.current ? player.current.uid : '';
    $$('.track-row[data-uid]', view).forEach((row) => { row.classList.toggle('is-current', !!uid && row.dataset.uid === uid); });
    $$('[data-like-uid]', view).forEach((el) => el.classList.toggle('liked', state.favorites.includes(el.dataset.likeUid)));
  }

  /* ----------------------------- 搜索 ----------------------------- */
  async function runSearch(rawQ, opts = {}) {
    const q = String(rawQ == null ? '' : rawQ).trim().slice(0, 80);
    const mode = opts.historyMode || 'push';
    if (mode === 'push') pushHistory({ route: 'search', q });
    else if (mode === 'replace' && historyEntries[historyIndex]?.route === 'search') replaceHistory({ route: 'search', q });
    ui.searchQuery = q; ui.searchFilter = 'all';
    state.route = 'search'; state.param = null;
    ui.artistToken++;
    setActiveNav('search');
    if (searchInput.value !== q) { searchInput.value = q; }
    $('#searchWrap').classList.toggle('has-value', !!searchInput.value);
    viewScroll.scrollTop = 0;
    setDocTitle();
    const cached = (!opts.force && q) ? ui.searchCache.get(q) : null;
    ui.searchResults = cached || null;
    ui.searchMeta = cached ? { cached: true, stale: false, offline: false, at: Number(cached.at) || Date.now() } : null;
    ui.searchError = null;
    const token = ++ui.searchToken;
    ui.searchLoading = false;
    if (q && q.length >= 2 && !cached) {
      ui.searchLoading = true;
      renderSearch(); hydrateIcons(view);
      try {
        const res = await api.search(q, { force: !!opts.force });
        if (token !== ui.searchToken) return;
        ui.searchResults = res;
        ui.searchMeta = { cached: !!res.cached, stale: !!res.stale, offline: !!res.offline, at: Number(res.at) || Date.now() };
        ui.searchCache.set(q, res);
        if (ui.searchCache.size > 20) ui.searchCache.delete(ui.searchCache.keys().next().value);
      } catch (err) {
        if (token !== ui.searchToken) return;
        ui.searchError = String(err && err.message ? err.message : err);
        ui.searchMeta = null;
      }
      ui.searchLoading = false;
      if (state.route === 'search' && ui.searchQuery === q) { renderSearch(); attachImageFallbacks(view); syncTrackRows(); refreshLikeUI(); }
      return;
    }
    updateHistoryButtons();
    renderSearch();
    attachImageFallbacks(view); syncTrackRows(); refreshLikeUI();
  }

  function searchLocal(q) {
    const needle = String(q || '').trim().toLowerCase();
    if (!needle) return [];
    return allLibraryTracks().filter((t) => {
      const hay = `${t.title || ''} ${t.en || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''} ${t.tags ? t.tags.join(' ') : ''}`.toLowerCase();
      return needle.split(/\s+/).every((w) => hay.includes(w));
    }).slice(0, 10);
  }
  function onlineItemsForFilter(res, filter) {
    if (!res) return [];
    const providers = filter === 'all' ? res.providers : res.providers.filter((p) => p.id === filter);
    const lists = providers.map((p) => (p.items || []).map((item) => ({ ...item, sourceName: item.sourceName || p.name })));
    // 全部结果按平台轮播交错，前几屏就能同时看到四个平台；每个平台内部仍保持原始相关度顺序
    const out = []; const max = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) out.push(l[i]);
    return out;
  }
  function topArtistsFromResults(res, limit = 6) {
    const map = new Map();
    const qNorm = String(res && res.query || '').toLowerCase().replace(/\s+/g, '');
    for (const p of (res?.providers || [])) for (const it of (p.items || [])) {
      const tokens = String(it.artist || '').split(/\s*[\/、,&]\s*|\s+feat\.?\s+/i).map((x) => x.trim()).filter((x) => x && x !== '未知歌手' && x.length <= 18 && !/[♚♛★☆♪♫【】\[\]()（）!！?？~～_@#￥$%^&*+=<>|\\.,。·]/.test(x));
      const primary = tokens[0]; if (!primary) continue;
      let a = map.get(primary);
      if (!a) { a = { name: primary, count: 0, cover: it.cover || '', sources: new Set() }; map.set(primary, a); }
      a.count++; a.sources.add(it.source); if (!a.cover && it.cover) a.cover = it.cover;
    }
    return [...map.values()]
      .map((a) => { const an = artistNorm(a.name); const exact = qNorm && (an === artistNorm(qNorm) || (qNorm.length >= 3 && qNorm.includes(an) && an.length >= 3)); return { ...a, sources: [...a.sources], score: a.count * 10 + (exact ? 100000 : 0) }; })
      .filter((a) => a.count >= 6 || a.score >= 100000)
      .sort((a, b) => b.score - a.score || b.count - a.count)
      .slice(0, limit)
      .map(({ score, ...a }) => a);
  }
  function onlineRowHtml(item, n, filter) {
    const rt = runtimeValid(item.uid);
    const dl = downloadedForOrigin(item.source, item.id);
    const q = rt ? rt.quality : (dl ? dl.quality : null);
    const isCur = player.current && (player.current.uid === item.uid || (dl && player.current.uid === dl.uid));
    const busy = ui.downloadBusy.has(item.uid);
    const dlBtn = busy
      ? `<span class="row-action-btn dl is-busy" data-dl-btn="${esc(item.uid)}"><span class="spinner-dot" style="gap:3px"><i></i><i></i><i></i></span><span>匹配中</span></span>`
      : dl
        ? `<button class="row-action-btn dl dl-done" data-action="download-online" data-online-uid="${esc(item.uid)}" data-dl-btn="${esc(item.uid)}" title="完整曲目已保存到本机">${ICONS.check}<span>已下载</span></button>`
        : `<button class="row-action-btn dl" data-action="download-online" data-online-uid="${esc(item.uid)}" data-dl-btn="${esc(item.uid)}" title="寻找完整最高音质并下载到我的下载">${ICONS.download}<span>下载</span></button>`;
    const action = `<button class="row-action-btn" data-action="play-online" data-online-uid="${esc(item.uid)}">${ICONS.play}<span>${isCur && player.isPlaying ? '播放中' : '播放'}</span></button>${dlBtn}`;
    const shortSource = { netease: '网易云', kuwo: '酷我', kugou: '酷狗', qq: 'QQ音乐' }[item.source] || item.sourceName || item.source;
    return `<div class="track-row online-row" data-action="play-online" data-online-uid="${esc(item.uid)}" role="button" tabindex="0">
      <div class="tr-num"><span class="num-text">${pad2(n)}</span></div>
      <div class="tr-main">${smartCoverHtml(item, 'tr-cover')}<div class="tr-text"><div class="tr-title">${esc(item.title)}${item.tags?.some((t) => t && t.tags?.includes('VIP')) ? '<span class="explicit">VIP</span>' : ''}</div><div class="tr-sub">${esc(item.artist || '未知歌手')}${item.album ? `<span class="dot">·</span>${esc(item.album)}` : ''}</div></div></div>
      <div class="tr-album">${esc(item.album || '—')}</div>
      <div class="tr-source"><span class="src-badge src-${esc(item.source)}">${esc(shortSource)}</span></div>
      <div class="tr-quality">${qualityBadge(q, item.qualityHint || '逐档探测')}</div>
      <div class="tr-duration">${item.duration ? fmtTime(item.duration) : '--:--'}</div>
      <div class="tr-actions" data-online-action>${action}</div>
    </div>`;
  }
  function renderSearch() {
    const q = ui.searchQuery || '';
    const local = searchLocal(q);
    ui.localSearchUids = local.map((t) => t.uid);
    viewScroll.scrollTop = 0;
    if (!q) {
      setView(`<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>SEARCH EVERYWHERE</div><h1>搜索音乐</h1><p>一个搜索框，同时检索本地曲库与网易云、酷我、酷狗、QQ 音乐四大平台的多页在线结果。歌曲不装进安装包，联网搜索时全部展示，并自动缓存到本机。</p></div></div>
        <div class="empty-state" style="padding-top:34px"><div class="empty-visual">${ICONS.search}</div><h3>想听什么？</h3><p>输入歌名、歌手或专辑（两个字以上）。啾音乐会在四个平台各取最多 120 首在线结果、合并全部展示；点「在线歌手」还能看某位歌手的全网歌曲。</p>
        <div class="search-form-hint" style="justify-content:center;margin-top:16px">${['周杰伦', '林俊杰', '邓紫棋', '薛之谦', '陈奕迅', '夜曲', '纯音乐 钢琴'].map((x) => `<button class="hint-chip" data-action="search-hint" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`);
      return;
    }
    let html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>SEARCH RESULTS</div><h1>“${esc(q)}” 的搜索结果</h1><p>本地曲库优先呈现，同时展示四个在线平台的多页聚合结果；在线歌曲按需联网加载并缓存到本机，不占安装包体积。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.search}<span>关键词 <b>${esc(q)}</b></span></span></div></div>`;
    const res = ui.searchResults && ui.searchResults.query === q ? ui.searchResults : null;
    const artists = res ? topArtistsFromResults(res, 6) : [];
    if (artists.length) {
      const shortSrc = { netease: '网易云', kuwo: '酷我', kugou: '酷狗', qq: 'QQ音乐' };
      html += `<div class="online-artist-section"><div class="oas-head"><span class="oas-title">在线歌手</span><span class="oas-sub">已从多平台结果中聚合，点开查看这位歌手的全网歌曲</span></div><div class="online-artist-strip">${artists.map((a) => `<button class="online-artist-card" data-action="open-online-artist" data-artist="${esc(a.name)}"><span class="oac-avatar" style="${a.cover ? `background-image:url(&quot;${esc(a.cover)}&quot;)` : ''}"><i>${esc(a.name.slice(0, 1))}</i></span><span class="oac-text"><b>${esc(a.name)}</b><small>${a.count} 首相关 · ${a.sources.map((s) => shortSrc[s] || s).join(' / ')}</small></span>${ICONS.chevronRight}</button>`).join('')}</div></div>`;
    }
    // 本地结果
    html += `<div class="search-block" style="margin-top:8px"><div class="search-block-head"><div class="search-block-title"><span class="sec-mark" style="width:4px;height:15px;border-radius:4px;background:var(--accent);display:inline-block"></span>本地曲库<span class="count-pill">${local.length} 首</span></div><span class="search-block-sub">内置母带 · 本地导入 · 已保存在线曲目</span></div>`;
    if (local.length) html += renderTrackTable(local, { context: 'search-local' });
    else html += `<div class="search-error-note" style="background:rgba(255,255,255,.035);border-color:var(--line);color:#8e95a3">${ICONS.info}<span>本地曲库没有匹配项，试试右侧的在线聚合结果。</span></div>`;
    html += '</div>';
    // 在线结果
    const onlineCount = res ? sum(res.providers.map((p) => p.items.length)) : 0;
    const sm = res ? ui.searchMeta : null;
    const cacheText = !sm ? '' : sm.offline ? '离线 · 显示上次联网缓存' : sm.cached ? '已从本机缓存加载' : '已联网加载并写入本机缓存';
    const cacheTime = sm && sm.at ? new Date(sm.at).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
    html += `<div class="search-block"><div class="search-block-head"><div class="search-block-title"><span class="sec-mark" style="width:4px;height:15px;border-radius:4px;background:#ff9a6d;display:inline-block"></span>全网聚合<span class="count-pill" id="onlineTotal">${res ? onlineCount + ' 首 · 全部展示' : (ui.searchLoading ? '检索中' : '—')}</span></div><div class="batch-toolbar"><span class="search-block-sub">网易云 · 酷我 · 酷狗 · QQ 音乐${res ? ' · 每平台最多取 120 首' : ''}</span>${res ? `<button class="search-refresh-btn" data-action="search-refresh" title="忽略缓存，重新联网检索四个平台">${ICONS.rotate}<span>联网刷新</span></button>` : ''}${res && onlineCount ? `<button class="btn btn-soft btn-sm" data-action="download-search-all" ${ui.batchActive ? 'disabled' : ''}>${ICONS.download}<span>${ui.batchActive ? '批量任务进行中…' : '下载当前列表'}</span></button>` : ''}</div></div>`;
    if (res && sm) html += `<div class="search-cache-bar ${sm.cached ? 'is-cache' : 'is-fresh'}">${ICONS.info}<span>${cacheText}${cacheTime ? ` · ${cacheTime}` : ''}${sm.offline ? ' · 网络恢复后可点「联网刷新」' : ''}</span>${sm.stale && !sm.offline ? '<em>缓存已过期</em>' : ''}</div>`;
    if (q.length < 2 && !res) {
      html += `<div class="search-error-note" style="background:rgba(108,183,255,.055);border-color:rgba(108,183,255,.14);color:#a6c6e8">${ICONS.info}<span>再输入一个字，即可同时检索 4 个在线平台。</span></div>`;
    } else if (ui.searchError) {
      html += `<div class="search-error-note">${ICONS.alert}<span>在线聚合暂时没有响应：${esc(ui.searchError)}。本地曲库仍可使用，稍后再试着搜一次。</span></div>`;
    } else if (res) {
      const totalCount = sum(res.providers.map((p) => p.items.length));
      const counts = Object.fromEntries(res.providers.map((p) => [p.id, p.items.length]));
      html += `<div class="chips" style="margin:12px 0 12px">${[['all', '全部', totalCount], ...res.providers.map((p) => [p.id, p.short || p.name, counts[p.id] || 0])].map(([id, label, n]) => `<button class="chip ${ui.searchFilter === id ? 'active' : ''}" data-action="search-filter" data-filter="${id}">${esc(label)}<span class="chip-n">${n}</span></button>`).join('')}</div>`;
      const items = onlineItemsForFilter(res, ui.searchFilter);
      ui.onlineIndex = new Map(items.map((i) => [i.uid, i]));
      ui.onlineListContext = { key: `search:${q}:${ui.searchFilter}`, items };
      const failed = (ui.searchFilter === 'all' ? res.providers : res.providers.filter((p) => p.id === ui.searchFilter)).filter((p) => !p.ok);
      if (failed.length) html += failed.map((p) => `<div class="search-error-note">${ICONS.alert}<span>${esc(p.name)} 检索暂时不可用${p.error ? `（${esc(p.error)}）` : ''}，其他平台不受影响。</span></div>`).join('');
      if (items.length) html += renderOnlineTable(items, ui.searchFilter);
      else if (!failed.length) html += `<div class="empty-state" style="padding:38px 20px 48px"><div class="empty-visual">${ICONS.search}</div><h3>这个平台没有找到在线结果</h3><p>换一个筛选条件，或者换一组关键词再试试。</p></div>`;
      html += `<div class="home-footer-note" style="margin-top:18px"><div class="hfn-left">${ICONS.shield}<span>播放与下载都由多平台匹配完整音源：优先无损 FLAC，其次 320k / 128k；文件头嗅探 + 完整时长校验，试听片段自动剔除并换源。</span></div></div>`;
    } else if (ui.searchLoading) {
      html += `<div class="search-loading"><span class="spinner-dot"><i></i><i></i><i></i></span><span>正在同时检索四个平台的多页结果，并写入本机缓存…</span></div>`;
      html += `<div class="track-table"><div class="skeleton-row"><div class="sk sk-cover"></div><div><div class="sk sk-title"></div><div class="sk sk-sub"></div></div><div class="sk sk-short"></div><div class="sk sk-short"></div><div class="sk sk-short"></div><div class="sk"></div></div>` .repeat(4) + '</div>';
    }
    html += '</div>';
    setView(html);
  }
  function renderOnlineTable(items, filter) {
    return `<div class="track-table"><div class="track-head online-head"><div class="th-center">#</div><div>歌曲</div><div>专辑</div><div>平台</div><div>音质</div><div class="th-right">时长</div><div></div></div>${items.map((item, i) => onlineRowHtml(item, i + 1, filter)).join('')}</div>`;
  }
  function updateOnlineRowQuality(uid, q) {
    updateRowQuality(uid, q);
  }
  function updateRowQuality(uid, q) {
    const rows = $$(`.online-row[data-online-uid="${CSS.escape(uid)}"], .track-row[data-uid="${CSS.escape(uid)}"]`, view);
    rows.forEach((row) => { const slot = $('.tr-quality', row); if (slot) slot.innerHTML = qualityBadge(q, '逐档探测'); });
  }
  function onlinePairsForItems(items) {
    const pairs = []; const seen = new Set();
    for (const x of (items || [])) {
      if (!x) continue;
      const d = downloadedForOrigin(x.source, x.id);
      const uidRef = d ? d.uid : rememberOnline(x);
      if (uidRef && !seen.has(uidRef)) { seen.add(uidRef); pairs.push(uidRef); }
    }
    return pairs;
  }
  async function playOnlineItems(items, startIndex = 0, opts = {}) {
    if (!items || !items.length) { toast('当前列表没有可播放的在线曲目', 'info'); return false; }
    const list = items.filter((x) => x && x.uid);
    const pairs = onlinePairsForItems(list);
    if (!pairs.length) { toast('当前曲目信息无效，请刷新页面后重试', 'error'); return false; }
    const target = list[clamp(startIndex, 0, list.length - 1)] || list[0];
    const dl = downloadedForOrigin(target.source, target.id);
    const targetUid = dl ? dl.uid : target.uid;
    const idx = Math.max(0, pairs.indexOf(targetUid));
    return await playCollection(pairs, idx, opts);
  }
  async function handleOnlineClick(uid) {
    const item = ui.onlineIndex.get(uid) || state.onlineSaved.find((t) => t.uid === uid);
    if (!item) return;
    const items = (ui.onlineListContext && Array.isArray(ui.onlineListContext.items) && ui.onlineListContext.items.length)
      ? ui.onlineListContext.items
      : onlineItemsForFilter(ui.searchResults, ui.searchFilter);
    const pos = Math.max(0, items.findIndex((x) => x.uid === uid));
    const dl = downloadedForOrigin(item.source, item.id);
    const row = $(`.online-row[data-online-uid="${CSS.escape(uid)}"]`, view);
    const btn = row ? $('[data-action="play-online"]', row) : null;
    if (btn) { btn.classList.add('is-busy'); btn.innerHTML = `<span class="spinner-dot" style="gap:3px"><i></i><i></i><i></i></span><span>匹配完整音源</span>`; }
    const ok = await playOnlineItems(items, pos, {});
    if (row && !row.isConnected) return;
    if (btn) {
      btn.classList.remove('is-busy');
      const rt = runtimeValid(uid);
      if (rt) { updateOnlineRowQuality(uid, rt.quality); if (ok && player.current && player.current.uid === uid) rememberOnline(item); }
      btn.innerHTML = `${ICONS.play}<span>${ok && player.current && (player.current.uid === uid || (dl && player.current.uid === dl.uid)) ? '播放中' : '播放'}</span>`;
    }
  }

  /* ----------------------------- 歌曲表格 ----------------------------- */
  function trackSourceLabel(t) {
    if (t.source === 'demo') return '<span class="src-badge src-local">原创母带</span>';
    if (t.isDownloaded) return `<span class="src-badge src-local downloaded-badge" title="原始来源：${esc(t.originSourceName || '在线音源')}">已下载</span>`;
    if (t.source === 'local') return '<span class="src-badge src-local">本地导入</span>';
    const short = { netease: '网易云', kuwo: '酷我', kugou: '酷狗', qq: 'QQ音乐' }[t.source] || t.sourceName || '在线';
    return `<span class="src-badge src-${esc(t.source)}">${esc(short)}</span>`;
  }
  function renderTrackTable(tracks, opts = {}) {
    const context = opts.context || 'demo';
    const ctxId = opts.contextId ? ` data-context-id="${esc(opts.contextId)}"` : '';
    const showRemove = !!opts.showRemove;
    const selectable = !!opts.selectable;
    const selectedSet = ui.libSelection || new Set();
    const selectedCount = selectable ? tracks.filter((t) => selectedSet.has(t.uid)).length : 0;
    const allSelected = selectable && tracks.length > 0 && selectedCount === tracks.length;
    const removeAction = context === 'downloads' ? 'remove-download' : context === 'favorites' ? 'remove-favorite' : context === 'recent' ? 'remove-recent' : 'remove-local';
    const removeTitle = context === 'downloads' ? '删除已下载文件' : context === 'favorites' ? '取消收藏' : context === 'recent' ? '从最近播放移除' : context === 'local-builtin' ? '从本地音乐移出内置母带（可恢复）' : '从本地曲库移除';
    const rows = tracks.map((t, i) => {
      const uid = t.uid;
      const liked = state.favorites.includes(uid);
      const art = t.artist || '未知歌手';
    const artistHtml = esc(art);
      const sub = `${artistHtml}${t.isLocal ? '' : (t.album ? `<span class="dot">·</span>${esc(t.album)}` : '')}`;
      const q = runtimeValid(uid)?.quality || t.quality || null;
      const hint = t.qualityHint || (t.isOnline ? '逐档探测' : '原创母带');
      const removeBtn = showRemove
        ? `<button class="row-btn" data-action="${removeAction}" data-uid="${esc(uid)}" title="${removeTitle}" aria-label="${removeTitle}">${ICONS.trash}</button>` : '';
      const check = selectable ? `<input type="checkbox" class="lib-check lib-check-row" data-action="lib-toggle" data-uid="${esc(uid)}" aria-label="选择 ${esc(t.title || '曲目')}"${selectedSet.has(uid) ? ' checked' : ''}>` : '';
      return `<div class="track-row ${selectable ? 'selectable' : ''}" data-action="play-track" data-uid="${esc(uid)}" data-context="${esc(context)}"${ctxId} role="button" tabindex="0">
        <div class="tr-num">${check}<span class="num-text">${pad2((opts.startNumber || 1) + i)}</span><span class="row-hover-play">${ICONS.play}</span><span class="eq-bars"><i></i><i></i><i></i></span></div>
        <div class="tr-main">${smartCoverHtml(t, 'tr-cover')}<div class="tr-text"><div class="tr-title">${esc(t.title || '未命名音频')}${t.isTrial ? '<span class="explicit" style="background:rgba(255,143,99,.15);color:#ffc3a3">试听</span>' : ''}</div><div class="tr-sub">${sub}</div></div></div>
        <div class="tr-album">${esc(t.album || '—')}</div>
        <div class="tr-source">${trackSourceLabel(t)}</div>
        <div class="tr-quality">${qualityBadge(q, hint)}</div>
        <div class="tr-duration">${t.duration ? fmtTime(t.duration) : '--:--'}</div>
        <div class="tr-actions"><button class="row-btn like-row-btn ${liked ? 'liked' : ''}" data-action="like" data-like-uid="${esc(uid)}" data-like-target="${esc(uid)}" title="${liked ? '取消喜欢' : '喜欢'}" aria-label="喜欢">${ICONS.heart}</button>${removeBtn}</div>
      </div>`;
    }).join('');
    const headCheck = selectable ? `<input type="checkbox" class="lib-check lib-check-all" data-action="lib-toggle-all" aria-label="全选当前列表"${allSelected ? ' checked' : ''}${tracks.length ? '' : ' disabled'}>` : '#';
    return `<div class="track-table${selectable ? ' has-select' : ''}"><div class="track-head"><div class="th-center">${headCheck}</div><div>歌曲</div><div>专辑</div><div>音源</div><div>音质</div><div class="th-right">时长</div><div></div></div>${rows || ''}</div>`;
  }
  function contextQueue(context, contextId) {
    if (context === 'home-hot') return demoOrderHot.map((id) => `demo:${id}`);
    if (context === 'playlist') { const pl = getPlaylist(contextId); return pl ? pl.trackIds.map((id) => `demo:${id}`) : demoUids; }
    if (context === 'artist') { const a = getArtist(contextId); return a ? a.trackIds.map((id) => `demo:${id}`) : demoUids; }
    if (context === 'favorites') return state.favorites.slice();
    if (context === 'recent') return state.recent.map((r) => r.uid);
    if (context === 'local-builtin') return visibleDemoUids();
    if (context === 'offline') return demoUids.slice();
    if (context === 'local-imported') return state.localTracks.map((t) => t.uid || t.id);
    if (context === 'downloads') return ui.downloads.map((t) => t.uid);
    if (context === 'search-local') return ui.localSearchUids.slice();
    return demoUids.slice();
  }
  async function handlePlayTrack(uid, context, contextId) {
    if (!getBaseTrack(uid)) return;
    if (player.hasStarted && player.current && player.current.uid === uid) { togglePlay(); return; }
    const list = contextQueue(context, contextId).filter((x) => getBaseTrack(x));
    if (!list.includes(uid)) list.unshift(uid);
    await playCollection(list, Math.max(0, list.indexOf(uid)), {});
  }

  /* ----------------------------- 视图：发现音乐 ----------------------------- */
  function getPlaylist(id) { return DATA.playlists.find((p) => p.id === id); }
  function getArtist(id) { return DATA.artists.find((a) => a.id === id); }
  function playlistTracks(pl) { return pl ? pl.trackIds.map((id) => getBaseTrack(`demo:${id}`)).filter(Boolean) : []; }
  function playlistCardHtml(pl, opts = {}) {
    const tracks = playlistTracks(pl);
    const dur = sum(tracks.map((t) => t.duration || 0));
    return `<div class="pl-card ${opts.compact ? 'compact' : ''}" data-action="open-playlist" data-id="${esc(pl.id)}" role="button" tabindex="0">
      <div class="pl-cover"><img src="${esc(pl.cover)}" alt="" loading="lazy"><span class="pl-badge">${ICONS.sparkle}<span>${esc(pl.badge)}</span></span><button class="pl-play" data-action="play-playlist" data-id="${esc(pl.id)}" aria-label="播放歌单 ${esc(pl.title)}">${ICONS.play}</button></div>
      <div class="pl-title">${esc(pl.title)}</div>
      <div class="pl-desc">${esc(pl.desc)}</div>
      <div class="pl-meta"><b>${tracks.length} 首</b><span>·</span><span>${fmtLong(dur)}</span><span>·</span><span>${esc(pl.tags[0] || '精选')}</span></div>
    </div>`;
  }
  function artistCardHtml(a, opts = {}) {
    const tracks = a.trackIds.map((id) => getBaseTrack(`demo:${id}`)).filter(Boolean);
    return `<div class="artist-card ${opts.large ? 'large' : ''}" data-action="open-artist" data-id="${esc(a.id)}" role="button" tabindex="0">
      <div class="artist-avatar" style="${opts.large ? 'width:94px;height:94px;' : ''}"><img src="${esc(a.avatar)}" alt=""></div>
      <div class="artist-info"><div class="artist-name">${esc(a.name)}</div><div class="artist-en">${esc(a.en)}</div><div class="artist-tags">${a.genres.map((g) => `<span>${esc(g)}</span>`).join('')}</div>${opts.large ? `<div class="artist-mini-bio">${esc(a.bio)}</div>` : `<div class="artist-tags" style="margin-top:8px"><span style="background:transparent;padding:0;color:#6e7583">${tracks.length} 首曲目 · ${esc(a.city)}</span></div>`}</div>
      <span class="artist-arrow">${ICONS.chevronRight}</span>
    </div>`;
  }
  function renderHome() {
    const hour = new Date().getHours();
    const ap = normalizeAppearance();
    const greet = hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    const subGreet = ap.signature || (hour < 5 ? '把音量收小，让夜晚再慢一点。' : hour < 11 ? '用一首喜欢的歌，开启今天。' : hour < 14 ? '午间小憩，给耳朵一点松弛感。' : hour < 18 ? '阳光变软的时候，适合听点慢的。' : '让今晚的第一首歌，落在你的情绪上。');
    const now = new Date();
    const week = '日一二三四五六'[now.getDay()];
    const feat = getPlaylist(DATA.featuredPlaylist) || DATA.playlists[0];
    const featTracks = playlistTracks(feat);
    const featDur = sum(featTracks.map((t) => t.duration || 0));
    const recIds = ['slow-dusk', 'retro-drive', 'cloud-lofi', 'sunset-road'];
    const recs = recIds.map(getPlaylist).filter(Boolean);
    const hotTracks = demoOrderHot.map((id) => getBaseTrack(`demo:${id}`)).filter(Boolean);
    const customCount = state.localTracks.length + state.onlineSaved.filter((t) => state.favorites.includes(t.uid)).length;
    const html = `
      <div class="home-greeting">
        <div><h1>${greet}，<em>${esc(ap.name)}</em></h1><p>${esc(subGreet)}</p></div>
        <div class="greeting-side"><span class="date-pill">${ICONS.calendar}<span>${now.getMonth() + 1}月${now.getDate()}日 · 星期${week}</span></span><span class="head-stat">${ICONS.sparkle}<span><b>${DATA.tracks.length}</b> 首原创母带已就绪</span></span></div>
      </div>
      <div class="hero-grid">
        <section class="hero-feature" aria-label="本周精选">
          <div class="hero-badge">${ICONS.sparkle}<span>母带认证 · Hi-Res</span></div>
          <div class="hero-copy">
            <div class="eyebrow"><span class="dot"></span>EDITOR'S PICK · ${esc(feat.badge || '本周精选')}</div>
            <h2 class="hero-title">${esc(feat.title)}</h2>
            <div class="hero-en">${esc(feat.en)}</div>
            <p class="hero-desc">${esc(feat.desc)}</p>
            <div class="hero-actions">
              <button class="btn btn-primary" data-action="play-playlist" data-id="${esc(feat.id)}">${ICONS.play}<span>播放歌单</span></button>
              <button class="btn btn-glass" data-action="open-playlist" data-id="${esc(feat.id)}"><span>查看歌单</span>${ICONS.arrowRight}</button>
            </div>
            <div class="hero-meta"><span>${featTracks.length} 首</span><span class="hm-sep"></span><span>${fmtLong(featDur)}</span><span class="hm-sep"></span>${feat.tags.map((t) => `<span class="hm-tag">${esc(t)}</span>`).join('')}</div>
          </div>
          <div class="hero-art-zone">
            <div class="hero-vinyl"></div>
            <div class="hero-cover"><img src="${esc(feat.cover)}" alt="${esc(feat.title)}"></div>
            <div class="hero-float-card"><div class="hfc-eq"><i></i><i></i><i></i><i></i></div><div class="hfc-text"><small>${player.hasStarted && player.current ? 'NOW PLAYING' : 'FEATURED TRACK'}</small><b>${esc((player.hasStarted && player.current ? player.current.title : featTracks[0]?.title) || '霓虹雨季')}</b></div></div>
          </div>
        </section>
        <div class="hero-side">
          <div id="continueCardSlot">${continueCardHtml()}</div>
          <div class="mood-card" data-action="mood-play" role="button" tabindex="0" aria-label="开启私人漫游">
            <div class="mood-top"><span class="mood-label">PRIVATE RADIO</span><span class="mood-ico">${ICONS.radio}</span></div>
            <h3>让下一首，<br>猜中你的心情</h3>
            <div class="mood-bottom"><span class="mood-desc">从你的曲库里，随机漫游一首</span><span class="mood-btn">${ICONS.sparkle}<span>开启漫游</span></span></div>
          </div>
        </div>
      </div>

      <div class="section-head"><div><h2><span class="sec-mark"></span>为你推荐</h2><p>根据此刻的聆听氛围，挑选了几张刚刚好的歌单。</p></div></div>
      <div class="playlist-grid">${recs.map((p) => playlistCardHtml(p)).join('')}</div>

      <div class="section-head"><div><h2><span class="sec-mark"></span>本周热歌</h2><p>啾音乐原创企划 VOL.01 · 每一首都是 24bit / 96kHz FLAC 原创母带。</p></div><button class="text-link" data-action="play-demo-all"><span>播放全部 ${DATA.tracks.length} 首</span>${ICONS.play}</button></div>
      ${renderTrackTable(hotTracks, { context: 'home-hot' })}

      <div class="home-footer-note"><div class="hfn-left">${ICONS.vinyl}<span>啾音乐原创企划 VOL.01 · ${DATA.tracks.length} 首原创母带均以 FLAC 24bit / 96kHz 合成并离线内置</span></div><div>JIU MUSIC DESKTOP · v${esc(appInfo.version || '1.0.0')}${customCount ? ` · 已导入 ${state.localTracks.length} 首本地音乐` : ''}</div></div>
    `;
    setView(html);
  }

  /* ----------------------------- 视图：歌单 ----------------------------- */
  function playlistFilterMatch(pl, filter) {
    if (filter === 'all') return true;
    const t = pl.tags.join(' ');
    if (filter === 'night') return /夜晚|深夜/.test(t);
    if (filter === 'chill') return /松弛|午后|治愈/.test(t);
    if (filter === 'focus') return /专注|器乐|电子/.test(t);
    if (filter === 'sleep') return /助眠|雨天/.test(t);
    if (filter === 'road') return /公路|日落|复古/.test(t);
    return true;
  }
  function renderPlaylists() {
    const filters = [['all', '全部'], ['night', '夜晚'], ['chill', '松弛'], ['focus', '专注'], ['sleep', '助眠'], ['road', '公路']];
    const list = DATA.playlists.filter((p) => playlistFilterMatch(p, ui.playlistFilter));
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>CURATED PLAYLISTS</div><h1>精选歌单</h1><p>八张编辑歌单，从城市夜行到橘色日落，按场景与情绪整理你的每一次按下播放。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.layers}<span><b>${DATA.playlists.length}</b> 张歌单 · 每周更新</span></span></div></div>
      <div class="chips">${filters.map(([k, label]) => `<button class="chip ${ui.playlistFilter === k ? 'active' : ''}" data-action="playlist-filter" data-filter="${k}">${label}<span class="chip-n">${DATA.playlists.filter((p) => playlistFilterMatch(p, k)).length}</span></button>`).join('')}</div>
      ${list.length ? `<div class="playlist-grid wide">${list.map((p) => playlistCardHtml(p)).join('')}</div>` : `<div class="empty-state"><div class="empty-visual">${ICONS.layers}</div><h3>这个分类下暂时没有歌单</h3><p>换一个情绪标签看看，或者回到全部歌单。</p><button class="btn btn-soft btn-sm" data-action="playlist-filter" data-filter="all">查看全部歌单</button></div>`}`;
    setView(html);
  }
  function renderPlaylistDetail(id) {
    if (String(id || '').startsWith('op:')) { renderImportedPlaylistDetail(String(id)); return; }
    const pl = getPlaylist(id);
    if (!pl) { setView('<div class="empty-state"><h3>歌单不存在</h3><p>这张歌单可能已经被移除了。</p><button class="btn btn-primary" data-action="go-route" data-route="home">返回发现音乐</button></div>'); return; }
    const tracks = playlistTracks(pl);
    const dur = sum(tracks.map((t) => t.duration || 0));
    const collected = state.myPlaylists.includes(pl.id);
    const related = DATA.playlists.filter((p) => p.id !== pl.id).slice(0, 3);
    const html = `<div class="detail-wrap" style="--detail-glow:${hexToRgba(pl.accent, 0.36)}">
      <div class="detail-hero">
        <div class="detail-cover"><img src="${esc(pl.cover)}" alt="${esc(pl.title)}"></div>
        <div class="detail-info">
          <span class="detail-type">${ICONS.layers}<span>PLAYLIST · ${esc(pl.badge)}</span></span>
          <h1 class="detail-title">${esc(pl.title)}</h1>
          <div class="detail-en">${esc(pl.en)}</div>
          <p class="detail-desc">${esc(pl.desc)}</p>
          <div class="detail-meta"><b>啾音乐编辑部</b><span class="dot">·</span><span>${tracks.length} 首</span><span class="dot">·</span><span>${fmtLong(dur)}</span><span class="dot">·</span><div class="detail-tags">${pl.tags.map((t) => `<span class="pl-tag">${esc(t)}</span>`).join('')}</div></div>
          <div class="detail-actions">
            <button class="btn btn-primary" data-action="play-playlist" data-id="${esc(pl.id)}">${ICONS.play}<span>播放全部</span></button>
            <button class="btn btn-glass" data-action="shuffle-playlist" data-id="${esc(pl.id)}">${ICONS.shuffle}<span>随机播放</span></button>
            <button class="btn btn-soft ${collected ? 'active' : ''}" data-action="toggle-my-playlist" data-id="${esc(pl.id)}">${collected ? ICONS.check : ICONS.plus}<span>${collected ? '已在我的歌单' : '添加到我的歌单'}</span></button>
          </div>
        </div>
      </div>
      <div class="detail-body">
        <div class="detail-toolbar"><div class="detail-toolbar-title"><span>TRACKLIST</span>曲目列表</div><span class="text-link" style="pointer-events:none">${tracks.length} 首 · ${fmtLong(dur)} · 24bit / 96kHz</span></div>
        ${renderTrackTable(tracks, { context: 'playlist', contextId: pl.id, showRemove: false })}
        <div class="section-head" style="margin-top:34px"><div><h2><span class="sec-mark"></span>继续发现</h2><p>也许你也会喜欢这些歌单。</p></div></div>
        <div class="playlist-grid wide">${related.map((p) => playlistCardHtml(p, { compact: false })).join('')}</div>
      </div>
    </div>`;
    setView(html);
  }

  /* ----------------------------- 在线歌单：平台导入 + 缓存浏览 ----------------------------- */
  function getImportedPlaylist(key) { return (ui.importedPlaylists || []).find((p) => p.key === key) || null; }
  function isImportedPlaylist(source, id) { return (ui.importedPlaylists || []).some((p) => p.source === source && String(p.id) === String(id)); }
  function renderImportedPlaylistDetail(key) {
    const pl = getImportedPlaylist(key);
    if (!pl) {
      setView('<div class="empty-state"><div class="empty-visual">' + ICONS.layers + '</div><h3>这张在线歌单已不在我的歌单中</h3><p>可以在「我的歌单」右侧点 + 重新搜索或导入。</p><button class="btn btn-primary" data-action="go-route" data-route="home">返回发现音乐</button></div>');
      return;
    }
    const tracks = (pl.tracks || []).map((t) => ({ ...t, sourceName: t.sourceName || pl.platformName || '' }));
    const declaredCount = Number(pl.declaredCount || pl.trackCount || tracks.length) || tracks.length;
    const complete = pl.complete != null ? !!pl.complete : tracks.length >= declaredCount;
    const completeText = complete ? `已收全 ${tracks.length} / ${declaredCount} 首` : `已收 ${tracks.length} / 原歌单 ${declaredCount} 首（可点刷新歌单补全）`;
    ui.onlineIndex = new Map(tracks.map((t) => [t.uid, t]));
    ui.onlineListContext = { key: pl.key, items: tracks };
    const dur = sum(tracks.map((t) => Number(t.duration) || 0));
    const updated = new Date(pl.updatedAt || pl.cachedAt || pl.importedAt || Date.now()).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const html = `<div class="detail-wrap imported-pl-detail" style="--detail-glow:${hexToRgba(pl.accent || '#ff9a6d', 0.36)}">
      <div class="detail-hero">
        <div class="detail-cover">${pl.cover ? `<img src="${esc(pl.cover)}" alt="${esc(pl.title)}" data-fallback>` : `<span class="cover-fallback">${esc(String(pl.title || '歌').slice(0, 1))}</span>`}</div>
        <div class="detail-info">
          <span class="detail-type"><span class="src-badge src-${esc(pl.source)}">${esc(pl.platformName || pl.sourceName || '在线歌单')}</span><span>ONLINE PLAYLIST · 已缓存到本机</span><em class="completeness-badge ${complete ? 'is-complete' : 'is-partial'}">${ICONS.checkCircle}<span>${esc(completeText)}</span></em></span>
          <h1 class="detail-title">${esc(pl.title)}</h1>
          <div class="detail-en">ONLINE PLAYLIST · ${tracks.length} TRACKS · CACHED LOCALLY</div>
          <p class="detail-desc">${esc(String(pl.desc || `${pl.platformName || '在线平台'}公开歌单，歌曲列表已经缓存到本机。`).slice(0, 220))}${String(pl.desc || '').length > 220 ? '…' : ''}</p>
          <div class="detail-meta"><b>${esc(pl.creator || pl.platformName || '网友分享')}</b><span class="dot">·</span><span>${esc(completeText)}</span><span class="dot">·</span><span>${fmtLong(dur)}</span><span class="dot">·</span><span>缓存于 ${esc(updated)}</span></div>
          <div class="detail-actions">
            <button class="btn btn-primary" data-action="play-online-list">${ICONS.play}<span>播放全部</span></button>
            <button class="btn btn-ghost-soft" data-action="shuffle-online-list">${ICONS.shuffle}<span>随机播放</span></button>
            <button class="btn btn-soft" data-action="refresh-imported-playlist" data-id="${esc(pl.key)}">${ICONS.rotate}<span>刷新歌单</span></button>
            <button class="btn btn-soft st-quit-btn" data-action="remove-imported-playlist" data-id="${esc(pl.key)}">${ICONS.trash}<span>移出我的歌单</span></button>
          </div>
          <div class="detail-cache-note">${ICONS.shield}<span>${complete ? `歌单已收全 ${tracks.length} / ${declaredCount} 首，曲目列表全部展示并缓存在本机` : `歌单已收 ${tracks.length} / ${declaredCount} 首，可点「刷新歌单」重新联网补全`}；离线也能查看，播放与下载会联网获取。</span></div>
        </div>
      </div>
      <div class="detail-body">
        <div class="detail-toolbar"><div class="detail-toolbar-title"><span>TRACKLIST</span>歌单曲目 · ${tracks.length} 首全部展示</div><span class="text-link" style="pointer-events:none">${esc(pl.platformName || '')} · 联网播放</span></div>
        ${tracks.length ? renderOnlineTable(tracks, '') : '<div class="empty-state"><h3>歌单中没有可读取的曲目</h3><p>点「刷新歌单」重试。</p></div>'}
      </div>
    </div>`;
    setView(html); hydrateIcons(view); attachImageFallbacks(view);
  }

  /* ----------------------------- 在线歌手：全网歌曲聚合页 ----------------------------- */
  function artistNorm(s) { return String(s || '').toLowerCase().replace(/[\s\-_'’·.,，。!！?？:：;；\/\\|&+()（）\[\]【】]/g, ''); }
  function artistMatchesArtist(it, artist) {
    const target = artistNorm(artist); if (!target) return false;
    return String(it && it.artist || '').split(/\s*[\/、,&]\s*/).some((tok) => { const n = artistNorm(tok); if (!n) return false; if (n === target) return true; return n.length >= 2 && target.includes(n); });
  }
  function interleaveProviders(providers) {
    const lists = (providers || []).map((p) => p.items || []); const out = []; const max = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) out.push(l[i]);
    return out;
  }
  async function renderOnlineArtist(name, force = false) {
    const artist = String(name || '').trim().slice(0, 40);
    if (!artist) { navigate('home'); return; }
    const token = ++ui.artistToken;
    const cached = !force ? ui.artistCache.get(artist) : null;
    if (cached) { renderOnlineArtistPage(artist, cached, { cached: true, stale: false, offline: false, at: Number(cached.at) || Date.now() }, false); return; }
    setView(`<div class="online-artist-page"><div class="page-head"><div><div class="eyebrow"><span class="dot"></span>ONLINE ARTIST · 全网歌手</div><h1>${esc(artist)}</h1><p>正在联网汇总四个平台的歌曲并缓存到本机…</p></div></div><div class="search-loading"><span class="spinner-dot"><i></i><i></i><i></i></span><span>正在加载「${esc(artist)}」的全网歌曲（每个平台最多 120 首）…</span></div></div>`);
    try {
      const res = await api.search(artist, { force: !!force });
      if (token !== ui.artistToken || state.route !== 'online-artist' || state.param !== artist) return;
      ui.artistCache.set(artist, res);
      renderOnlineArtistPage(artist, res, { cached: !!res.cached, stale: !!res.stale, offline: !!res.offline, at: Number(res.at) || Date.now() }, force);
    } catch (err) {
      if (token !== ui.artistToken) return;
      setView(`<div class="online-artist-page"><div class="empty-state"><div class="empty-visual">${ICONS.mic}</div><h3>歌手歌曲加载失败</h3><p>${esc(String(err && err.message || err))}</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn btn-primary" data-action="refresh-online-artist" data-artist="${esc(artist)}">重试</button><button class="btn btn-soft" data-action="go-back">返回</button></div></div></div>`); hydrateIcons(view);
    }
  }
  function renderOnlineArtistPage(artist, res, meta, fromRefresh) {
    const filteredProviders = (res.providers || []).map((p) => ({ ...p, items: (p.items || []).filter((it) => artistMatchesArtist(it, artist)) }));
    let items = interleaveProviders(filteredProviders); let filtered = true;
    if (items.length < 3) { items = interleaveProviders(res.providers || []); filtered = false; }
    ui.onlineIndex = new Map(items.map((i) => [i.uid, i]));
    ui.onlineListContext = { key: 'artist:' + artist, items };
    const time = new Date(meta.at || Date.now()).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const cacheText = meta.offline ? '离线 · 显示上次联网缓存' : meta.cached ? '已从本机缓存加载' : '已联网加载并缓存到本机';
    const total = items.length;
    const html = `<div class="online-artist-page">
      <button class="artist-back" data-action="go-back">${ICONS.arrowLeft}<span>返回搜索结果</span></button>
      <div class="oap-hero">
        <div class="oap-avatar"><span>${esc(artist.slice(0, 1))}</span><i>${ICONS.mic}</i></div>
        <div class="oap-info">
          <div class="eyebrow"><span class="dot"></span>ONLINE ARTIST · 全网歌手</div>
          <h1>${esc(artist)}</h1>
          <p>${filtered ? `已从四个平台的在线结果中筛选出「${esc(artist)}」的歌曲` : '四个平台的相关在线结果'}，共 <b>${total}</b> 首全部展示；结果已按需联网加载并缓存到本机，不占安装包。</p>
          <div class="oap-chips">${(res.providers || []).map((p) => `<span class="oap-src src-${esc(p.id)}">${esc(p.short || p.name)} <b>${(filteredProviders.find((x) => x.id === p.id) || { items: [] }).items.length}</b></span>`).join('')}</div>
          <div class="oap-actions">
            <button class="btn btn-primary" data-action="play-online-artist-all">${ICONS.play}<span>播放全部 ${total} 首</span></button>
            <button class="btn btn-ghost-soft" data-action="shuffle-online-artist">${ICONS.shuffle}<span>随机播放</span></button>
            <button class="search-refresh-btn" data-action="refresh-online-artist" data-artist="${esc(artist)}">${ICONS.rotate}<span>联网刷新</span></button>
          </div>
          <div class="search-cache-bar ${meta.cached ? 'is-cache' : 'is-fresh'}">${ICONS.info}<span>${cacheText} · ${time} · 共 ${total} 首全部展示</span></div>
        </div>
      </div>
      ${total ? renderOnlineTable(items, '') : `<div class="empty-state"><div class="empty-visual">${ICONS.mic}</div><h3>暂时没有找到这位歌手的在线歌曲</h3><p>换一个歌手名搜索试试。</p></div>`}
    </div>`;
    setView(html); hydrateIcons(view); attachImageFallbacks(view); syncTrackRows(); refreshLikeUI();
  }

  /* ----------------------------- 视图：音乐人（旧版保留，不再调用） ----------------------------- */
  function renderArtists() {
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>JIU MUSIC ARTISTS</div><h1>音乐人</h1><p>认识啾音乐原创企划背后的四位创作者。他们用合成器、钢琴与磁带，搭建出四种不同的声音世界。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.mic}<span><b>${DATA.artists.length}</b> 位音乐人 · ${DATA.tracks.length} 首作品</span></span></div></div>
      <div class="artist-row large">${DATA.artists.map((a) => artistCardHtml(a, { large: true })).join('')}</div>
      <div class="home-footer-note"><div class="hfn-left">${ICONS.sparkle}<span>所有音乐人均为啾音乐原创企划的虚构创作者设定，作品为原创合成母带。</span></div><div>JIU MUSIC ORIGINALS VOL.01</div></div>`;
    setView(html);
  }
  function renderArtistDetail(id) {
    const a = getArtist(id);
    if (!a) { setView('<div class="empty-state"><h3>音乐人不存在</h3><p>换一位音乐人听听看。</p><button class="btn btn-primary" data-action="go-route" data-route="artists">返回音乐人</button></div>'); return; }
    const tracks = a.trackIds.map((x) => getBaseTrack(`demo:${x}`)).filter(Boolean);
    const dur = sum(tracks.map((t) => t.duration || 0));
    const rel = DATA.playlists.filter((p) => p.trackIds.some((x) => a.trackIds.includes(x))).slice(0, 3);
    const html = `<div class="detail-wrap" style="--detail-glow:${hexToRgba(a.color, 0.4)}">
      <div class="artist-hero">
        <div class="artist-hero-avatar"><img src="${esc(a.avatar)}" alt="${esc(a.name)}"></div>
        <div class="artist-hero-info">
          <div class="eyebrow"><span class="dot"></span>ARTIST · 音乐人</div>
          <h1>${esc(a.name)}</h1><div class="artist-hero-en">${esc(a.en)}</div>
          <p class="artist-hero-bio">${esc(a.bio)}</p>
          <div class="artist-hero-stats"><span class="head-stat">${ICONS.mic}<span>${a.genres.map(esc).join(' / ')}</span></span><span class="head-stat">${ICONS.disc}<span><b>${tracks.length}</b> 首作品</span></span><span class="head-stat">${ICONS.info}<span>${esc(a.city)}</span></span></div>
          <div class="detail-actions"><button class="btn btn-primary" data-action="play-artist" data-id="${esc(a.id)}">${ICONS.play}<span>播放全部作品</span></button><button class="btn btn-glass" data-action="shuffle-artist" data-id="${esc(a.id)}">${ICONS.shuffle}<span>随机播放</span></button></div>
        </div>
      </div>
      <div class="detail-body">
        <div class="detail-toolbar"><div class="detail-toolbar-title"><span>POPULAR TRACKS</span>热门曲目</div><span class="text-link" style="pointer-events:none">${tracks.length} 首 · ${fmtLong(dur)}</span></div>
        ${renderTrackTable(tracks, { context: 'artist', contextId: a.id })}
        <div class="section-head" style="margin-top:34px"><div><h2><span class="sec-mark"></span>收录歌单</h2><p>这些歌单里，都有 ${esc(a.name)} 的声音。</p></div></div>
        <div class="playlist-grid wide">${rel.map((p) => playlistCardHtml(p, { compact: true })).join('')}</div>
      </div>
    </div>`;
    setView(html);
  }

  /* ----------------------------- 视图：本地 / 收藏 / 最近 / 离线 ----------------------------- */
  function emptyStateHtml(iconName, title, desc, actionHtml) {
    return `<div class="empty-state"><div class="empty-visual">${ICONS[iconName] || ICONS.music}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${actionHtml || ''}</div>`;
  }
  /* ----------------------------- 收藏/最近/本地/下载：多选与批量删除 ----------------------------- */
  function librarySelectableUids(route = state.route) {
    if (route === 'favorites') return state.favorites.filter((uid) => !!getPlayerTrack(uid));
    if (route === 'recent') return state.recent.map((r) => r.uid).filter((uid) => !!getPlayerTrack(uid));
    if (route === 'local') return [...state.localTracks.map((t) => t.uid || t.id), ...visibleDemoUids()];
    if (route === 'downloads') return ui.downloads.map((t) => t.uid);
    return [];
  }
  function pruneLibrarySelection(uids) {
    const valid = new Set(uids); if (!ui.libSelection) ui.libSelection = new Set();
    ui.libSelection = new Set([...ui.libSelection].filter((uid) => valid.has(uid)));
  }
  function renderLibraryBulkBar(items, noun = '首') {
    const uids = items.map((t) => t.uid).filter(Boolean); const selected = uids.filter((u) => ui.libSelection.has(u)).length;
    const all = uids.length > 0 && selected === uids.length;
    return `<div class="lib-bulk-bar"><label class="lib-master-check"><input type="checkbox" class="lib-check" data-action="lib-toggle-all"${all ? ' checked' : ''}${uids.length ? '' : ' disabled'}><span>全选</span></label><span class="lib-sel-count">已选 <b>${selected}</b> / ${uids.length} ${noun}</span><span class="lib-bulk-spacer"></span><button class="text-btn lib-clear-btn" data-action="lib-clear-selection"${selected ? '' : ' disabled'}>取消选择</button><button class="btn btn-soft btn-sm lib-delete-btn" data-action="lib-delete-selected"${selected ? '' : ' disabled'}>${ICONS.trash}<span>删除所选${selected ? `（${selected}）` : ''}</span></button></div>`;
  }
  function updateLibrarySelectionUI() {
    const sel = ui.libSelection || new Set();
    const uids = librarySelectableUids(); const selected = uids.filter((u) => sel.has(u));
    $$('[data-action="lib-toggle"]', view).forEach((chk) => { chk.checked = sel.has(chk.dataset.uid); });
    $$('[data-action="lib-toggle-all"]', view).forEach((box) => { box.checked = uids.length > 0 && selected.length === uids.length; box.indeterminate = selected.length > 0 && selected.length < uids.length; box.disabled = !uids.length; });
    $$('.lib-sel-count', view).forEach((el) => { el.innerHTML = `已选 <b>${selected.length}</b> / ${uids.length} 首`; });
    $$('[data-action="lib-clear-selection"]', view).forEach((b) => { b.disabled = !selected.length; });
    $$('[data-action="lib-delete-selected"]', view).forEach((b) => { b.disabled = !selected.length; const span = $('span', b); if (span) span.textContent = `删除所选${selected.length ? `（${selected.length}）` : ''}`; });
  }
  async function deleteLibraryItems(context, uidList) {
    const wanted = new Set((uidList || []).filter(Boolean)); if (!wanted.size) { toast('先勾选要删除的曲目', 'info'); return; }
    const n = wanted.size;
    if (context === 'favorites') {
      const before = state.favorites.length; state.favorites = state.favorites.filter((u) => !wanted.has(u));
      saveState(); refreshLikeUI(); syncTrackRows(); renderRoute();
      toast(`已取消收藏 ${before - state.favorites.length} 首`, 'info', 2600); return;
    }
    if (context === 'recent') {
      const before = state.recent.length; state.recent = state.recent.filter((r) => !wanted.has(r.uid));
      if (state.lastPlayed && wanted.has(state.lastPlayed.uid)) state.lastPlayed = null;
      saveState(); renderRoute(); toast(`已从最近播放移除 ${before - state.recent.length} 首`, 'info', 2600); return;
    }
    if (context === 'local') {
      let localRemoved = 0, demoHidden = 0;
      for (const uid of wanted) {
        if (String(uid).startsWith('demo:')) { if (!state.hiddenDemo.includes(uid)) { state.hiddenDemo.push(uid); demoHidden++; } }
        else { const before = state.localTracks.length; state.localTracks = state.localTracks.filter((t) => (t.uid || t.id) !== uid); if (state.localTracks.length < before) localRemoved++; }
      }
      state.favorites = state.favorites.filter((u) => !wanted.has(u));
      state.recent = state.recent.filter((r) => !wanted.has(r.uid));
      if (state.lastUid && wanted.has(state.lastUid)) state.lastUid = null;
      if (state.lastPlayed && wanted.has(state.lastPlayed.uid)) state.lastPlayed = null;
      saveState(); updateSidebarCounts(); renderRoute();
      const parts = []; if (localRemoved) parts.push(`移出 ${localRemoved} 首本地音频（磁盘原文件保留）`); if (demoHidden) parts.push(`移出 ${demoHidden} 首内置母带（可在本地音乐页恢复）`);
      toast(`已从本地音乐移除：${parts.join('，') || `${n} 项`}`, 'info', 3200); return;
    }
    if (context === 'downloads') {
      let ok = 0, failed = 0;
      for (const uid of wanted) {
        try { const res = await api.deleteDownload(uid); if (res && res.ok) ok++; else failed++; } catch (_) { failed++; }
      }
      state.favorites = state.favorites.filter((u) => !wanted.has(u));
      state.recent = state.recent.filter((r) => !wanted.has(r.uid));
      if (state.lastUid && wanted.has(state.lastUid)) state.lastUid = null;
      if (state.lastPlayed && wanted.has(state.lastPlayed.uid)) state.lastPlayed = null;
      saveState(); await refreshDownloads(); renderRoute();
      toast(failed ? `已删除 ${ok} 首下载，${failed} 首删除失败` : `已删除 ${ok} 首下载（对应音频文件已从本机移除）`, failed ? 'error' : 'info', 3200); return;
    }
  }
  function renderFavorites() {
    const tracks = state.favorites.map(getPlayerTrack).filter(Boolean);
    pruneLibrarySelection(tracks.map((t) => t.uid));
    const dur = sum(tracks.map((t) => t.duration || 0));
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>MY FAVORITES</div><h1>我的收藏</h1><p>所有让你按下红心的瞬间，都收在这里。收藏会保存在本机；勾选后可批量取消收藏，单首右侧垃圾桶也可直接取消。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.heart}<span><b>${tracks.length}</b> 首已收藏</span></span>${tracks.length ? `<button class="btn btn-primary btn-sm" data-action="play-favorites">${ICONS.play}<span>播放全部</span></button>` : ''}</div></div>`;
    if (!tracks.length) setView(html + emptyStateHtml('heart', '还没有收藏的歌曲', '在发现页或播放栏点一下红心，喜欢的歌就会出现在这里。', `<button class="btn btn-primary" data-action="go-route" data-route="home">${ICONS.compass}<span>去发现音乐</span></button>`));
    else setView(html + renderLibraryBulkBar(tracks) + renderTrackTable(tracks, { context: 'favorites', showRemove: true, selectable: true }) + `<div class="home-footer-note"><div class="hfn-left">${ICONS.heart}<span>共 ${tracks.length} 首 · ${fmtLong(dur)}，收藏保存在本机</span></div><div>勾选曲目可批量删除 · 点击歌曲任意位置即可播放</div></div>`);
  }
  function renderRecent() {
    const tracks = state.recent.map((r) => getPlayerTrack(r.uid)).filter(Boolean);
    pruneLibrarySelection(tracks.map((t) => t.uid));
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>RECENTLY PLAYED</div><h1>最近播放</h1><p>记录最近 40 首播放过的曲目。勾选后可批量从播放记录移除，也可单首删除或清空全部记录。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.clock}<span><b>${tracks.length}</b> 首记录</span></span>${tracks.length ? `<button class="btn btn-soft btn-sm" data-action="clear-recent">${ICONS.trash}<span>清空记录</span></button>` : ''}</div></div>`;
    if (!tracks.length) setView(html + emptyStateHtml('clock', '还没有播放记录', '随便点开一首歌，听过的旋律会按时间顺序出现在这里。', `<button class="btn btn-primary" data-action="play-demo-all">${ICONS.play}<span>从本周热歌开始</span></button>`));
    else setView(html + renderLibraryBulkBar(tracks) + renderTrackTable(tracks, { context: 'recent', showRemove: true, selectable: true }) + `<div class="home-footer-note"><div class="hfn-left">${ICONS.clock}<span>只保留最近 40 首，记录保存在本机</span></div><div>勾选曲目可批量删除 · 继续聆听，从任意一首开始</div></div>`);
  }
  function renderLocal() {
    const imported = state.localTracks.map(makeLocalTrack);
    const demo = demoPlayerTracks();
    const lib = [...demo, ...imported];
    pruneLibrarySelection(lib.map((t) => t.uid));
    const lossless = lib.filter((t) => t.quality && t.quality.lossless).length;
    const impSize = sum(state.localTracks.map((t) => Number(t.size) || 0));
    let html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>LOCAL LIBRARY</div><h1>本地音乐</h1><p>把散落在电脑里的 MP3、FLAC、WAV 收进来，与 8 首内置母带一起管理。曲目信息由本机 ffprobe 读取，音频文件不会离开你的电脑。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.shield}<span>本地解析 · 不上传文件</span></span></div></div>
      <div class="stat-cards">
        <div class="stat-card"><div class="stat-icon">${ICONS.music}</div><div class="stat-text"><small>曲库曲目</small><b>${lib.length}<em>首</em></b></div></div>
        <div class="stat-card"><div class="stat-icon blue">${ICONS.sparkle}</div><div class="stat-text"><small>无损曲目</small><b>${lossless}<em>首 · 含 8 首母带</em></b></div></div>
        <div class="stat-card"><div class="stat-icon warm">${ICONS.download}</div><div class="stat-text"><small>已导入文件</small><b>${imported.length}<em>个 · ${fmtSize(impSize)}</em></b></div></div>
      </div>
      <div class="import-zone" id="importZone">
        <div class="import-left"><div class="import-badge">${ICONS.upload}</div><div><h3>导入本地音乐</h3><p>支持 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS / AIFF / WMA，可多选文件或整个文件夹，也可以把文件拖到这里。<kbd>${imported.length ? '再次导入会自动去重' : '支持整文件夹批量导入'}</kbd></p></div></div>
        <div class="import-actions"><button class="btn btn-primary" data-action="import-files">${ICONS.upload}<span>选择音频文件</span></button><button class="btn btn-soft" data-action="import-folder">${ICONS.folderOpen}<span>选择文件夹</span></button></div>
      </div>`;
    if (lib.length) html += renderLibraryBulkBar(lib);
    if (imported.length) {
      html += `<div class="section-head" style="margin-top:4px"><div><h2><span class="sec-mark"></span>我的导入 <span style="font-family:Sora,sans-serif;font-size:12px;color:#6f7685;font-weight:500">${imported.length} 首</span></h2><p>来自本机文件，已写入本地曲库，下次启动仍然保留。勾选删除只移出曲库，磁盘原文件保留。</p></div><button class="text-link" data-action="play-local-imported"><span>播放我的导入</span>${ICONS.play}</button></div>${renderTrackTable(imported, { context: 'local-imported', showRemove: true, selectable: true })}`;
    }
    html += `<div class="section-head" style="${imported.length ? 'margin-top:34px' : ''}"><div><h2><span class="sec-mark"></span>内置母带曲库 <span style="font-family:Sora,sans-serif;font-size:12px;color:#6f7685;font-weight:500">${demo.length} 首</span></h2><p>啾音乐原创企划 VOL.01 · 原创曲目以 FLAC 24bit / 96kHz 合成并随应用离线内置；勾选移出后可随时恢复。</p></div><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${state.hiddenDemo.length ? `<button class="text-link" data-action="restore-demo"><span>恢复已移出的 ${state.hiddenDemo.length} 首内置母带</span>${ICONS.rotate}</button>` : ''}<button class="text-link" data-action="play-local-builtin"><span>播放内置曲库</span>${ICONS.play}</button></div></div>${demo.length ? renderTrackTable(demo, { context: 'local-builtin', showRemove: true, selectable: true }) : `<div class="search-error-note" style="background:rgba(255,255,255,.035);border-color:var(--line);color:#9aa3b2">${ICONS.info}<span>内置母带已全部移出，可点上方「恢复已移出的内置母带」重新加入。</span></div>`}`;
    if (!lib.length) html += `<div class="home-footer-note"><div class="hfn-left">${ICONS.info}<span>本地音乐为空 · 可导入本机音频，或恢复内置母带</span></div></div>`;
    setView(html);
  }
  function renderOffline() {
    const demo = demoPlayerTracks();
    const dur = sum(demo.map((t) => t.duration || 0));
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>OFFLINE MASTERS</div><h1>离线曲库</h1><p>8 首原创曲目以 24bit / 96kHz FLAC 母带随应用内置在本机，无需网络也能完整播放。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.shield}<span><b>8</b> 首 · 24bit / 96kHz FLAC</span></span></div></div>
      <div class="import-zone" style="border-style:solid;border-color:rgba(215,255,79,.17)">
        <div class="import-left"><div class="import-badge">${ICONS.download}</div><div><h3>离线母带包 VOL.01 · 已就绪</h3><p>${demo.length} 首曲目 · ${fmtLong(dur)} · 24bit / 96kHz 无损 FLAC · 全部啾音乐原创合成，打开即播，不占用在线流量。</p></div></div>
        <div class="import-actions"><button class="btn btn-primary" data-action="play-offline">${ICONS.play}<span>播放全部</span></button><button class="btn btn-glass" data-action="shuffle-offline">${ICONS.shuffle}<span>随机漫游</span></button></div>
      </div>
      ${renderTrackTable(demo, { context: 'offline' })}
      <div class="home-footer-note"><div class="hfn-left">${ICONS.vinyl}<span>每首曲目由纯 NumPy 合成，并经 FFmpeg 编码为 24bit / 96kHz FLAC</span></div><div>共 ${fmtLong(dur)} · 可离线播放</div></div>`;
    setView(html);
  }

  /* ----------------------------- 我的下载 / 完整曲目下载 ----------------------------- */
  function normDedupe(s) { return String(s || '').toLowerCase().replace(/[\s\.\-_'’·()（）\[\]【】]/g, ''); }
  function setDownloadBtn(uid, opts = {}) {
    const row = view ? $(`.online-row[data-online-uid="${CSS.escape(uid)}"]`, view) : null;
    if (!row) return;
    const old = $('[data-dl-btn]', row);
    if (!old) return;
    let html;
    if (opts.busy) {
      html = `<span class="row-action-btn dl is-busy" data-dl-btn="${esc(uid)}"><span class="spinner-dot" style="gap:3px"><i></i><i></i><i></i></span><span>${esc(opts.text || '匹配音质')}</span></span>`;
    } else if (opts.done) {
      html = `<button class="row-action-btn dl dl-done" data-action="download-online" data-online-uid="${esc(uid)}" data-dl-btn="${esc(uid)}" title="完整曲目已保存到本机，点击播放本地文件">${ICONS.check}<span>已下载</span></button>`;
    } else {
      html = `<button class="row-action-btn dl" data-action="download-online" data-online-uid="${esc(uid)}" data-dl-btn="${esc(uid)}" title="寻找完整最高音质并下载到我的下载">${ICONS.download}<span>${esc(opts.text || '下载')}</span></button>`;
    }
    old.outerHTML = html;
  }
  function updateDownloadButtons() {
    if (!view) return;
    $$('.online-row', view).forEach((row) => {
      const uid = row.dataset.onlineUid;
      const item = ui.onlineIndex.get(uid);
      if (!item) return;
      if (ui.downloadBusy.has(uid)) setDownloadBtn(uid, { busy: true, text: '匹配中' });
      else if (downloadedForOrigin(item.source, item.id)) setDownloadBtn(uid, { done: true });
      else setDownloadBtn(uid, {});
    });
  }
  function showDownloadStatus(opts = {}) {
    const el = $('#downloadStatus');
    if (!el) return;
    el.classList.remove('hidden');
    const pct = clamp(Number(opts.percent) || 0, 0, 100);
    el.innerHTML = `<div class="ds-top"><div class="ds-ico">${opts.batch ? ICONS.download : ICONS.sparkle}</div><div class="ds-text"><b>${esc(opts.title || '下载任务')}</b><small>${esc(opts.text || '正在处理…')}</small></div><span class="ds-percent">${pct}%</span></div><div class="ds-bar"><i style="width:${pct}%"></i></div><div class="ds-actions">${opts.batch && ui.batchActive ? `<button class="text-btn" data-ds="cancel">停止批量下载</button>` : ''}<button class="text-btn" data-ds="close">收起</button></div>`;
  }
  function hideDownloadStatus() { const el = $('#downloadStatus'); if (el) el.classList.add('hidden'); }
  function setupDownloadEvents() {
    ui.requestItemMap = new Map();
    $('#downloadStatus').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ds]'); if (!b) return;
      if (b.dataset.ds === 'cancel') { ui.batchCancel = true; toast('将在当前曲目完成后停止批量下载', 'info'); b.textContent = '正在停止…'; b.disabled = true; return; }
      if (b.dataset.ds === 'close') hideDownloadStatus();
    });
    api.onDownloadProgress((p) => {
      const itemUid = ui.requestItemMap.get(p.requestId) || p.uid;
      if (itemUid) setDownloadBtn(itemUid, { busy: true, text: p.percent >= 100 ? '校验中…' : `${Math.min(99, p.percent || 0)}%` });
      if (ui.currentDsRequest === p.requestId) {
        ui.currentDsPercent = Math.min(100, Number(p.percent) || 0);
        showDownloadStatus({ title: ui.currentDsTitle, text: p.percent >= 100 ? '下载完成，正在校验完整时长与编码…' : `正在下载完整音源 · ${fmtSize(p.received)}${p.total ? ' / ' + fmtSize(p.total) : ''}`, percent: p.percent || 0, batch: ui.currentDsBatch });
      }
    });
    api.onDownloadStatus((s) => {
      if (ui.currentDsRequest === s.requestId) {
        showDownloadStatus({ title: ui.currentDsTitle, text: s.text || '正在处理…', percent: ui.currentDsPercent || 0, batch: ui.currentDsBatch });
      }
    });
  }
  async function downloadItem(item, opts = {}) {
    if (!item || !item.source || !item.id) return { ok: false, reason: '缺少曲目信息' };
    const existing = downloadedForOrigin(item.source, item.id);
    if (existing && !opts.force) return { ok: true, existing: true, track: existing };
    if (ui.downloadBusy.has(item.uid)) return { ok: false, reason: '这首曲目正在下载中' };
    const requestId = opts.requestId || item.uid;
    ui.downloadBusy.add(item.uid);
    ui.requestItemMap.set(requestId, item.uid);
    ui.currentDsRequest = requestId; ui.currentDsTitle = `${item.title}${item.artist ? ' · ' + item.artist : ''}`; ui.currentDsBatch = !!opts.batch; ui.currentDsPercent = 0;
    setDownloadBtn(item.uid, { busy: true, text: '匹配中' });
    showDownloadStatus({ title: ui.currentDsTitle, text: `正在按「${qualityChoice(currentDownloadQuality()).short}」匹配完整音源（试听片段自动跳过）…`, percent: 0, batch: !!opts.batch });
    try {
      const res = await api.downloadTrack({ ...item, requestId, quality: currentDownloadQuality() });
      if (res && res.ok && res.track) {
        await refreshDownloads();
        setDownloadBtn(item.uid, { done: true });
        if (!opts.batch) {
          showDownloadStatus({ title: ui.currentDsTitle, text: `已保存完整曲目 · ${res.track.quality?.label || '已保存'} · ${fmtSize(res.track.size || 0)}`, percent: 100, batch: false });
          setTimeout(() => { if (!ui.batchActive && !ui.currentDsRequest) hideDownloadStatus(); }, 3600);
          toast(`已下载完整曲目：${item.title} · ${res.track.quality?.label || '已保存'}`, 'success', 3800);
        }
        if (state.route === 'downloads') renderDownloads();
        return { ok: true, existing: !!res.existing, track: res.track, quality: res.quality || res.track.quality };
      }
      const reason = (res && res.reason) || '未找到完整音源';
      if (!opts.batch) {
        showDownloadStatus({ title: ui.currentDsTitle, text: reason, percent: 0, batch: false });
        setTimeout(() => { if (!ui.batchActive && !ui.currentDsRequest) hideDownloadStatus(); }, 4300);
        toast(`${item.title}：${reason}`, 'error', 4300); setDownloadBtn(item.uid, { text: '重试' });
      }
      return { ok: false, reason };
    } catch (err) {
      const reason = String(err && err.message ? err.message : err);
      if (!opts.batch) {
        showDownloadStatus({ title: ui.currentDsTitle, text: `下载失败 · ${reason}`, percent: 0, batch: false });
        setTimeout(() => { if (!ui.batchActive && !ui.currentDsRequest) hideDownloadStatus(); }, 4300);
        toast(`${item.title}：下载失败 · ${reason}`, 'error', 4300); setDownloadBtn(item.uid, { text: '重试' });
      }
      return { ok: false, reason };
    } finally {
      ui.downloadBusy.delete(item.uid);
      ui.requestItemMap.delete(requestId);
      if (ui.currentDsRequest === requestId) ui.currentDsRequest = null;
      updateDownloadButtons();
    }
  }
  async function downloadOnlineByUid(uid) {
    const item = ui.onlineIndex.get(uid) || state.onlineSaved.find((t) => t.uid === uid);
    if (!item) return;
    if (downloadedForOrigin(item.source, item.id)) { await handleOnlineClick(uid); return; }
    await downloadItem(item, { batch: false });
  }
  async function downloadBatch(items, label = '批量下载') {
    if (ui.batchActive) { toast('已有批量下载任务进行中，请稍候', 'info'); return; }
    const queue = []; const seen = new Set(); const names = new Set();
    for (const it of items || []) {
      if (!it || !it.source || !it.id) continue;
      const key = `${it.source}:${it.id}`; if (seen.has(key)) continue; seen.add(key);
      const nk = `${normDedupe(baseTrackName(it.title))}|${normDedupe(it.artist)}`;
      if (downloadedForOrigin(it.source, it.id) || names.has(nk)) continue;
      names.add(nk); queue.push(it);
    }
    if (!queue.length) { toast('当前列表中的完整曲目都已下载，无需重复保存', 'info'); if (state.route === 'downloads') renderDownloads(); return; }
    ui.batchActive = true; ui.batchCancel = false;
    let ok = 0, failed = 0, skipped = 0;
    const total = queue.length;
    for (let i = 0; i < queue.length; i++) {
      if (ui.batchCancel) break;
      const it = queue[i];
      ui.currentDsBatch = true;
      const res = await downloadItem(it, { batch: true, requestId: `batch:${i}:${it.uid}` });
      if (res.ok) { if (res.existing) skipped++; else ok++; } else failed++;
      if (state.route === 'search' || state.route === 'downloads') {
        const batchBtn = $(`[data-action="download-search-all"]`, view); if (batchBtn) batchBtn.disabled = true;
      }
    }
    ui.batchActive = false; const cancelled = ui.batchCancel; ui.batchCancel = false;
    showDownloadStatus({ title: cancelled ? `${label}已停止` : `${label}完成`, text: `新增 ${ok} 首 · 已有 ${skipped} 首${failed ? ` · 未找到完整音源 ${failed} 首` : ''}`, percent: 100, batch: false });
    ui.currentDsRequest = null;
    toast(cancelled ? `${label}已停止：新增 ${ok} 首` : `${label}完成：新增 ${ok} 首${failed ? `，${failed} 首未找到完整音源` : ''}`, failed ? 'info' : 'success', 4400);
    await refreshDownloads();
    if (state.route === 'downloads') renderDownloads();
    else if (state.route === 'search') renderSearch();
    else if (state.route === 'playlist' || state.route === 'online-artist') renderRoute();
    setTimeout(() => { if (!ui.batchActive && !ui.currentDsRequest) hideDownloadStatus(); }, 5000);
  }
  function baseTrackName(title) {
    let x = String(title || '');
    for (let i = 0; i < 3; i++) x = x.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, ' ');
    return x.replace(/\s[-–—]\s*(live|伴奏|纯音乐|钢琴版|翻唱|cover|remix|dj|现场|正式版|原唱).*$/i, '').replace(/\s+/g, ' ').trim();
  }
  async function downloadCurrentSearchList() {
    if (ui.batchActive) { toast('已有批量下载任务进行中，请稍候', 'info'); return; }
    const ctx = ui.onlineListContext;
    const items = (ctx && Array.isArray(ctx.items) && ctx.items.length && state.route !== 'search') ? ctx.items : onlineItemsForFilter(ui.searchResults, ui.searchFilter);
    if (!items.length) { toast('当前列表没有可下载的在线曲目', 'info'); return; }
    await downloadBatch(items, `下载当前列表（${items.length} 条）`);
  }
  async function downloadRecentOnline() {
    if (ui.batchActive) { toast('已有批量下载任务进行中，请稍候', 'info'); return; }
    const items = [];
    for (const r of state.recent) {
      if ((r.uid || '').startsWith('dl:')) continue;
      const b = getBaseTrack(r.uid);
      if (b && b.source !== 'demo' && b.source !== 'local') items.push(b);
    }
    if (!items.length) { toast('最近播放里没有尚未下载的在线曲目', 'info'); return; }
    await downloadBatch(items, '补全最近播放的在线曲目');
  }
  function renderDownloads() {
    const list = ui.downloads.map(makeDownloadedTrack);
    pruneLibrarySelection(list.map((t) => t.uid));
    const lossless = list.filter((t) => t.quality && t.quality.lossless).length;
    const hires = list.filter((t) => t.quality && t.quality.lossless && (t.quality.bitDepth >= 24 || t.quality.sampleRate >= 88200)).length;
    const totalSize = sum(list.map((t) => Number(t.size) || 0));
    const builtinCount = list.filter((t) => t.isPreloaded).length;
    const recentItems = [];
    for (const r of state.recent) { if ((r.uid || '').startsWith('dl:')) continue; const b = getBaseTrack(r.uid); if (b && b.source !== 'demo' && b.source !== 'local') recentItems.push(b); }
    const dqChoice = qualityChoice(currentDownloadQuality());
    let html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>DOWNLOAD LIBRARY</div><h1>我的下载</h1><p>完整曲目直接保存到本机曲库，离线也能完整播放。当前下载与缓存品质为「${esc(dqChoice.short)}」，可在「设置 → 音质偏好」调整；每次下载都会做文件头与完整时长双重校验。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.shield}<span>完整时长校验 · 自动剔除试听片段</span></span></div></div>
      <div class="download-feature"><div class="import-left"><div class="import-badge">${ICONS.download}</div><div><h3>完整曲目下载引擎 · 下载品质：${esc(dqChoice.short)}</h3><p>已内置 <b>${builtinCount}</b> 首热门完整曲目；在搜索页点「下载」或「下载当前列表」，应用会按当前下载品质跨平台匹配并保存到这里。已下载 ${list.length} 首，其中无损 <b>${lossless}</b> 首${hires ? `（高解析 ${hires} 首）` : ''}。勾选后可批量删除。</p></div></div><div class="import-actions"><button class="btn btn-primary" data-action="focus-search">${ICONS.search}<span>去搜索下载</span></button>${list.length ? `<button class="btn btn-soft" data-action="play-downloads">${ICONS.play}<span>播放全部已下载</span></button>` : ''}${recentItems.length ? `<button class="btn btn-soft" data-action="download-from-recent" ${ui.batchActive ? 'disabled' : ''}>${ICONS.sparkle}<span>补全最近播放的在线曲目</span></button>` : ''}</div></div>
      <div class="stat-cards">
        <div class="stat-card"><div class="stat-icon">${ICONS.download}</div><div class="stat-text"><small>已下载曲目</small><b>${list.length}<em>首 · 含 ${builtinCount} 首内置热歌</em></b></div></div>
        <div class="stat-card"><div class="stat-icon blue">${ICONS.sparkle}</div><div class="stat-text"><small>无损 / 高解析</small><b>${lossless}<em>首${hires ? ` · 高解析 ${hires} 首` : ''}</em></b></div></div>
        <div class="stat-card"><div class="stat-icon warm">${ICONS.folder}</div><div class="stat-text"><small>占用空间</small><b>${fmtSize(totalSize)}<em>本机下载目录</em></b></div></div>
      </div>`;
    if (!list.length) {
      html += emptyStateHtml('download', '还没有下载的完整曲目', '在搜索页找到喜欢的歌，点击「下载」；或直接点「去搜索下载」开始建立你的离线曲库。', `<button class="btn btn-primary" data-action="focus-search">${ICONS.search}<span>去搜索下载</span></button>`);
    } else {
      html += renderLibraryBulkBar(list) + renderTrackTable(list, { context: 'downloads', showRemove: true, selectable: true });
      html += `<div class="home-footer-note"><div class="hfn-left">${ICONS.folder}<span>已下载文件保存在本机下载目录，删除记录会同时移除对应音频文件；勾选可一次删除多首</span></div><div>全部曲目通过完整时长与文件头校验</div></div>`;
    }
    setView(html);
  }

  /* ----------------------------- 视图：界面定制（分组编辑 + 每组独立保存） ----------------------------- */
  function renderAppearance() {
    if (!ui.apDraft) ui.apDraft = normalizeAppearanceFrom(state.appearance);
    ui.apBase = normalizeAppearance();
    const a = apDraft();
    const customCard = a.wallpaperCustomUrl ? `<div class="wallpaper-card custom-card ${a.wallpaperId === 'custom' ? 'active' : ''}" data-action="ap-wallpaper" data-id="custom" role="button" tabindex="0" title="使用我的图片"><img src="${esc(a.wallpaperCustomUrl)}" alt="我的图片"><span class="wp-name">${esc(a.wallpaperName || '我的图片')}</span><button class="wp-remove" data-action="ap-remove-custom" title="移除这张自定义图片" aria-label="移除自定义图片">×</button></div>` : '';
    const opPct = Math.round(clamp(a.opacity, 0, 1) * 100);
    const blurPct = Math.round(clamp(a.blur, 0, 24) / 24 * 100);
    const html = `<div class="page-head ap-page-head"><div><div class="eyebrow"><span class="dot"></span>APPEARANCE</div><h1>界面定制</h1><p>把播放器改成你的样子。每项改动都会实时预览，满意后点该项的保存键写入本机；未保存就离开，会自动还原。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.palette}<span>点右上角头像随时回来</span></span></div></div>
      <div class="appearance-grid ap-clean-grid">
        <div class="ap-col">
          <section class="appearance-panel">
            <div class="ap-head"><div><div class="eyebrow"><span class="dot"></span>COLOR THEME</div><h3>主题配色</h3><p>选一套喜欢的强调色，同步到按钮、选中态、进度条与光晕。</p></div><span class="ap-step">01 / THEME</span></div>
            <div class="theme-swatches">${THEME_PRESETS.map((p) => `<button class="theme-swatch ${a.accentId === p.id ? 'active' : ''}" data-action="ap-accent" data-id="${p.id}" style="--sw:${p.color}"><span class="swatch-dot"></span><span>${esc(p.name)}</span></button>`).join('')}</div>
            <div class="theme-custom-row"><label for="apAccentCustom">自定义强调色：<b id="apAccentValue" style="color:var(--accent);font-family:'Sora',sans-serif;font-weight:600;margin-left:4px">${esc(a.accent.toUpperCase())}</b></label><span class="color-input-wrap"><input type="color" id="apAccentCustom" value="${esc(a.accent)}" aria-label="自定义强调色"><span>HEX</span></span></div>
            <div class="ap-group-foot"><span class="ap-group-note">预览实时生效，保存后下次打开仍保留</span><button class="btn btn-primary btn-sm ap-save-btn" data-action="ap-save-theme" data-save-group="theme" disabled><span>主题色已保存</span></button></div>
            <div class="ap-divider"></div>
            <div class="ap-head" style="margin-bottom:14px"><div><div class="eyebrow"><span class="dot"></span>PROFILE</div><h3 style="margin-top:2px">主页与头像</h3><p>称呼、签名和头像，决定首页与右上角的样子。</p></div></div>
            <div class="ap-avatar-row"><div class="ap-avatar-preview ${a.avatar ? 'has-image' : ''}" id="apAvatarPreview" style="${a.avatar ? `background-image:url(&quot;${esc(a.avatar)}&quot;)` : ''}"><span>${esc((a.name || 'L').trim().slice(0, 1).toUpperCase() || 'L')}</span></div><div class="ap-avatar-actions"><b>我的头像</b><small>显示在顶栏右上角，支持 JPG / PNG / WebP / GIF。</small><div class="ap-avatar-btns"><button class="ap-inline-btn" data-action="ap-upload-avatar">${ICONS.camera}<span>${a.avatar ? '更换我的头像' : '上传我的头像'}</span></button>${a.avatar ? `<button class="ap-inline-btn ap-muted-btn" data-action="ap-reset-avatar">${ICONS.rotate}<span>恢复默认</span></button>` : ''}</div></div></div>
            <div class="ap-field-row"><label for="apName">主页称呼</label><input class="ap-text-input" id="apName" type="text" maxlength="12" value="${esc(a.name)}" placeholder="例如：Lynn" autocomplete="off" spellcheck="false"></div>
            <div class="ap-field-row"><label for="apSignature">主页签名</label><input class="ap-text-input" id="apSignature" type="text" maxlength="40" value="${esc(a.signature)}" placeholder="留空则跟随时间自动问候" autocomplete="off" spellcheck="false"></div>
            <div class="ap-group-foot"><span class="ap-group-note">称呼、签名和头像共用这一个保存键</span><button class="btn btn-primary btn-sm ap-save-btn" data-action="ap-save-profile" data-save-group="profile" disabled><span>资料与头像已保存</span></button></div>
          </section>
        </div>
        <div class="ap-col">
          <section class="appearance-panel">
            <div class="ap-head"><div><div class="eyebrow warm"><span class="dot"></span>WALLPAPER &amp; DISPLAY</div><h3>界面背景</h3><p>${BUILTIN_WALLPAPERS.length} 张系统自带背景（含当前桌面同款）、纯色极简，或上传自己的图片。亮色壁纸自动切亮色界面，深色壁纸自动切深色界面。</p></div><span class="ap-step">02 / BACKGROUND</span></div>
            <div class="wallpaper-grid">
              <button class="wallpaper-card none-card ${a.wallpaperId === 'none' ? 'active' : ''}" data-action="ap-wallpaper" data-id="none">${ICONS.image}<span>纯色极简</span><span class="wp-name">无壁纸</span></button>
              ${BUILTIN_WALLPAPERS.map((w) => `<button class="wallpaper-card ${a.wallpaperId === w.id ? 'active' : ''}" data-action="ap-wallpaper" data-id="${w.id}"><img src="${esc(w.url)}" alt="${esc(w.name)}"><span class="wp-name">${esc(w.name)}</span></button>`).join('')}
              ${customCard}
              <button class="wallpaper-card upload-card" data-action="ap-upload-wallpaper">${ICONS.imagePlus}<span>上传我的图片</span><span class="wp-name">JPG / PNG / WebP</span></button>
            </div>
            <div class="ap-wallpaper-row"><div class="ap-wallpaper-current" id="apWallpaperCurrent">${a.wallpaper ? `当前背景：<b>${esc(a.wallpaperName || '我的图片')}</b>${a.wallpaperId === 'custom' ? ' · 自定义图片' : a.wallpaperLight ? ' · 亮色系' : ' · 深色系'}` : '当前背景：<b>未设置</b> · 保持极简深色界面'}</div><button class="ap-inline-btn" data-action="ap-sync-desktop" title="读取 Windows 当前桌面壁纸并预览">${ICONS.rotate}<span>读取当前桌面</span></button></div>
            <div class="ap-slider-row"><label for="apOpacity">背景显眼程度</label><div class="range-wrap ap-slider-wrap"><input type="range" id="apOpacity" min="0" max="100" step="1" value="${opPct}" aria-label="背景显眼程度"><div class="range-fill" id="apOpacityFill" style="width:${opPct}%"></div></div><span class="range-val" id="apOpacityVal">${opPct}%</span></div>
            <div class="ap-slider-row"><label for="apBlur">背景柔焦模糊</label><div class="range-wrap ap-slider-wrap"><input type="range" id="apBlur" min="0" max="24" step="1" value="${Math.round(a.blur)}" aria-label="背景柔焦模糊"><div class="range-fill" id="apBlurFill" style="width:${blurPct}%"></div></div><span class="range-val" id="apBlurVal">${Math.round(a.blur)}px</span></div>
            <div class="ap-tip">${ICONS.shield}<span>上传的图片会复制到本机应用目录，原图片移动或删除也照常显示，不会上传到网络。</span></div>
            <div class="ap-group-foot ap-wallpaper-foot"><button class="btn btn-soft btn-sm" data-action="appearance-reset">${ICONS.rotate}<span>恢复默认外观</span></button><span class="ap-save-hint" id="apUnsavedHint">所有修改已保存到本机</span><button class="btn btn-primary btn-sm ap-save-btn" data-action="ap-save-wallpaper" data-save-group="wallpaper" disabled><span>背景与显示已保存</span></button></div>
          </section>
        </div>
      </div>`;
    setView(html);
    updateAppearancePreviewControls();
  }

  /* ----------------------------- 视图：界面定制（旧版保留，不再调用） ----------------------------- */
  function _renderAppearanceOld() {
    const a = normalizeAppearance();
    const customCard = a.wallpaperCustomUrl ? `<div class="wallpaper-card custom-card ${a.wallpaperId === 'custom' ? 'active' : ''}" data-action="ap-wallpaper" data-id="custom" role="button" tabindex="0" title="使用我的图片"><img src="${esc(a.wallpaperCustomUrl)}" alt="我的图片"><span class="wp-name">${esc(a.wallpaperName || '我的图片')}</span><button class="wp-remove" data-action="ap-remove-custom" title="移除这张自定义图片" aria-label="移除自定义图片">×</button></div>` : '';
    const opPct = Math.round(clamp(a.opacity, 0, 1) * 100);
    const blurPct = Math.round(clamp(a.blur, 0, 24) / 24 * 100);
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>APPEARANCE STUDIO</div><h1>界面定制</h1><p>把播放器改成你的样子：选一套主题色、换一张喜欢的背景图。这里既有奶白、初雪、樱粉、薄荷等亮色系与深色系，也有当前桌面同款；还可以上传自己的图片做壁纸或头像，亮色壁纸会自动切换亮色界面。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.palette}<span>实时预览 · 自动保存</span></span></div></div>
      <div class="appearance-grid">
        <div style="display:grid;gap:18px">
          <section class="appearance-panel">
            <div class="ap-head"><div><div class="eyebrow"><span class="dot"></span>COLOR THEME</div><h3>主题配色</h3><p>强调色会同步到按钮、选中态、进度条与光晕；深色界面本身保持不变，白天夜里都清晰。</p></div><span class="ap-step">01 / THEME</span></div>
            <div class="theme-swatches">${THEME_PRESETS.map((p) => `<button class="theme-swatch ${a.accentId === p.id ? 'active' : ''}" data-action="ap-accent" data-id="${p.id}" style="--sw:${p.color}"><span class="swatch-dot"></span><span>${esc(p.name)}</span></button>`).join('')}</div>
            <div class="theme-custom-row"><label for="apAccentCustom">自定义强调色：<b id="apAccentValue" style="color:var(--accent);font-family:'Sora',sans-serif;font-weight:600;margin-left:4px">${esc(a.accent.toUpperCase())}</b></label><span class="color-input-wrap"><input type="color" id="apAccentCustom" value="${esc(a.accent)}" aria-label="自定义强调色"><span>HEX</span></span></div>
            <div class="ap-divider"></div>
            <div class="ap-head" style="margin-bottom:14px"><div><h3 style="margin-top:0">主页与头像</h3><p>改一个称呼和签名，再决定要不要换成自己的头像。</p></div></div>
            <div class="ap-avatar-row"><div class="ap-avatar-preview ${a.avatar ? 'has-image' : ''}" id="apAvatarPreview" style="${a.avatar ? `background-image:url(&quot;${esc(a.avatar)}&quot;)` : ''}"><span>${esc((a.name || 'L').trim().slice(0, 1).toUpperCase() || 'L')}</span></div><div class="ap-avatar-actions"><b>主页头像</b><small>显示在顶栏右上角，支持 JPG / PNG / WebP / GIF。</small><div class="ap-avatar-btns"><button class="ap-inline-btn" data-action="ap-upload-avatar">${a.avatar ? '更换头像' : '上传我的头像'}</button>${a.avatar ? '<button class="ap-inline-btn" data-action="ap-reset-avatar">恢复默认</button>' : ''}</div></div></div>
            <div class="ap-field-row"><label for="apName">主页称呼</label><input class="ap-text-input" id="apName" type="text" maxlength="12" value="${esc(a.name)}" placeholder="例如：Lynn" autocomplete="off" spellcheck="false"></div>
            <div class="ap-field-row"><label for="apSignature">主页签名</label><input class="ap-text-input" id="apSignature" type="text" maxlength="40" value="${esc(a.signature)}" placeholder="留空则跟随时间自动问候" autocomplete="off" spellcheck="false"></div>
            <div class="ap-actions"><button class="btn btn-soft btn-sm" data-action="appearance-reset">${ICONS.rotate}<span>恢复默认外观</span></button><span class="ap-save-hint"><i></i>修改已自动保存到本机</span></div>
          </section>
          <section class="appearance-panel">
            <div class="ap-head"><div><div class="eyebrow warm"><span class="dot"></span>YOUR OWN IMAGE</div><h3>用自己的图片</h3><p>背景图与头像都会复制一份到本机应用数据目录，原图片被移动或删除后仍能正常显示。</p></div><span class="ap-step">03 / UPLOAD</span></div>
            <div class="ap-actions" style="margin-top:16px"><button class="btn btn-primary btn-sm" data-action="ap-upload-wallpaper">${ICONS.imagePlus}<span>上传背景图片</span></button><button class="btn btn-soft btn-sm" data-action="ap-upload-avatar">${ICONS.mic}<span>上传我的头像</span></button></div>
            <div class="ap-tip">${ICONS.info}<span>背景图会铺在主页、歌单页、搜索页等内容区与侧边栏上，并按亮色/深色自动匹配遮罩与文字颜色；你可以用下面的滑杆随时调整背景的显眼程度。</span></div>
          </section>
        </div>
        <div style="display:grid;gap:18px">
          <section class="appearance-panel">
            <div class="ap-head"><div><div class="eyebrow"><span class="dot"></span>WALLPAPER GALLERY</div><h3>界面背景</h3><p>${BUILTIN_WALLPAPERS.length} 张系统自带背景：白色/亮色系、深色系与你的当前桌面同款，再加上你自己的图片；选「纯色极简」可回到干净的深色底。</p></div><span class="ap-step">02 / BACKGROUND</span></div>
            <div class="wallpaper-grid">
              <button class="wallpaper-card none-card ${a.wallpaperId === 'none' ? 'active' : ''}" data-action="ap-wallpaper" data-id="none">${ICONS.image}<span>纯色极简</span><span class="wp-name">无壁纸</span></button>
              ${BUILTIN_WALLPAPERS.map((w) => `<button class="wallpaper-card ${a.wallpaperId === w.id ? 'active' : ''}" data-action="ap-wallpaper" data-id="${w.id}"><img src="${esc(w.url)}" alt="${esc(w.name)}"><span class="wp-name">${esc(w.name)}</span></button>`).join('')}
              ${customCard}
              <button class="wallpaper-card upload-card" data-action="ap-upload-wallpaper">${ICONS.imagePlus}<span>上传我的图片</span><span class="wp-name">JPG / PNG / WebP</span></button>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div class="ap-wallpaper-current" id="apWallpaperCurrent">${a.wallpaper ? `当前背景：<b>${esc(a.wallpaperName || '我的图片')}</b>${a.wallpaperId === 'custom' ? ' · 自定义图片' : a.wallpaperLight ? ' · 亮色系' : ' · 深色系'}` : '当前背景：<b>未设置</b> · 保持极简深色界面'}</div><button class="ap-inline-btn" data-action="ap-sync-desktop" title="重新读取 Windows 当前桌面壁纸并应用">${ICONS.rotate} 读取当前桌面</button></div>
            <div class="ap-slider-row"><label for="apOpacity">背景显眼程度</label><div class="range-wrap ap-slider-wrap"><input type="range" id="apOpacity" min="0" max="100" step="1" value="${opPct}" aria-label="背景显眼程度"><div class="range-fill" id="apOpacityFill" style="width:${opPct}%"></div></div><span class="range-val" id="apOpacityVal">${opPct}%</span></div>
            <div class="ap-slider-row"><label for="apBlur">背景柔焦模糊</label><div class="range-wrap ap-slider-wrap"><input type="range" id="apBlur" min="0" max="24" step="1" value="${Math.round(a.blur)}" aria-label="背景柔焦模糊"><div class="range-fill" id="apBlurFill" style="width:${blurPct}%"></div></div><span class="range-val" id="apBlurVal">${Math.round(a.blur)}px</span></div>
            <div class="ap-tip">${ICONS.shield}<span>亮色/白色壁纸会自动启用亮色界面，深色壁纸保持深色界面；选择桌面同款或读取当前桌面即可把 Windows 桌面背景搬进软件。上传的图片仅保存在本机，不会离开这台电脑。</span></div>
          </section>
        </div>
      </div>`;
    setView(html);
  }

  /* ----------------------------- 视图：音源中心 ----------------------------- */
  const SOURCE_LOGO_STYLE = {
    netease: '--sp-bg:linear-gradient(135deg,#ff646b,#c11f3d);--sp-ink:#fff;',
    kuwo: '--sp-bg:linear-gradient(135deg,#ffc35a,#e27725);--sp-ink:#3c1c02;',
    kugou: '--sp-bg:linear-gradient(135deg,#5ab6ff,#1c66df);--sp-ink:#fff;',
    qq: '--sp-bg:linear-gradient(135deg,#38d98a,#0f9b61);--sp-ink:#062015;'
  };
  function renderSources() {
    const providers = ui.providers || [];
    const cards = providers.length ? providers.map((p) => {
      const style = SOURCE_LOGO_STYLE[p.id] || '';
      return `<div class="source-provider" style="--sp-accent:${esc(p.accent || '#d7ff4f')};">
        <div class="sp-head"><div class="sp-logo" style="${style}">${esc(p.initials || '音')}</div><div class="sp-title-wrap"><div class="sp-name-line"><span class="sp-name">${esc(p.name)}</span><span class="sp-status-dot"><i></i>检索在线</span></div><div class="sp-tagline">${esc(p.tagline || '')}</div></div></div>
        <div class="sp-flags"><span class="sp-flag">${ICONS.check}<span>多平台聚合</span></span><span class="sp-flag">${ICONS.wave}<span>完整曲目取链</span></span><span class="sp-flag">${ICONS.shield}<span>试听自动剔除</span></span></div>
        <div class="sp-note">${esc(p.qualityNote || '')}</div>
        <div class="sp-actions"><button class="btn btn-soft btn-sm" data-action="focus-search" data-provider="${esc(p.name)}">${ICONS.search}<span>用 ${esc(p.short || p.name)} 搜一首</span></button></div>
      </div>`;
    }).join('') : `<div class="search-loading" style="grid-column:1/-1"><span class="spinner-dot"><i></i><i></i><i></i></span><span>正在读取音源引擎状态…</span></div>`;
    const cookieOn = !!ui.hasNeteaseCookie;
    const html = `<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>SOURCE ENGINE</div><h1>音源中心</h1><p>一个搜索框，搜遍 4 个平台。完整曲目取链引擎会在多线路间自动切换，优先 FLAC 无损，其次 320k / 128k，并用文件头与完整时长双重复核。</p></div><div class="page-head-right"><span class="head-stat">${ICONS.radio}<span><b>${providers.length || 4}</b> 个平台已接入 · 支持整首下载</span></span></div></div>
      <div class="source-grid">${cards}</div>
      <div class="quality-strategy">
        <div class="qs-left">
          <div class="eyebrow"><span class="dot"></span>QUALITY LADDER</div>
          <h3>“完整 + 最高音质”是怎么取的</h3>
          <p>每次点击播放或下载，啾音乐都会同时向原平台条目与跨平台检索候选匹配完整音源，先从 FLAC 无损请求；所有链接嗅探文件头并按完整时长复核，长度不足的试听片会直接丢弃并继续换源。</p>
          <div class="tier-list">
            <div class="tier-item top"><b>母带 / Hi-Res</b><small>FLAC · 24bit+</small></div>
            <div class="tier-item"><b>无损 FLAC</b><small>FLAC · 16bit+</small></div>
            <div class="tier-item"><b>320k 高品质</b><small>MP3 · 320kbps</small></div>
            <div class="tier-item"><b>128k 标准</b><small>MP3 · 128kbps</small></div>
            <div class="tier-item"><b>试听片段</b><small>自动剔除并换源</small></div>
          </div>
          <div class="qs-note">${ICONS.info}<span>内置 8 首原创母带（24bit / 96kHz FLAC）与 10 首热门完整热歌包已随应用就绪；在线搜索的任意曲目都可以点「下载」保存完整最高可用音质到「我的下载」。</span></div>
        </div>
        <div class="qs-right">
          <div class="eyebrow warm"><span class="dot"></span>ACCOUNT BOOST</div>
          <h3>账号凭证 · 可选增强</h3>
          <p>不填凭证也能检索、播放并下载经校验的完整音源。填入网易云网页版 Cookie 后，官方接口与聚合线路会一并优先尝试更高音质档位；也可以直接点封面旁的「下载」，把整首歌收进本机曲库。</p>
          <div class="credential-status ${cookieOn ? 'on' : ''}" id="credStatus"><i></i><span>${cookieOn ? '已配置网易云凭证 · 官方接口与多线路同时匹配最高档位' : '未配置凭证 · 多线路聚合仍可获取完整 FLAC / 320k 音源，试听片段自动剔除'}</span></div>
          <div class="credential-form"><input class="credential-input" id="cookieInput" type="password" placeholder="粘贴网易云 Cookie（仅保存在本机）" autocomplete="off" spellcheck="false"><button class="btn btn-primary" data-action="save-cookie">保存</button><button class="btn btn-soft" data-action="clear-cookie">清除</button></div>
          <div class="credential-tip">凭证写入本机应用数据目录，仅用于向对应平台发起播放地址请求；界面与日志不会回显。清除后立即恢复免登录取流。</div>
        </div>
      </div>`;
    setView(html);
  }

  /* ----------------------------- 事件：本地导入与设置 ----------------------------- */
  function mergeLocalTracks(tracks) {
    if (!Array.isArray(tracks) || !tracks.length) return 0;
    let added = 0;
    for (const raw of tracks) {
      const t = makeLocalTrack(raw);
      if (!t.uid || !t.src) continue;
      if (!state.localTracks.some((x) => (x.uid || x.id) === t.uid)) { state.localTracks.push(raw); added++; }
    }
    if (added) {
      if (state.localTracks.length > 500) state.localTracks = state.localTracks.slice(-500);
      saveState(); updateSidebarCounts();
    }
    return added;
  }
  async function importLocal(mode) {
    if (ui.importing) return;
    ui.importing = true;
    const btn = $(`[data-action="import-${mode === 'folder' ? 'folder' : 'files'}"]`);
    const old = btn ? btn.innerHTML : '';
    if (btn) { btn.classList.add('is-busy'); btn.disabled = true; btn.innerHTML = `<span class="spinner-dot"><i></i><i></i><i></i></span><span>正在扫描…</span>`; }
    try {
      const tracks = await api.importDialog(mode === 'folder' ? 'folder' : 'files');
      const added = mergeLocalTracks(tracks || []);
      if (tracks && tracks.length) { toast(added ? `已导入 ${added} 首本地音乐` : '这些曲目已经在本地曲库中了', added ? 'success' : 'info'); if (state.route === 'local') renderLocal(); }
      else if (tracks && tracks.length === 0) { /* 用户取消或不支持的格式 */ }
    } catch (err) { toast(`导入失败：${err.message || err}`, 'error'); }
    ui.importing = false;
    if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('is-busy'); btn.innerHTML = old; hydrateIcons(btn); }
  }
  async function importDroppedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const paths = files.map((f) => { try { return api.getPathForFile(f); } catch (_) { return ''; } }).filter(Boolean);
    if (!paths.length) { toast('请使用“选择音频文件”导入，或重试拖入文件', 'info'); return; }
    toast(`正在解析 ${paths.length} 个文件…`, 'info');
    try {
      const tracks = await api.importPaths(paths);
      const added = mergeLocalTracks(tracks || []);
      if (tracks && tracks.length) { toast(added ? `已导入 ${added} 首本地音乐` : '没有新的可导入音频', added ? 'success' : 'info'); if (state.route === 'local') renderLocal(); else if (state.route === 'home') renderHome(); }
      else toast('未在这些路径中找到受支持的音频文件', 'error');
    } catch (err) { toast(`导入失败：${err.message || err}`, 'error'); }
  }
  async function saveCookie(clear) {
    try {
      const input = $('#cookieInput');
      const value = clear ? '' : (input ? input.value.trim() : '');
      if (!clear && !value) { toast('先粘贴网易云 Cookie，再点保存', 'info'); return; }
      const res = await api.saveSettings({ neteaseCookie: value });
      ui.hasNeteaseCookie = !!res.hasNeteaseCookie;
      if (input) input.value = '';
      toast(clear ? '已清除网易云凭证，恢复免登录取流' : '凭证已保存在本机，在线取流将优先请求更高档位', 'success');
      await refreshProviders();
      if (state.route === 'sources') renderSources();
      if (state.route === 'settings') { if (ui.appSettings) ui.appSettings.hasNeteaseCookie = ui.hasNeteaseCookie; renderSettings(); }
      hydrateIcons(view);
    } catch (err) { toast(`凭证保存失败：${err.message || err}`, 'error'); }
  }
  async function refreshProviders() {
    try { const list = await api.getProviders(); if (Array.isArray(list)) { ui.providers = list; updateSidebarCounts(); } } catch (_) {}
  }
  async function refreshSettings() {
    try { const s = await api.getSettings(); ui.hasNeteaseCookie = !!(s && s.hasNeteaseCookie); if (state.route === 'sources') renderSources(); } catch (_) {}
  }

  /* ----------------------------- 视图：设置（每组独立保存） ----------------------------- */
  function freshSettingsDraft(s) {
    return {
      cacheDir: (s && s.cacheDir) || '', downloadDir: (s && s.downloadDir) || '',
      notifyDownload: s ? s.notifyDownload !== false : true, hideToTray: s ? s.hideToTray !== false : true,
      playbackQuality: normalizeTierValue(s && s.playbackQuality, 'medium'), downloadQuality: normalizeTierValue(s && s.downloadQuality, 'medium'),
      autoNext: s ? s.autoNext !== false : true, showTranslation: s ? s.showTranslation !== false : true,
      preventSleep: s ? s.preventSleep !== false : true, autoStart: !!(s && s.autoStart),
      lyricSize: ['standard', 'large', 'xlarge'].includes(s && s.lyricSize) ? s.lyricSize : 'standard',
    };
  }
  async function openSettingsPage() {
    ui.appSettings = null; ui.settingsDraft = null;
    navigate('settings');
  }
  function renderSettings() {
    if (!ui.appSettings) {
      setView(`<div class="page-head"><div><div class="eyebrow"><span class="dot"></span>PREFERENCES</div><h1>设置</h1><p>正在读取本机设置…</p></div></div><div class="settings-loading"><span class="spinner-dot"><i></i><i></i><i></i></span><span>正在读取设置</span></div>`);
      api.getAppSettings().then((s) => {
        if (!s || s.ok === false) { if (state.route === 'settings') setView('<div class="empty-state"><h3>设置读取失败</h3><p>请稍后重试。</p></div>'); return; }
        ui.appSettings = s; ui.settingsDraft = freshSettingsDraft(s);
        if (state.route === 'settings') { renderSettings(); hydrateIcons(view); }
      }).catch(() => { if (state.route === 'settings') setView('<div class="empty-state"><h3>设置读取失败</h3><p>请稍后重试。</p></div>'); });
      return;
    }
    if (!ui.settingsDraft) ui.settingsDraft = freshSettingsDraft(ui.appSettings);
    const s = ui.appSettings, d = ui.settingsDraft;
    const cs = s.cacheStats || { files: 0, bytes: 0 };
    const version = s.version || appInfo.version || '1.0.0';
    const html = `<div class="page-head settings-head"><div><div class="eyebrow"><span class="dot"></span>PREFERENCES</div><h1>设置</h1><p>目录、通知与托盘集中管理。每组修改后点对应保存键，未保存的改动不会写入。</p></div><div class="page-head-right"><span class="version-pill">${ICONS.sparkle}<span>啾音乐 v${esc(version)}</span></span></div></div>
      <div class="settings-grid">
        <section class="settings-card settings-quality-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.wave}</div><div><h3>音质偏好</h3><p>播放品质与下载缓存品质分开设置，默认都是中等品质（320k）；播放栏右侧的音质徽章也可随时切换播放品质。</p></div></div>
          <div class="st-quality-block">
            <div class="st-quality-label"><b>播放品质</b><small>在线歌曲起播与切歌时优先匹配的档位</small></div>
            <div class="st-quality-opts" data-quality-group="playback">${QUALITY_CHOICES.map((t) => `<button class="st-qopt${d.playbackQuality === t.id ? ' active' : ''}" data-action="settings-pick-quality" data-kind="playback" data-quality="${t.id}" title="${esc(t.desc)}"><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></button>`).join('')}</div>
          </div>
          <div class="st-quality-block">
            <div class="st-quality-label"><b>下载与缓存品质</b><small>点「下载」或批量下载时优先匹配的档位</small></div>
            <div class="st-quality-opts" data-quality-group="download">${QUALITY_CHOICES.map((t) => `<button class="st-qopt${d.downloadQuality === t.id ? ' active' : ''}" data-action="settings-pick-quality" data-kind="download" data-quality="${t.id}" title="${esc(t.desc)}"><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></button>`).join('')}</div>
          </div>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stQualityNote">播放品质：${esc(qualityChoice(d.playbackQuality).short)} · 下载缓存：${esc(qualityChoice(d.downloadQuality).short)} · 已保存并生效</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-quality" disabled><span>保存音质偏好</span></button></div>
        </section>
        <section class="settings-card settings-playback-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.headphones}</div><div><h3>播放与系统</h3><p>借鉴主流音乐平台的日常听歌习惯：自动接播、歌词翻译与字号、播放时阻止电脑休眠，以及登录后自动启动。</p></div></div>
          <div class="st-toggle-grid">
            <label class="st-switch-row" for="stAutoNext"><span><b>自动播放下一首</b><small>当前歌曲结束后继续播放队列</small></span><input type="checkbox" id="stAutoNext" class="st-switch" ${d.autoNext ? 'checked' : ''}><i></i></label>
            <label class="st-switch-row" for="stShowTranslation"><span><b>显示歌词翻译</b><small>有翻译时在原文下方显示译文</small></span><input type="checkbox" id="stShowTranslation" class="st-switch" ${d.showTranslation ? 'checked' : ''}><i></i></label>
            <label class="st-switch-row" for="stPreventSleep"><span><b>播放时阻止电脑休眠</b><small>让后台听歌保持连续</small></span><input type="checkbox" id="stPreventSleep" class="st-switch" ${d.preventSleep ? 'checked' : ''}><i></i></label>
            <label class="st-switch-row" for="stAutoStart"><span><b>开机后自动启动啾音乐</b><small>登录 Windows 后自动打开（安装版生效）</small></span><input type="checkbox" id="stAutoStart" class="st-switch" ${d.autoStart ? 'checked' : ''}><i></i></label>
          </div>
          <div class="st-quality-block st-lyric-block">
            <div class="st-quality-label"><b>歌词字号</b><small>正在播放、沉浸歌词与全屏歌词同步缩放</small></div>
            <div class="st-quality-opts st-lyric-opts">${[['standard', '标准'], ['large', '大'], ['xlarge', '特大']].map(([id, label]) => `<button class="st-qopt st-lyric-opt${d.lyricSize === id ? ' active' : ''}" data-action="settings-pick-lyric-size" data-size="${id}"><b>${label}</b></button>`).join('')}</div>
          </div>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stPlaybackNote">自动接播、歌词翻译/字号、防休眠与开机自启均已就绪</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-playback" disabled><span>保存播放与系统设置</span></button></div>
        </section>
        <section class="settings-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.folderOpen}</div><div><h3>歌曲缓存地址</h3><p>在线播放解析、同步歌词、全网搜索与歌单结果缓存，都放在这里；清空后下次联网会重新加载。</p></div></div>
          <div class="st-path" id="stCachePath" title="${esc(d.cacheDir)}">${esc(d.cacheDir || '未设置')}</div>
          <div class="st-card-actions">
            <button class="btn btn-soft btn-sm" data-action="settings-pick-dir" data-kind="cacheDir">${ICONS.folderOpen}<span>更换文件夹</span></button>
            <button class="btn btn-ghost-soft btn-sm" data-action="settings-open-dir" data-kind="cacheDir">${ICONS.external}<span>打开</span></button>
            <button class="st-text-btn" data-action="settings-clear-cache" title="清空歌词与解析缓存">清空缓存<span>${cs.files ? `${cs.files} 项 · ${fmtSize(cs.bytes)}` : '暂无缓存'}</span></button>
          </div>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stCacheNote">缓存可随时清空，不会影响已下载歌曲。</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-cache" disabled><span>保存缓存位置</span></button></div>
        </section>
        <section class="settings-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.download}</div><div><h3>歌曲下载地址</h3><p>下载的完整歌曲会保存到新目录，已有下载自动迁移过去。</p></div></div>
          <div class="st-path" id="stDownloadPath" title="${esc(d.downloadDir)}">${esc(d.downloadDir || '未设置')}</div>
          <div class="st-card-actions">
            <button class="btn btn-soft btn-sm" data-action="settings-pick-dir" data-kind="downloadDir">${ICONS.folderOpen}<span>更换文件夹</span></button>
            <button class="btn btn-ghost-soft btn-sm" data-action="settings-open-dir" data-kind="downloadDir">${ICONS.external}<span>打开</span></button>
            <span class="st-tip-inline">${ICONS.info}<span>内置 10 首热歌随软件保存，换目录后照常可用</span></span>
          </div>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stDownloadNote">修改目录并保存后，自动把已下载的歌曲复制到新位置。</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-download" disabled><span>保存下载位置</span></button></div>
        </section>
        <section class="settings-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.bell}</div><div><h3>下载完成通知</h3><p>整首歌曲下载并校验完成后，弹出系统通知；点通知可直达「我的下载」。</p></div></div>
          <label class="st-switch-row" for="stNotify"><span><b>完成时通知我</b><small>软件内仍会显示完成进度与提示</small></span><input type="checkbox" id="stNotify" class="st-switch" ${d.notifyDownload ? 'checked' : ''}><i></i></label>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stNotifyNote">通知只在本机弹出。</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-notify" disabled><span>保存通知设置</span></button></div>
        </section>
        <section class="settings-card">
          <div class="st-card-head"><div class="st-ico">${ICONS.minus}</div><div><h3>隐藏 / 退出与托盘</h3><p>开启后点窗口关闭键只收进右下角托盘，音乐继续播放；也可从托盘菜单播放、暂停、下一首或退出。</p></div></div>
          <label class="st-switch-row" for="stTray"><span><b>关闭窗口时隐藏到系统托盘</b><small>托盘图标常驻，右键可退出啾音乐</small></span><input type="checkbox" id="stTray" class="st-switch" ${d.hideToTray ? 'checked' : ''}><i></i></label>
          <div class="st-tray-actions">
            <button class="btn btn-soft btn-sm" data-action="settings-hide-tray">${ICONS.minus}<span>隐藏到托盘</span></button>
            <button class="btn btn-soft btn-sm st-quit-btn" data-action="settings-quit">${ICONS.x}<span>退出啾音乐</span></button>
          </div>
          <div class="ap-group-foot"><span class="ap-group-note st-note" id="stTrayNote">隐藏到托盘不会打断正在播放的歌曲。</span><button class="btn btn-primary btn-sm st-save-btn" data-action="settings-save-tray" disabled><span>保存托盘设置</span></button></div>
        </section>
        <section class="settings-card settings-contact-card">
          <div class="settings-contact-copy">
            <div class="eyebrow"><span class="dot"></span>AUTHOR &amp; DEVELOPER</div>
            <h3>联系作者与开发者</h3>
            <p>嗨，我是 <b>贷后小富</b>，啾音乐的作者与开发者。使用中遇到问题，或想要一个更顺手的小功能，欢迎扫码加我微信直接聊。</p>
            <div class="author-tags"><span>${ICONS.sparkle}独立开发</span><span>${ICONS.heart}用心打磨</span><span>${ICONS.music}啾啾科技</span></div>
            <div class="author-meta"><b>贷后小富</b><span>作者 / 开发者 · 浙江杭州</span></div>
            <div class="settings-version-line">啾音乐 JIU MUSIC · v${esc(version)}${s.electron ? ` · Electron ${esc(s.electron)}` : ''}</div>
          </div>
          <div class="author-qr-large"><button class="author-qr-btn" data-action="settings-zoom-qr" aria-label="放大作者微信二维码"><img src="../assets/about/author-wechat.jpg" alt="作者贷后小富的微信二维码"><span>微信扫码 · 添加作者</span></button></div>
        </section>
        <section class="settings-card settings-advanced-card">
          <details class="settings-advanced">
            <summary>${ICONS.shield}<span>高级 · 网易云 Cookie（可选）</span><em>${s.hasNeteaseCookie ? '已配置' : '免登录可用'}</em>${ICONS.chevronDown}</summary>
            <p>填入自己的网易云网页 Cookie 后，原平台接口会优先尝试更高档位；留空时四平台检索、完整播放与下载照常使用。</p>
            <div class="cookie-row"><input class="ap-text-input" id="cookieInput" type="password" placeholder="${s.hasNeteaseCookie ? '已保存凭证，留空则保持不变' : '粘贴 MUSIC_U=… 等 Cookie'}" autocomplete="off" spellcheck="false"><button class="btn btn-primary btn-sm" data-action="save-cookie">${ICONS.check}<span>保存凭证</span></button><button class="btn btn-soft btn-sm" data-action="clear-cookie">清除</button></div>
          </details>
        </section>
      </div>`;
    setView(html);
    hydrateIcons(view);
    updateSettingsDirtyUI();
  }
  function settingsGroupDirty(group) {
    const s = ui.appSettings || {}, d = ui.settingsDraft || {};
    if (group === 'cache') return String(d.cacheDir || '') !== String(s.cacheDir || '');
    if (group === 'download') return String(d.downloadDir || '') !== String(s.downloadDir || '');
    if (group === 'notify') return !!d.notifyDownload !== (s.notifyDownload !== false);
    if (group === 'tray') return !!d.hideToTray !== (s.hideToTray !== false);
    if (group === 'quality') return d.playbackQuality !== normalizeTierValue(s.playbackQuality, 'medium') || d.downloadQuality !== normalizeTierValue(s.downloadQuality, 'medium');
    if (group === 'playback') return !!d.autoNext !== (s.autoNext !== false) || !!d.showTranslation !== (s.showTranslation !== false) || !!d.preventSleep !== (s.preventSleep !== false) || !!d.autoStart !== !!s.autoStart || d.lyricSize !== (['standard', 'large', 'xlarge'].includes(s.lyricSize) ? s.lyricSize : 'standard');
    return false;
  }
  function updateSettingsDirtyUI() {
    const d = ui.settingsDraft, s = ui.appSettings; if (!d || !s) return;
    const cp = $('#stCachePath'); if (cp) { cp.textContent = d.cacheDir || '未设置'; cp.title = d.cacheDir || ''; cp.classList.toggle('is-dirty', settingsGroupDirty('cache')); }
    const dp = $('#stDownloadPath'); if (dp) { dp.textContent = d.downloadDir || '未设置'; dp.title = d.downloadDir || ''; dp.classList.toggle('is-dirty', settingsGroupDirty('download')); }
    const groups = [['quality', 'settings-save-quality', '保存音质偏好'], ['playback', 'settings-save-playback', '保存播放与系统设置'], ['cache', 'settings-save-cache', '保存缓存位置'], ['download', 'settings-save-download', '保存下载位置'], ['notify', 'settings-save-notify', '保存通知设置'], ['tray', 'settings-save-tray', '保存托盘设置']];
    for (const [g, action, label] of groups) {
      const btn = $(`[data-action="${action}"]`); if (btn) { const dirty = settingsGroupDirty(g); btn.disabled = !dirty; btn.classList.toggle('is-dirty', dirty); btn.innerHTML = `<span>${dirty ? label : '已保存'}</span>`; }
    }
    const cn = $('#stCacheNote'); if (cn) cn.textContent = settingsGroupDirty('cache') ? '已选新目录 · 点右侧保存后，新缓存才会写到这里' : '缓存可随时清空，不会影响已下载歌曲。';
    const dn = $('#stDownloadNote'); if (dn) dn.textContent = settingsGroupDirty('download') ? '已选新目录 · 点右侧保存，已下载歌曲会复制迁移' : '修改目录并保存后，自动把已下载的歌曲复制到新位置。';
    const nn = $('#stNotifyNote'); if (nn) nn.textContent = settingsGroupDirty('notify') ? '有修改尚未保存' : '通知只在本机弹出。';
    const tn = $('#stTrayNote'); if (tn) tn.textContent = settingsGroupDirty('tray') ? '有修改尚未保存' : '隐藏到托盘不会打断正在播放的歌曲。';
    const notify = $('#stNotify'); if (notify) notify.checked = !!d.notifyDownload;
    const trayChk = $('#stTray'); if (trayChk) trayChk.checked = !!d.hideToTray;
    $$('.st-qopt', view).forEach((b) => { const curVal = b.dataset.kind === 'playback' ? d.playbackQuality : d.downloadQuality; b.classList.toggle('active', b.dataset.quality === curVal); });
    $$('.st-lyric-opt', view).forEach((b) => b.classList.toggle('active', b.dataset.size === d.lyricSize));
    const qn = $('#stQualityNote'); if (qn) qn.textContent = `播放品质：${qualityChoice(d.playbackQuality).short} · 下载缓存：${qualityChoice(d.downloadQuality).short}${settingsGroupDirty('quality') ? ' · 有修改尚未保存' : ' · 已保存并生效'}`;
    const pn = $('#stPlaybackNote'); if (pn) pn.textContent = settingsGroupDirty('playback') ? '有修改尚未保存；保存后自动生效' : '自动接播、歌词翻译/字号、防休眠与开机自启均已就绪';
    [['stAutoNext', 'autoNext'], ['stShowTranslation', 'showTranslation'], ['stPreventSleep', 'preventSleep'], ['stAutoStart', 'autoStart']].forEach(([id, key]) => { const el = document.getElementById(id); if (el) el.checked = !!d[key]; });
  }

  /* ----------------------------- 事件：视图代理 ----------------------------- */
  view.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target || !view.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'lib-toggle') {
      const uid = target.dataset.uid || '';
      if (uid) { if (target.checked) ui.libSelection.add(uid); else ui.libSelection.delete(uid); }
      updateLibrarySelectionUI(); return;
    }
    if (action === 'lib-toggle-all') {
      const uids = librarySelectableUids(); const all = uids.length > 0 && uids.every((u) => ui.libSelection.has(u));
      if (all) uids.forEach((u) => ui.libSelection.delete(u)); else uids.forEach((u) => ui.libSelection.add(u));
      updateLibrarySelectionUI(); return;
    }
    if (action === 'lib-clear-selection') { ui.libSelection.clear(); updateLibrarySelectionUI(); return; }
    if (action === 'lib-delete-selected') {
      const uids = librarySelectableUids().filter((u) => ui.libSelection.has(u));
      if (!uids.length) { toast('先勾选要删除的曲目', 'info'); return; }
      await deleteLibraryItems(state.route, uids); return;
    }
    if (action === 'restore-demo') { state.hiddenDemo = []; saveState(); renderRoute(); toast('已恢复全部内置母带', 'success', 2200); return; }
    if (action === 'go-route') { navigate(target.dataset.route || 'home'); return; }
    if (action === 'go-back') { goBack(); return; }
    if (action === 'open-online-artist') { const artist = target.dataset.artist || ''; if (artist) navigate('online-artist', artist); return; }
    if (action === 'search-refresh') { if (ui.searchQuery) await runSearch(ui.searchQuery, { historyMode: 'none', force: true }); return; }
    if (action === 'play-online-list' || action === 'shuffle-online-list') {
      const items = (ui.onlineListContext && ui.onlineListContext.items) ? ui.onlineListContext.items : [];
      if (!items.length) { toast('当前歌单没有可播放的在线曲目', 'info'); return; }
      const list = action === 'shuffle-online-list' ? shuffleArray(items) : items;
      const ok = await playOnlineItems(list, 0, {});
      if (ok) toast(`${action === 'shuffle-online-list' ? '随机播放' : '播放全部'} · ${list.length} 首${action === 'shuffle-online-list' ? '' : '（点击任一首可从此列表继续）'}`, 'info', 2400);
      return;
    }
    if (action === 'play-online-artist-all' || action === 'shuffle-online-artist') {
      const items = (ui.onlineListContext && ui.onlineListContext.items) ? ui.onlineListContext.items : [];
      if (!items.length) { toast('当前歌手没有可播放的在线曲目', 'info'); return; }
      const list = action === 'shuffle-online-artist' ? shuffleArray(items) : items;
      const ok = await playOnlineItems(list, 0, {});
      if (ok) toast(`${action === 'shuffle-online-artist' ? '随机播放' : '播放全部'} · ${String(state.param || '').trim() || '在线歌手'} · ${list.length} 首`, 'info', 2400);
      return;
    }
    if (action === 'refresh-online-artist') {
      const artist = target.dataset.artist || String(state.param || '');
      if (target.disabled) return; target.disabled = true;
      await renderOnlineArtist(artist, true);
      toast('已联网刷新歌手歌曲并缓存到本机', 'success', 2600);
      return;
    }
    if (action === 'refresh-imported-playlist') {
      const key = target.dataset.id; if (!key || target.disabled) return; target.disabled = true;
      try {
        const res = await api.refreshImportedPlaylist(key);
        if (res && res.ok && res.playlist) {
          await refreshImportedPlaylists(); renderSidebarPlaylists();
          toast(`歌单已更新 · ${res.playlist.title}（${res.playlist.tracks.length} 首，已重新缓存到本机）`, 'success', 3200);
          if (state.route === 'playlist' && state.param === key) renderRoute();
        } else toast((res && res.reason) || '刷新歌单失败', 'error', 4200);
      } catch (e) { toast(`刷新歌单失败：${e.message || e}`, 'error', 4200); }
      finally { if (target.isConnected) target.disabled = false; }
      return;
    }
    if (action === 'remove-imported-playlist') { await removeImportedPlaylist(target.dataset.id, { leave: true }); return; }
    if (action === 'open-playlist') { if (target.dataset.id) navigate('playlist', target.dataset.id); return; }
    if (action === 'open-artist') { if (target.dataset.id) navigate('artist', target.dataset.id); return; }
    if (action === 'play-playlist' || action === 'shuffle-playlist') {
      const pl = getPlaylist(target.dataset.id); if (!pl) return;
      const refs = pl.trackIds.map((id) => `demo:${id}`);
      if (refs.length) { if (action === 'shuffle-playlist') { const order = shuffleArray(refs); await playCollection(order, 0, { shuffleAll: true }); } else await playCollection(refs, 0, {}); }
      return;
    }
    if (action === 'toggle-my-playlist' || action === 'collect-playlist') {
      const id = target.dataset.id; if (!id) return;
      const pl = getPlaylist(id); if (!pl) return;
      const i = state.myPlaylists.indexOf(id);
      if (i >= 0) { state.myPlaylists.splice(i, 1); toast(`已从我的歌单移除 · ${pl.title}`, 'info'); }
      else { state.myPlaylists.push(id); toast(`已添加到我的歌单 · ${pl.title}`, 'success'); }
      saveState(); renderSidebarPlaylists(); renderRoute(); return;
    }
    if (action === 'play-demo-all') { await playCollection(demoUids.slice(), 0, {}); return; }
    if (action === 'play-local-builtin') { const v = visibleDemoUids(); if (!v.length) { toast('本地内置母带已移出，可先恢复', 'info'); return; } await playCollection(v, 0, {}); return; }
    if (action === 'play-offline') { await playCollection(demoUids.slice(), 0, {}); return; }
    if (action === 'shuffle-offline') { await playCollection(demoUids.slice(), 0, { shuffleAll: true }); return; }
    if (action === 'play-local-imported') { const refs = state.localTracks.map((t) => t.uid || t.id); if (!refs.length) { toast('还没有导入本地音乐', 'info'); return; } await playCollection(refs, 0, {}); return; }
    if (action === 'play-favorites') { const refs = state.favorites.filter((u) => getBaseTrack(u)); if (refs.length) await playCollection(refs, 0, {}); return; }
    if (action === 'play-artist' || action === 'shuffle-artist') {
      const a = getArtist(target.dataset.id); if (!a) return;
      const refs = a.trackIds.map((id) => `demo:${id}`);
      if (action === 'shuffle-artist') await playCollection(shuffleArray(refs), 0, { shuffleAll: true }); else await playCollection(refs, 0, {});
      return;
    }
    if (action === 'mood-play') { const refs = allLibraryUids(); if (refs.length) { toast('私人漫游已开启 · 随机播放一首', 'info'); await playCollection(refs, Math.floor(Math.random() * refs.length), { shuffleAll: true }); } return; }
    if (action === 'continue-play') {
      const uid = target.dataset.uid; const start = Number(target.dataset.start) || 0;
      if (!uid || !getBaseTrack(uid)) return;
      if (player.hasStarted && player.current && player.current.uid === uid) { togglePlay(); return; }
      const base = getBaseTrack(uid);
      let refs;
      if (base.source === 'demo') refs = player.baseQueue.includes(uid) ? player.baseQueue.slice() : demoUids.slice();
      else refs = player.baseQueue.includes(uid) ? player.baseQueue.slice() : [uid];
      await playCollection(refs, Math.max(0, refs.indexOf(uid)), { startAt: start });
      return;
    }
    if (action === 'like') { const uid = target.dataset.likeUid || target.dataset.likeTarget; if (uid) toggleLike(uid); return; }
    if (action === 'play-track') {
      const uid = target.dataset.uid; if (!uid) return;
      await handlePlayTrack(uid, target.dataset.context || 'demo', target.dataset.contextId || '');
      return;
    }
    if (action === 'play-online') { const row = target.closest('.online-row'); const uid = row ? row.dataset.onlineUid : target.dataset.onlineUid; if (uid) await handleOnlineClick(uid); return; }
    if (action === 'download-online') { const uid = target.dataset.onlineUid || target.dataset.dlBtn; if (uid) await downloadOnlineByUid(uid); return; }
    if (action === 'download-search-all') { await downloadCurrentSearchList(); return; }
    if (action === 'play-downloads') {
      const refs = ui.downloads.map((d) => d.uid).filter((u) => getBaseTrack(u));
      if (refs.length) await playCollection(refs, 0, {}); else toast('还没有已下载的曲目', 'info');
      return;
    }
    if (action === 'download-from-recent') { await downloadRecentOnline(); return; }
    if (action === 'remove-download') {
      const uid = target.dataset.uid; if (!uid) return; ui.libSelection.delete(uid);
      await deleteLibraryItems('downloads', [uid]); return;
    }
    if (action === 'remove-local') {
      const uid = target.dataset.uid; if (!uid) return; ui.libSelection.delete(uid);
      await deleteLibraryItems('local', [uid]); return;
    }
    if (action === 'remove-favorite') { const uid = target.dataset.uid; if (!uid) return; ui.libSelection.delete(uid); await deleteLibraryItems('favorites', [uid]); return; }
    if (action === 'remove-recent') { const uid = target.dataset.uid; if (!uid) return; ui.libSelection.delete(uid); await deleteLibraryItems('recent', [uid]); return; }
    if (action === 'playlist-filter') { ui.playlistFilter = target.dataset.filter || 'all'; renderPlaylists(); return; }
    if (action === 'search-hint') { const q = target.dataset.q || ''; if (q) { searchInput.value = q; $('#searchWrap').classList.add('has-value'); await runSearch(q, { historyMode: 'push' }); } return; }
    if (action === 'search-filter') { ui.searchFilter = target.dataset.filter || 'all'; renderSearch(); return; }
    if (action === 'import-files' || action === 'import-folder') { await importLocal(action === 'import-folder' ? 'folder' : 'files'); return; }
    if (action === 'clear-recent') { state.recent = []; ui.libSelection.clear(); state.lastPlayed = null; saveState(); toast('播放记录已清空', 'info'); renderRoute(); return; }
    if (action === 'save-cookie') { await saveCookie(false); return; }
    if (action === 'clear-cookie') { await saveCookie(true); return; }
    if (action === 'settings-pick-dir') {
      const kind = target.dataset.kind === 'cacheDir' ? 'cacheDir' : 'downloadDir';
      const res = await api.chooseDirectory(kind);
      if (res && res.ok && res.path) {
        ui.settingsDraft[kind] = res.path; updateSettingsDirtyUI();
        toast(kind === 'cacheDir' ? '已选择新的缓存文件夹，点「保存缓存位置」生效' : '已选择新的下载文件夹，点「保存下载位置」生效', 'info', 2600);
      } else if (res && res.reason) toast(res.reason, 'error');
      return;
    }
    if (action === 'settings-open-dir') {
      const ok = await api.openSettingsFolder(target.dataset.kind === 'cacheDir' ? 'cacheDir' : 'downloadDir');
      if (!ok) toast('打开文件夹失败，请先保存目录后再试', 'error');
      return;
    }
    if (action === 'settings-clear-cache') {
      const res = await api.clearAppCache();
      if (res && res.ok) {
        ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); renderSettings();
        toast(`缓存已清空${res.cleared && res.cleared.removedFiles ? ` · 共 ${res.cleared.removedFiles} 项` : ''}`, 'success');
      } else toast((res && res.reason) || '清空缓存失败', 'error');
      return;
    }
    if (action === 'settings-save-cache') {
      const res = await api.saveAppSettings({ cacheDir: ui.settingsDraft.cacheDir });
      if (res && res.ok) { ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); renderSettings(); toast('歌曲缓存地址已保存', 'success'); }
      else toast((res && res.reason) || '保存缓存地址失败', 'error');
      return;
    }
    if (action === 'settings-pick-quality') {
      if (!ui.settingsDraft) return;
      const kind = target.dataset.kind === 'download' ? 'download' : 'playback';
      const q = normalizeTierValue(target.dataset.quality);
      if (kind === 'download') ui.settingsDraft.downloadQuality = q; else ui.settingsDraft.playbackQuality = q;
      updateSettingsDirtyUI(); return;
    }
    if (action === 'settings-pick-lyric-size') {
      if (!ui.settingsDraft) return;
      const sz = ['standard', 'large', 'xlarge'].includes(target.dataset.size) ? target.dataset.size : 'standard';
      ui.settingsDraft.lyricSize = sz; updateSettingsDirtyUI(); return;
    }
    if (action === 'settings-save-quality') {
      if (!ui.settingsDraft) return;
      const prevPlayback = currentPlaybackQuality();
      const res = await api.saveAppSettings({ playbackQuality: ui.settingsDraft.playbackQuality, downloadQuality: ui.settingsDraft.downloadQuality });
      if (res && res.ok) {
        ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); applyPreferenceClasses();
        renderSettings(); updateQualityUI(player.current, player.current && player.current.quality);
        const cur = player.current; const online = cur && cur.source !== 'demo' && cur.source !== 'local' && !cur.isLocal && !cur.isDownloaded && player.hasStarted;
        if (currentPlaybackQuality() !== prevPlayback && online) { toast('音质偏好已保存，正在按新的播放品质重新匹配当前歌曲…', 'info', 2400); await reloadCurrentForQuality(); }
        else toast('音质偏好已保存并生效', 'success');
      } else toast((res && res.reason) || '保存音质偏好失败', 'error');
      return;
    }
    if (action === 'settings-save-playback') {
      if (!ui.settingsDraft) return;
      const d0 = ui.settingsDraft;
      const res = await api.saveAppSettings({ autoNext: !!d0.autoNext, showTranslation: !!d0.showTranslation, preventSleep: !!d0.preventSleep, autoStart: !!d0.autoStart, lyricSize: d0.lyricSize });
      if (res && res.ok) {
        ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); applyPreferenceClasses();
        renderSettings();
        const cur = player.current;
        if (cur) {
          if (ui.npOpen) renderLyrics(cur, cur.source === 'demo');
          if (ui.immersionOpen) refreshImmersionForTrack();
          if (ui.fullLyricsOpen) { renderFullLyrics(); updateLyricState(audio.currentTime || 0, false); requestAnimationFrame(() => scrollFullLyric(true)); }
        }
        if (api.setPlayerState && lastPlayerStateSent !== null) { try { api.setPlayerState(!!lastPlayerStateSent); } catch (_) {} }
        toast('播放与系统设置已保存并生效', 'success');
      } else toast((res && res.reason) || '保存播放与系统设置失败', 'error');
      return;
    }
    if (action === 'settings-save-download') {
      const res = await api.saveAppSettings({ downloadDir: ui.settingsDraft.downloadDir });
      if (res && res.ok) {
        ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings);
        await refreshDownloads(); renderSettings();
        toast(`歌曲下载地址已保存${res.moved ? ` · 已迁移 ${res.moved} 首` : ''}`, 'success', 3000);
      } else toast((res && res.reason) || '保存下载地址失败', 'error');
      return;
    }
    if (action === 'settings-save-notify') {
      const res = await api.saveAppSettings({ notifyDownload: !!ui.settingsDraft.notifyDownload });
      if (res && res.ok) { ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); renderSettings(); toast('下载完成通知设置已保存', 'success'); }
      else toast((res && res.reason) || '保存通知设置失败', 'error');
      return;
    }
    if (action === 'settings-save-tray') {
      const res = await api.saveAppSettings({ hideToTray: !!ui.settingsDraft.hideToTray });
      if (res && res.ok) { ui.appSettings = res.settings; ui.settingsDraft = freshSettingsDraft(res.settings); renderSettings(); toast('托盘设置已保存', 'success'); }
      else toast((res && res.reason) || '保存托盘设置失败', 'error');
      return;
    }
    if (action === 'settings-hide-tray') { if (api.window && api.window.hideToTray) await api.window.hideToTray(); else if (api.window) api.window.minimize(); return; }
    if (action === 'settings-quit') { if (api.quitApp) await api.quitApp(); return; }
    if (action === 'settings-zoom-qr') { openQrZoom(); return; }
    if (action === 'focus-search') {
      searchInput.focus();
      if (searchInput.value) searchInput.select();
      toast(target.dataset.provider ? `输入歌名后回车，即可同时检索包含 ${target.dataset.provider} 在内的聚合结果` : '输入歌名后回车；在结果右侧点「下载」，完整最高音质会保存到「我的下载」', 'info');
      return;
    }
    if (action === 'ap-accent') {
      const preset = THEME_PRESETS.find((p) => p.id === target.dataset.id); if (!preset) return;
      setApDraft({ accentId: preset.id, accent: preset.color }); renderAppearance();
      toast(`已预览主题 · ${preset.name}，点「保存主题色」生效`, 'info', 2200); return;
    }
    if (action === 'ap-wallpaper') {
      const id = target.dataset.id || 'none'; const cur = apDraft();
      if (id === 'none') { setApDraft({ wallpaperId: 'none' }); renderAppearance(); toast('已预览纯色极简背景，点「保存背景与显示」生效', 'info', 2200); return; }
      if (id === 'custom') {
        if (!cur.wallpaperCustomUrl) { toast('先上传一张你的图片', 'info'); return; }
        setApDraft({ wallpaperId: 'custom', wallpaperName: cur.wallpaperName || '我的图片' });
        renderAppearance(); toast('已切回我的背景图片预览，记得保存', 'info', 2000); return;
      }
      const wp = BUILTIN_WALLPAPERS.find((w) => w.id === id);
      if (wp) { setApDraft({ wallpaperId: wp.id }); renderAppearance(); toast(`已预览系统背景 · ${wp.name}，点「保存背景与显示」生效`, 'info', 2200); }
      return;
    }
    if (action === 'ap-upload-wallpaper') {
      const res = await api.pickImage('wallpaper');
      if (res && res.ok && res.url) {
        setApDraft({ wallpaperId: 'custom', wallpaperCustomUrl: res.url, wallpaperCustomLight: !!res.light, wallpaperName: res.name || '我的图片' });
        renderAppearance(); toast(`已载入背景预览 · ${res.name || '我的图片'}，点「保存背景与显示」生效`, 'info', 2400);
      } else if (res && res.reason) toast(res.reason, 'error');
      return;
    }
    if (action === 'ap-sync-desktop') {
      const res = await api.readDesktopWallpaper();
      if (res && res.ok && res.url) {
        setApDraft({ wallpaperId: 'custom', wallpaperCustomUrl: res.url, wallpaperCustomLight: !!res.light, wallpaperName: res.name || '我的桌面' });
        renderAppearance(); toast('已预览当前桌面背景，点「保存背景与显示」生效', 'info', 2300);
      } else toast((res && res.reason) || '读取当前桌面背景失败', 'error');
      return;
    }
    if (action === 'ap-remove-custom') {
      const cur = apDraft();
      const patch = { wallpaperCustomUrl: '', ...(cur.wallpaperId === 'custom' ? { wallpaperId: 'none' } : {}) };
      setApDraft(patch); renderAppearance(); toast('已移除我的背景图片预览，点「保存背景与显示」生效', 'info', 2400); return;
    }
    if (action === 'ap-upload-avatar') {
      const res = await api.pickImage('avatar');
      if (res && res.ok && res.url) {
        setApDraft({ avatar: res.url }); renderAppearance(); toast('已载入新头像预览，点「保存资料与头像」生效', 'info', 2400);
      } else if (res && res.reason) toast(res.reason, 'error');
      return;
    }
    if (action === 'ap-reset-avatar') { setApDraft({ avatar: '' }); renderAppearance(); toast('已切回默认头像预览，点「保存资料与头像」生效', 'info', 2200); return; }
    if (action === 'ap-save-theme') {
      const d = apDraft(); commitAppearance({ accentId: d.accentId, accent: d.accent }, '主题配色已保存');
      return;
    }
    if (action === 'ap-save-profile') {
      const d = apDraft(); commitAppearance({ name: d.name, signature: d.signature, avatar: d.avatar }, '头像、称呼与签名已保存');
      return;
    }
    if (action === 'ap-save-wallpaper') {
      const d = apDraft(); commitAppearance({ wallpaperId: d.wallpaperId, wallpaperCustomUrl: d.wallpaperCustomUrl, wallpaperCustomLight: d.wallpaperCustomLight, wallpaperName: d.wallpaperName, opacity: d.opacity, blur: d.blur }, '界面背景与显示已保存');
      return;
    }
    if (action === 'appearance-reset') {
      state.appearance = normalizeAppearanceFrom({ ...APPEARANCE_DEFAULTS }); ui.apDraft = null; saveState(); applyAppearance(); renderAppearance();
      toast('已恢复默认外观 · 啾啾暖橙 / 我的桌面亮色壁纸', 'success'); return;
    }
  });
  view.addEventListener('input', (e) => {
    const t = e.target; if (!t || !t.id) return;
    if (t.id === 'stNotify') { if (ui.settingsDraft) { ui.settingsDraft.notifyDownload = !!t.checked; updateSettingsDirtyUI(); } return; }
    if (t.id === 'stTray') { if (ui.settingsDraft) { ui.settingsDraft.hideToTray = !!t.checked; updateSettingsDirtyUI(); } return; }
    const stMap = { stAutoNext: 'autoNext', stShowTranslation: 'showTranslation', stPreventSleep: 'preventSleep', stAutoStart: 'autoStart' };
    if (stMap[t.id] && ui.settingsDraft) { ui.settingsDraft[stMap[t.id]] = !!t.checked; updateSettingsDirtyUI(); return; }
    if (t.id === 'apName') {
      setApDraft({ name: t.value.slice(0, 12) }); updateAppearancePreviewControls(); return;
    }
    if (t.id === 'apSignature') {
      setApDraft({ signature: t.value.slice(0, 40) }); updateAppearancePreviewControls(); return;
    }
    if (t.id === 'apAccentCustom') { setApDraft({ accentId: 'custom', accent: t.value }); updateAppearancePreviewControls(); return; }
    if (t.id === 'apOpacity') {
      const val = clamp(Number(t.value) || 0, 0, 100);
      setApDraft({ opacity: val / 100 }); updateApSaveState();
      const fill = $('#apOpacityFill'); if (fill) fill.style.width = val + '%';
      const lab = $('#apOpacityVal'); if (lab) lab.textContent = val + '%';
      return;
    }
    if (t.id === 'apBlur') {
      const val = clamp(Number(t.value) || 0, 0, 24);
      setApDraft({ blur: val }); updateApSaveState();
      const fill = $('#apBlurFill'); if (fill) fill.style.width = Math.round(val / 24 * 100) + '%';
      const lab = $('#apBlurVal'); if (lab) lab.textContent = val + 'px';
      return;
    }
  });
  view.addEventListener('change', (e) => {
    const t = e.target; if (!t) return;
    if (t.id === 'stNotify' && ui.settingsDraft) { ui.settingsDraft.notifyDownload = !!t.checked; updateSettingsDirtyUI(); return; }
    if (t.id === 'stTray' && ui.settingsDraft) { ui.settingsDraft.hideToTray = !!t.checked; updateSettingsDirtyUI(); return; }
    const stMap = { stAutoNext: 'autoNext', stShowTranslation: 'showTranslation', stPreventSleep: 'preventSleep', stAutoStart: 'autoStart' };
    if (stMap[t.id] && ui.settingsDraft) { ui.settingsDraft[stMap[t.id]] = !!t.checked; updateSettingsDirtyUI(); return; }
    if (t.id === 'apName' || t.id === 'apSignature') updateAppearancePreviewControls();
  });
  view.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target.closest('[data-action]');
    if (!target || target.matches('button, input, a')) return;
    e.preventDefault();
    target.click();
  });

  /* ----------------------------- 我的歌单：添加 / 删除 ----------------------------- */
  async function refreshImportedPlaylists() {
    try { const list = await api.getImportedPlaylists(); ui.importedPlaylists = Array.isArray(list) ? list : []; } catch (_) { ui.importedPlaylists = []; }
  }
  function toggleMyPlaylist(id, fromPicker = false) {
    const pl = getPlaylist(id); if (!pl) return;
    const i = state.myPlaylists.indexOf(id);
    if (i >= 0) { state.myPlaylists.splice(i, 1); toast(`已从我的歌单移除 · ${pl.title}`, 'info'); }
    else { state.myPlaylists.push(id); toast(`已添加到我的歌单 · ${pl.title}`, 'success'); }
    saveState(); renderSidebarPlaylists();
    if (fromPicker) renderPlaylistPicker(); else if (state.route === 'playlist') renderRoute();
  }
  async function removeImportedPlaylist(key, opts = {}) {
    const pl = getImportedPlaylist(key); if (!pl) return false;
    const res = await api.removeImportedPlaylist(key);
    if (!res || !res.ok) { toast((res && res.reason) || '移出歌单失败', 'error'); return false; }
    await refreshImportedPlaylists(); renderSidebarPlaylists();
    if (ui.pickerOpen) renderPlaylistPicker();
    if (state.route === 'playlist' && state.param === key) navigate('home');
    toast(`已移出我的歌单 · ${pl.title}`, 'info', 3000);
    return true;
  }
  async function searchOnlinePlaylists(raw, opts = {}) {
    const q = String(raw || '').trim().slice(0, 60);
    if (!q) { toast('先输入歌单关键词，例如 周杰伦 / 学习 / 夜跑', 'info'); return; }
    ui.pickerTab = 'online'; ui.playlistSearchQuery = q; ui.playlistSearchLoading = true; ui.playlistSearchError = '';
    const input = $('#pkSearchInput'); if (input) input.value = q;
    renderPlaylistPicker();
    try { const res = await api.searchPlaylists(q, { force: !!opts.force }); if (ui.playlistSearchQuery === q) ui.playlistSearchResults = res; }
    catch (e) { ui.playlistSearchError = String(e && e.message || e); }
    ui.playlistSearchLoading = false; ui.playlistSearchError = ui.playlistSearchError || '';
    if (ui.pickerOpen) renderPlaylistPicker();
  }
  async function importOnlinePlaylist(payload) {
    const tmpKey = payload && payload.source ? `${payload.source}:${payload.id}` : '';
    ui.pickerImporting = tmpKey; if (ui.pickerOpen) renderPlaylistPicker();
    try {
      const res = await api.importPlaylist(payload || {});
      if (res && res.ok && res.playlist) {
        await refreshImportedPlaylists(); renderSidebarPlaylists(); ui.pickerImporting = '';
        if (ui.pickerOpen) renderPlaylistPicker();
        toast(`${res.updated ? '已更新' : '已添加'}歌单 · ${res.playlist.title}（${res.playlist.tracks.length} 首，已缓存到本机）`, 'success', 3600);
        return res.playlist;
      }
      toast((res && res.reason) || '歌单导入失败', 'error', 4800);
    } catch (e) { toast(`歌单导入失败：${e.message || e}`, 'error', 4800); }
    finally { ui.pickerImporting = ''; if (ui.pickerOpen) renderPlaylistPicker(); }
    return null;
  }
  async function importPlaylistFromLink() {
    const input = $('#pkLinkInput'); const val = input ? input.value.trim() : '';
    if (!val) { toast('粘贴歌单链接或“平台:歌单ID”后再导入', 'info'); return; }
    const pl = await importOnlinePlaylist({ input: val });
    if (pl) { if (input) input.value = ''; closePlaylistPicker(); navigate('playlist', pl.key); }
  }
  function pkShort(source) { return { netease: '网易云', qq: 'QQ音乐', kuwo: '酷我', kugou: '酷狗' }[source] || source; }
  function renderPlaylistPicker() {
    const card = $('.picker-card'); const list = $('#pickerList'); if (!list || !card) return;
    card.classList.toggle('pk-theme-mode', ui.pickerTab === 'theme');
    $$('.pk-tab', card).forEach((b) => b.classList.toggle('active', b.dataset.pkTab === ui.pickerTab));
    const controls = $('#pkOnlineControls'); if (controls) controls.classList.toggle('hidden', ui.pickerTab !== 'online');
    if (ui.pickerTab === 'theme') {
      list.innerHTML = DATA.playlists.map((p) => {
        const added = state.myPlaylists.includes(p.id);
        return `<div class="picker-item"><img src="${esc(p.cover)}" alt=""><div class="pi-text"><b>${esc(p.title)}</b><small>${esc(p.desc)}</small></div><button class="btn ${added ? 'btn-soft' : 'btn-primary'} btn-sm" data-picker-id="${esc(p.id)}">${added ? ICONS.check : ICONS.plus}<span>${added ? '已添加' : '添加'}</span></button></div>`;
      }).join('');
      hydrateIcons(list); return;
    }
    if (ui.playlistSearchLoading) {
      list.innerHTML = `<div class="search-loading pk-loading"><span class="spinner-dot"><i></i><i></i><i></i></span><span>正在同时检索四个平台的公开歌单，并写入本机缓存…</span></div>`;
      return;
    }
    if (ui.playlistSearchError) {
      list.innerHTML = `<div class="pk-empty"><div class="pk-empty-ico">${ICONS.alert}</div><b>歌单搜索暂时没有响应</b><span>${esc(ui.playlistSearchError)}</span><button class="btn btn-soft btn-sm" data-pk-retry="1">${ICONS.rotate}<span>重试</span></button></div>`;
      hydrateIcons(list); return;
    }
    const res = ui.playlistSearchResults && ui.playlistSearchResults.query === ui.playlistSearchQuery ? ui.playlistSearchResults : null;
    if (!res) {
      list.innerHTML = `<div class="pk-empty"><div class="pk-empty-ico">${ICONS.layers}</div><b>全网歌单，搜到就能加进「我的歌单」</b><span>支持网易云、QQ 音乐、酷我、酷狗。输入关键词回车，或在上面粘贴歌单链接，导入后歌曲列表会缓存到本机，离线也能查看。</span><div class="pk-hint-chips">${['周杰伦', '林俊杰', '邓紫棋', '学习', '夜跑', '粤语', '纯音乐', '爵士'].map((x) => `<button class="hint-chip" data-pk-hint="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
      hydrateIcons(list); return;
    }
    const items = res.items || [];
    const note = `<div class="pk-result-note">${ICONS.info}<span>${res.offline ? '离线 · 显示上次联网缓存' : res.cached ? '已从本机缓存加载' : '已联网加载并缓存到本机'} · 共 ${items.length} 张歌单</span><button class="pk-refresh" data-pk-refresh="1" title="重新联网搜索歌单">${ICONS.rotate}<span>刷新</span></button></div>`;
    if (!items.length) { list.innerHTML = note + '<div class="pk-empty pk-empty-sm">没有找到相关公开歌单，换个关键词试试，或直接粘贴歌单链接。</div>'; hydrateIcons(list); return; }
    list.innerHTML = note + items.map((p) => {
      const added = isImportedPlaylist(p.source, p.id); const busy = ui.pickerImporting === `${p.source}:${p.id}`;
      return `<div class="picker-item pk-online-item"><span class="pk-cover">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : `<i>${esc(pkShort(p.source).slice(0, 1))}</i>`}</span><div class="pi-text"><b>${esc(p.title)}</b><small><span class="pk-src src-${esc(p.source)}">${esc(pkShort(p.source))}</span>${esc(p.creator || '网友分享')} · ${p.trackCount ? `${p.trackCount} 首` : '歌曲数未知'}${p.desc ? ` · ${esc(String(p.desc).slice(0, 46))}` : ''}</small></div>${added ? `<button class="btn btn-soft btn-sm pk-added-btn" data-pk-open="${esc(p.key)}">${ICONS.check}<span>已添加</span></button>` : `<button class="btn btn-primary btn-sm" data-pk-import-source="${esc(p.source)}" data-pk-import-id="${esc(p.id)}" ${busy ? 'disabled' : ''}>${ICONS.plus}<span>${busy ? '导入中…' : '添加'}</span></button>`}</div>`;
    }).join('');
    hydrateIcons(list);
  }
  function openPlaylistPicker() {
    const el = $('#playlistPicker'); if (!el) return;
    ui.pickerOpen = true; ui.pickerTab = 'online'; ui.playlistSearchResults = null; ui.playlistSearchQuery = ''; ui.playlistSearchError = ''; ui.playlistSearchLoading = false;
    const si = $('#pkSearchInput'); if (si) si.value = ''; const li = $('#pkLinkInput'); if (li) li.value = '';
    renderPlaylistPicker(); el.classList.remove('hidden');
    setTimeout(() => { try { si && si.focus(); } catch (_) {} }, 60);
  }
  function closePlaylistPicker() {
    ui.pickerOpen = false; const el = $('#playlistPicker'); if (el) el.classList.add('hidden');
  }

  /* ----------------------------- 作者二维码放大 ----------------------------- */
  function ensureQrZoom() {
    if ($('#qrZoom')) return;
    const el = document.createElement('div'); el.id = 'qrZoom'; el.className = 'qr-zoom'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-hidden', 'true'); el.setAttribute('aria-label', '作者微信二维码');
    el.innerHTML = `<div class="qr-zoom-inner"><button class="qr-zoom-close" id="qrZoomClose" aria-label="关闭">${ICONS.x}</button><img src="../assets/about/author-wechat.jpg" alt="作者贷后小富的微信二维码"><p>微信扫码 · 添加作者 / 开发者</p></div>`;
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('#qrZoomClose')) closeQrZoom(); });
    document.body.appendChild(el);
  }
  function openQrZoom() { ensureQrZoom(); const el = $('#qrZoom'); if (el) { el.classList.add('open'); el.setAttribute('aria-hidden', 'false'); } }
  function closeQrZoom() { const el = $('#qrZoom'); if (el) { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); } }

  /* ----------------------------- 事件：全局控件 ----------------------------- */
  $('#brandHome').addEventListener('click', () => navigate('home'));
  $('#brandHome').addEventListener('keydown', (e) => { if (e.key === 'Enter') navigate('home'); });
  $$('.nav-item').forEach((el) => el.addEventListener('click', () => navigate(el.dataset.route || 'home')));
  $('#btnSettings').addEventListener('click', openSettingsPage);
  $('#profileAvatar').addEventListener('click', () => navigate('appearance'));
  $('#sidebarPlaylists').addEventListener('click', (e) => {
    const del = e.target.closest('.side-pl-del');
    if (del) { e.stopPropagation(); if (del.dataset.importedKey) removeImportedPlaylist(del.dataset.importedKey); else if (del.dataset.id) toggleMyPlaylist(del.dataset.id); return; }
    const b = e.target.closest('.side-pl'); if (b && b.dataset.id) navigate('playlist', b.dataset.id);
  });
  $('#btnAddPlaylist').addEventListener('click', openPlaylistPicker);
  $('#playlistPicker').addEventListener('click', async (e) => {
    if (e.target === e.currentTarget) { closePlaylistPicker(); return; }
    if (e.target.closest('#pickerClose')) { closePlaylistPicker(); return; }
    const tab = e.target.closest('.pk-tab'); if (tab) { ui.pickerTab = tab.dataset.pkTab === 'theme' ? 'theme' : 'online'; ui.playlistSearchError = ''; renderPlaylistPicker(); return; }
    if (e.target.closest('#pkSearchBtn')) { await searchOnlinePlaylists($('#pkSearchInput') ? $('#pkSearchInput').value : ''); return; }
    if (e.target.closest('#pkImportBtn')) { await importPlaylistFromLink(); return; }
    if (e.target.closest('[data-pk-refresh]')) { await searchOnlinePlaylists(ui.playlistSearchQuery || ($('#pkSearchInput') ? $('#pkSearchInput').value : ''), { force: true }); return; }
    if (e.target.closest('[data-pk-retry]')) { await searchOnlinePlaylists(ui.playlistSearchQuery || ($('#pkSearchInput') ? $('#pkSearchInput').value : '')); return; }
    const hint = e.target.closest('[data-pk-hint]'); if (hint) { await searchOnlinePlaylists(hint.dataset.pkHint); return; }
    const btn = e.target.closest('[data-picker-id]'); if (btn) toggleMyPlaylist(btn.dataset.pickerId, true);
    const imp = e.target.closest('[data-pk-import-source]'); if (imp) { await importOnlinePlaylist({ source: imp.dataset.pkImportSource, id: imp.dataset.pkImportId }); return; }
    const open = e.target.closest('[data-pk-open]'); if (open) { closePlaylistPicker(); navigate('playlist', open.dataset.pkOpen); return; }
  });
  $('#playlistPicker').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      if (e.target.id === 'pkSearchInput') { e.preventDefault(); await searchOnlinePlaylists(e.target.value); }
      else if (e.target.id === 'pkLinkInput') { e.preventDefault(); await importPlaylistFromLink(); }
    } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePlaylistPicker(); }
  });

  // 窗口控制
  $('#winMin').addEventListener('click', () => api.window.minimize());
  $('#npWinMin').addEventListener('click', () => api.window.minimize());
  $('#winMax').addEventListener('click', () => api.window.toggleMaximize());
  $('#npWinMax').addEventListener('click', () => api.window.toggleMaximize());
  $('#winClose').addEventListener('click', () => api.window.close());
  $('#npWinClose').addEventListener('click', () => api.window.close());
  api.window.onMaximized((max) => {
    const ico = max ? ICONS.copy : ICONS.square;
    $$('#winMax [data-icon], #npWinMax [data-icon]').forEach((el) => { el.innerHTML = ico; el.dataset.iconReady = '1'; });
  });

  // 搜索框
  let searchDebounce = 0;
  searchInput.addEventListener('input', () => {
    const v = searchInput.value;
    $('#searchWrap').classList.toggle('has-value', !!v);
    clearTimeout(searchDebounce);
    if (!v.trim()) {
      if (state.route === 'search') runSearch('', { historyMode: 'replace' });
      return;
    }
    searchDebounce = setTimeout(() => {
      const q = searchInput.value.trim();
      if (!q) return;
      runSearch(q, { historyMode: state.route === 'search' ? 'replace' : 'push' });
    }, 520);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchDebounce); runSearch(searchInput.value, { historyMode: state.route === 'search' ? 'replace' : 'push' }); searchInput.blur(); }
    else if (e.key === 'Escape') { searchInput.value = ''; $('#searchWrap').classList.remove('has-value'); if (state.route === 'search') runSearch('', { historyMode: 'replace' }); searchInput.blur(); }
  });
  $('#searchClear').addEventListener('click', (e) => { e.stopPropagation(); searchInput.value = ''; $('#searchWrap').classList.remove('has-value'); if (state.route === 'search') runSearch('', { historyMode: 'replace' }); searchInput.focus(); });
  $('#btnBack').addEventListener('click', goBack);
  $('#btnForward').addEventListener('click', goForward);

  // 播放器按钮
  $('#btnPlay').addEventListener('click', togglePlay);
  $('#npPlay').addEventListener('click', togglePlay);
  $('#liPlay').addEventListener('click', togglePlay);
  $('#btnPrev').addEventListener('click', prev);
  $('#npPrev').addEventListener('click', prev);
  $('#liPrev').addEventListener('click', prev);
  $('#btnNext').addEventListener('click', () => next(false));
  $('#npNext').addEventListener('click', () => next(false));
  $('#liNext').addEventListener('click', () => next(false));
  $('#btnShuffle').addEventListener('click', toggleShuffle);
  $('#npShuffle').addEventListener('click', toggleShuffle);
  $('#btnRepeat').addEventListener('click', cycleRepeat);
  $('#npRepeat').addEventListener('click', cycleRepeat);
  $('#dockLike').addEventListener('click', () => { if (player.current) toggleLike(player.current.uid); });
  $('#npLike').addEventListener('click', () => { if (player.current) toggleLike(player.current.uid); });
  // 底部播放栏左侧封面是进入播放器的唯一入口；右侧只保留队列、音量与音质选择
  $('#dockCoverBtn').addEventListener('click', () => openNowPlaying('lyrics'));
  $('#btnQueue').addEventListener('click', () => { if (ui.queueOpen) closeQueue(); else openQueue(); });
  $('#npQueueBtn').addEventListener('click', openQueue);
  $('#queueClose').addEventListener('click', closeQueue);
  $('#dockQuality').addEventListener('click', (e) => { e.stopPropagation(); if (ui.qualityMenuOpen) closeQualityMenu(); else openQualityMenu(); });
  $('#qualityMenu').addEventListener('click', async (e) => { const b = e.target.closest('[data-action="pick-playback-quality"]'); if (!b) return; e.stopPropagation(); await setPlaybackQuality(b.dataset.quality); });
  document.addEventListener('click', (e) => { if (ui.qualityMenuOpen && !e.target.closest('#qualityMenu') && !e.target.closest('#dockQuality')) closeQualityMenu(); });
  $('#npClose').addEventListener('click', closeNowPlaying);
  $('#npRefreshBtn').addEventListener('click', refreshCurrentPage);
  $('#btnImmersionLyrics').addEventListener('click', openImmersionLyrics);
  $('#btnFullLyrics').addEventListener('click', openFullLyrics);
  $('#liExit').addEventListener('click', closeImmersionLyrics);
  $('#liFullLyrics').addEventListener('click', openFullLyrics);
  $('#liOpenNP').addEventListener('click', () => { closeImmersionLyrics(); if (!ui.npOpen) openNowPlaying('lyrics'); else switchNpTab('lyrics'); });
  $('#flExit').addEventListener('click', () => closeFullLyrics());
  $('#flPlay').addEventListener('click', togglePlay);
  $('#flPrev').addEventListener('click', prev);
  $('#flNext').addEventListener('click', () => next(false));
  $('#flRefreshBtn').addEventListener('click', async () => {
    if (!player.current) return; const b = $('#flRefreshBtn'); if (b) b.classList.add('spinning');
    try { updateFullLyricsForTrack(true); toast('已刷新全屏歌词、封面与歌手写真', 'success', 1800); } finally { setTimeout(() => { if (b) b.classList.remove('spinning'); }, 550); }
  });
  $('#flLyrics').addEventListener('click', (e) => { const line = e.target.closest('.fl-line'); if (!line) return; const i = Number(line.dataset.line); if (Number.isInteger(i)) seekToLyricLine(i); });
  $('#queueClear').addEventListener('click', () => {
    if (player.index < player.queue.length - 1) { player.queue = player.queue.slice(0, player.index + 1); renderQueue(); toast('已清空后续队列', 'info'); }
  });

  // 进度条 / 音量
  function bindRange(input, onInput) {
    input.addEventListener('input', () => onInput(Number(input.value)));
    input.addEventListener('change', () => { player.scrubbing = false; });
    input.addEventListener('pointerdown', () => { player.scrubbing = true; });
    input.addEventListener('pointerup', () => { player.scrubbing = false; });
    input.addEventListener('pointercancel', () => { player.scrubbing = false; });
  }
  function seekToValue(v) {
    if (!player.current) return;
    const d = player.duration || audio.duration || player.current.duration || 0;
    if (!d) return;
    const t = clamp(v / 1000 * d, 0, Math.max(0, d - 0.1));
    try { audio.currentTime = t; } catch (_) {}
    const pct = clamp(v / 10, 0, 100);
    $('#seekFill').style.width = `${pct}%`; $('#npSeekFill').style.width = `${pct}%`; $('#dockProgressFill').style.width = `${pct}%`;
    const curStr = fmtTime(t);
    $('#currentTime').textContent = curStr; $('#npCurrentTime').textContent = curStr;
  }
  bindRange($('#seekBar'), seekToValue);
  bindRange($('#npSeekBar'), seekToValue);
  bindRange($('#liSeekBar'), (v) => { seekToValue(v); if (ui.immersionOpen) updateImmersionChrome(); });
  bindRange($('#flSeekBar'), (v) => { seekToValue(v); if (ui.fullLyricsOpen) updateFullLyricsChrome(); });
  bindRange($('#volumeBar'), (v) => {
    state.volume = clamp(v / 100, 0, 1); if (v > 0) state.muted = false;
    applyVolume(); saveStateSoon();
  });
  $('#btnMute').addEventListener('click', () => {
    state.muted = !state.muted;
    if (!state.muted && state.volume < 0.02) state.volume = 0.5;
    applyVolume(); saveStateSoon();
  });

  // 沉浸播放 tabs / 歌词点击
  $$('.np-tab').forEach((b) => b.addEventListener('click', () => switchNpTab(b.dataset.nptab)));
  $('#npLyrics').addEventListener('click', (e) => {
    const line = e.target.closest('.lyric-line'); if (!line || !player.current) return;
    const i = Number(line.dataset.line); if (Number.isInteger(i)) seekToLyricLine(i);
  });
  $('#immersionLyrics').addEventListener('click', (e) => {
    const line = e.target.closest('.imm-line'); if (!line) return;
    const i = Number(line.dataset.line); if (Number.isInteger(i)) seekToLyricLine(i);
  });

  // 队列点击
  $('#queueDrawer').addEventListener('click', async (e) => {
    const item = e.target.closest('[data-action="queue-play"]'); if (!item) return;
    const idx = Number(item.dataset.index); if (Number.isInteger(idx)) await playIndex(idx, { autoplay: true });
  });
  $('#queueDrawer').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { const item = e.target.closest('[data-action="queue-play"]'); if (item) { e.preventDefault(); item.click(); } } });

  // 键盘快捷键
  document.addEventListener('keydown', (e) => {
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); closeQrZoom(); if (ui.fullLyricsOpen) closeFullLyrics(); if (ui.pickerOpen) closePlaylistPicker(); if (ui.immersionOpen) closeImmersionLyrics(); closeQueue();
      if (ui.npOpen) closeNowPlaying();
      searchInput.focus(); searchInput.select(); return;
    }
    if (e.key === 'Escape') {
      if (ui.fullLyricsOpen) { closeFullLyrics(); return; }
      if ($('#qrZoom.open')) { closeQrZoom(); return; }
      if (ui.pickerOpen) { closePlaylistPicker(); return; }
      if (ui.immersionOpen) { closeImmersionLyrics(); return; }
      if (ui.queueOpen) { closeQueue(); return; }
      if (ui.npOpen) { closeNowPlaying(); return; }
      if (typing) { e.target.blur(); return; }
      return;
    }
    if (typing) return;
    const interactive = e.target && e.target.closest && e.target.closest('button, input, [role="button"]');
    if (e.code === 'Space') {
      if (interactive) return;
      e.preventDefault(); togglePlay(); return;
    }
    if (e.key === 'ArrowRight') { if (!interactive) { e.preventDefault(); seekBy(5); } }
    else if (e.key === 'ArrowLeft') { if (!interactive) { e.preventDefault(); seekBy(-5); } }
    else if (e.key.toLowerCase() === 'm') { if (!interactive) { state.muted = !state.muted; applyVolume(); saveStateSoon(); } }
  });

  // 本地音乐页面：拖入文件
  document.addEventListener('dragover', (e) => {
    if (state.route !== 'local') return;
    e.preventDefault();
    $('#importZone')?.classList.add('is-dragging');
  });
  document.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) $('#importZone')?.classList.remove('is-dragging');
  });
  document.addEventListener('drop', (e) => {
    if (state.route !== 'local') return;
    e.preventDefault();
    $('#importZone')?.classList.remove('is-dragging');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) importDroppedFiles(e.dataTransfer.files);
  });

  /* ----------------------------- 初始化 ----------------------------- */
  function initQueue() {
    const valid = (u) => !!getBaseTrack(u);
    let base = Array.isArray(state.lastQueue) ? state.lastQueue.filter(valid) : [];
    if (!base.length) base = demoUids.slice();
    player.baseQueue = base;
    let currentUid = state.lastUid && valid(state.lastUid) ? state.lastUid : (state.lastPlayed && valid(state.lastPlayed.uid) ? state.lastPlayed.uid : base[0]);
    if (!base.includes(currentUid)) base.unshift(currentUid);
    if (state.shuffle) {
      player.queue = [currentUid, ...shuffleArray(base.filter((u) => u !== currentUid))];
      player.index = 0;
    } else {
      player.queue = base.slice();
      player.index = Math.max(0, player.queue.indexOf(currentUid));
    }
    const cur = getPlayerTrack(currentUid) || getPlayerTrack(player.queue[0]);
    player.current = cur;
    player.duration = Number(cur?.duration) || 0;
    if (cur) updatePlayerUI(cur);
    const startAt = state.lastPlayed && state.lastPlayed.uid === currentUid ? Number(state.lastPlayed.progress) || 0 : 0;
    // 首次点击播放时回到上次进度
    if (startAt > 0 && player.current) player.current = { ...player.current, _resume: startAt };
    updateTimeUI(startAt, player.duration);
    setPlayingUI(false);
    updateModeUI();
    applyVolume();
    renderQueue();
    updateSidebarCounts();
  }
  function renderSidebarPlaylists() {
    const box = $('#sidebarPlaylists'); if (!box) return;
    const ids = Array.isArray(state.myPlaylists) ? state.myPlaylists : [];
    const curatedHtml = ids.map((id) => {
      const p = getPlaylist(id); if (!p) return '';
      return `<div class="side-pl-row"><button class="side-pl" data-id="${esc(p.id)}"><img src="${esc(p.cover)}" alt=""><span>${esc(p.title)}</span></button><button class="side-pl-del" data-id="${esc(p.id)}" title="从我的歌单移除「${esc(p.title)}」" aria-label="从我的歌单移除「${esc(p.title)}」">${ICONS.x}</button></div>`;
    }).join('');
    const importedHtml = (ui.importedPlaylists || []).map((pl) => {
      const n = (pl.tracks || []).length; const short = { netease: '网易', qq: 'QQ', kuwo: '酷我', kugou: '酷狗' }[pl.source] || '在线';
      return `<div class="side-pl-row imported"><button class="side-pl" data-id="${esc(pl.key)}" title="${esc(pl.title)} · ${n} 首 · 已缓存"><span class="side-pl-cover">${pl.cover ? `<img src="${esc(pl.cover)}" alt="" loading="lazy">` : `<i>${esc(String(pl.title || '歌').slice(0, 1))}</i>`}</span><span class="side-pl-name">${esc(pl.title)}</span><em class="side-pl-src src-${esc(pl.source)}">${esc(short)}</em></button><button class="side-pl-del" data-imported-key="${esc(pl.key)}" title="移出歌单「${esc(pl.title)}」" aria-label="移出歌单「${esc(pl.title)}」">${ICONS.x}</button></div>`;
    }).join('');
    if (!curatedHtml && !importedHtml) { box.innerHTML = '<div class="side-pl-empty">还没有我的歌单<br><span>点标题右侧的 + 添加喜欢的歌单</span></div>'; return; }
    box.innerHTML = curatedHtml + importedHtml;
  }
  function bindStatic() {
    hydrateIcons(document);
    buildWaveBars();
    bindStoredInit();
  }
  function bindStoredInit() {
    // 占位：确保初始化时已有设置与 provider 的异步刷新
  }

  async function boot() {
    hydrateIcons(document);
    buildWaveBars();
    applyPreferenceClasses();
    try { const s = await api.getAppSettings(); if (s && s.ok !== false) { ui.appSettings = s; ui.settingsDraft = freshSettingsDraft(s); } } catch (_) {}
    applyPreferenceClasses();
    await refreshImportedPlaylists();
    renderSidebarPlaylists();
    applyAppearance();
    setupDownloadEvents();
    if (api.onTrayCommand) api.onTrayCommand((cmd) => { if (cmd === 'toggle-play') togglePlay(); else if (cmd === 'next') next(false); });
    if (api.onNavigate) api.onNavigate((route) => {
      if (route === 'downloads') { if (ui.fullLyricsOpen) closeFullLyrics(); if (ui.immersionOpen) closeImmersionLyrics(); if (ui.npOpen) closeNowPlaying(); navigate('downloads'); }
    });
    if (api.window && api.window.onFullscreenChange) api.window.onFullscreenChange((isFull) => { if (!isFull && ui.fullLyricsOpen) closeFullLyrics(true); });
    try { appInfo = await api.getAppInfo(); } catch (_) {}
    try { await refreshDownloads(); } catch (_) {}
    initQueue();
    renderRoute();
    bindStatic();
    // 异步刷新音源与凭证状态
    refreshProviders().then(() => { if (state.route === 'sources') { renderSources(); hydrateIcons(view); } });
    refreshSettings();
    // 调试接口（自动化验证使用）
    window.__SONORA_DEBUG__ = {
      player, state, ui, audio,
      get currentTime() { return audio.currentTime; },
      get paused() { return audio.paused; },
      getHistory: () => ({ index: historyIndex, entries: historyEntries.map((e) => ({ ...e })) }),
      navigate, runSearch, playCollection, playIndex, togglePlay, toggleLike, openNowPlaying, closeNowPlaying,
      openImmersionLyrics, closeImmersionLyrics, seekToLyricLine, openSettingsPage, openPlaylistPicker, closePlaylistPicker, toggleMyPlaylist,
      openFullLyrics, closeFullLyrics, refreshCurrentPage, setPlaybackQuality, ensureTrackMedia, deleteLibraryItems, updateLibrarySelectionUI,
      removeImportedPlaylist, renderOnlineArtist, renderPlaylistPicker, searchOnlinePlaylists, importOnlinePlaylist, refreshImportedPlaylists,
      openQrZoom, closeQrZoom, commitAppearance, ensureLyrics,
      applyAppearance, renderAppearance, refreshDownloads, downloadItem, downloadBatch, downloadOnlineByUid, downloadCurrentSearchList,
      importPaths: async (paths) => {
        const tracks = await api.importPaths(paths || []);
        const added = mergeLocalTracks(tracks || []);
        if (added) { saveState(); updateSidebarCounts(); renderRoute(); }
        return { added, total: (tracks || []).length };
      },
    };
  }

  boot();
})();
