/**
 * 真实托盘/关闭隐藏验证：以生产模式（非 E2E）启动打包版，临时用户数据目录。
 * 关闭主窗口后进程应继续存活且窗口隐藏；重新显示后正常退出。
 */
import { _electron as electron } from 'playwright-core';
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(root, 'release', 'win-unpacked', '啾音乐.exe');
if (!fs.existsSync(exe)) { console.error('missing packaged exe'); process.exit(2); }
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-tray-'));
const env = { ...process.env, SONORA_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE;
let app; let ok = false;
try {
  app = await electron.launch({ executablePath: exe, args: [], env, cwd: path.dirname(exe), timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  await page.waitForSelector('.hero-feature', { timeout: 20000 });
  // 把真实窗口移到屏幕外，避免自动化时打扰桌面；仍保持生产模式与真实托盘
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setPosition(-32000, -32000); w.showInactive(); });
  await page.waitForTimeout(500);
  const s = await page.evaluate(async () => await window.sonora.getAppSettings());
  if (s.hideToTray !== true) throw new Error('default hideToTray should be true: ' + JSON.stringify(s));
  const closed = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.close(); return { destroyed: w.isDestroyed(), count: BrowserWindow.getAllWindows().length }; });
  await page.waitForTimeout(700);
  const hidden = await app.evaluate(({ BrowserWindow }) => { const ws = BrowserWindow.getAllWindows(); return { count: ws.length, visible: ws[0] ? ws[0].isVisible() : null, destroyed: ws[0] ? ws[0].isDestroyed() : true }; });
  if (closed.destroyed || hidden.count !== 1 || hidden.visible !== false || hidden.destroyed) throw new Error('close-to-tray failed: ' + JSON.stringify({ closed, hidden }));
  // 相当于从托盘重新打开
  const shown = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); return { visible: w.isVisible(), count: BrowserWindow.getAllWindows().length }; });
  if (!shown.visible || shown.count !== 1) throw new Error('restore from tray failed: ' + JSON.stringify(shown));
  await page.waitForTimeout(300);
  ok = true;
  console.log(JSON.stringify({ ok, settings: { hideToTray: s.hideToTray, notifyDownload: s.notifyDownload, version: s.version }, closed, hidden, shown }, null, 2));
  console.log('TRAY TEST: PASS');
  // 正常退出：不应被 close-to-tray 拦截
  await app.evaluate(({ app: a }) => { a.quit(); }).catch(() => {});
  await new Promise((r) => setTimeout(r, 800));
  try { await app.close(); } catch (_) {}
} catch (e) { console.error('TRAY TEST: FAIL —', e && e.stack ? e.stack : e); process.exitCode = 1; try { await app?.close(); } catch (_) {} }
finally { try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
