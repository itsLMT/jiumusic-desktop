'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, nativeTheme, nativeImage, Tray, Notification, powerSaveBlocker } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { execFile } = require('node:child_process');
const music = require('./music-service.cjs');
const downloader = require('./downloader.cjs');
const lyricsService = require('./lyrics-service.cjs');
const onlineService = require('./online-service.cjs');

const APP_ROOT = path.join(__dirname, '..');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let mainWindow = null;
let tray = null;
let isQuitting = false;
let trayHintShown = false;
let isPlayingSignal = false;
let powerBlockerId = null;
const QUALITY_TIERS = ['standard', 'medium', 'high', 'lossless'];
function normalizeTier(v, fallback = 'medium') { const s = String(v || '').toLowerCase(); return QUALITY_TIERS.includes(s) ? s : fallback; }
function normalizeLyricSize(v) { return ['standard', 'large', 'xlarge'].includes(v) ? v : 'standard'; }
function applyAutoStartSettings(enabled) {
  try {
    if (process.platform !== 'win32' || !app.isPackaged || process.env.SONORA_E2E === '1') return;
    app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: [] });
  } catch (_) {}
}
function applyPowerBlocker() {
  try {
    const s = readSettings();
    const should = isPlayingSignal && s.preventSleep !== false;
    if (should) {
      if (powerBlockerId == null || !powerSaveBlocker.isStarted(powerBlockerId)) powerBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    } else if (powerBlockerId != null) {
      try { if (powerSaveBlocker.isStarted(powerBlockerId)) powerSaveBlocker.stop(powerBlockerId); } catch (_) {}
      powerBlockerId = null;
    }
  } catch (_) {}
}
function powerBlockerActive() { try { return powerBlockerId != null && powerSaveBlocker.isStarted(powerBlockerId); } catch (_) { return false; } }

app.setName('啾音乐');
if (process.env.SONORA_USER_DATA) {
  try { app.setPath('userData', process.env.SONORA_USER_DATA); } catch (_) {}
}
app.setAppUserModelId('com.jiujiu.music');
// 启用 GPU 合成与光栅化：歌曲切换、界面滚动和播放器整层开合更顺滑（无独显/远程桌面时 Chromium 自动回退）
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-zero-copy');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'sonora-settings.json');
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function writeSettings(obj) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(obj, null, 2), 'utf8');
  } catch (_) { /* 忽略写入失败 */ }
}

function resolvedDownloadDir(s = readSettings()) {
  const custom = s.downloadDir && path.isAbsolute(String(s.downloadDir)) ? String(s.downloadDir) : '';
  return custom || path.join(app.getPath('userData'), 'downloads');
}
function resolvedCacheDir(s = readSettings()) {
  const custom = s.cacheDir && path.isAbsolute(String(s.cacheDir)) ? String(s.cacheDir) : '';
  return custom || path.join(app.getPath('userData'), 'cache');
}
function ensureDir(dir) { try { fs.mkdirSync(dir, { recursive: true }); return true; } catch (_) { return false; } }
function cacheTotalStats() {
  const lyr = lyricsService.cacheStats();
  let files = lyr.files, bytes = lyr.bytes;
  try { const on = onlineService.cacheUsage(); files += on.files; bytes += on.bytes; } catch (_) {}
  try {
    const sp = path.join(lyricsService.getCacheDir(), 'stream-cache.json');
    if (fs.existsSync(sp)) { files++; bytes += fs.statSync(sp).size; }
  } catch (_) {}
  return { files, bytes };
}
async function appSettingsSnapshot() {
  const s = readSettings();
  const downloadDir = downloader.getDownloadDir ? downloader.getDownloadDir() : resolvedDownloadDir(s);
  const cacheDir = lyricsService.getCacheDir() || resolvedCacheDir(s);
  return {
    ok: true,
    name: '啾音乐', version: app.getVersion(), electron: process.versions.electron,
    userData: app.getPath('userData'), downloadDir, cacheDir,
    hideToTray: s.hideToTray !== false, notifyDownload: s.notifyDownload !== false,
    hasNeteaseCookie: !!s.neteaseCookie,
    playbackQuality: normalizeTier(s.playbackQuality, 'medium'), downloadQuality: normalizeTier(s.downloadQuality, 'medium'),
    autoNext: s.autoNext !== false, showTranslation: s.showTranslation !== false,
    preventSleep: s.preventSleep !== false, autoStart: s.autoStart === true,
    lyricSize: normalizeLyricSize(s.lyricSize),
    powerSaveActive: powerBlockerActive(), fullScreen: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()),
    cacheStats: cacheTotalStats(),
  };
}
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function quitApp() {
  isQuitting = true;
  try { if (tray) { tray.destroy(); tray = null; } } catch (_) {}
  app.quit();
}
function createTray() {
  if (tray || process.env.SONORA_E2E === '1') return;
  try {
    const iconPath = path.join(APP_ROOT, 'assets', 'brand-icon.png');
    let img = nativeImage.createFromPath(iconPath);
    if (!img || img.isEmpty()) img = nativeImage.createFromPath(path.join(APP_ROOT, 'build', 'icon.png'));
    if (img && !img.isEmpty()) img = img.resize({ width: 32, height: 32, quality: 'best' });
    tray = new Tray(img);
    tray.setToolTip('啾音乐 JIU MUSIC');
    const send = (cmd) => { try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('tray:command', cmd); } catch (_) {} };
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开啾音乐', click: () => showMainWindow() },
      { type: 'separator' },
      { label: '播放 / 暂停', click: () => send('toggle-play') },
      { label: '下一首', click: () => send('next') },
      { type: 'separator' },
      { label: '退出啾音乐', click: () => quitApp() },
    ]));
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
  } catch (_) { tray = null; }
}
function notifyDownloadDone(track) {
  try {
    const s = readSettings();
    if (s.notifyDownload === false || process.env.SONORA_E2E === '1') return;
    if (!Notification.isSupported()) return;
    const title = (track && track.title) || '歌曲';
    const q = track && track.quality && track.quality.label ? ` · ${track.quality.label}` : '';
    const n = new Notification({
      title: '啾音乐 · 下载完成',
      body: `${title}${q} 已保存到「我的下载」`,
      icon: path.join(APP_ROOT, 'assets', 'brand-icon.png'),
      silent: false,
    });
    n.on('click', () => {
      showMainWindow();
      try { mainWindow.webContents.send('ui:navigate', 'downloads'); } catch (_) {}
    });
    n.show();
  } catch (_) {}
}

function sendWindowState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:maximized', mainWindow.isMaximized());
  }
}
function sendFullscreenState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('window:fullscreen', !!mainWindow.isFullScreen()); } catch (_) {}
  }
}

function estimateImageLightness(filePath) {
  try {
    const img = nativeImage.createFromPath(filePath);
    if (!img || img.isEmpty()) return false;
    const small = img.resize({ width: 32, height: 32, quality: 'good' });
    const bmp = small.toBitmap();
    if (!bmp || bmp.length < 4) return false;
    let sum = 0, n = 0;
    for (let i = 0; i + 3 < bmp.length; i += 4) {
      const b = bmp[i], g = bmp[i + 1], r = bmp[i + 2];
      sum += 0.299 * r + 0.587 * g + 0.114 * b; n++;
    }
    return n > 0 && (sum / n) >= 135;
  } catch (_) { return false; }
}

function getWindowsWallpaperPath() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve(''); return; }
    const regExe = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'reg.exe');
    execFile(regExe, ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper', '/reg:64'], { encoding: 'buffer', windowsHide: true, timeout: 6000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err && !stdout) { resolve(''); return; }
      const buf = Buffer.from(stdout || []);
      const encodings = ['utf8', 'latin1', 'gbk'];
      for (const enc of encodings) {
        try {
          const text = new TextDecoder(enc).decode(buf);
          const m = /WallPaper\s+REG_SZ\s+(.+)/i.exec(text);
          if (m) {
            const p = m[1].trim();
            if (p && fs.existsSync(p)) { resolve(p); return; }
          }
        } catch (_) { /* 尝试下一种编码 */ }
      }
      resolve('');
    });
  });
}

function createWindow() {
  const iconPath = path.join(APP_ROOT, 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    show: false,
    frame: false,
    backgroundColor: '#08090c',
    title: '啾音乐 JIU MUSIC',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    // 自动化端到端测试时窗口留在后台，避免桌面上的真实鼠标输入干扰测试
    if (process.env.SONORA_E2E !== '1') mainWindow.show();
    else if (process.env.SONORA_E2E_OFFSCREEN === '1') { try { mainWindow.setPosition(-32000, -32000); mainWindow.showInactive(); } catch (_) {} }
    sendWindowState();
  });
  mainWindow.on('maximize', sendWindowState);
  mainWindow.on('unmaximize', sendWindowState);
  // 全屏切换在 Windows 上可能连续触发 enter/leave 过渡事件，延迟读取最终状态再通知渲染层
  mainWindow.on('enter-full-screen', () => setTimeout(sendFullscreenState, 80));
  mainWindow.on('leave-full-screen', () => setTimeout(sendFullscreenState, 80));
  mainWindow.on('close', (event) => {
    // 设置里开启“关闭窗口时隐藏到系统托盘”后，点窗口 X 只收进托盘，音乐继续播放
    if (isQuitting || process.env.SONORA_E2E === '1') return;
    if (tray && readSettings().hideToTray !== false) {
      event.preventDefault();
      mainWindow.hide();
      if (!trayHintShown && tray) {
        trayHintShown = true;
        try { tray.displayBalloon({ iconType: 'info', title: '啾音乐仍在播放', content: '窗口已隐藏到系统托盘，点击托盘图标可重新打开。' }); } catch (_) {}
      }
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.on('minimize', () => { if (mainWindow) sendWindowState(); });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow?.webContents.getURL() || '';
    if (url !== current) event.preventDefault();
  });
  mainWindow.loadFile(path.join(APP_ROOT, 'src', 'index.html'));
}

function setupSessionHeaders() {
  const filter = { urls: ['*://*.music.126.net/*', '*://*.126.net/*', '*://*.kuwo.cn/*', '*://*.kugou.com/*', '*://*.qq.com/*', '*://*.gtimg.cn/*', '*://*.163.com/*'] };
  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const headers = details.requestHeaders;
    headers['User-Agent'] = UA;
    const u = details.url;
    if (u.includes('126.net') || u.includes('163.com')) headers['Referer'] = 'https://music.163.com/';
    else if (u.includes('kuwo.cn')) headers['Referer'] = 'https://www.kuwo.cn/';
    else if (u.includes('kugou.com')) headers['Referer'] = 'https://www.kugou.com/';
    else if (u.includes('qq.com') || u.includes('gtimg.cn')) headers['Referer'] = 'https://y.qq.com/';
    callback({ requestHeaders: headers });
  });
}

/* ----------------------------- IPC ----------------------------- */

ipcMain.handle('window:minimize', () => { if (mainWindow) mainWindow.minimize(); return true; });
ipcMain.handle('window:toggleMaximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
  return mainWindow.isMaximized();
});
ipcMain.handle('window:isMaximized', () => !!mainWindow?.isMaximized());
ipcMain.handle('window:close', () => { if (mainWindow) mainWindow.close(); return true; });
ipcMain.handle('window:hideToTray', () => { if (mainWindow) mainWindow.hide(); return true; });
ipcMain.handle('window:setFullscreen', (_event, flag) => {
  if (!mainWindow) return false;
  const wanted = !!flag;
  try { if (mainWindow.isFullScreen() !== wanted) mainWindow.setFullScreen(wanted); } catch (_) {}
  setTimeout(sendFullscreenState, 100);
  return mainWindow.isFullScreen();
});
ipcMain.handle('window:isFullscreen', () => !!(mainWindow && mainWindow.isFullScreen()));
ipcMain.handle('app:quit', () => { quitApp(); return true; });

ipcMain.handle('app:info', () => ({
  name: '啾音乐',
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  userData: app.getPath('userData'),
}));

ipcMain.handle('music:search', async (_event, query) => {
  return onlineService.searchDeep(String(query || '').slice(0, 80));
});
ipcMain.handle('music:searchDeep', async (_event, query, opts) => {
  return onlineService.searchDeep(String(query || '').slice(0, 80), opts && typeof opts === 'object' ? opts : {});
});
ipcMain.handle('music:searchPlaylists', async (_event, query, opts) => {
  return onlineService.searchPlaylists(String(query || '').slice(0, 60), opts && typeof opts === 'object' ? opts : {});
});
ipcMain.handle('music:importPlaylist', async (_event, payload) => {
  return onlineService.importPlaylist(payload && typeof payload === 'object' ? payload : {});
});
ipcMain.handle('music:listImportedPlaylists', () => onlineService.listImportedPlaylists());
ipcMain.handle('music:refreshImportedPlaylist', async (_event, key) => onlineService.refreshImportedPlaylist(String(key || '')));
ipcMain.handle('music:removeImportedPlaylist', async (_event, key) => onlineService.removeImportedPlaylist(String(key || '')));
ipcMain.handle('music:resolve', async (_event, track) => {
  const src = track && typeof track === 'object' ? {
    source: String(track.source || ''), id: String(track.id || ''), title: String(track.title || ''), artist: String(track.artist || ''),
    album: String(track.album || ''), duration: Number(track.duration || 0), cover: String(track.cover || ''), uid: String(track.uid || ''),
    hash: track.hash, hash320: track.hash320, sqhash: track.sqhash, openUrl: track.openUrl,
  } : {};
  return downloader.resolveFull(src, { fast: !!(track && track.fast), quality: track && typeof track.quality === 'string' ? track.quality : undefined });
});
ipcMain.handle('music:getTrackMedia', async (_event, track, opts) => {
  return onlineService.fetchTrackMedia(track && typeof track === 'object' ? track : {}, opts && typeof opts === 'object' ? opts : {});
});
ipcMain.handle('player:state', (_event, playing) => {
  isPlayingSignal = !!playing;
  applyPowerBlocker();
  return { ok: true, powerSaveActive: powerBlockerActive() };
});
ipcMain.handle('music:getDownloads', () => downloader.getDownloads());
ipcMain.handle('music:download', async (event, track) => {
  const src = track && typeof track === 'object' ? {
    source: String(track.source || ''), id: String(track.id || ''), uid: String(track.uid || ''), title: String(track.title || ''), artist: String(track.artist || ''),
    album: String(track.album || ''), duration: Number(track.duration || 0), cover: String(track.cover || ''),
    hash: track.hash || '', hash320: track.hash320 || '', sqhash: track.sqhash || '', albumId: track.albumId || '', requestId: String(track.requestId || ''),
  } : {};
  const requestId = src.requestId;
  const result = await downloader.downloadTrack(src, {
    quality: track && typeof track.quality === 'string' ? track.quality : undefined,
    onProgress: (p) => { try { event.sender.send('music:downloadProgress', { ...p, requestId }); } catch (_) {} },
    onStatus: (s) => { try { event.sender.send('music:downloadStatus', { ...s, requestId }); } catch (_) {} },
  });
  if (result && result.ok && !result.existing) notifyDownloadDone(result.track || result);
  return result;
});
ipcMain.handle('music:deleteDownload', async (_event, uid) => downloader.deleteDownload(String(uid || '')));
ipcMain.handle('music:showItemInFolder', async (_event, filePath) => {
  const p = String(filePath || '');
  if (p && fs.existsSync(p)) { shell.showItemInFolder(p); return true; }
  return false;
});
ipcMain.handle('appearance:pickImage', async (_event, kind) => {
  if (!mainWindow) return { ok: false, canceled: true };
  const k = kind === 'avatar' ? 'avatar' : 'wallpaper';
  const result = await dialog.showOpenDialog(mainWindow, {
    title: k === 'avatar' ? '选择头像图片' : '选择界面背景图片',
    properties: ['openFile'],
    filters: [{ name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'] }],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const srcPath = result.filePaths[0];
  try {
    const st = fs.statSync(srcPath);
    if (st.size > 30 * 1024 * 1024) return { ok: false, reason: '图片超过 30MB，请压缩后再试' };
    const ext = (path.extname(srcPath) || '.png').toLowerCase();
    const destDir = path.join(app.getPath('userData'), 'appearance');
    fs.mkdirSync(destDir, { recursive: true });
    const dest = path.join(destDir, `${k}-${Date.now()}${ext}`);
    fs.copyFileSync(srcPath, dest);
    const light = k === 'wallpaper' ? estimateImageLightness(dest) : false;
    return { ok: true, url: pathToFileURL(dest).href, name: path.basename(srcPath), kind: k, size: st.size, light };
  } catch (e) {
    return { ok: false, reason: `图片读取失败：${e.message || e}` };
  }
});
ipcMain.handle('appearance:readDesktopWallpaper', async () => {
  try {
    const srcPath = await getWindowsWallpaperPath();
    if (!srcPath || !fs.existsSync(srcPath)) return { ok: false, reason: '未检测到当前桌面背景图片' };
    const st = fs.statSync(srcPath);
    if (st.size > 60 * 1024 * 1024) return { ok: false, reason: '当前桌面背景文件超过 60MB' };
    const ext = (path.extname(srcPath) || '.jpg').toLowerCase();
    const destDir = path.join(app.getPath('userData'), 'appearance');
    fs.mkdirSync(destDir, { recursive: true });
    const dest = path.join(destDir, `desktop-${Date.now()}${ext}`);
    fs.copyFileSync(srcPath, dest);
    return { ok: true, url: pathToFileURL(dest).href, name: '我的桌面', light: estimateImageLightness(dest), sourcePath: srcPath };
  } catch (e) {
    return { ok: false, reason: `读取当前桌面背景失败：${e.message || e}` };
  }
});
ipcMain.handle('music:providers', () => music.providerStatus());
ipcMain.handle('music:getLyrics', async (_event, track) => lyricsService.resolveLyrics(track || {}));
ipcMain.handle('settings:get', async () => appSettingsSnapshot());
ipcMain.handle('settings:save', async (_event, patch) => {
  const p = patch && typeof patch === 'object' ? patch : {};
  const s = readSettings();
  const saved = [];
  let moved = 0;
  try {
    if (typeof p.hideToTray === 'boolean') { s.hideToTray = p.hideToTray; saved.push('hideToTray'); }
    if (typeof p.notifyDownload === 'boolean') { s.notifyDownload = p.notifyDownload; saved.push('notifyDownload'); }
    if (QUALITY_TIERS.includes(String(p.playbackQuality || ''))) { s.playbackQuality = normalizeTier(p.playbackQuality); saved.push('playbackQuality'); }
    if (QUALITY_TIERS.includes(String(p.downloadQuality || ''))) { s.downloadQuality = normalizeTier(p.downloadQuality); saved.push('downloadQuality'); }
    if (typeof p.autoNext === 'boolean') { s.autoNext = p.autoNext; saved.push('autoNext'); }
    if (typeof p.showTranslation === 'boolean') { s.showTranslation = p.showTranslation; saved.push('showTranslation'); }
    if (typeof p.preventSleep === 'boolean') { s.preventSleep = p.preventSleep; saved.push('preventSleep'); applyPowerBlocker(); }
    if (typeof p.autoStart === 'boolean') { s.autoStart = p.autoStart; saved.push('autoStart'); applyAutoStartSettings(p.autoStart); }
    if (p.lyricSize !== undefined && ['standard', 'large', 'xlarge'].includes(String(p.lyricSize))) { s.lyricSize = normalizeLyricSize(p.lyricSize); saved.push('lyricSize'); }
    if (typeof p.neteaseCookie === 'string') {
      const raw = p.neteaseCookie.replace(/[\r\n]/g, '').trim();
      if (raw) s.neteaseCookie = raw; else delete s.neteaseCookie;
      music.setNeteaseCookie(s.neteaseCookie || '');
      saved.push('neteaseCookie');
    }
    if (typeof p.cacheDir === 'string' && p.cacheDir.trim()) {
      const dir = path.resolve(p.cacheDir.trim());
      if (!path.isAbsolute(dir) || !ensureDir(dir)) return { ok: false, reason: '缓存目录无法创建或写入' };
      const probe = path.join(dir, '.jiu-cache-test'); try { fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe); } catch (e) { return { ok: false, reason: `缓存目录无写入权限：${e.message || e}` }; }
      lyricsService.setCacheDir(dir); onlineService.setCacheDir(dir); s.cacheDir = dir; saved.push('cacheDir');
    } else if (p.cacheDir === '') {
      delete s.cacheDir; lyricsService.setCacheDir(resolvedCacheDir(s)); onlineService.setCacheDir(resolvedCacheDir(s)); saved.push('cacheDir');
    }
    if (typeof p.downloadDir === 'string' && p.downloadDir.trim()) {
      const dir = path.resolve(p.downloadDir.trim());
      const info = await downloader.changeDownloadDir(dir);
      if (!info.ok) return { ok: false, reason: info.reason || '下载目录设置失败' };
      moved = Number(info.moved) || 0;
      s.downloadDir = dir; saved.push('downloadDir');
    } else if (p.downloadDir === '') {
      const dir = path.join(app.getPath('userData'), 'downloads');
      const info = await downloader.changeDownloadDir(dir);
      if (!info.ok) return { ok: false, reason: info.reason || '下载目录设置失败' };
      moved = Number(info.moved) || 0;
      delete s.downloadDir; saved.push('downloadDir');
    }
    writeSettings(s);
    return { ok: true, saved, moved, settings: await appSettingsSnapshot() };
  } catch (e) {
    return { ok: false, reason: `保存失败：${e.message || e}` };
  }
});
ipcMain.handle('settings:chooseDirectory', async (_event, kind) => {
  if (!mainWindow) return { ok: false, canceled: true };
  const k = kind === 'cacheDir' ? 'cacheDir' : 'downloadDir';
  const s = readSettings();
  const defaultPath = k === 'cacheDir' ? (lyricsService.getCacheDir() || resolvedCacheDir(s)) : (downloader.getDownloadDir ? downloader.getDownloadDir() : resolvedDownloadDir(s));
  const result = await dialog.showOpenDialog(mainWindow, {
    title: k === 'cacheDir' ? '选择歌曲缓存目录' : '选择歌曲下载目录',
    defaultPath, properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});
ipcMain.handle('settings:clearCache', async () => {
  const cleared = lyricsService.clearCache();
  try { onlineService.clearCache(); } catch (_) {}
  try { downloader.clearResolutionCache && downloader.clearResolutionCache(); } catch (_) {}
  try { const sp = path.join(lyricsService.getCacheDir(), 'stream-cache.json'); if (fs.existsSync(sp)) { fs.unlinkSync(sp); cleared.removedFiles++; } } catch (_) {}
  return { ok: true, cleared, settings: await appSettingsSnapshot() };
});
ipcMain.handle('settings:openFolder', async (_event, kind) => {
  const s = readSettings();
  const dir = kind === 'cacheDir' ? lyricsService.getCacheDir() : (downloader.getDownloadDir ? downloader.getDownloadDir() : resolvedDownloadDir(s));
  if (!dir) return false;
  ensureDir(dir);
  const err = await shell.openPath(dir);
  return !err;
});
ipcMain.handle('music:getSettings', () => {
  const s = readSettings();
  return { hasNeteaseCookie: !!s.neteaseCookie };
});
ipcMain.handle('music:saveSettings', (_event, payload) => {
  const s = readSettings();
  if (payload && typeof payload.neteaseCookie === 'string') {
    const raw = payload.neteaseCookie.replace(/[\r\n]/g, '').trim();
    if (raw) s.neteaseCookie = raw; else delete s.neteaseCookie;
    music.setNeteaseCookie(s.neteaseCookie || '');
    writeSettings(s);
  }
  return { ok: true, hasNeteaseCookie: !!s.neteaseCookie };
});
ipcMain.handle('music:openExternal', async (_event, url) => {
  const u = String(url || '');
  if (!/^https?:\/\//i.test(u)) return false;
  await shell.openExternal(u);
  return true;
});
ipcMain.handle('music:importDialog', async (_event, mode) => {
  if (!mainWindow) return [];
  const folder = mode === 'folder';
  const result = await dialog.showOpenDialog(mainWindow, {
    title: folder ? '选择音乐文件夹' : '选择音乐文件',
    properties: folder ? ['openDirectory'] : ['openFile', 'multiSelections'],
    filters: folder ? undefined : [{ name: '音频文件', extensions: ['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'aiff', 'aif', 'wma'] }],
  });
  if (result.canceled || !result.filePaths.length) return [];
  return music.importPaths(result.filePaths);
});
ipcMain.handle('music:importPaths', async (_event, paths) => {
  if (!Array.isArray(paths)) return [];
  return music.importPaths(paths.map((p) => String(p)));
});

/* ----------------------------- 生命周期 ----------------------------- */

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  const s = readSettings();
  music.setNeteaseCookie(s.neteaseCookie || '');
  setupSessionHeaders();
  const downloadDir = resolvedDownloadDir(s);
  const cacheDir = resolvedCacheDir(s);
  ensureDir(downloadDir); ensureDir(cacheDir);
  lyricsService.init({ cacheDir });
  onlineService.init({ cacheDir, libraryFile: path.join(app.getPath('userData'), 'library', 'playlists.json') });
  downloader.init({ downloadDir, cacheDir });
  applyAutoStartSettings(s.autoStart === true);
  applyPowerBlocker();
  createWindow();
  createTray();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => { try { if (tray) { tray.destroy(); tray = null; } } catch (_) {} });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
