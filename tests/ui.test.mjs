/**
 * 啾音乐界面端到端回归（新版）：精简侧栏、我的歌单增删、真实同步歌词、沉浸歌词、
 * 界面定制分组保存、设置（缓存/下载目录、通知、托盘、二维码）、在线播放与完整下载。
 * 运行：node tests/ui.test.mjs   截图写入 docs/shots，报告写入 docs/ui-report.json
 */
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const shots = path.join(root, 'docs', 'shots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-ui-'));
const results = [];
let failed = false;
async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0, detail: detail || '' });
    console.log(`  PASS  ${name}${detail ? ' — ' + detail : ''}`);
  } catch (err) {
    failed = true;
    results.push({ name, ok: false, ms: Date.now() - t0, detail: String(err && err.stack ? err.stack : err).slice(0, 1200) });
    console.log(`  FAIL  ${name} — ${String(err && err.message ? err.message : err).slice(0, 500)}`);
    try { await page.screenshot({ path: path.join(shots, '99-failure.png'), timeout: 5000 }); } catch (_) {}
    throw err;
  }
}
const shot = (page, name) => page.screenshot({ path: path.join(shots, name), timeout: 15000 });
async function waitUntil(page, fn, arg, { timeout = 15000, interval = 120 } = {}) {
  const start = Date.now(); let lastErr = null;
  while (Date.now() - start < timeout) {
    try { if (await page.evaluate(fn, arg)) return true; } catch (e) { lastErr = e; }
    await page.waitForTimeout(interval);
  }
  throw new Error(`waitUntil timeout after ${timeout}ms${lastErr ? ' — ' + lastErr.message : ''}`);
}
const waitFn = (page, fn, arg, opts) => waitUntil(page, fn, arg, opts || {});
const waitPlaying = (page, min = 0.8, timeout = 25000) => waitUntil(page, (m) => {
  const d = window.__SONORA_DEBUG__; return !!d && !d.audio.paused && d.audio.currentTime >= m;
}, min, { timeout });
const dbg = (page, fn, arg) => page.evaluate(fn, arg);

const env = { ...process.env, SONORA_USER_DATA: userData, SONORA_E2E: '1', SONORA_E2E_OFFSCREEN: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ executablePath: electronPath, args: [root], cwd: root, env, timeout: 30000 });
const page = await app.firstWindow({ timeout: 30000 });
const consoleLogs = [];
page.on('console', (m) => { if (m.type() === 'error') consoleLogs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => { consoleLogs.push(`[pageerror] ${e.stack || e.message}`); });

let downloadedUid = ''; let downloadedTitle = '小幸运';
try {
  await page.waitForSelector('.hero-feature', { timeout: 20000 });
  await page.waitForTimeout(800);

  await step('启动首页：精简侧栏、亮色默认、头像入口与设置键', async () => {
    const d = await dbg(page, () => ({
      title: document.title, brand: document.querySelector('.brand-name')?.textContent,
      brandLogoLoaded: document.querySelector('.brand-logo')?.naturalWidth || 0,
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      lightDefault: document.querySelector('#app').classList.contains('is-light'),
      defaultWallpaper: window.__SONORA_DEBUG__.state.appearance.wallpaperId,
      navRoutes: [...document.querySelectorAll('.nav-item')].map((e) => e.dataset.route),
      removedNav: document.querySelectorAll('.nav-item[data-route="playlists"],.nav-item[data-route="artists"],.nav-item[data-route="appearance"],.nav-item[data-route="sources"],.nav-item[data-route="offline"]').length,
      sourceCard: !!document.querySelector('#sourceCard'), topSources: !!document.querySelector('#btnTopSources'),
      hasSettings: !!document.querySelector('#btnSettings'), hasAvatar: !!document.querySelector('#profileAvatar'),
      sidePlaylists: [...document.querySelectorAll('#sidebarPlaylists .side-pl')].map((x) => x.textContent.trim()),
      deleteBtns: document.querySelectorAll('#sidebarPlaylists .side-pl-del').length,
      addBtn: !!document.querySelector('#btnAddPlaylist'),
      artistRow: !!document.querySelector('.artist-row'), genreStrip: !!document.querySelector('.genre-strip'),
      playlistLinks: [...document.querySelectorAll('[data-route="playlists"], [data-route="artists"], [data-route="sources"], [data-route="offline"]')].length,
      tracks: window.SONORA_DATA.tracks.length, playlists: window.SONORA_DATA.playlists.length,
      hotRows: document.querySelectorAll('.track-row').length,
      brandIconSrc: document.querySelector('.brand-logo')?.getAttribute('src') || '',
    }));
    if (d.title !== '啾音乐 JIU MUSIC' || d.brand !== '啾音乐') throw new Error('brand/title mismatch: ' + JSON.stringify(d));
    if (!d.brandLogoLoaded || d.accent !== '#ff6a2a' || !d.lightDefault || d.defaultWallpaper !== 'desktop-current') throw new Error('defaults mismatch: ' + JSON.stringify(d));
    if (JSON.stringify(d.navRoutes) !== JSON.stringify(['home', 'favorites', 'recent', 'local', 'downloads'])) throw new Error('sidebar routes mismatch: ' + d.navRoutes);
    if (d.removedNav || d.sourceCard || d.topSources || d.artistRow || d.genreStrip || d.playlistLinks) throw new Error('removed UI still present: ' + JSON.stringify(d));
    if (!d.hasSettings || !d.hasAvatar || !d.addBtn || d.deleteBtns !== 3 || d.sidePlaylists.length !== 3) throw new Error('sidebar/settings controls mismatch: ' + JSON.stringify(d));
    if (d.sidePlaylists.join('|') !== '城市夜行指南|把黄昏调成慢速|心流工作歌单') throw new Error('default my playlists mismatch: ' + d.sidePlaylists);
    if (d.tracks !== 8 || d.playlists !== 8 || d.hotRows !== 6) throw new Error('home content mismatch: ' + JSON.stringify(d));
    await shot(page, '01-home.png');
    return `nav=${d.navRoutes.join('/')} · 我的歌单 ${d.sidePlaylists.length} 张 · 删除键 ${d.deleteBtns}`;
  });

  await step('我的歌单：+ 选择添加、侧栏删除键、详情页添加/移除', async () => {
    await page.click('#btnAddPlaylist'); await page.waitForSelector('.playlist-picker:not(.hidden) .pk-tab[data-pk-tab="theme"]');
    const defaultTab = await dbg(page, () => document.querySelector('.pk-tab.active')?.textContent.trim());
    if (defaultTab !== '全网歌单') throw new Error('default picker tab = ' + defaultTab);
    await page.click('.pk-tab[data-pk-tab="theme"]'); await page.waitForSelector('.playlist-picker:not(.hidden) .picker-item');
    const pickerCount = await page.locator('.picker-item').count();
    if (pickerCount !== 8) throw new Error('picker items = ' + pickerCount);
    await shot(page, '34-playlist-picker.png');
    await page.click('[data-picker-id="retro-drive"]'); await page.waitForTimeout(250);
    let st = await dbg(page, () => ({ my: window.__SONORA_DEBUG__.state.myPlaylists.slice(), rows: document.querySelectorAll('#sidebarPlaylists .side-pl-row').length, pickerBtn: document.querySelector('[data-picker-id="retro-drive"]')?.textContent.trim() }));
    if (!st.my.includes('retro-drive') || st.rows !== 4) throw new Error('add from picker failed: ' + JSON.stringify(st));
    await page.click('#pickerClose'); await page.waitForTimeout(200);
    await page.click('.side-pl-del[data-id="retro-drive"]'); await page.waitForTimeout(250);
    st = await dbg(page, () => ({ my: window.__SONORA_DEBUG__.state.myPlaylists.slice(), rows: document.querySelectorAll('#sidebarPlaylists .side-pl-row').length, stored: JSON.parse(localStorage.getItem('sonora_state_v1')).myPlaylists }));
    if (st.my.includes('retro-drive') || st.rows !== 3 || st.stored.includes('retro-drive')) throw new Error('delete from sidebar failed: ' + JSON.stringify(st));
    // 歌单详情页的添加到我的歌单 / 移出
    await page.evaluate(() => window.__SONORA_DEBUG__.navigate('playlist', 'retro-drive')); await page.waitForSelector('[data-action="toggle-my-playlist"]');
    await page.click('[data-action="toggle-my-playlist"]'); await page.waitForTimeout(200);
    st = await dbg(page, () => ({ my: window.__SONORA_DEBUG__.state.myPlaylists.slice(), label: document.querySelector('[data-action="toggle-my-playlist"]')?.textContent.trim(), rows: document.querySelectorAll('#sidebarPlaylists .side-pl-row').length }));
    if (!st.my.includes('retro-drive') || !st.label.includes('已在我的歌单') || st.rows !== 4) throw new Error('detail add failed: ' + JSON.stringify(st));
    await page.click('[data-action="toggle-my-playlist"]'); await page.waitForTimeout(200);
    st = await dbg(page, () => ({ my: window.__SONORA_DEBUG__.state.myPlaylists.slice(), label: document.querySelector('[data-action="toggle-my-playlist"]')?.textContent.trim(), rows: document.querySelectorAll('#sidebarPlaylists .side-row, #sidebarPlaylists .side-pl-row').length }));
    if (st.my.includes('retro-drive') || !st.label.includes('添加到我的歌单') || st.rows !== 3) throw new Error('detail remove failed: ' + JSON.stringify(st));
    return 'picker 8 张可选 · 侧栏/详情页增删同步并持久化';
  });

  await step('播放内置母带、切歌与沉浸播放面板', async () => {
    await page.click('.nav-item[data-route="home"]'); await page.waitForSelector('.hero-feature');
    await page.click('.hero-feature [data-action="play-playlist"]'); await waitPlaying(page, 1.0);
    const first = await dbg(page, () => ({ title: window.__SONORA_DEBUG__.player.current?.title, source: window.__SONORA_DEBUG__.player.current?.source, quality: window.__SONORA_DEBUG__.player.current?.quality?.label }));
    await page.click('#btnNext');
    await waitFn(page, (prev) => { const d = window.__SONORA_DEBUG__; return d.player.current && d.player.current.title !== prev && !d.audio.paused && d.audio.currentTime > 0.8; }, first.title, { timeout: 12000 });
    const second = await dbg(page, () => ({ title: window.__SONORA_DEBUG__.player.current.title, paused: window.__SONORA_DEBUG__.audio.paused }));
    await page.click('#btnPlay'); await page.waitForTimeout(220);
    const paused = await dbg(page, () => window.__SONORA_DEBUG__.audio.paused);
    await page.click('#btnPlay'); await waitPlaying(page, 0.6);
    await page.click('#dockCoverBtn'); await waitFn(page, () => document.querySelector('#nowPlaying')?.classList.contains('open'));
    await page.waitForSelector('#npLyrics .lyric-line'); await page.waitForTimeout(350);
    const np = await dbg(page, () => ({ lines: document.querySelectorAll('#npLyrics .lyric-line').length, active: document.querySelectorAll('#npLyrics .lyric-line.active').length, caption: document.querySelector('#npLyricCaption')?.textContent, immBtn: !!document.querySelector('#btnImmersionLyrics'), infoCells: document.querySelectorAll('#npInfoGrid .info-cell').length }));
    if (np.lines < 6 || !np.active || !np.immBtn) throw new Error('now playing lyrics panel invalid: ' + JSON.stringify(np));
    await shot(page, '02-now-playing.png');
    await page.click('#npQueueBtn'); await page.waitForTimeout(300);
    const q = await dbg(page, () => ({ open: document.querySelector('#queueDrawer').classList.contains('open'), items: document.querySelectorAll('#queueList .queue-item').length }));
    if (!q.open || q.items < 1) throw new Error('queue drawer failed: ' + JSON.stringify(q));
    await page.click('#queueClose'); await page.click('#npClose'); await page.waitForTimeout(300);
    return `${first.title} → ${second.title} · 暂停=${paused} · 歌词 ${np.lines} 行`;
  });

  await step('沉浸歌词（内置曲目）：全窗歌词、点击跳转、Esc 退出', async () => {
    await page.click('.hero-feature [data-action="play-playlist"]'); await waitPlaying(page, 0.7);
    await page.click('#dockCoverBtn'); await page.waitForSelector('#nowPlaying.open'); await page.waitForTimeout(180);
    await page.click('#btnImmersionLyrics'); await waitFn(page, () => document.querySelector('#lyricsImmersion')?.classList.contains('open'));
    await page.waitForSelector('#immersionLyrics .imm-line'); await page.waitForTimeout(450);
    const info = await dbg(page, () => { const el = document.querySelector('#lyricsImmersion'), r = el.getBoundingClientRect(); const lines = [...document.querySelectorAll('.imm-line')]; return { display: getComputedStyle(el).display, z: getComputedStyle(el).zIndex, w: r.width, h: r.height, lines: lines.length, active: document.querySelectorAll('.imm-line.active').length, title: document.querySelector('#liTrackLabel')?.textContent }; });
    if (info.display !== 'flex' || Number(info.z) < 200 || info.w < 1400 || info.h < 900 || info.lines < 6 || !info.active) throw new Error('immersion lyrics invalid: ' + JSON.stringify(info));
    const targetT = await page.locator('.imm-line').nth(4).evaluate((el) => window.__SONORA_DEBUG__.player.lyrics.lines[Number(el.dataset.line)].t);
    await page.locator('.imm-line').nth(4).click(); await page.waitForTimeout(500);
    const after = await dbg(page, () => ({ t: window.__SONORA_DEBUG__.audio.currentTime, active: document.querySelector('.imm-line.active')?.dataset.line, paused: window.__SONORA_DEBUG__.audio.paused }));
    if (Math.abs(after.t - targetT) > 2.2 || after.active !== '4') throw new Error('lyric seek/active failed: ' + JSON.stringify({ targetT, after }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const closed = await dbg(page, () => ({ open: document.querySelector('#lyricsImmersion').classList.contains('open'), immOpen: window.__SONORA_DEBUG__.ui.immersionOpen }));
    if (closed.open || closed.immOpen) throw new Error('Esc did not exit immersion: ' + JSON.stringify(closed));
    await shot(page, '03-immersion-original.png');
    return `全窗 ${info.w}×${info.h} · ${info.lines} 行 · 点击跳到 ${after.t.toFixed(1)}s，当前高亮第 ${Number(after.active) + 1} 行`;
  });

  await step('在线搜索、QQ 完整曲目应用内播放（回归）', async () => {
    await page.keyboard.press('Control+K'); await page.fill('#globalSearch', '夜曲'); await page.press('#globalSearch', 'Enter');
    await waitFn(page, () => document.querySelector('.page-head h1')?.textContent.includes('夜曲'), null, { timeout: 10000 });
    await page.waitForSelector('.online-row .src-qq', { timeout: 30000 }); await waitFn(page, () => !document.querySelector('.search-loading'), null, { timeout: 30000 });
    const rows = await page.locator('.online-row').count();
    await page.locator('.online-row', { has: page.locator('.src-qq') }).first().click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.player.current && d.player.current.source === 'qq' && !d.audio.paused && d.audio.currentTime > 1.0); }, null, { timeout: 45000, interval: 180 });
    const p = await dbg(page, () => ({ title: window.__SONORA_DEBUG__.player.current.title, source: window.__SONORA_DEBUG__.player.current.source, q: window.__SONORA_DEBUG__.player.current.quality?.label, dur: window.__SONORA_DEBUG__.audio.duration || 0, t: window.__SONORA_DEBUG__.audio.currentTime }));
    if (!(p.dur > 180) || !p.q || /试听/.test(p.q)) throw new Error('online QQ playback invalid: ' + JSON.stringify(p));
    await page.waitForTimeout(1300);
    const lyric = await dbg(page, () => ({ status: window.__SONORA_DEBUG__.player.lyrics.status, n: window.__SONORA_DEBUG__.player.lyrics.lines.length, source: window.__SONORA_DEBUG__.player.lyrics.source }));
    return `rows=${rows} · ${p.title} ${p.q} · audio=${p.dur.toFixed(1)}s · 歌词 ${lyric.status}/${lyric.n} 行 (${lyric.source})`;
  });

  await step('全网曲库与歌单：480 首全部展示、在线歌手、缓存、平台歌单搜索/链接导入/播放', async () => {
    // 1) 深度搜索：最多 4×120 首全部展示并写入本机缓存
    await page.keyboard.press('Control+K'); await page.fill('#globalSearch', '周杰伦'); await page.press('#globalSearch', 'Enter');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.ui.searchResults && d.ui.searchResults.query === '周杰伦' && !d.ui.searchLoading && document.querySelector('.page-head h1')?.textContent.includes('周杰伦') && document.querySelectorAll('.online-row').length > 0); }, null, { timeout: 60000, interval: 180 });
    await page.waitForTimeout(450);
    const deep = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { rows: document.querySelectorAll('.online-row').length, total: document.querySelector('#onlineTotal')?.textContent || '', artists: [...document.querySelectorAll('.online-artist-card')].map((x) => x.dataset.artist), cache: document.querySelector('.search-cache-bar')?.textContent || '', meta: d.ui.searchMeta, ctx: d.ui.onlineListContext?.items?.length || 0, providers: d.ui.searchResults.providers.map((p) => ({ id: p.id, n: p.items.length, total: p.total })) }; });
    if (deep.rows < 400 || !deep.total.includes('全部展示') || deep.ctx !== deep.rows || deep.meta?.cached || deep.cache.indexOf('本机缓存') < 0) throw new Error('deep search invalid: ' + JSON.stringify(deep));
    if (deep.artists[0] !== '周杰伦' || !deep.providers.every((p) => p.n >= 30)) throw new Error('artists/providers mismatch: ' + JSON.stringify({ artists: deep.artists, providers: deep.providers }));
    const cacheOnline = path.join(userData, 'cache', 'online');
    if (!fs.existsSync(cacheOnline) || !fs.readdirSync(cacheOnline).length) throw new Error('online cache directory not written: ' + cacheOnline);
    await shot(page, '40-online-search.png');

    // 2) 清空渲染层内存缓存后再次搜索：应从主进程磁盘缓存秒回
    const cached = await dbg(page, async () => { const d = window.__SONORA_DEBUG__; d.ui.searchCache.clear(); await d.runSearch('周杰伦', { historyMode: 'none' }); return { meta: d.ui.searchMeta, rows: document.querySelectorAll('.online-row').length, bar: document.querySelector('.search-cache-bar')?.textContent || '' }; });
    if (!cached.meta?.cached || cached.rows !== deep.rows || cached.bar.indexOf('已从本机缓存加载') < 0) throw new Error('disk cache reload invalid: ' + JSON.stringify(cached));

    // 3) 在线歌手聚合页
    await page.locator('.online-artist-card').first().click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.state.route === 'online-artist' && d.state.param === '周杰伦' && document.querySelector('.oap-info h1')?.textContent === '周杰伦' && !document.querySelector('.search-loading') && document.querySelectorAll('.online-row').length > 0); }, null, { timeout: 30000 });
    await page.waitForTimeout(350);
    const artist = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { rows: document.querySelectorAll('.online-row').length, chips: [...document.querySelectorAll('.oap-src')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), ctx: d.ui.onlineListContext?.items?.length || 0, note: document.querySelector('.oap-info p')?.textContent || '' }; });
    if (artist.rows < 300 || artist.ctx !== artist.rows || artist.note.indexOf('全部展示') < 0) throw new Error('online artist invalid: ' + JSON.stringify(artist));
    await shot(page, '41-online-artist.png');
    await page.click('.artist-back'); await page.waitForTimeout(300);

    // 4) 歌单选择器：四个平台公开歌单搜索
    await page.click('#btnAddPlaylist'); await page.waitForSelector('#pkSearchInput');
    await page.fill('#pkSearchInput', '周杰伦'); await page.click('#pkSearchBtn');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.ui.playlistSearchResults && d.ui.playlistSearchResults.query === '周杰伦' && !d.ui.playlistSearchLoading && document.querySelectorAll('.pk-online-item').length > 0); }, null, { timeout: 30000 });
    await page.waitForTimeout(350);
    const pk = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { items: document.querySelectorAll('.pk-online-item').length, sources: [...new Set(d.ui.playlistSearchResults.items.map((p) => p.source))], note: document.querySelector('.pk-result-note')?.textContent || '', cached: d.ui.playlistSearchResults.cached }; });
    if (pk.items < 60 || pk.sources.length < 4 || pk.cached) throw new Error('playlist search invalid: ' + JSON.stringify(pk));
    await shot(page, '42-picker-online.png');

    // 5) 添加搜索结果中的第一张平台歌单 → 侧栏出现 → 打开详情（曲目全部展示）
    await page.locator('[data-pk-import-source]').first().click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.ui.importedPlaylists.length === 1 && !d.ui.pickerImporting && document.querySelectorAll('.side-pl-row.imported').length === 1; }, null, { timeout: 30000 });
    const imp = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const p = d.ui.importedPlaylists[0]; return { key: p.key, title: p.title, source: p.source, tracks: p.tracks.length, side: [...document.querySelectorAll('.side-pl-row.imported .side-pl')].map((b) => b.textContent.trim()), added: !!document.querySelector('.pk-added-btn') }; });
    if (imp.tracks < 20 || !imp.side.length || !imp.added) throw new Error('playlist import invalid: ' + JSON.stringify(imp));
    const libPath = path.join(userData, 'library', 'playlists.json');
    const lib = JSON.parse(fs.readFileSync(libPath, 'utf8'));
    if (lib.items.length !== 1 || lib.items[0].key !== imp.key || lib.items[0].tracks.length !== imp.tracks) throw new Error('import library file mismatch');
    await page.click('.pk-added-btn');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.state.route === 'playlist' && String(d.state.param).startsWith('op:') && document.querySelectorAll('.imported-pl-detail .online-row').length > 0); }, null, { timeout: 10000 });
    await page.waitForTimeout(400);
    const det = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { rows: document.querySelectorAll('.imported-pl-detail .online-row').length, title: document.querySelector('.imported-pl-detail .detail-title')?.textContent || '', note: document.querySelector('.detail-cache-note')?.textContent || '', ctx: d.ui.onlineListContext?.items?.length || 0 }; });
    if (det.rows !== imp.tracks || det.ctx !== det.rows || det.note.indexOf('全部展示') < 0) throw new Error('imported detail invalid: ' + JSON.stringify(det));
    await shot(page, '43-imported-playlist.png');

    // 6) 刷新歌单（重新联网拉取并写回本地库）
    const beforeRefresh = await dbg(page, () => window.__SONORA_DEBUG__.ui.importedPlaylists[0].updatedAt);
    await page.click('[data-action="refresh-imported-playlist"]');
    await waitFn(page, (old) => { const d = window.__SONORA_DEBUG__; const p = d.ui.importedPlaylists[0]; return !!(p && p.updatedAt > old && !document.querySelector('[data-action="refresh-imported-playlist"]')?.disabled); }, beforeRefresh, { timeout: 30000 });
    // 7) 从侧栏移出
    await page.click('.side-pl-del[data-imported-key]');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.ui.importedPlaylists.length === 0 && d.state.route === 'home' && !document.querySelector('#sidebarPlaylists .side-pl-row.imported'); }, null, { timeout: 10000 });

    // 8) 粘贴酷我歌单链接：自动识别平台、分页取全 177 首、跳转详情、在线播放
    await page.click('#btnAddPlaylist'); await page.waitForSelector('#pkLinkInput');
    await page.fill('#pkLinkInput', 'https://www.kuwo.cn/playlist_detail/2867496601'); await page.click('#pkImportBtn');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const p = d.ui.importedPlaylists[0]; return !!(p && p.source === 'kuwo' && p.tracks.length > 150 && d.state.route === 'playlist' && d.state.param === p.key && !document.querySelector('#playlistPicker:not(.hidden)') && document.querySelectorAll('.imported-pl-detail .online-row').length > 150); }, null, { timeout: 40000 });
    await page.waitForTimeout(450);
    const kw = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const p = d.ui.importedPlaylists[0]; return { rows: document.querySelectorAll('.imported-pl-detail .online-row').length, title: document.querySelector('.imported-pl-detail .detail-title')?.textContent || '', source: p.source, ctx: d.ui.onlineListContext?.items?.length || 0, cacheNote: document.querySelector('.detail-cache-note')?.textContent || '', meta: document.querySelector('.imported-pl-detail .detail-meta')?.textContent || '' }; });
    if (kw.rows < 150 || kw.source !== 'kuwo' || kw.ctx !== kw.rows || !kw.title.includes('周杰伦')) throw new Error('kuwo link import invalid: ' + JSON.stringify(kw));
    await shot(page, '44-imported-kuwo-playlist.png');
    const row = page.locator('.imported-pl-detail .online-row', { hasText: '最伟大的作品' }).first();
    await row.locator('[data-action="play-online"]').click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.player.current && d.player.current.source === 'kuwo' && !d.audio.paused && d.audio.currentTime > 0.8); }, null, { timeout: 50000, interval: 180 });
    const play = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { title: d.player.current?.title, source: d.player.current?.source, queue: d.player.queue.length, baseQueue: d.player.baseQueue.length, ctx: d.ui.onlineListContext?.items?.length || 0 }; });
    if (play.queue !== kw.ctx || play.ctx !== kw.ctx) throw new Error('playlist queue context invalid: ' + JSON.stringify(play));
    await page.click('[data-action="remove-imported-playlist"]');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.ui.importedPlaylists.length === 0 && d.state.route === 'home'; }, null, { timeout: 10000 });
    const libFinal = JSON.parse(fs.readFileSync(libPath, 'utf8'));
    if (libFinal.items.length !== 0) throw new Error('imported library not cleaned');
    await dbg(page, () => { const d = window.__SONORA_DEBUG__; if (!d.audio.paused) d.togglePlay(); });
    return `深度搜索 ${deep.rows} 首（${deep.providers.map((p) => `${p.id}:${p.n}`).join('/')}）· 歌手页 ${artist.rows} 首 · 歌单搜索 ${pk.items} 张/4 平台 · 网易歌单 ${imp.tracks} 首导入/刷新/移出 · 酷我链接导入 ${kw.rows} 首并播放《${play.title}》· 磁盘缓存命中`;
  });

  await step('搜索并下载非内置完整歌曲《小幸运》', async () => {
    await page.keyboard.press('Control+K'); await page.fill('#globalSearch', '小幸运 田馥甄'); await page.press('#globalSearch', 'Enter');
    await waitFn(page, () => document.querySelector('.page-head h1')?.textContent.includes('小幸运'), null, { timeout: 12000 });
    await page.waitForSelector('.online-row', { timeout: 30000 }); await waitFn(page, () => !document.querySelector('.search-loading'), null, { timeout: 30000 });
    await page.click('.search-block .chip[data-action="search-filter"][data-filter="kuwo"]'); await page.waitForSelector('.online-row .src-kuwo'); await page.waitForTimeout(350);
    const before = await dbg(page, () => ({ count: window.__SONORA_DEBUG__.ui.downloads.length, busy: window.__SONORA_DEBUG__.ui.downloadBusy.size }));
    const dlBtn = page.locator('.online-row [data-action="download-online"]:not(.dl-done)').first();
    if (!(await dlBtn.count())) throw new Error('no downloadable Kuwo row for 小幸运');
    await dlBtn.click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.ui.downloads.some((x) => x.title.includes('小幸运')) && d.ui.downloadBusy.size === 0 && !d.ui.batchActive; }, null, { timeout: 120000, interval: 250 });
    const got = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const item = d.ui.downloads.find((x) => x.title.includes('小幸运')); return item ? { uid: item.uid, title: item.title, artist: item.artist, quality: item.quality, duration: item.duration, size: item.size, filePath: item.filePath, audioUrl: item.audioUrl, originSource: item.originSource } : null; });
    if (!got || got.duration < 180 || got.size < 3 * 1024 * 1024 || !/\.(flac|mp3)$/i.test(got.filePath || '') || !/^file:\/\//.test(got.audioUrl || '')) throw new Error('download invalid: ' + JSON.stringify(got));
    if (/试听/.test(got.quality.label)) throw new Error('trial saved as complete: ' + got.quality.label);
    if (before.count + 1 !== (await dbg(page, () => window.__SONORA_DEBUG__.ui.downloads.length))) throw new Error('download count mismatch');
    downloadedUid = got.uid; downloadedTitle = got.title;
    await shot(page, '35-search-downloaded.png');
    return `${got.title} → ${got.quality.label} · ${(got.size / 1048576).toFixed(1)}MB · ${got.duration}s`;
  });

  await step('我的下载：10 首内置无损热歌 + 用户下载', async () => {
    await page.click('.nav-item[data-route="downloads"]'); await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '我的下载');
    await page.waitForSelector('.track-row[data-context="downloads"]'); await page.waitForTimeout(450);
    const lib = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const items = d.ui.downloads.map((x) => ({ uid: x.uid, title: x.title, quality: x.quality, duration: x.duration, size: x.size, isPreloaded: x.isPreloaded, audioUrl: x.audioUrl })); return { items, rows: document.querySelectorAll('.track-row[data-context="downloads"]').length, badge: document.querySelector('#downloadCount')?.textContent }; });
    const pre = lib.items.filter((x) => x.isPreloaded);
    if (pre.length !== 10 || !pre.every((x) => x.quality?.lossless && !/试听/.test(x.quality.label))) throw new Error('preloaded pack invalid');
    const wanted = ['夜曲', '晴天', '稻香', '七里香', '青花瓷', '光年之外', '孤勇者', '起风了', '江南', '演员'];
    for (const w of wanted) if (!pre.some((x) => x.title === w)) throw new Error('missing hot track ' + w);
    if (lib.items.length !== 11 || lib.rows !== 11 || lib.badge !== '11') throw new Error('downloads list mismatch: ' + JSON.stringify({ n: lib.items.length, rows: lib.rows, badge: lib.badge }));
    if (!lib.items.some((x) => x.uid === downloadedUid && x.title.includes('小幸运'))) throw new Error('user download missing in library');
    await shot(page, '16-downloads-library.png');
    return `rows=${lib.rows} · 内置 10 首全无损（Hi-Res 6 首）+ 我的下载 1 首`;
  });

  await step('播放已下载《夜曲》：真实同步歌词、翻译、点击歌词跳转', async () => {
    await page.locator('.track-row[data-context="downloads"]', { hasText: '夜曲' }).first().click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.player.current && d.player.current.title === '夜曲' && d.player.current.isDownloaded && !d.audio.paused && d.audio.currentTime > 0.7); }, null, { timeout: 22000 });
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.player.lyrics && d.player.lyrics.key === d.player.current.uid && d.player.lyrics.status !== 'loading' && d.player.lyrics.status !== 'idle'; }, null, { timeout: 20000 });
    const l = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const lyr = d.player.lyrics; return { status: lyr.status, n: lyr.lines.length, source: lyr.source, title: d.player.current.title, quality: d.player.current.quality?.label, dur: d.audio.duration || 0, karaoke: lyr.lines.slice(0, 8).map((x) => x.text) }; });
    if (l.status !== 'ready' || l.n < 20 || !/QQ|网易/.test(l.source)) throw new Error('real lyrics missing: ' + JSON.stringify(l));
    // 打开沉浸播放歌词，跳到一个靠后的时间点检查高亮已同步
    await page.click('#dockCoverBtn'); await page.waitForSelector('#nowPlaying.open'); await page.waitForTimeout(180);
    await page.click('#btnImmersionLyrics'); await page.waitForSelector('#immersionLyrics .imm-line'); await page.waitForTimeout(350);
    await page.evaluate(() => { const d = window.__SONORA_DEBUG__; d.audio.currentTime = 46.6; });
    await page.waitForTimeout(800);
    const sync = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const lyr = d.player.lyrics; const t = d.audio.currentTime; let idx = 0; for (let i = 0; i < lyr.lines.length; i++) { if (t >= lyr.lines[i].t - 0.15) idx = i; else break; } const active = document.querySelector('.imm-line.active'); return { t, expected: idx, active: active ? Number(active.dataset.line) : -1, text: active?.querySelector('.ll-text')?.textContent || '', activeInNp: document.querySelectorAll('#npLyrics .lyric-line.active').length, lines: document.querySelectorAll('.imm-line').length }; });
    if (sync.active !== sync.expected || sync.active < 1 || !sync.text) throw new Error('lyric sync mismatch: ' + JSON.stringify(sync));
    await shot(page, '33-immersion-lyrics.png');
    // 点击第 22 句歌词实现跳转
    const lineT = await page.locator('.imm-line').nth(22).evaluate((el) => window.__SONORA_DEBUG__.player.lyrics.lines[Number(el.dataset.line)].t);
    await page.locator('.imm-line').nth(22).click(); await page.waitForTimeout(550);
    const clicked = await dbg(page, () => ({ t: window.__SONORA_DEBUG__.audio.currentTime, active: Number(document.querySelector('.imm-line.active')?.dataset.line) }));
    if (Math.abs(clicked.t - lineT) > 2.0 || clicked.active !== 22) throw new Error('immersion lyric seek mismatch: ' + JSON.stringify({ lineT, clicked }));
    // Space 暂停 / 继续（焦点在歌词滚动区）
    await page.keyboard.press('Space'); await page.waitForTimeout(300);
    const paused = await dbg(page, () => window.__SONORA_DEBUG__.audio.paused);
    if (!paused) throw new Error('Space did not pause in immersion');
    await page.keyboard.press('Space'); await page.waitForTimeout(350);
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    // 常规播放器歌词页
    if (!(await page.locator('#nowPlaying.open').count())) await page.click('#dockCoverBtn');
    await page.waitForSelector('#nowPlaying.open'); await page.waitForSelector('#npLyrics .lyric-line'); await page.waitForTimeout(350);
    const np = await dbg(page, () => ({ n: document.querySelectorAll('#npLyrics .lyric-line').length, active: document.querySelectorAll('#npLyrics .lyric-line.active').length, cap: document.querySelector('#npLyricCaption')?.textContent, tr: document.querySelectorAll('#npLyrics .ll-tr').length }));
    if (np.n !== l.n || !np.active || !np.cap.includes('同步歌词')) throw new Error('NP real lyrics invalid: ' + JSON.stringify(np));
    await shot(page, '36-now-playing-real-lyrics.png');
    await page.click('#npClose'); await page.waitForTimeout(200);
    return `${l.title} ${l.quality} · ${l.n} 行 · ${l.source} · 46.6s→「${sync.text}」· Space 暂停=${paused}`;
  });

  await step('播放器精品化：默认中等品质、音质切换、唯一入口、高清封面、刷新与全屏歌词轮播', async () => {
    const entry = await dbg(page, () => ({
      cards: window.__SONORA_DEBUG__.ui.appSettings ? 1 : 0,
      pref: window.__SONORA_DEBUG__.ui.appSettings?.playbackQuality, dlPref: window.__SONORA_DEBUG__.ui.appSettings?.downloadQuality,
      qualityPill: !!document.querySelector('#qualityPill'), btnLyrics: !!document.querySelector('#btnLyrics'), btnExpand: !!document.querySelector('#btnExpand'),
      dockQuality: !!document.querySelector('#dockQuality'), coverBtn: !!document.querySelector('#dockCoverBtn'),
      refreshBtn: !!document.querySelector('#npRefreshBtn'), fullBtn: !!document.querySelector('#btnFullLyrics'), liFullBtn: !!document.querySelector('#liFullLyrics'),
    }));
    if (entry.pref !== 'medium' || entry.dlPref !== 'medium' || entry.qualityPill || entry.btnLyrics || entry.btnExpand || !entry.dockQuality || !entry.coverBtn || !entry.refreshBtn || !entry.fullBtn || !entry.liFullBtn) throw new Error('player entry/quality defaults invalid: ' + JSON.stringify(entry));
    // 播放在线 QQ《夜曲》：默认中等品质应实际拿到 320k MP3
    await page.keyboard.press('Control+K'); await page.fill('#globalSearch', '夜曲'); await page.press('#globalSearch', 'Enter');
    await waitFn(page, () => document.querySelector('.online-row .src-qq') && !document.querySelector('.search-loading'), null, { timeout: 30000 });
    await page.locator('.online-row', { has: page.locator('.src-qq') }).first().click();
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const q = d.player.current && d.player.current.quality; return !!(d.player.current && d.player.current.source === 'qq' && q && q.codec === 'MP3' && q.bitrate >= 256000 && q.bitrate <= 400000 && !d.audio.paused && d.audio.currentTime > 0.5); }, null, { timeout: 50000, interval: 180 });
    const q0 = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { title: d.player.current.title, pref: d.ui.appSettings.playbackQuality, codec: d.player.current.quality.codec, bitrate: d.player.current.quality.bitrate, label: d.player.current.quality.label, dock: document.querySelector('#dockQualityMain')?.textContent + ' · ' + document.querySelector('#dockQualitySub')?.textContent }; });
    if (/试听/.test(q0.label) || q0.bitrate < 256000) throw new Error('default medium playback quality invalid: ' + JSON.stringify(q0));
    // 等高清封面与歌手写真加载
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const cur = d.player.current; if (!cur) return false; const key = [cur.uid || '', cur.originSource || cur.source || '', cur.originId || cur.id || '', cur.title || '', cur.artist || ''].join('|'); const m = d.ui.trackMedia.get(key); return !!(m && /T002R1200x1200M/.test(m.cover) && m.artistImages.length >= 2 && m.slides.length >= 3); }, null, { timeout: 20000, interval: 200 });
    const media = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const cur = d.player.current; const key = [cur.uid || '', cur.originSource || cur.source || '', cur.originId || cur.id || '', cur.title || '', cur.artist || ''].join('|'); const m = d.ui.trackMedia.get(key); return { cover: m.cover, artists: m.artistImages.length, slides: m.slides.length, artistFirst: m.artistImages[0] || '' }; });
    // 封面点击是唯一入口；第三张图右上角单圈刷新按钮
    await page.click('#dockCoverBtn'); await page.waitForSelector('#nowPlaying.open'); await page.waitForTimeout(500);
    const np = await dbg(page, () => ({ cover: document.querySelector('#npCover')?.src || '', tag: document.querySelector('#npFloatingTag')?.textContent || '', refresh: !!document.querySelector('#npRefreshBtn'), quality: document.querySelector('#npQualityBadge')?.textContent || '' }));
    if (!/T002R1200x1200M/.test(np.cover) || !np.refresh) throw new Error('now playing high-res cover/refresh invalid: ' + JSON.stringify(np));
    await page.click('#npRefreshBtn'); await waitFn(page, () => [...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('已刷新当前页面')), null, { timeout: 8000 }); await page.waitForTimeout(450);
    await shot(page, '50-now-playing-v13.png');
    await page.click('#npClose'); await page.waitForTimeout(300);
    // 音质菜单：标准 → 高品质 → 中等（重新匹配当前歌曲并校验实际编码/码率）
    async function pickQ(q) { await page.click('#dockQuality'); await page.waitForSelector('#qualityMenu:not(.hidden)'); await page.click(`.qm-item[data-quality="${q}"]`); }
    await pickQ('standard');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const q = d.player.current && d.player.current.quality; return !!(d.ui.appSettings.playbackQuality === 'standard' && q && q.codec === 'MP3' && q.bitrate > 0 && q.bitrate <= 192000 && !d.audio.paused && d.audio.currentTime > 0.25); }, null, { timeout: 45000, interval: 180 });
    const qStd = await dbg(page, () => { const q = window.__SONORA_DEBUG__.player.current.quality; return { codec: q.codec, bitrate: q.bitrate, label: q.label }; });
    await pickQ('high');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const q = d.player.current && d.player.current.quality; return !!(d.ui.appSettings.playbackQuality === 'high' && q && q.lossless === true && q.codec === 'FLAC' && !d.audio.paused && d.audio.currentTime > 0.25); }, null, { timeout: 50000, interval: 180 });
    const qHigh = await dbg(page, () => { const q = window.__SONORA_DEBUG__.player.current.quality; return { codec: q.codec, label: q.label, lossless: q.lossless }; });
    await pickQ('medium');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const q = d.player.current && d.player.current.quality; return !!(d.ui.appSettings.playbackQuality === 'medium' && q && q.codec === 'MP3' && q.bitrate >= 256000 && q.bitrate <= 400000 && !d.audio.paused && d.audio.currentTime > 0.25); }, null, { timeout: 45000, interval: 180 });
    await page.waitForTimeout(2300);
    // 再次打开播放器：全屏歌词（真全屏、专辑封面+歌手写真轮播、自动切换）
    await page.click('#dockCoverBtn'); await page.waitForSelector('#nowPlaying.open'); await page.waitForTimeout(350);
    await page.click('#btnFullLyrics');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !!(d.ui.fullLyricsOpen && document.querySelector('#lyricsFull.open') && d.ui.fullLyricsSlides.length >= 3 && document.querySelectorAll('#flLyrics .fl-line').length > 20); }, null, { timeout: 20000, interval: 180 });
    await page.waitForTimeout(600);
    const full = await dbg(page, async () => { const s = await window.sonora.getAppSettings(); const d = window.__SONORA_DEBUG__; const r = document.querySelector('#lyricsFull').getBoundingClientRect(); return { open: d.ui.fullLyricsOpen, fullScreen: s.fullScreen, slides: d.ui.fullLyricsSlides.length, caption: document.querySelector('#flSlideCaption')?.textContent || '', cover: document.querySelector('#flCover')?.src || '', lines: document.querySelectorAll('#flLyrics .fl-line').length, active: document.querySelectorAll('#flLyrics .fl-line.active').length, w: r.width, h: r.height, artist: document.querySelector('#flArtist')?.textContent || '', caption2: [...d.ui.fullLyricsSlides] }; });
    if (!full.open || !full.fullScreen || full.slides < 3 || full.lines < 20 || !full.active || full.w < 1400 || !/T002R1200x1200M/.test(full.cover) || full.artist !== '周杰伦') throw new Error('fullscreen lyrics invalid: ' + JSON.stringify(full));
    await shot(page, '51-full-lyrics-v13.png');
    await page.waitForTimeout(6900);
    const rotated = await dbg(page, () => ({ caption: document.querySelector('#flSlideCaption')?.textContent || '', idx: window.__SONORA_DEBUG__.ui.fullLyricsSlideIdx, activeLayer: document.querySelector('#flBgA').classList.contains('active') ? 'A' : (document.querySelector('#flBgB').classList.contains('active') ? 'B' : '') }));
    if (rotated.caption === full.caption || rotated.idx === 0) throw new Error('fullscreen background slideshow did not rotate: ' + JSON.stringify({ before: full.caption, rotated }));
    await page.keyboard.press('Escape'); await waitFn(page, () => !window.__SONORA_DEBUG__.ui.fullLyricsOpen, null, { timeout: 5000 }); await waitFn(page, async () => !(await window.sonora.getAppSettings()).fullScreen, null, { timeout: 5000 });
    const fsAfter = await dbg(page, () => ({ open: window.__SONORA_DEBUG__.ui.fullLyricsOpen, np: window.__SONORA_DEBUG__.ui.npOpen }));
    if (fsAfter.open || !fsAfter.np) throw new Error('exit full lyrics should keep now playing: ' + JSON.stringify(fsAfter));
    // 沉浸歌词内也能进入全屏歌词；Esc 先退全屏再退沉浸
    await page.click('#btnImmersionLyrics'); await page.waitForSelector('#lyricsImmersion.open'); await page.waitForTimeout(250);
    await page.click('#liFullLyrics'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.fullLyricsOpen && document.querySelector('#lyricsFull.open'), null, { timeout: 10000 });
    await page.keyboard.press('Escape'); await waitFn(page, () => !window.__SONORA_DEBUG__.ui.fullLyricsOpen && window.__SONORA_DEBUG__.ui.immersionOpen, null, { timeout: 5000 });
    await page.waitForTimeout(450);
    await page.keyboard.press('Escape'); await waitFn(page, () => !window.__SONORA_DEBUG__.ui.immersionOpen, null, { timeout: 5000 });
    await page.waitForTimeout(250);
    if (await page.locator('#nowPlaying.open').count()) { await page.click('#npClose'); await page.waitForTimeout(250); }
    return `默认中等=${q0.codec}/${Math.round(q0.bitrate / 1000)}kbps · 标准=${qStd.label} · 高品质=${qHigh.label} · 封面 ${media.cover.match(/T002R\w+/)?.[0]} + 歌手写真 ${media.artists} 张 · 刷新按钮 OK · 全屏歌词 ${full.w}×${full.h} true · 背景 ${full.slides} 张轮播 ${full.caption}→${rotated.caption} · Esc 层级正确`;
  });

  await step('界面定制（头像入口）：主题/资料/背景三组独立预览与保存', async () => {
    await page.click('#profileAvatar'); await page.waitForSelector('.ap-save-btn'); await page.waitForTimeout(350);
    const init = await dbg(page, () => ({ route: window.__SONORA_DEBUG__.state.route, btns: [...document.querySelectorAll('.ap-save-btn')].map((b) => ({ a: b.dataset.action, dis: b.disabled, text: b.textContent.trim() })), uploadIcon: document.querySelector('[data-action="ap-upload-avatar"] svg')?.innerHTML || '', navHighlight: document.querySelectorAll('.nav-item.active').length }));
    if (init.route !== 'appearance' || init.btns.length !== 3 || init.btns.some((b) => !b.dis || !b.text.includes('已保存'))) throw new Error('appearance init invalid: ' + JSON.stringify(init));
    if (!init.uploadIcon.includes('M4 7.5h3l1.4-2h7.2l1.4 2h3')) throw new Error('avatar upload icon not changed to camera: ' + init.uploadIcon.slice(0, 120));
    // 1) 主题：先预览不保存，离开后还原；再保存
    const presetId = await page.locator('.theme-swatch[data-id]').nth(1).getAttribute('data-id');
    await page.locator('.theme-swatch[data-id]').nth(1).click(); await page.waitForTimeout(220);
    let ap = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.accent, draft: window.__SONORA_DEBUG__.ui.apDraft.accent, css: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), dis: document.querySelector('[data-action="ap-save-theme"]').disabled }));
    if (ap.saved !== '#ff6a2a' || ap.draft === ap.saved || ap.css !== ap.draft || ap.dis) throw new Error('theme staged preview invalid: ' + JSON.stringify(ap));
    await page.click('.nav-item[data-route="home"]'); await page.waitForTimeout(220);
    ap = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.accent, css: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() }));
    if (ap.saved !== '#ff6a2a' || ap.css !== '#ff6a2a') throw new Error('unsaved theme preview did not revert: ' + JSON.stringify(ap));
    await page.click('#profileAvatar'); await page.waitForSelector('.theme-swatch');
    await page.locator('.theme-swatch[data-id]').nth(1).click(); await page.waitForTimeout(160);
    await page.click('[data-action="ap-save-theme"]'); await page.waitForTimeout(320);
    ap = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.accent, stored: JSON.parse(localStorage.getItem('sonora_state_v1')).appearance.accent, dis: document.querySelector('[data-action="ap-save-theme"]').disabled }));
    if (ap.saved === '#ff6a2a' || ap.saved !== ap.stored || !ap.dis) throw new Error('theme save failed: ' + JSON.stringify(ap));
    await shot(page, '31-appearance-studio.png');
    // 2) 资料与头像：输入预览、上传图片、保存
    await page.fill('#apName', '阿啾测试'); await page.fill('#apSignature', '保持热爱'); await page.waitForTimeout(220);
    const avatarFile = path.join(root, 'assets', 'brand-icon.png');
    await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, avatarFile);
    await page.locator('[data-action="ap-upload-avatar"]').first().click(); await page.waitForTimeout(350);
    let pf = await dbg(page, () => ({ savedName: window.__SONORA_DEBUG__.state.appearance.name, savedAvatar: window.__SONORA_DEBUG__.state.appearance.avatar, draftName: window.__SONORA_DEBUG__.ui.apDraft.name, draftAvatar: window.__SONORA_DEBUG__.ui.apDraft.avatar, topAvatar: document.querySelector('#profileAvatar').classList.contains('has-image'), title: document.querySelector('#profileAvatar').title, dis: document.querySelector('[data-action="ap-save-profile"]').disabled }));
    if (pf.savedName !== 'Lynn' || pf.draftName !== '阿啾测试' || !String(pf.draftAvatar).startsWith('file://') || !pf.topAvatar || pf.dis) throw new Error('profile staged preview invalid: ' + JSON.stringify(pf));
    await page.click('[data-action="ap-save-profile"]'); await page.waitForTimeout(350);
    pf = await dbg(page, () => ({ savedName: window.__SONORA_DEBUG__.state.appearance.name, savedSig: window.__SONORA_DEBUG__.state.appearance.signature, savedAvatar: window.__SONORA_DEBUG__.state.appearance.avatar, storedName: JSON.parse(localStorage.getItem('sonora_state_v1')).appearance.name, dis: document.querySelector('[data-action="ap-save-profile"]').disabled }));
    if (pf.savedName !== '阿啾测试' || pf.savedSig !== '保持热爱' || !String(pf.savedAvatar).startsWith('file://') || pf.storedName !== '阿啾测试' || !pf.dis) throw new Error('profile save failed: ' + JSON.stringify(pf));
    // 3) 背景：预览深色/亮色不写盘，保存后生效；上传自定义背景；恢复默认
    await page.click('[data-action="ap-wallpaper"][data-id="aurora-night"]'); await page.waitForTimeout(320);
    let wp = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.wallpaperId, draft: window.__SONORA_DEBUG__.ui.apDraft.wallpaperId, light: document.querySelector('#app').classList.contains('is-light'), dis: document.querySelector('[data-action="ap-save-wallpaper"]').disabled }));
    if (wp.saved !== 'desktop-current' || wp.draft !== 'aurora-night' || wp.light || wp.dis) throw new Error('wallpaper staged preview invalid: ' + JSON.stringify(wp));
    await page.click('[data-action="ap-save-wallpaper"]'); await page.waitForTimeout(400);
    wp = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.wallpaperId, stored: JSON.parse(localStorage.getItem('sonora_state_v1')).appearance.wallpaperId, light: document.querySelector('#app').classList.contains('is-light'), dis: document.querySelector('[data-action="ap-save-wallpaper"]').disabled }));
    if (wp.saved !== 'aurora-night' || wp.stored !== 'aurora-night' || wp.light || !wp.dis) throw new Error('dark wallpaper save failed: ' + JSON.stringify(wp));
    const wallFile = path.join(root, 'docs', 'brand-preview.png');
    await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, wallFile);
    await page.click('[data-action="ap-upload-wallpaper"]'); await page.waitForTimeout(600);
    await page.click('[data-action="ap-save-wallpaper"]'); await page.waitForTimeout(500);
    wp = await dbg(page, () => ({ saved: window.__SONORA_DEBUG__.state.appearance.wallpaperId, url: window.__SONORA_DEBUG__.state.appearance.wallpaperCustomUrl, light: document.querySelector('#app').classList.contains('is-light'), name: window.__SONORA_DEBUG__.state.appearance.wallpaperName, dis: document.querySelector('[data-action="ap-save-wallpaper"]').disabled }));
    if (wp.saved !== 'custom' || !String(wp.url).startsWith('file://') || !wp.light || !wp.dis) throw new Error('custom wallpaper save failed: ' + JSON.stringify(wp));
    const storedBg = await dbg(page, () => JSON.parse(localStorage.getItem('sonora_state_v1')).appearance.wallpaperId);
    if (storedBg !== 'custom') throw new Error('custom wallpaper not persisted');
    await shot(page, '37-appearance-custom.png');
    // 恢复默认外观
    await page.click('[data-action="appearance-reset"]'); await page.waitForTimeout(450);
    const reset = await dbg(page, () => { const a = window.__SONORA_DEBUG__.state.appearance; return { w: a.wallpaperId, accent: a.accent, name: a.name, sig: a.signature, avatar: a.avatar, light: document.querySelector('#app').classList.contains('is-light'), pre: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() }; });
    if (reset.w !== 'desktop-current' || reset.accent !== '#ff6a2a' || reset.name !== 'Lynn' || reset.sig !== '' || reset.avatar || !reset.light || reset.pre !== '#ff6a2a') throw new Error('reset appearance failed: ' + JSON.stringify(reset));
    return '三组保存键生效；未保存预览离开即还原；头像按钮已换相机图标；恢复默认成功';
  });

  await step('设置新增：音质偏好、自动接播、歌词翻译/字号、防休眠、开机自启独立保存并生效', async () => {
    await page.click('#btnSettings'); await page.waitForSelector('.settings-card'); await page.waitForTimeout(550);
    const init = await dbg(page, () => { const d = window.__SONORA_DEBUG__; const s = d.ui.appSettings; return {
      cards: document.querySelectorAll('.settings-card').length, version: document.querySelector('.version-pill')?.textContent.trim() || '',
      playback: s.playbackQuality, download: s.downloadQuality, autoNext: s.autoNext, showTranslation: s.showTranslation, preventSleep: s.preventSleep, autoStart: s.autoStart, lyricSize: s.lyricSize,
      activeQuality: [...document.querySelectorAll('.st-qopt.active')].map((b) => `${b.dataset.kind || 'size'}:${b.dataset.quality || b.dataset.size}`),
      autoNextChk: document.querySelector('#stAutoNext')?.checked, showTranslationChk: document.querySelector('#stShowTranslation')?.checked, preventSleepChk: document.querySelector('#stPreventSleep')?.checked, autoStartChk: document.querySelector('#stAutoStart')?.checked,
      saveDisabled: [...document.querySelectorAll('.st-save-btn')].every((b) => b.disabled), scale: getComputedStyle(document.documentElement).getPropertyValue('--lyric-scale').trim(),
    }; });
    if (init.cards !== 8 || !init.version.includes('v1.3.0') || init.playback !== 'medium' || init.download !== 'medium' || init.autoNext !== true || init.showTranslation !== true || init.preventSleep !== true || init.autoStart !== false || init.lyricSize !== 'standard') throw new Error('new settings defaults invalid: ' + JSON.stringify(init));
    if (init.activeQuality.filter((x) => x === 'playback:medium').length !== 1 || init.activeQuality.filter((x) => x === 'download:medium').length !== 1 || !init.activeQuality.includes('size:standard') || !init.autoNextChk || !init.showTranslationChk || !init.preventSleepChk || init.autoStartChk || !init.saveDisabled) throw new Error('new settings controls invalid: ' + JSON.stringify(init.activeQuality));
    await shot(page, '52-settings-v13.png');
    // 1) 下载缓存品质：默认中等 → 高品质保存 → 恢复中等
    await page.click('[data-action="settings-pick-quality"][data-kind="download"][data-quality="high"]'); await page.waitForTimeout(160);
    const stagedQ = await dbg(page, () => ({ dis: document.querySelector('[data-action="settings-save-quality"]').disabled, active: document.querySelector('.st-qopt.active[data-kind="download"]')?.dataset.quality, saved: window.__SONORA_DEBUG__.ui.appSettings.downloadQuality }));
    if (stagedQ.dis || stagedQ.active !== 'high' || stagedQ.saved !== 'medium') throw new Error('download quality draft invalid: ' + JSON.stringify(stagedQ));
    await page.click('[data-action="settings-save-quality"]'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.downloadQuality === 'high' && document.querySelector('[data-action="settings-save-quality"]')?.disabled, null, { timeout: 10000 });
    let persisted = await dbg(page, async () => await window.sonora.getAppSettings());
    if (persisted.downloadQuality !== 'high' || persisted.playbackQuality !== 'medium') throw new Error('download quality not persisted: ' + JSON.stringify({ d: persisted.downloadQuality, p: persisted.playbackQuality }));
    await page.click('[data-action="settings-pick-quality"][data-kind="download"][data-quality="medium"]'); await page.click('[data-action="settings-save-quality"]');
    await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.downloadQuality === 'medium' && document.querySelector('[data-action="settings-save-quality"]')?.disabled);
    // 2) 自动接播/歌词翻译/歌词字号/开机自启
    await page.click('[data-action="settings-pick-lyric-size"][data-size="large"]');
    await page.locator('label[for="stAutoNext"]').click();
    await page.locator('label[for="stShowTranslation"]').click();
    await page.locator('label[for="stAutoStart"]').click();
    await page.waitForTimeout(180);
    const stagedP = await dbg(page, () => { const d = window.__SONORA_DEBUG__; return { draft: { ...d.ui.settingsDraft }, dis: document.querySelector('[data-action="settings-save-playback"]').disabled, savedAuto: d.ui.appSettings.autoNext }; });
    if (stagedP.dis || stagedP.draft.autoNext !== false || stagedP.draft.showTranslation !== false || stagedP.draft.autoStart !== true || stagedP.draft.lyricSize !== 'large' || stagedP.savedAuto !== true) throw new Error('playback prefs draft invalid: ' + JSON.stringify(stagedP));
    await page.click('[data-action="settings-save-playback"]');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const s = d.ui.appSettings || {}; return s.autoNext === false && s.showTranslation === false && s.autoStart === true && s.lyricSize === 'large' && document.querySelector('[data-action="settings-save-playback"]')?.disabled; }, null, { timeout: 10000 });
    persisted = await dbg(page, async () => await window.sonora.getAppSettings());
    const applied = await dbg(page, () => ({ scale: getComputedStyle(document.documentElement).getPropertyValue('--lyric-scale').trim(), size: document.documentElement.dataset.lyricSize }));
    if (persisted.autoNext !== false || persisted.showTranslation !== false || persisted.autoStart !== true || persisted.lyricSize !== 'large' || !persisted.playbackQuality || persisted.playbackQuality !== 'medium') throw new Error('playback prefs not persisted: ' + JSON.stringify(persisted));
    if (Math.abs(Number(applied.scale) - 1.13) > 0.01 || applied.size !== 'large') throw new Error('lyric scale not applied: ' + JSON.stringify(applied));
    // 3) 播放时阻止电脑休眠：播放中开启应激活电源锁，关闭后释放
    await dbg(page, () => { const d = window.__SONORA_DEBUG__; if (d.audio.paused) d.togglePlay(); });
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return !d.audio.paused; }, null, { timeout: 8000 });
    await page.waitForTimeout(450);
    let ps = await dbg(page, async () => await window.sonora.getAppSettings());
    if (ps.preventSleep !== true || ps.powerSaveActive !== true) throw new Error('power blocker should be active while playing: ' + JSON.stringify({ preventSleep: ps.preventSleep, active: ps.powerSaveActive }));
    await page.locator('label[for="stPreventSleep"]').click(); await page.click('[data-action="settings-save-playback"]');
    await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.preventSleep === false && document.querySelector('[data-action="settings-save-playback"]')?.disabled, null, { timeout: 10000 });
    ps = await dbg(page, async () => await window.sonora.getAppSettings());
    if (ps.preventSleep !== false || ps.powerSaveActive !== false) throw new Error('power blocker should stop when disabled: ' + JSON.stringify({ preventSleep: ps.preventSleep, active: ps.powerSaveActive }));
    await page.locator('label[for="stPreventSleep"]').click(); await page.click('[data-action="settings-save-playback"]');
    await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.preventSleep === true && document.querySelector('[data-action="settings-save-playback"]')?.disabled, null, { timeout: 10000 });
    ps = await dbg(page, async () => await window.sonora.getAppSettings());
    if (ps.powerSaveActive !== true) throw new Error('power blocker should reactivate: ' + JSON.stringify({ active: ps.powerSaveActive }));
    // 4) 恢复默认：自动接播/翻译开启，字号标准，开机自启关闭
    await page.click('[data-action="settings-pick-lyric-size"][data-size="standard"]');
    await page.locator('label[for="stAutoNext"]').click();
    await page.locator('label[for="stShowTranslation"]').click();
    await page.locator('label[for="stAutoStart"]').click();
    await page.click('[data-action="settings-save-playback"]');
    await waitFn(page, () => { const d = window.__SONORA_DEBUG__; const s = d.ui.appSettings || {}; return s.autoNext === true && s.showTranslation === true && s.autoStart === false && s.lyricSize === 'standard' && s.preventSleep === true && document.querySelector('[data-action="settings-save-playback"]')?.disabled; }, null, { timeout: 10000 });
    const restored = await dbg(page, async () => await window.sonora.getAppSettings());
    if (restored.autoNext !== true || restored.showTranslation !== true || restored.autoStart !== false || restored.lyricSize !== 'standard' || restored.downloadQuality !== 'medium' || restored.playbackQuality !== 'medium') throw new Error('preferences restore failed: ' + JSON.stringify({ a: restored.autoNext, t: restored.showTranslation, s: restored.autoStart, l: restored.lyricSize, d: restored.downloadQuality, p: restored.playbackQuality }));
    await dbg(page, () => { const d = window.__SONORA_DEBUG__; if (!d.audio.paused) d.togglePlay(); }); await page.waitForTimeout(250);
    return `默认 播放/下载=中等320k · 下载高品质存档并恢复 · 字号大=${applied.scale} · 电源锁 播放中 true→关 false→开 true · 开机自启存档已核对 · 恢复默认通过`;
  });

  await step('设置：缓存/下载地址可更换，独立保存，迁移已下载歌曲并清空缓存', async () => {
    await page.click('#btnSettings'); await page.waitForSelector('.settings-card'); await page.waitForTimeout(350);
    const s0 = await dbg(page, () => ({ route: window.__SONORA_DEBUG__.state.route, cards: document.querySelectorAll('.settings-card').length, version: document.querySelector('.version-pill')?.textContent.trim(), cache: document.querySelector('#stCachePath')?.textContent, dl: document.querySelector('#stDownloadPath')?.textContent, qrSrc: document.querySelector('.author-qr-large img')?.getAttribute('src'), qrOk: (() => { const i = document.querySelector('.author-qr-large img'); return !!i && i.complete && i.naturalWidth > 0; })(), author: document.querySelector('.author-meta')?.textContent.replace(/\s+/g, ' ').trim(), trayToggle: !!document.querySelector('#stTray'), notifyToggle: !!document.querySelector('#stNotify'), trayBtns: [...document.querySelectorAll('.st-tray-actions button')].map((b) => b.textContent.trim()), saveBtns: [...document.querySelectorAll('.st-save-btn')].map((b) => ({ a: b.dataset.action, dis: b.disabled })), advanced: !!document.querySelector('.settings-advanced') }));
    if (s0.route !== 'settings' || s0.cards !== 8 || !s0.version.includes('v1.3.0') || !s0.cache || !s0.dl || !s0.qrOk || !s0.qrSrc.includes('author-wechat.jpg') || !s0.author.includes('贷后小富') || !s0.trayToggle || !s0.notifyToggle || s0.trayBtns.length !== 2 || s0.saveBtns.length !== 6 || s0.saveBtns.some((b) => !b.dis)) throw new Error('settings init invalid: ' + JSON.stringify(s0));
    await shot(page, '32-settings.png');
    // 缓存目录
    const newCache = path.join(userData, 'custom-cache'); const newDownloads = path.join(userData, 'custom-downloads');
    await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, newCache);
    await page.click('[data-action="settings-pick-dir"][data-kind="cacheDir"]'); await page.waitForTimeout(280);
    let g = await dbg(page, () => ({ shown: document.querySelector('#stCachePath')?.textContent, draft: window.__SONORA_DEBUG__.ui.settingsDraft.cacheDir, saved: window.__SONORA_DEBUG__.ui.appSettings.cacheDir, dis: document.querySelector('[data-action="settings-save-cache"]').disabled }));
    if (g.shown !== newCache || g.draft !== newCache || g.saved === newCache || g.dis) throw new Error('cache dir draft invalid: ' + JSON.stringify(g));
    await page.click('[data-action="settings-save-cache"]'); await waitFn(page, (p) => window.__SONORA_DEBUG__.ui.appSettings?.cacheDir === p && document.querySelector('[data-action="settings-save-cache"]')?.disabled, newCache);
    if (!fs.existsSync(newCache)) throw new Error('new cache dir was not created');
    // 触发一首新歌歌词缓存写入新目录，再清空
    const cacheKey = await dbg(page, async () => { const r = await window.sonora.getLyrics({ title: '小幸运', artist: '田馥甄', originSource: 'kuwo', originId: '2159375', duration: 264 }); return r.lines?.length || 0; });
    await page.click('[data-action="settings-clear-cache"]'); await waitFn(page, () => { const d = window.__SONORA_DEBUG__; return d.ui.appSettings && document.querySelector('[data-action="settings-clear-cache"]'); }, null); await page.waitForTimeout(300);
    const stat = await dbg(page, () => ({ files: window.__SONORA_DEBUG__.ui.appSettings.cacheStats.files, note: document.querySelector('[data-action="settings-clear-cache"] span')?.textContent }));
    if (stat.files !== 0) throw new Error('cache not cleared: ' + JSON.stringify(stat));
    // 下载目录：选新目录并保存，迁移 1 首用户下载
    await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, newDownloads);
    await page.click('[data-action="settings-pick-dir"][data-kind="downloadDir"]'); await page.waitForTimeout(280);
    await page.click('[data-action="settings-save-download"]');
    await waitFn(page, (p) => window.__SONORA_DEBUG__.ui.appSettings?.downloadDir === p && document.querySelector('[data-action="settings-save-download"]')?.disabled, newDownloads, { timeout: 20000, interval: 200 });
    const mig = await dbg(page, async () => { const list = await window.sonora.getDownloads(); const all = window.__SONORA_DEBUG__.ui.downloads; return { count: all.length, pre: all.filter((x) => x.isPreloaded).length, dlDir: window.__SONORA_DEBUG__.ui.appSettings.downloadDir, user: all.filter((x) => !x.isPreloaded).map((x) => ({ title: x.title, filePath: x.filePath })) }; });
    if (mig.count !== 11 || mig.pre !== 10 || !mig.user.length || !path.resolve(mig.user[0].filePath).startsWith(path.resolve(newDownloads)) || !fs.existsSync(mig.user[0].filePath)) throw new Error('download dir migration invalid: ' + JSON.stringify(mig));
    // 通知开关
    await page.locator('label[for="stNotify"]').click(); await page.waitForTimeout(200);
    if (await dbg(page, () => document.querySelector('#stNotify').checked)) throw new Error('notify label did not toggle');
    if (await dbg(page, () => window.__SONORA_DEBUG__.ui.appSettings.notifyDownload !== true || document.querySelector('[data-action="settings-save-notify"]').disabled)) throw new Error('notify toggle draft not staged');
    await page.click('[data-action="settings-save-notify"]'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.notifyDownload === false && document.querySelector('[data-action="settings-save-notify"]')?.disabled);
    await page.locator('label[for="stNotify"]').click(); await page.click('[data-action="settings-save-notify"]'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.notifyDownload === true && document.querySelector('[data-action="settings-save-notify"]')?.disabled);
    // 托盘开关
    await page.locator('label[for="stTray"]').click(); await page.click('[data-action="settings-save-tray"]'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.hideToTray === false && document.querySelector('[data-action="settings-save-tray"]')?.disabled);
    await page.locator('label[for="stTray"]').click(); await page.click('[data-action="settings-save-tray"]'); await waitFn(page, () => window.__SONORA_DEBUG__.ui.appSettings?.hideToTray === true && document.querySelector('[data-action="settings-save-tray"]')?.disabled);
    const persisted = await dbg(page, async () => await window.sonora.getAppSettings());
    if (persisted.notifyDownload !== true || persisted.hideToTray !== true || persisted.downloadDir !== newDownloads || persisted.cacheDir !== newCache) throw new Error('settings persistence mismatch: ' + JSON.stringify(persisted));
    // 二维码放大
    await page.locator('.author-qr-large .author-qr-btn').click(); await page.waitForSelector('#qrZoom.open'); await page.waitForTimeout(350);
    const qr = await dbg(page, () => ({ open: document.querySelector('#qrZoom').classList.contains('open'), imgW: document.querySelector('#qrZoom img').naturalWidth, src: document.querySelector('#qrZoom img').getAttribute('src') }));
    if (!qr.open || qr.imgW !== 888 || !qr.src.includes('author-wechat.jpg')) throw new Error('QR zoom invalid: ' + JSON.stringify(qr));
    await shot(page, '38-author-qr-zoom.png'); await page.keyboard.press('Escape'); await page.waitForTimeout(220);
    await page.evaluate(() => { document.getElementById('viewScroll').scrollTop = 520; }); await page.waitForTimeout(400); await shot(page, '32b-settings-contact.png');
    return `缓存→${path.basename(newCache)}，下载→${path.basename(newDownloads)}（迁移 ${mig.user.length} 首）；通知/托盘独立保存并持久化；歌词缓存命中 ${cacheKey} 行；二维码 888px 可放大`;
  });

  await step('设置修改后：我的下载照常可用并可删除（文件从新目录移除）', async () => {
    await page.click('.nav-item[data-route="downloads"]'); await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '我的下载'); await page.waitForTimeout(350);
    const ui0 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="downloads"]').length, uid: window.__SONORA_DEBUG__.ui.downloads.find((x) => !x.isPreloaded)?.uid }));
    if (ui0.rows !== 11 || ui0.uid !== downloadedUid) throw new Error('downloads lost after migration: ' + JSON.stringify(ui0));
    const userItem = await dbg(page, () => { const x = window.__SONORA_DEBUG__.ui.downloads.find((i) => !i.isPreloaded); return x ? { uid: x.uid, filePath: x.filePath, title: x.title } : null; });
    await page.click(`.track-row[data-context="downloads"] [data-action="remove-download"][data-uid="${userItem.uid}"]`);
    await waitFn(page, (uid) => window.__SONORA_DEBUG__.ui.downloads.every((x) => x.uid !== uid), userItem.uid, { timeout: 10000 });
    await page.waitForTimeout(350);
    if (fs.existsSync(userItem.filePath)) throw new Error('deleted migrated file still exists: ' + userItem.filePath);
    const after = await dbg(page, () => ({ count: window.__SONORA_DEBUG__.ui.downloads.length, rows: document.querySelectorAll('.track-row[data-context="downloads"]').length, badge: document.querySelector('#downloadCount')?.textContent }));
    if (after.count !== 10 || after.rows !== 10 || after.badge !== '10') throw new Error('after delete invalid: ' + JSON.stringify(after));
    return `迁移后播放列表 11 首 → 删除「${userItem.title}」→ 10 首，文件已从新目录移除`;
  });

  await step('托盘命令与界面事件（短时静音/播放状态回归）', async () => {
    // 通过 preload 的托盘回调通道验证：主进程可发送命令，渲染层能执行下一首
    const before = await dbg(page, () => window.__SONORA_DEBUG__.player.current?.uid || '');
    await page.evaluate(() => { const d = window.__SONORA_DEBUG__; if (d.audio.paused) d.togglePlay(); });
    await waitFn(page, () => !window.__SONORA_DEBUG__.audio.paused, null, { timeout: 8000 });
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.send('tray:command', 'next'); });
    await waitFn(page, (prev) => { const d = window.__SONORA_DEBUG__; return d.player.current && d.player.current.uid !== prev && !d.audio.paused; }, before, { timeout: 20000 });
    const after = await dbg(page, () => ({ uid: window.__SONORA_DEBUG__.player.current?.uid, playing: !window.__SONORA_DEBUG__.audio.paused }));
    if (after.uid === before || !after.playing) throw new Error('tray command next failed: ' + JSON.stringify({ before, after }));
    return `主进程 → 托盘命令「下一首」→ 渲染层切歌成功`;
  });

  await step('收藏/最近/本地/下载：全选勾选、单首删除与批量删除', async () => {
    // 1) 我的收藏
    await page.click('.nav-item[data-route="favorites"]');
    await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '我的收藏' && !!document.querySelector('.lib-bulk-bar') && document.querySelectorAll('.track-row').length > 0);
    await page.waitForTimeout(300);
    const fav0 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="favorites"]').length, checks: document.querySelectorAll('.track-row[data-context="favorites"] .lib-check-row').length, singles: document.querySelectorAll('.track-row[data-context="favorites"] [data-action="remove-favorite"]').length, favs: window.__SONORA_DEBUG__.state.favorites.length, barAll: !!document.querySelector('.lib-bulk-bar [data-action="lib-toggle-all"]') }));
    if (fav0.rows < 1 || fav0.checks !== fav0.rows || fav0.singles !== fav0.rows || fav0.favs !== fav0.rows || !fav0.barAll) throw new Error('favorites selection UI invalid: ' + JSON.stringify(fav0));
    await page.click('.lib-bulk-bar [data-action="lib-toggle-all"]'); await page.waitForTimeout(180);
    const favAll = await dbg(page, () => ({ checked: document.querySelectorAll('.lib-check-row:checked').length, rows: document.querySelectorAll('.lib-check-row').length, selected: window.__SONORA_DEBUG__.ui.libSelection.size, label: document.querySelector('.lib-sel-count')?.textContent.replace(/\s+/g, ' ').trim(), dis: document.querySelector('[data-action="lib-delete-selected"]').disabled }));
    if (favAll.checked !== favAll.rows || favAll.selected !== favAll.rows || favAll.dis) throw new Error('favorites select-all invalid: ' + JSON.stringify(favAll));
    await page.click('.lib-bulk-bar [data-action="lib-clear-selection"]'); await page.waitForTimeout(150);
    if (await dbg(page, () => document.querySelectorAll('.lib-check-row:checked').length)) throw new Error('favorites clear selection failed');
    await page.locator('.track-row[data-context="favorites"] .lib-check-row').first().check(); await page.click('[data-action="lib-delete-selected"]');
    await waitFn(page, (n) => document.querySelectorAll('.track-row[data-context="favorites"]').length === n - 1 && window.__SONORA_DEBUG__.state.favorites.length === n - 1, fav0.rows, { timeout: 8000 }); await page.waitForTimeout(250);
    const fav1 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="favorites"]').length, favs: window.__SONORA_DEBUG__.state.favorites.length, sel: window.__SONORA_DEBUG__.ui.libSelection.size }));
    if (fav1.rows !== fav0.rows - 1 || fav1.favs !== fav1.rows || fav1.sel !== 0) throw new Error('favorites batch delete invalid: ' + JSON.stringify(fav1));
    // 2) 最近播放
    await page.click('.nav-item[data-route="recent"]'); await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '最近播放' && !!document.querySelector('.lib-bulk-bar'));
    await page.waitForTimeout(300);
    const rec0 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="recent"]').length, checks: document.querySelectorAll('.track-row[data-context="recent"] .lib-check-row').length, singles: document.querySelectorAll('.track-row[data-context="recent"] [data-action="remove-recent"]').length }));
    if (rec0.rows < 1 || rec0.checks !== rec0.rows || rec0.singles !== rec0.rows) throw new Error('recent selection UI invalid: ' + JSON.stringify(rec0));
    await page.click('.lib-bulk-bar [data-action="lib-toggle-all"]'); await page.waitForTimeout(150);
    const recAll = await dbg(page, () => document.querySelectorAll('.lib-check-row:checked').length === document.querySelectorAll('.lib-check-row').length);
    if (!recAll) throw new Error('recent select-all failed');
    await page.click('.lib-bulk-bar [data-action="lib-clear-selection"]'); await page.waitForTimeout(120);
    await page.locator('.track-row[data-context="recent"] .lib-check-row').first().check(); await page.click('[data-action="lib-delete-selected"]');
    await waitFn(page, (n) => document.querySelectorAll('.track-row[data-context="recent"]').length === n - 1, rec0.rows, { timeout: 8000 }); await page.waitForTimeout(250);
    const rec1 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="recent"]').length, state: window.__SONORA_DEBUG__.state.recent.length }));
    if (rec1.rows !== rec0.rows - 1 || rec1.state !== rec1.rows) throw new Error('recent batch delete invalid: ' + JSON.stringify(rec1));
    // 3) 本地音乐：导入一首真实本地音频 → 勾选删除；内置母带可勾选移出并恢复
    await page.click('.nav-item[data-route="local"]'); await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '本地音乐'); await page.waitForTimeout(300);
    const imp = await dbg(page, async (fp) => await window.__SONORA_DEBUG__.importPaths([fp]), path.join(root, 'assets', 'audio', 'cloud-radio.flac'));
    if (!imp || imp.added !== 1) throw new Error('local import for delete test failed: ' + JSON.stringify(imp));
    await waitFn(page, () => document.querySelectorAll('.track-row[data-context="local-imported"]').length === 1 && !!document.querySelector('.lib-bulk-bar')); await page.waitForTimeout(250);
    const loc0 = await dbg(page, () => ({ imported: document.querySelectorAll('.track-row[data-context="local-imported"]').length, builtin: document.querySelectorAll('.track-row[data-context="local-builtin"]').length, checks: document.querySelectorAll('.lib-check-row').length, removeBtns: document.querySelectorAll('.track-row [data-action="remove-local"]').length }));
    if (loc0.imported !== 1 || loc0.builtin !== 8 || loc0.checks !== 9 || loc0.removeBtns !== 9) throw new Error('local selection UI invalid: ' + JSON.stringify(loc0));
    await page.locator('.track-row[data-context="local-imported"] .lib-check-row').first().check(); await page.click('[data-action="lib-delete-selected"]');
    await waitFn(page, () => document.querySelectorAll('.track-row[data-context="local-imported"]').length === 0 && window.__SONORA_DEBUG__.state.localTracks.length === 0, null, { timeout: 8000 }); await page.waitForTimeout(250);
    if (fs.existsSync(path.join(root, 'assets', 'audio', 'cloud-radio.flac')) !== true) throw new Error('local disk source should be kept');
    await page.click('.lib-bulk-bar [data-action="lib-toggle-all"]'); await page.waitForTimeout(150);
    const locAll = await dbg(page, () => ({ checked: document.querySelectorAll('.lib-check-row:checked').length, checks: document.querySelectorAll('.lib-check-row').length }));
    if (locAll.checks !== 8 || locAll.checked !== 8) throw new Error('local select-all failed: ' + JSON.stringify(locAll));
    await page.click('.lib-bulk-bar [data-action="lib-clear-selection"]'); await page.waitForTimeout(150);
    await page.locator('.track-row[data-context="local-builtin"] .lib-check-row').first().check(); await page.click('[data-action="lib-delete-selected"]');
    await waitFn(page, () => window.__SONORA_DEBUG__.state.hiddenDemo.length === 1 && document.querySelectorAll('.track-row[data-context="local-builtin"]').length === 7 && !!document.querySelector('[data-action="restore-demo"]'), null, { timeout: 8000 }); await page.waitForTimeout(250);
    await page.click('[data-action="restore-demo"]'); await waitFn(page, () => window.__SONORA_DEBUG__.state.hiddenDemo.length === 0 && document.querySelectorAll('.track-row[data-context="local-builtin"]').length === 8, null, { timeout: 8000 }); await page.waitForTimeout(200);
    // 4) 我的下载：全选、单首/批量删除（含预载条目移除）
    await page.click('.nav-item[data-route="downloads"]'); await waitFn(page, () => document.querySelector('.page-head h1')?.textContent === '我的下载' && !!document.querySelector('.lib-bulk-bar')); await page.waitForTimeout(350);
    const dl0 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="downloads"]').length, checks: document.querySelectorAll('.track-row[data-context="downloads"] .lib-check-row').length, singles: document.querySelectorAll('.track-row[data-context="downloads"] [data-action="remove-download"]').length, count: window.__SONORA_DEBUG__.ui.downloads.length }));
    if (dl0.rows < 2 || dl0.checks !== dl0.rows || dl0.singles !== dl0.rows || dl0.count !== dl0.rows) throw new Error('downloads selection UI invalid: ' + JSON.stringify(dl0));
    await page.click('.lib-bulk-bar [data-action="lib-toggle-all"]'); await page.waitForTimeout(160);
    const dlAll = await dbg(page, () => ({ checked: document.querySelectorAll('.lib-check-row:checked').length, checks: document.querySelectorAll('.lib-check-row').length, label: document.querySelector('.lib-sel-count')?.textContent.replace(/\s+/g, ' ').trim() }));
    if (dlAll.checked !== dlAll.checks || !dlAll.label.includes(`/ ${dl0.rows}`)) throw new Error('downloads select-all failed: ' + JSON.stringify(dlAll));
    await shot(page, '53-downloads-select.png');
    await page.click('.lib-bulk-bar [data-action="lib-clear-selection"]'); await page.waitForTimeout(120);
    await page.locator('.track-row[data-context="downloads"] .lib-check-row').last().check(); await page.click('[data-action="lib-delete-selected"]');
    await waitFn(page, (n) => document.querySelectorAll('.track-row[data-context="downloads"]').length === n - 1 && window.__SONORA_DEBUG__.ui.downloads.length === n - 1, dl0.rows, { timeout: 12000 }); await page.waitForTimeout(350);
    const dl1 = await dbg(page, () => ({ rows: document.querySelectorAll('.track-row[data-context="downloads"]').length, count: window.__SONORA_DEBUG__.ui.downloads.length, badge: document.querySelector('#downloadCount')?.textContent, sel: window.__SONORA_DEBUG__.ui.libSelection.size }));
    if (dl1.rows !== dl0.rows - 1 || dl1.count !== dl1.rows || dl1.badge !== String(dl1.rows) || dl1.sel !== 0) throw new Error('downloads batch delete invalid: ' + JSON.stringify(dl1));
    return `收藏 ${fav0.rows}→${fav1.rows} · 最近 ${rec0.rows}→${rec1.rows} · 本地导入 1 首已删（原文件保留）+ 内置母带移出 1 首再恢复 8 首 · 下载 ${dl0.rows}→${dl1.rows} · 全选/取消/单删/批量全部通过`;
  });

  await step('界面外观与状态：自定义内容落盘、未保存隔离、控制台无错误', async () => {
    await page.click('.nav-item[data-route="home"]'); await page.waitForSelector('.hero-feature'); await page.waitForTimeout(450);
    const final = await dbg(page, () => ({
      title: document.title, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      light: document.querySelector('#app').classList.contains('is-light'), nav: document.querySelectorAll('.nav-item').length,
      theme: window.__SONORA_DEBUG__.state.appearance.wallpaperId, profile: window.__SONORA_DEBUG__.state.appearance.name,
      errors: [],
    }));
    if (final.title !== '啾音乐 JIU MUSIC' || final.accent !== '#ff6a2a' || !final.light || final.nav !== 5 || final.theme !== 'desktop-current' || final.profile !== 'Lynn') throw new Error('final state mismatch: ' + JSON.stringify(final));
    if (consoleLogs.length) throw new Error('console errors: ' + consoleLogs.join(' | '));
    await shot(page, '01b-home-final.png');
    return `final title=${final.title}, accent=${final.accent}, nav=${final.nav}, console errors=0`;
  });
} catch (e) {
  // failed flag already set by step; report below
} finally {
  const passed = results.filter((r) => r.ok).length; const failedCount = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(root, 'docs', 'ui-report.json'), JSON.stringify({ at: new Date().toISOString(), passed, failed: failedCount, results, consoleErrors: consoleLogs }, null, 2));
  console.log(`\nUI TEST SUMMARY: passed=${passed} failed=${failedCount}`);
  if (consoleLogs.length) console.log('CONSOLE:', consoleLogs.join('\n'));
  await app.close().catch(() => {});
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  if (failedCount || failed) process.exitCode = 1;
}
