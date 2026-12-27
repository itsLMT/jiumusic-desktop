import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const music = require(path.join(root, 'electron', 'music-service.cjs'));
const downloader = require(path.join(root, 'electron', 'downloader.cjs'));
const lyricsService = require(path.join(root, 'electron', 'lyrics-service.cjs'));
const onlineService = require(path.join(root, 'electron', 'online-service.cjs'));
const audioDir = path.join(root, 'assets', 'audio');

const EXPECTED = {
  'neon-rain.flac': 156.52, 'midnight-drive.flac': 142.22, 'tidal-letters.flac': 138.95, 'cloud-radio.flac': 125.71,
  'amber-hours.flac': 148.24, 'glass-garden.flac': 130.17, 'stellar-lullaby.flac': 146.67, 'tangerine-dusk.flac': 129.6,
};

test('内置母带：8 首 FLAC · 24bit · 96kHz · 双声道且时长匹配', async () => {
  for (const [file, dur] of Object.entries(EXPECTED)) {
    const full = path.join(audioDir, file);
    assert.ok(fs.existsSync(full), `missing ${file}`);
    const t = await music.probeAudioFile(full);
    assert.equal(t.quality.codec, 'FLAC');
    assert.equal(t.quality.bitDepth, 24);
    assert.equal(t.quality.sampleRate, 96000);
    assert.equal(t.quality.lossless, true);
    assert.match(t.quality.label, /母带/);
    assert.ok(Math.abs(t.duration - dur) <= 1.2, `${file} duration ${t.duration} vs ${dur}`);
    assert.ok(t.size > 30 * 1024 * 1024, `${file} size too small`);
  }
  const total = Object.keys(EXPECTED).reduce((s, f) => s + fs.statSync(path.join(audioDir, f)).size, 0);
  assert.ok(total > 300 * 1024 * 1024 && total < 500 * 1024 * 1024);
});

test('聚合检索：四个平台并发返回并带来源', async () => {
  const res = await music.searchAll('夜曲', 4);
  assert.equal(res.query, '夜曲');
  assert.equal(res.providers.length, 4);
  const ids = res.providers.map((p) => p.id);
  assert.deepEqual(ids, ['netease', 'kuwo', 'kugou', 'qq']);
  for (const p of res.providers) {
    assert.equal(p.ok, true, `${p.id} failed: ${p.error}`);
    assert.ok(p.items.length >= 3, `${p.id} returned only ${p.items.length}`);
    for (const it of p.items) {
      assert.ok(it.uid && it.id && it.title && it.source === p.id);
      assert.equal(it.sourceName, p.name);
    }
  }
  const ne = res.providers.find((p) => p.id === 'netease').items[0];
  assert.ok(ne.cover.startsWith('https://'), 'netease cover should be upgraded to https');
  const qq = res.providers.find((p) => p.id === 'qq');
  assert.ok(qq.items.every((x) => x.playable === true && x.source === 'qq'));
});

test('网易云取流：逐档请求后以实际返回的格式/码率标注，并可嗅探到真实音频', async () => {
  const res = await music.searchAll('夜曲', 4);
  const item = res.providers.find((p) => p.id === 'netease').items[0];
  const out = await music.resolveStream(item);
  assert.equal(out.ok, true, out.reason || 'netease resolve failed');
  assert.match(out.url, /^https?:\/\//);
  assert.ok(out.quality && out.quality.label && out.quality.codec);
  if (/母带|Hi-Res/.test(out.quality.label)) assert.equal(out.quality.lossless, true, 'only lossless streams may carry master/Hi-Res labels');
  if (out.quality.level === 'exhigh') {
    assert.equal(out.quality.bitrate, 320000);
    assert.match(out.quality.label, /320k/);
  }
  const sniff = await music._internals.sniffAudioUrl(out.url, { Referer: 'https://music.163.com/' });
  if (sniff) {
    assert.ok(sniff.buf.length > 2000, 'should read real audio bytes');
    if (sniff.kind === 'mp3' && sniff.parsed) {
      assert.ok(Math.abs(sniff.parsed.bitrate - out.quality.bitrate) <= 32, `advertised bitrate ${out.quality.bitrate} must match sniffed MP3 bitrate ${sniff.parsed.bitrate}`);
      const kbps = Math.round(sniff.parsed.bitrate / 1000);
      assert.ok(out.quality.label.includes(`${kbps}k`), `quality label ${out.quality.label} must reflect sniffed ${kbps}k`);
    }
    if (sniff.kind === 'flac' && sniff.parsed) {
      assert.equal(sniff.parsed.bitDepth, out.quality.bitDepth, 'FLAC bit depth must match streaminfo');
    }
  }
});

test('酷我取流：真实码率嗅探与试听片段标注', async () => {
  const res = await music.searchAll('夜曲', 4);
  const item = res.providers.find((p) => p.id === 'kuwo').items[0];
  const out = await music.resolveStream(item);
  assert.equal(out.ok, true, out.reason || 'kuwo resolve failed');
  assert.ok(out.quality && ['MP3', 'FLAC'].includes(out.quality.codec));
  assert.ok(typeof out.quality.lossless === 'boolean');
  if (out.quality.codec === 'MP3') {
    const kbps = Math.round(out.quality.bitrate / 1000);
    if (out.quality.trial) {
      assert.match(out.quality.label, /试听/);
      assert.ok(kbps <= 320);
    } else {
      assert.ok(out.quality.label.includes(`${kbps}k`), `label ${out.quality.label} should contain sniffed ${kbps}k`);
    }
  } else {
    assert.match(out.quality.label, /无损 FLAC/);
    assert.ok(out.quality.bitDepth >= 16);
  }
});

test('酷狗检索与取流降级：结构完整，失败时给出明确原因', async () => {
  const res = await music.searchAll('夜曲', 4);
  const p = res.providers.find((x) => x.id === 'kugou');
  const item = p.items[0];
  assert.ok(item.uid.startsWith('kg-') && item.hash);
  const out = await music.resolveStream(item);
  if (out.ok) {
    assert.ok(out.url.startsWith('http'));
    assert.ok(out.quality.label);
  } else {
    assert.equal(typeof out.reason, 'string');
    assert.ok(out.reason.length >= 6);
  }
});

test('QQ 音乐：应用内完整取流（多线路聚合），不再跳转官方页', async () => {
  const res = await music.searchAll('夜曲', 4);
  const item = res.providers.find((x) => x.id === 'qq').items[0];
  assert.equal(item.playable, true);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-backend-'));
  try {
    downloader.init({ downloadDir: tmp, preloadDir: path.join(tmp, 'none') });
    const full = await downloader.findFullStreams(item);
    assert.ok(full.length >= 1, 'expected at least one verified complete stream for QQ item');
    const best = full[0];
    assert.ok(best.quality.label, 'quality must be labelled');
    assert.ok(best.estDuration > 180, `full-length duration expected, got ${best.estDuration}`);
    assert.ok(/^https?:\/\//.test(best.url));
    if (/母带|Hi-Res/.test(best.quality.label)) assert.equal(best.quality.lossless, true);
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
});

test('本地导入：ffprobe 读取 FLAC 标签并生成 file:// 播放地址', async () => {
  const file = path.join(audioDir, 'cloud-radio.flac');
  const tracks = await music.importPaths([file, path.join(audioDir, 'not-exists.flac')]);
  assert.equal(tracks.length, 1);
  const t = tracks[0];
  assert.equal(t.source, 'local');
  assert.equal(t.isLocal, true);
  assert.match(t.uid, /^local:[0-9a-f]{14}$/);
  assert.match(t.audioUrl, /^file:\/\/\//);
  assert.equal(t.quality.lossless, true);
  assert.equal(t.quality.bitDepth, 24);
  assert.equal(t.quality.sampleRate, 96000);
  assert.ok(t.size > 40 * 1024 * 1024);
});

test('音源清单：4 个平台全部支持应用内完整取流与下载', () => {
  const list = music.providerStatus();
  assert.equal(list.length, 4);
  assert.deepEqual(list.map((p) => p.id), ['netease', 'kuwo', 'kugou', 'qq']);
  assert.equal(list.find((p) => p.id === 'qq').stream, true);
  assert.equal(list.filter((p) => p.stream).length, 4);
});

test('我的下载：真实下载完整 FLAC 到本机，时长与音质经 ffprobe 复核', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-download-test-'));
  try {
    downloader.init({ downloadDir: tmp, preloadDir: path.join(tmp, 'none') });
    const res = await music.searchAll('夜曲 周杰伦', 4);
    const item = res.providers.find((p) => p.id === 'kuwo').items.find((x) => /^夜曲/.test(x.title)) || res.providers.find((p) => p.id === 'kuwo').items[0];
    const out = await downloader.downloadTrack(item, {});
    assert.equal(out.ok, true, out.reason || 'download failed');
    assert.ok(out.track && out.track.filePath && fs.existsSync(out.track.filePath), 'downloaded file must exist');
    assert.ok(out.track.size > 3 * 1024 * 1024, 'downloaded file unexpectedly small');
    assert.ok(out.track.duration > 180, 'downloaded audio must be full length, got ' + out.track.duration);
    const probed = await music.probeAudioFile(out.track.filePath);
    assert.ok(['FLAC', 'MP3'].includes(probed.quality.codec));
    if (probed.quality.codec === 'FLAC') assert.equal(probed.quality.lossless, true);
    assert.equal(out.track.quality.codec, probed.quality.codec);
    assert.equal(downloader.getDownloads().length, 1);
    const del = await downloader.deleteDownload(out.track.uid);
    assert.equal(del.ok, true);
    assert.equal(fs.existsSync(out.track.filePath), false);
    assert.equal(downloader.getDownloads().length, 0);
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
});

test('内置热歌包：10 首热门原版完整曲目随应用内置，音质按真实文件标注', async () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'preloaded', 'index.json'), 'utf8'));
  assert.ok(Array.isArray(index.items));
  assert.equal(index.items.length, 10, 'hot pack should contain 10 tracks');
  const titles = index.items.map((x) => x.title);
  for (const t of ['夜曲', '晴天', '稻香', '七里香', '青花瓷', '光年之外', '孤勇者', '起风了', '江南', '演员']) assert.ok(titles.includes(t), `missing hot song ${t}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-pack-test-'));
  try {
    downloader.init({ downloadDir: tmp });
    const downloads = downloader.getDownloads();
    assert.equal(downloads.length, 10);
    for (const d of downloads) {
      assert.ok(fs.existsSync(d.filePath), `missing preloaded file ${d.filePath}`);
      assert.ok(d.size > 3 * 1024 * 1024, `${d.title} too small`);
      assert.ok(d.duration > 180, `${d.title} duration too short ${d.duration}`);
      assert.ok(d.quality && d.quality.label);
      assert.match(d.audioUrl, /^file:\/\//);
      if (/母带|Hi-Res|无损/.test(d.quality.label)) assert.equal(d.quality.lossless, true);
    }
    const lossless = downloads.filter((d) => d.quality.lossless).length;
    assert.equal(lossless, 10, `expected all 10 hot tracks lossless, got ${lossless}`);
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
});

test('同步歌词：LRC 时间轴解析、网易云/QQ 真实取词、跨平台兜底、缓存落盘与清理', async () => {
  const parsed = lyricsService.parseLrc('[ti:测试]\n[00:01.50]第一句\n[00:03.250]第二句\n[00:03.250]重复时间保留较完整一句\n[00:05.00]Third line', '[00:01.50]Line one\n[00:03.25]Line two');
  assert.ok(parsed.length >= 3);
  assert.equal(parsed[0].t, 1.5);
  assert.equal(parsed[0].text, '第一句');
  assert.equal(parsed[0].tr, 'Line one');
  assert.equal(parsed[1].t, 3.25);
  assert.ok(parsed.every((l) => Number.isFinite(l.t) && l.text));
  for (let i = 1; i < parsed.length; i++) assert.ok(parsed[i].t >= parsed[i - 1].t, 'timestamps must be ascending');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-lyrics-test-'));
  try {
    lyricsService.init({ cacheDir: tmp });
    const wy = await lyricsService.resolveLyrics({ title: '江南', artist: '林俊杰', source: 'netease', id: '108914', duration: 268 });
    assert.ok(wy.lines.length > 20, 'netease lyrics missing');
    assert.match(wy.source, /网易云/);
    assert.ok(wy.lines.some((l) => /圈圈圆圆圈圈/.test(l.text)));
    const qq = await lyricsService.resolveLyrics({ title: '夜曲', artist: '周杰伦', source: 'qq', id: '001zMQr71F1Qo8', duration: 226 });
    assert.ok(qq.lines.length > 40, 'qq lyrics missing');
    assert.match(qq.source, /QQ/);
    assert.ok(qq.lines.some((l) => /一群嗜血的蚂蚁/.test(l.text)));
    // 完整下载后的《夜曲》记录只剩 originSource=kuwo/originId，跨平台仍应找到同步歌词并写入缓存
    const cross = await lyricsService.resolveLyrics({ title: '夜曲', artist: '周杰伦', originSource: 'kuwo', originId: '6874731', duration: 226 });
    assert.ok(cross.lines.length > 40, 'cross-platform lyrics missing for downloaded track');
    const stats = lyricsService.cacheStats();
    assert.ok(stats.files >= 3, 'lyrics cache files expected, got ' + stats.files);
    assert.ok(stats.bytes > 1000);
    const again = await lyricsService.resolveLyrics({ title: '夜曲', artist: '周杰伦', source: 'qq', id: '001zMQr71F1Qo8', duration: 226 });
    assert.equal(again.cached, true, 'second lookup should hit memory/disk cache');
    const cleared = lyricsService.clearCache();
    assert.ok(cleared.removedFiles >= 3);
    assert.equal(lyricsService.cacheStats().files, 0);
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
});

test('下载目录热切换：已有下载文件与索引复制迁移，内置热歌照常可用', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-dir-test-'));
  const oldDir = path.join(base, 'downloads-old'); const newDir = path.join(base, 'downloads-new'); const emptyPreload = path.join(base, 'none');
  try {
    fs.mkdirSync(oldDir, { recursive: true });
    fs.writeFileSync(path.join(oldDir, 'sample-song.flac'), Buffer.alloc(4096, 7));
    fs.writeFileSync(path.join(oldDir, 'index.json'), JSON.stringify({ version: 1, items: [{ uid: 'dl:test-migrate', file: 'sample-song.flac', title: '小幸运', artist: '田馥甄', originSource: 'kuwo', originId: '2159375', duration: 264, size: 4096, quality: { label: '无损 FLAC', lossless: true, codec: 'FLAC', detail: '16bit / 44.1kHz' } }], hiddenPreload: [] }, null, 2));
    downloader.init({ downloadDir: oldDir, preloadDir: emptyPreload });
    assert.equal(downloader.getDownloads().length, 1);
    const res = await downloader.changeDownloadDir(newDir);
    assert.equal(res.ok, true, res.reason || '');
    assert.equal(res.changed, true);
    assert.equal(res.moved, 1);
    assert.equal(path.resolve(downloader.getDownloadDir()), path.resolve(newDir));
    assert.ok(fs.existsSync(path.join(newDir, 'sample-song.flac')));
    const list = downloader.getDownloads();
    assert.equal(list.length, 1);
    assert.equal(list[0].title, '小幸运');
    assert.ok(path.resolve(list[0].filePath).startsWith(path.resolve(newDir)));
    const del = await downloader.deleteDownload('dl:test-migrate');
    assert.equal(del.ok, true);
    assert.equal(fs.existsSync(path.join(newDir, 'sample-song.flac')), false);
    // 换回内置热歌包验证预载不受目录影响
    downloader.init({ downloadDir: path.join(base, 'default-empty'), preloadDir: path.join(root, 'assets', 'preloaded') });
    assert.equal(downloader.getDownloads().length, 10);
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});

test('全网深度搜索：四平台多页聚合 480 首并写入本机缓存', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-online-search-'));
  try {
    onlineService.init({ cacheDir: path.join(base, 'cache'), libraryFile: path.join(base, 'library', 'playlists.json') });
    const res = await onlineService.searchDeep('周杰伦');
    assert.equal(res.cached, false);
    assert.equal(res.offline, false);
    assert.equal(res.providers.length, 4);
    const byId = Object.fromEntries(res.providers.map((p) => [p.id, p]));
    for (const id of ['netease', 'kuwo', 'kugou', 'qq']) {
      assert.ok(byId[id], 'missing provider ' + id);
      assert.ok(byId[id].items.length >= 30, `${id} returned only ${byId[id].items.length}`);
      const it = byId[id].items[0];
      assert.ok(it.uid && it.id && it.source === id && it.title && it.artist && Number.isFinite(it.duration));
      assert.equal(new Set(byId[id].items.map((x) => x.uid)).size, byId[id].items.length, `${id} duplicates`);
    }
    assert.ok(byId.netease.items.length >= 100 && byId.kuwo.items.length >= 100 && byId.kugou.items.length >= 100 && byId.qq.items.length >= 100, 'deep paging should exceed the old 6-per-platform limit: ' + res.providers.map((p) => `${p.id}:${p.items.length}`).join(','));
    const total = res.providers.reduce((s, p) => s + p.items.length, 0);
    assert.ok(total >= 400, 'expected 400+ aggregated songs, got ' + total);
    const usage = onlineService.cacheUsage();
    assert.ok(usage.files >= 1 && usage.bytes > 1000, 'search cache should be persisted to disk');
    const again = await onlineService.searchDeep('周杰伦');
    assert.equal(again.cached, true, 'second search should come from local cache');
    assert.equal(again.providers.reduce((s, p) => s + p.items.length, 0), total);
    onlineService.clearCache();
    assert.equal(onlineService.cacheUsage().files, 0);
    const dir = path.join(base, 'cache', 'online', 'search');
    assert.equal(fs.existsSync(dir), false);
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});

test('四平台公开歌单搜索、链接解析与缓存', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-online-plsearch-'));
  try {
    onlineService.init({ cacheDir: path.join(base, 'cache'), libraryFile: path.join(base, 'library', 'playlists.json') });
    const parsed = [
      ['https://music.163.com/#/playlist?id=3778678', 'netease', '3778678'],
      ['2. 【我的收藏】 https://y.qq.com/n/ryqq/playlist/7039749142?uin=1 分享', 'qq', '7039749142'],
      ['https://www.kuwo.cn/playlist_detail/2867496601', 'kuwo', '2867496601'],
      ['https://www.kugou.com/yy/special/single/6409645.html', 'kugou', '6409645'],
      ['kuwo:2867496601', 'kuwo', '2867496601'],
    ];
    for (const [input, source, id] of parsed) assert.deepEqual(onlineService.parsePlaylistInput(input), { source, id });
    assert.equal(onlineService.parsePlaylistInput('随便一段文字'), null);
    const res = await onlineService.searchPlaylists('周杰伦');
    assert.equal(res.items.length, 80);
    assert.equal(res.providers.length, 4);
    const sources = new Set(res.items.map((p) => p.source));
    assert.equal(sources.size, 4, 'expected playlist results from all four platforms');
    for (const p of res.items) {
      assert.ok(p.key.startsWith('op:' + p.source + ':') && p.id && p.title && Number.isFinite(p.trackCount));
    }
    assert.ok(res.items.some((p) => p.source === 'netease' && p.trackCount > 0));
    assert.equal((await onlineService.searchPlaylists('周杰伦')).cached, true, 'playlist search should hit disk cache');
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});

test('四平台歌单详情分页取全，导入歌单写入本地库并可刷新/移出', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-online-playlists-'));
  try {
    const cacheDir = path.join(base, 'cache'); const libFile = path.join(base, 'library', 'playlists.json');
    onlineService.init({ cacheDir, libraryFile: libFile });
    const cases = [
      ['netease', '3778678', '热歌榜', 150, 'ne-'],
      ['qq', '7039749142', '百听不厌的周杰伦', 80, 'qq-'],
      ['kuwo', '2867496601', '终于等到周杰伦', 150, 'kw-'],
      ['kugou', '6409645', '周杰伦必听热歌', 150, 'kg-'],
    ];
    for (const [source, id, titlePart, minTracks, prefix] of cases) {
      const pl = await onlineService.fetchPlaylist(source, id);
      assert.equal(pl.key, `op:${source}:${id}`);
      assert.ok(pl.title.includes(titlePart), `${source} title ${pl.title}`);
      assert.ok(pl.tracks.length >= minTracks, `${source} tracks ${pl.tracks.length} < ${minTracks}`);
      assert.equal(new Set(pl.tracks.map((t) => t.uid)).size, pl.tracks.length, `${source} duplicate tracks`);
      const first = pl.tracks[0];
      assert.ok(first.uid.startsWith(prefix) && first.title && first.artist && first.duration > 0 && first.source === source);
      assert.ok(pl.creator && pl.platformName);
      assert.equal(pl.complete, true, `${source} playlist should be complete: ${pl.tracks.length}/${pl.declaredCount}`);
      assert.equal(pl.declaredCount, pl.tracks.length, `${source} declared count should equal collected tracks`);
    }
    const imp = await onlineService.importPlaylist({ source: 'kugou', id: '6409645' });
    assert.equal(imp.ok, true, imp.reason || '');
    assert.equal(imp.updated, false);
    assert.ok(imp.playlist.tracks.length >= 150 && imp.playlist.importedAt > 0);
    assert.equal(onlineService.listImportedPlaylists().length, 1);
    assert.ok(fs.existsSync(libFile), 'library file should be written');
    const again = await onlineService.importPlaylist({ source: 'kugou', id: '6409645' });
    assert.equal(again.ok, true); assert.equal(again.updated, true); assert.equal(onlineService.listImportedPlaylists().length, 1);
    const refreshed = await onlineService.refreshImportedPlaylist(imp.playlist.key);
    assert.equal(refreshed.ok, true, refreshed.reason || '');
    // 缓存清理不应删除用户已导入的歌单
    onlineService.clearCache();
    assert.equal(onlineService.listImportedPlaylists().length, 1, 'imported library must survive cache clearing');
    const byLink = await onlineService.importPlaylist({ input: 'https://music.163.com/#/playlist?id=3778678' });
    assert.equal(byLink.ok, true, byLink.reason || '');
    assert.equal(byLink.playlist.source, 'netease');
    assert.ok(byLink.playlist.tracks.length >= 150);
    assert.equal(onlineService.listImportedPlaylists().length, 2);
    assert.equal(onlineService.removeImportedPlaylist(imp.playlist.key).ok, true);
    assert.equal(onlineService.listImportedPlaylists().length, 1);
    const bad = await onlineService.importPlaylist({ input: '一段没有链接的文字' });
    assert.equal(bad.ok, false); assert.match(bad.reason, /无法识别/);
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});

test('音质偏好：标准 128k / 中等 320k / 高品质 FLAC / 无损四档实际取链', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-quality-test-'));
  try {
    downloader.init({ downloadDir: path.join(base, 'downloads'), preloadDir: path.join(base, 'none'), cacheDir: path.join(base, 'cache') });
    assert.equal(downloader.normalizeQualityTier(undefined), 'best');
    assert.equal(downloader.normalizeQualityTier('medium'), 'medium');
    assert.equal(downloader.normalizeQualityTier('lossless'), 'lossless');
    const track = { source: 'qq', id: '001zMQr71F1Qo8', title: '夜曲', artist: '周杰伦', duration: 226 };
    const medium = await downloader.resolveFull(track, { fast: true, quality: 'medium' });
    assert.equal(medium.ok, true, medium.reason || '');
    assert.equal(medium.quality.codec, 'MP3');
    assert.ok(medium.quality.bitrate >= 256000 && medium.quality.bitrate <= 400000, 'medium bitrate ' + medium.quality.bitrate);
    assert.equal(medium.quality.lossless, false);
    const standard = await downloader.resolveFull(track, { fast: true, quality: 'standard' });
    assert.equal(standard.ok, true, standard.reason || '');
    assert.equal(standard.quality.codec, 'MP3');
    assert.ok(standard.quality.bitrate > 0 && standard.quality.bitrate <= 192000, 'standard bitrate ' + standard.quality.bitrate);
    const high = await downloader.resolveFull(track, { fast: true, quality: 'high' });
    assert.equal(high.ok, true, high.reason || '');
    assert.equal(high.quality.lossless, true, 'high quality should be lossless: ' + high.quality.label);
    const lossless = await downloader.resolveFull(track, { fast: true, quality: 'lossless' });
    assert.equal(lossless.ok, true, lossless.reason || '');
    assert.equal(lossless.quality.lossless, true);
    assert.notEqual(high.url, medium.url);
    assert.notEqual(standard.url, medium.url);
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});

test('最高清封面与歌手写真：各平台返回最高可用分辨率并缓存', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jiu-media-test-'));
  try {
    onlineService.init({ cacheDir: path.join(base, 'cache'), libraryFile: path.join(base, 'library', 'playlists.json') });
    assert.equal(onlineService.upgradeCoverUrl('https://p3.music.126.net/a.jpg?param=200y200'), 'https://p3.music.126.net/a.jpg?param=1080y1080');
    assert.match(onlineService.upgradeCoverUrl('https://y.gtimg.cn/music/photo_new/T002R300x300M000A.jpg'), /T002R1200x1200M/);
    assert.match(onlineService.upgradeCoverUrl('https://img1.kuwo.cn/star/albumcover/500/s4s14/55/1.jpg'), /\/star\/albumcover\/1000\//);
    assert.match(onlineService.upgradeCoverUrl('http://imge.kugou.com/stdmusic/{size}/a.jpg'), /\/stdmusic\/1200\//);
    const qq = await onlineService.fetchTrackMedia({ source: 'qq', id: '0039MnYb0qxYhV', title: '晴天', artist: '周杰伦', album: '叶惠美' });
    assert.equal(qq.ok, true);
    assert.match(qq.cover, /T002R1200x1200M/);
    assert.ok(qq.artistImages.length >= 2, 'artist photos expected: ' + qq.artistImages.length);
    assert.ok(qq.artistImages.some((u) => /param=1080y1080/.test(u)), 'netease artist photo should be 1080');
    assert.ok(qq.artistImages.some((u) => /T001R800x800M/.test(u)), 'qq singer photo should be 800');
    assert.equal(qq.slides[0], qq.cover);
    assert.ok(qq.slides.length >= 3);
    const qqAgain = await onlineService.fetchTrackMedia({ source: 'qq', id: '0039MnYb0qxYhV', title: '晴天', artist: '周杰伦', album: '叶惠美' });
    assert.equal(qqAgain.cached, true);
    const ne = await onlineService.fetchTrackMedia({ source: 'netease', id: '186016', title: '晴天', artist: '周杰伦' });
    assert.match(ne.cover, /param=1080y1080/);
    const kw = await onlineService.fetchTrackMedia({ source: 'kuwo', id: '226543302', title: '最伟大的作品', artist: '周杰伦' });
    assert.match(kw.cover, /\/star\/albumcover\/1000\//);
    const kg = await onlineService.fetchTrackMedia({ source: 'kugou', id: 'A6049AAB184A305CAA906C6BBB8E8233', title: '反方向的钟', artist: '周杰伦' });
    assert.match(kg.cover, /\/stdmusic\/1200\//);
    const imgs = await onlineService.fetchArtistImages('周杰伦');
    assert.ok(imgs.length >= 2);
    assert.equal((await onlineService.fetchArtistImages('周杰伦')).length, imgs.length);
  } finally { try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) {} }
});
