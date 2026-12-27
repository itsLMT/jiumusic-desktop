/**
 * 补全 / 升级内置热歌包：只处理缺失的曲目，或尝试把已有 320k/128k 升级到无损 FLAC。
 * 运行：node scripts/upgrade-hot-pack.mjs
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { CURATED } from './fetch-hot-pack.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const music = require(path.join(root, 'electron', 'music-service.cjs'));
const downloader = require(path.join(root, 'electron', 'downloader.cjs'));
const outDir = path.join(root, 'assets', 'preloaded');
const filesDir = path.join(outDir, 'files');
const indexPath = path.join(outDir, 'index.json');
fs.mkdirSync(filesDir, { recursive: true });
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-hotpack-upgrade-'));
downloader.init({ downloadDir: tempDir, preloadDir: path.join(tempDir, 'none') });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const current = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const records = new Map(current.items.map((it) => [it.title, it]));

async function enrichTarget(seed, t) {
  const expanded = { ...t, hash: t.source === 'kugou' ? t.id : undefined, title: seed.title, artist: seed.artist, album: seed.album, duration: t.duration || seed.duration };
  try {
    const res = await music.searchAll(`${seed.title} ${seed.artist}`, 6);
    const items = res.providers.flatMap((p) => (p.items || []).map((it) => ({ ...it, sourceName: it.sourceName || p.name })));
    let hit = items.find((it) => it.source === t.source && String(it.id) === String(t.id));
    if (!hit) hit = items.find((it) => it.source === t.source && downloader.baseTitle(it.title) === seed.title && downloader.matchScore(seed, it) >= 70);
    if (hit) {
      const merged = { ...expanded, ...hit, source: t.source, id: String(t.id), title: seed.title, artist: seed.artist, album: seed.album || hit.album || '', duration: t.duration || Number(hit.duration) || seed.duration };
      if (t.source === 'kugou') merged.hash = hit.hash || String(t.id);
      return merged;
    }
  } catch (_) {}
  return expanded;
}

async function main() {
  for (const seed of CURATED) {
    const cur = records.get(seed.title);
    if (cur && cur.quality && cur.quality.lossless) continue;
    console.log(`\n=== ${cur ? '升级' : '补全'}：${seed.title} / ${seed.artist}（当前：${cur ? cur.quality.label : '缺失'}）===`);
    for (const t of seed.targets) {
      if (cur && cur.originSource === t.source && String(cur.originId) === String(t.id)) continue;
      try {
        const target = await enrichTarget(seed, t);
        const streams = await downloader.findFullStreams(target);
        if (!streams.length) { console.log(`  ${t.source}:${t.id} → 暂无完整音源`); await sleep(500); continue; }
        const best = streams[0];
        console.log(`  ${t.source}:${t.id} → ${best.quality.label}（${best.sourceName}，${best.estDuration}s）`);
        if (cur && !best.quality.lossless) { console.log('   没有更高音质，保留现有版本'); continue; }
        if (!cur && !best.quality.lossless && seed.targets.indexOf(t) < seed.targets.length - 1) {
          // 缺失曲目先记住可用项，继续找无损；若后面都没有无损再回退到当前项
        }
        const out = await downloader.downloadTrack(target, {});
        if (!out.ok || !out.track) { console.log('   下载失败：', out.reason); await sleep(800); continue; }
        if (cur && !out.track.quality.lossless && out.track.quality.codec === 'FLAC') { /* ignore */ }
        if (cur && !out.track.quality.lossless) { console.log('   实际下载未达到无损，保留现有版本'); continue; }
        const tr = out.track;
        const srcFile = tr.filePath || path.join(tempDir, tr.file);
        const ext = path.extname(srcFile) || '.flac';
        const destName = `${tr.uid.replace(':', '-')}${ext}`;
        await fsp.copyFile(srcFile, path.join(filesDir, destName));
        if (cur && cur.file && cur.file !== `files/${destName}`) { try { await fsp.unlink(path.join(outDir, cur.file)); } catch (_) {} }
        const rec = {
          uid: tr.uid, originSource: tr.originSource, originId: tr.originId, originKey: tr.originKey, originSourceName: tr.originSourceName,
          title: seed.title, artist: seed.artist, album: seed.album || tr.album || '', duration: tr.duration, file: `files/${destName}`, size: tr.size,
          quality: tr.quality, cover: tr.cover || (cur && cur.cover) || '', downloadedAt: Date.now(),
        };
        records.set(seed.title, rec);
        const ordered = CURATED.map((s) => records.get(s.title)).filter(Boolean);
        fs.writeFileSync(indexPath, JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items: ordered }, null, 2), 'utf8');
        console.log(`  ✔ ${cur ? '已升级' : '已补全'} ${seed.title} → ${tr.quality.label} [${out.sourceName}] ${(tr.size / 1048576).toFixed(1)}MB · ${tr.duration}s`);
        break;
      } catch (e) { console.log('  error:', e.message); }
    }
  }
  const ordered = CURATED.map((s) => records.get(s.title)).filter(Boolean);
  fs.writeFileSync(indexPath, JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items: ordered }, null, 2), 'utf8');
  const report = ordered.map((r) => ({ title: r.title, artist: r.artist, status: 'ok', quality: r.quality.label, sizeMB: +(r.size / 1048576).toFixed(1), duration: r.duration, usedSource: r.originSourceName }));
  fs.writeFileSync(path.join(root, 'docs', 'hot-pack-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), requested: CURATED.length, downloaded: ordered.length, report }, null, 2), 'utf8');
  console.log(`\nHOT PACK FINAL: ${ordered.length}/${CURATED.length}`);
  for (const r of report) console.log(`  - ${r.title} · ${r.artist} · ${r.quality} · ${r.sizeMB}MB · ${r.duration}s`);
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
  if (ordered.length < CURATED.length) process.exitCode = 2;
}
main().catch((e) => { console.error(e); process.exit(1); });
