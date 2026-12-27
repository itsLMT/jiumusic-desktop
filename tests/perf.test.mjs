/**
 * 流畅度回归：快速取链、本地切歌、在线预取切歌、播放器浮层开合、GPU 状态。
 * 运行：node tests/perf.test.mjs   报告写入 docs/perf-report.json
 */
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const electronPath = require('electron');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-perf-'));
const env = { ...process.env, SONORA_USER_DATA: userData, SONORA_E2E: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ executablePath: electronPath, args: [root], cwd: root, env, timeout: 30000 });
const page = await app.firstWindow({ timeout: 30000 });
const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); }); page.on('pageerror', (e) => logs.push(String(e.stack || e.message)));
const report = { at: new Date().toISOString(), checks: {}, errors: logs };
const round = (n) => Math.round(n * 10) / 10;
async function waitEval(fn, timeout = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await page.evaluate(fn)) return true; } catch (_) {}
    await page.waitForTimeout(120);
  }
  throw new Error('waitEval timeout');
}
try {
  await page.waitForSelector('.hero-feature', { timeout: 20000 }); await page.waitForTimeout(700);
  report.gpu = await app.evaluate(({ app: a }) => a.getGPUFeatureStatus());
  // 1) 快取链：QQ《夜曲》完整流，首次与命中缓存
  const fastResolve = await page.evaluate(async () => {
    const track = { source: 'qq', id: '001zMQr71F1Qo8', title: '夜曲', artist: '周杰伦', duration: 226 };
    const t0 = performance.now(); const r1 = await window.sonora.resolveStream({ ...track, fast: true }); const first = performance.now() - t0;
    const t1 = performance.now(); const r2 = await window.sonora.resolveStream({ ...track, fast: true }); const second = performance.now() - t1;
    return { firstMs: first, secondMs: second, ok: r1.ok, cachedOk: r2.ok, same: r1.url === r2.url, quality: r1.quality?.label, duration: r1.estDuration, error: r1.reason || '' };
  });
  report.checks.fastResolve = fastResolve;
  // 2) 本地母带连续切歌（下一首 × 4）
  await page.evaluate(async () => { const d = window.__SONORA_DEBUG__; await d.playCollection(['demo:neon-rain', 'demo:midnight-drive', 'demo:tidal-letters', 'demo:cloud-radio'], 0, {}); });
  await page.waitForTimeout(500);
  report.checks.localSwitchMs = [];
  for (let i = 1; i <= 4; i++) {
    const ms = await page.evaluate(async (idx) => { const d = window.__SONORA_DEBUG__; const t = performance.now(); const ok = await d.playIndex(idx); return { ms: performance.now() - t, ok, title: d.player.current?.title }; }, i);
    report.checks.localSwitchMs.push({ title: ms.title, ok: ms.ok, ms: round(ms.ms) });
    await page.waitForTimeout(120);
  }
  // 3) 播放器打开 / 关闭：调用耗时 + 过渡配置 + 隐藏时动画状态
  const overlay = await page.evaluate(async () => {
    const d = window.__SONORA_DEBUG__; const np = document.getElementById('nowPlaying'); const backdrop = document.getElementById('npBackdrop'); const aurora = document.querySelector('.np-aurora');
    const raf = () => new Promise((r) => { let done = false; const t = setTimeout(() => { if (!done) { done = true; r(); } }, 80); requestAnimationFrame(() => requestAnimationFrame(() => { if (!done) { done = true; clearTimeout(t); r(); } })); });
    const closedState = { auroraDisplay: getComputedStyle(aurora).display, backdropFilter: getComputedStyle(backdrop).filter };
    const t0 = performance.now(); d.openNowPlaying(); const openSync = performance.now() - t0; await raf();
    const openState = { cls: np.classList.contains('open'), auroraDisplay: getComputedStyle(aurora).display, backdropFilter: getComputedStyle(backdrop).filter, transition: getComputedStyle(np).transitionDuration };
    const t1 = performance.now(); d.closeNowPlaying(); const closeSync = performance.now() - t1; await raf();
    const afterClose = { cls: np.classList.contains('open'), auroraDisplay: getComputedStyle(aurora).display, backdropFilter: getComputedStyle(backdrop).filter };
    return { openSyncMs: openSync, closeSyncMs: closeSync, closedState, openState, afterClose };
  });
  report.checks.overlay = { openSyncMs: round(overlay.openSyncMs), closeSyncMs: round(overlay.closeSyncMs), ...overlay };
  // 4) 在线搜索 + 预取下一首：双击播放 QQ 首行，记录起播与下一首切歌耗时
  await page.keyboard.press('Control+K'); await page.fill('#globalSearch', '夜曲'); await page.press('#globalSearch', 'Enter');
  await page.waitForSelector('.online-row .src-qq', { timeout: 25000 }); await page.waitForTimeout(400);
  const tPlay0 = Date.now();
  await page.locator('.online-row', { has: page.locator('.src-qq') }).first().click();
  await waitEval(() => { const d = window.__SONORA_DEBUG__; return !!(d.player.current && d.player.current.source === 'qq' && !d.audio.paused && d.audio.currentTime > 0.4); }, 45000);
  report.checks.onlineFirstPlayMs = Date.now() - tPlay0;
  await page.waitForTimeout(3000); // 给后台预取下一首留出网络解析时间（真实用户通常不会在起播后 1 秒内连点下一首）
  const nextInfo = await page.evaluate(async () => {
    const d = window.__SONORA_DEBUG__;
    const beforeUid = d.player.current?.uid; const beforeTitle = d.player.current?.title;
    document.getElementById('btnNext').click();
    const start = performance.now();
    let changed = false;
    while (performance.now() - start < 30000) {
      const cur = d.player.current;
      if (cur && cur.uid !== beforeUid) changed = true;
      if (changed && !d.audio.paused && !d.loading && d.audio.currentTime > 0.2) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    return { ms: performance.now() - start, changed, fromUid: beforeUid, toUid: d.player.current?.uid, fromTitle: beforeTitle, title: d.player.current?.title, source: d.player.current?.source, quality: d.player.current?.quality?.label, loading: d.loading };
  });
  report.checks.onlineNextMs = round(nextInfo.ms); report.checks.onlineNextInfo = nextInfo;
  report.errors = logs;
  console.log(JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(root, 'docs', 'perf-report.json'), JSON.stringify(report, null, 2));
} catch (e) { console.error('PERF TEST ERROR', e.stack || e); report.error = String(e.stack || e); try { fs.writeFileSync(path.join(root, 'docs', 'perf-report.json'), JSON.stringify(report, null, 2)); } catch (_) {} process.exitCode = 1; }
finally { await app.close(); try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
