/**
 * 构建内置热歌包（精选 10 首热门原版完整曲目）。
 * 固定人工挑选的原版条目 + 多条回退线路；每次仍由 downloader 做真实取链、完整时长校验与下载。
 * 运行：node scripts/fetch-hot-pack.mjs
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const music = require(path.join(root, 'electron', 'music-service.cjs'));
const downloader = require(path.join(root, 'electron', 'downloader.cjs'));
const outDir = path.join(root, 'assets', 'preloaded');
const filesDir = path.join(outDir, 'files');
fs.mkdirSync(filesDir, { recursive: true });

/** 每首歌给出多个原版条目（平台 + 平台 ID），按优先级尝试；title/artist 为最终展示信息 */
const CURATED = [
  {
    title: '夜曲', artist: '周杰伦', album: '十一月的萧邦', duration: 226,
    targets: [
      { source: 'kuwo', id: '6874731', duration: 226 },
      { source: 'kugou', id: '16c8ab298231370293d16bcf9e5ff9b6', duration: 226 },
      { source: 'qq', id: '001zMQr71F1Qo8', duration: 226 },
    ],
  },
  {
    title: '晴天', artist: '周杰伦', album: '叶惠美', duration: 269,
    targets: [
      { source: 'kuwo', id: '228908', duration: 269 },
      { source: 'kugou', id: 'b3a52a7a958bf0aed0ebfba2e9a818b7', duration: 269 },
    ],
  },
  {
    title: '稻香', artist: '周杰伦', album: '魔杰座', duration: 223,
    targets: [
      { source: 'kugou', id: '8909e1809908cd8e3bf6cf85d98b93f0', duration: 223 },
      { source: 'kuwo', id: '440613', duration: 223 },
      { source: 'kuwo', id: '84144', duration: 223 },
    ],
  },
  {
    title: '七里香', artist: '周杰伦', album: '七里香', duration: 299,
    targets: [
      { source: 'kugou', id: '9218d81686c6ac681bc7ca621958ad6d', duration: 299 },
      { source: 'kuwo', id: '94237', duration: 299 },
      { source: 'kuwo', id: '622257', duration: 298 },
      { source: 'qq', id: '004Z8Ihr0JIu5s', duration: 299 },
    ],
  },
  {
    title: '青花瓷', artist: '周杰伦', album: '我很忙', duration: 239,
    targets: [
      { source: 'kuwo', id: '324244', duration: 240 },
      { source: 'qq', id: '002qU5aY3Qu24y', duration: 239 },
      { source: 'kugou', id: '37a8f50a9ec3b267c3cc6bec633d9c4a', duration: 239 },
    ],
  },
  {
    title: '光年之外', artist: 'G.E.M.邓紫棋', album: '光年之外', duration: 235,
    targets: [
      { source: 'kugou', id: 'aa47b03289c80586ff72146359914a0c', duration: 235 },
      { source: 'kuwo', id: '15198177', duration: 235 },
      { source: 'qq', id: '002E3MtF0IAMMY', duration: 235 },
    ],
  },
  {
    title: '孤勇者', artist: '陈奕迅', album: '孤勇者', duration: 256,
    targets: [
      { source: 'kugou', id: '64b39a6828913e58e1ed1f7f6061a380', duration: 256 },
      { source: 'netease', id: '1901371647', duration: 256 },
      { source: 'qq', id: '003UkWuI0E8U0l', duration: 256 },
      { source: 'kuwo', id: '200677874', duration: 256 },
    ],
  },
  {
    title: '起风了', artist: '买辣椒也用券', album: '起风了', duration: 312,
    targets: [
      { source: 'kugou', id: '1b742d449f9fc81c029b676814147c49', duration: 312 },
      { source: 'kuwo', id: '82239887', duration: 312 },
      { source: 'kugou', id: '27b16858279b1d0d71c80913c4b844ce', duration: 312 },
      { source: 'qq', id: '0004jPDk2eB2dt', duration: 312 },
    ],
  },
  {
    title: '江南', artist: '林俊杰', album: '第二天堂', duration: 268,
    targets: [
      { source: 'netease', id: '26305527', duration: 267 },
      { source: 'netease', id: '108914', duration: 268 },
      { source: 'kugou', id: 'b83dbb8e3dd3fcf86bf32690b91547f5', duration: 267 },
      { source: 'kuwo', id: '1079171', duration: 260 },
    ],
  },
  {
    title: '演员', artist: '薛之谦', album: '绅士', duration: 261,
    targets: [
      { source: 'kuwo', id: '6468891', duration: 261 },
      { source: 'kuwo', id: '7201082', duration: 261 },
      { source: 'kugou', id: '097e777171f692855eae98b6965f9477', duration: 261 },
      { source: 'qq', id: '001Qu4I30eVFYb', duration: 261 },
    ],
  },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonora-hotpack-'));
downloader.init({ downloadDir: tempDir, preloadDir: path.join(tempDir, 'none') });

/** 用搜索补全平台字段（酷狗需要 hash/sqhash，QQ 需要 songmid 等）；找不到就用最小字段 */
async function enrichTarget(seed, t) {
  const expanded = { ...t, hash: t.source === 'kugou' ? t.id : undefined, title: seed.title, artist: seed.artist, album: seed.album, duration: t.duration || seed.duration };
  try {
    const res = await music.searchAll(`${seed.title} ${seed.artist}`, 6);
    const items = res.providers.flatMap((p) => (p.items || []).map((it) => ({ ...it, sourceName: it.sourceName || p.name })));
    // 优先同平台同 id；否则同平台且歌名匹配的条目
    let hit = items.find((it) => it.source === t.source && String(it.id) === String(t.id));
    if (!hit) hit = items.find((it) => it.source === t.source && downloader.baseTitle(it.title) === seed.title && downloader.matchScore(seed, it) >= 70);
    if (hit) {
      // 仅当平台歌手是原唱时才合并歌手的更多字段；避免把翻唱/合唱的 variant 当作种子信息
      const merged = { ...expanded, ...hit, source: t.source, id: String(t.id), title: seed.title, artist: seed.artist, album: seed.album || hit.album || '', duration: t.duration || Number(hit.duration) || seed.duration };
      if (t.source === 'kugou') merged.hash = hit.hash || String(t.id);
      return merged;
    }
  } catch (_) {}
  return expanded;
}

async function main() {
  for (const f of fs.readdirSync(filesDir)) { try { fs.unlinkSync(path.join(filesDir, f)); } catch (_) {} }
  try { fs.unlinkSync(path.join(outDir, 'index.json')); } catch (_) {}
  const records = new Map();
  const report = [];
  const saveIndex = () => fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items: Array.from(records.values()) }, null, 2), 'utf8');
  async function downloadSeed(seed) {
    for (let ti = 0; ti < seed.targets.length; ti++) {
      const t = seed.targets[ti];
      for (let attempt = 1; attempt <= 2; attempt++) {
        console.log(`\n=== ${seed.title} / ${seed.artist} · target ${ti + 1}/${seed.targets.length} ${t.source}:${t.id} · attempt ${attempt} ===`);
        try {
          const target = await enrichTarget(seed, t);
          const out = await downloader.downloadTrack(target, { onStatus: (s) => { if (s.phase === 'download') console.log('   ', s.text); } });
          if (out && out.ok && out.track) {
            const tr = out.track;
            const srcFile = tr.filePath || path.join(tempDir, tr.file);
            const ext = path.extname(srcFile) || '.flac';
            const destName = `${tr.uid.replace(':', '-')}${ext}`;
            await fsp.copyFile(srcFile, path.join(filesDir, destName));
            const rec = {
              uid: tr.uid, originSource: tr.originSource, originId: tr.originId, originKey: tr.originKey, originSourceName: tr.originSourceName,
              title: seed.title, artist: seed.artist, album: seed.album || tr.album || '', duration: tr.duration, file: `files/${destName}`, size: tr.size,
              quality: tr.quality, cover: tr.cover || '', downloadedAt: Date.now(),
            };
            console.log(`  OK  ${seed.title} · ${seed.artist} → ${tr.quality.label} [${out.sourceName}] ${(tr.size / 1048576).toFixed(1)}MB · 实际时长 ${tr.duration}s`);
            return { ok: true, rec, out };
          }
          console.log('  failed:', out && out.reason);
        } catch (e) { console.log('  error:', e.message); }
        await sleep(900);
      }
    }
    return { ok: false };
  }
  for (const seed of CURATED) {
    const got = await downloadSeed(seed);
    if (got.ok) { records.set(seed.title, got.rec); report.push({ title: seed.title, artist: seed.artist, status: 'ok', quality: got.rec.quality.label, sizeMB: +(got.rec.size / 1048576).toFixed(1), duration: got.rec.duration, usedSource: got.out.sourceName }); }
    else report.push({ title: seed.title, artist: seed.artist, status: 'failed' });
    saveIndex();
  }
  // 给失败项一次补充重试机会（线路可能短时波动）
  for (const seed of CURATED) {
    if (records.has(seed.title)) continue;
    console.log(`\n>>> 补充重试：${seed.title} / ${seed.artist}`);
    const got = await downloadSeed(seed);
    if (got.ok) {
      records.set(seed.title, got.rec);
      const r = report.find((x) => x.title === seed.title); r.status = 'ok'; r.quality = got.rec.quality.label; r.sizeMB = +(got.rec.size / 1048576).toFixed(1); r.duration = got.rec.duration; r.usedSource = got.out.sourceName;
      saveIndex();
    }
  }
  const items = CURATED.map((s) => records.get(s.title)).filter(Boolean);
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items }, null, 2), 'utf8');
  fs.writeFileSync(path.join(root, 'docs', 'hot-pack-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), requested: CURATED.length, downloaded: items.length, report }, null, 2), 'utf8');
  console.log(`\nHOT PACK DONE: ${items.length}/${CURATED.length}`);
  for (const r of report) if (r.status === 'ok') console.log(`  - ${r.title} · ${r.artist} · ${r.quality} · ${r.sizeMB}MB · ${r.duration}s · via ${r.usedSource}`);
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
  if (items.length < CURATED.length) process.exitCode = 2;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
export { CURATED };
