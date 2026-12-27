import { _electron as electron } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const exe = path.join(root, 'release', 'win-unpacked', '啾音乐.exe');
if (!fs.existsSync(exe)) { console.error('missing packaged exe:', exe); process.exit(2); }
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sonora-packaged-'));
const env = { ...process.env, SONORA_USER_DATA: userData, SONORA_E2E: '1', SONORA_E2E_OFFSCREEN: '1' };
delete env.ELECTRON_RUN_AS_NODE;
let app;
try {
  app = await electron.launch({ executablePath: exe, args: [], env, cwd: path.dirname(exe), timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('.hero-feature', { timeout: 15000 });
  await page.waitForTimeout(700);
  const pathInfo = await app.evaluate(({ app: a }) => ({ appPath: a.getAppPath(), resourcesPath: process.resourcesPath, isPackaged: a.isPackaged, version: a.getVersion() }));
  await page.click('.hero-feature [data-action="play-playlist"]');
  const start = Date.now();
  let playing = false;
  while (Date.now() - start < 20000) {
    playing = await page.evaluate(() => { const d = window.__SONORA_DEBUG__; return !!d && !d.audio.paused && d.audio.currentTime > 1.0; });
    if (playing) break;
    await page.waitForTimeout(150);
  }
  const state = await page.evaluate(() => { const d = window.__SONORA_DEBUG__; return { title: d.player.current?.title, src: d.player.current?.src, paused: d.audio.paused, t: d.audio.currentTime, duration: d.audio.duration, quality: d.player.current?.quality?.label, hero: document.querySelector('.hero-title')?.textContent }; });
  const branding = await page.evaluate(() => { const d = window.__SONORA_DEBUG__; return { docTitle: document.title, brand: document.querySelector('.brand-name')?.textContent, brandLogoLoaded: document.querySelector('.brand-logo')?.naturalWidth, logoAlt: document.querySelector('.brand-logo')?.getAttribute('alt'), accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), preloaded: d.ui.downloads.filter((x) => x.isPreloaded).length, downloadRowsTotal: d.ui.downloads.length, allPreloadedLossless: d.ui.downloads.filter((x) => x.isPreloaded).every((x) => x.quality?.lossless), navRoutes: [...document.querySelectorAll('.nav-item')].map((e) => e.dataset.route), hasProfileAvatar: !!document.querySelector('#profileAvatar'), hasSettingsBtn: !!document.querySelector('#btnSettings'), hasImmersion: !!document.querySelector('#lyricsImmersion'), quickPlaylistButtons: document.querySelectorAll('#sidebarPlaylists .side-pl-del').length }; });
  await page.screenshot({ path: path.join(root, 'docs', 'shots', '22-packaged-home.png') });
  console.log(JSON.stringify({ pathInfo, playing, state, branding, errors }, null, 2));
  if (!pathInfo.isPackaged) throw new Error('app is not packaged');
  if (!playing) throw new Error('packaged app audio did not start');
  if (state.title !== '霓虹雨季') throw new Error('unexpected packaged track');
  if (branding.docTitle !== '啾音乐 JIU MUSIC' || branding.brand !== '啾音乐' || branding.logoAlt !== '啾音乐' || !(branding.brandLogoLoaded > 0)) throw new Error('packaged branding mismatch: ' + JSON.stringify(branding));
  if (branding.preloaded !== 10 || !branding.allPreloadedLossless || !branding.hasProfileAvatar || !branding.hasSettingsBtn || !branding.hasImmersion || branding.quickPlaylistButtons !== 3 || JSON.stringify(branding.navRoutes) !== JSON.stringify(['home', 'favorites', 'recent', 'local', 'downloads'])) throw new Error('packaged UI incomplete: ' + JSON.stringify(branding));
  if (errors.length) throw new Error('console/page errors: ' + errors.join('\n'));
  console.log('PACKAGED SMOKE TEST: PASS');
} catch (e) {
  console.error('PACKAGED SMOKE TEST: FAIL —', e && e.stack ? e.stack : e);
  process.exitCode = 1;
} finally {
  if (app) await app.close().catch(() => {});
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_) {}
}
