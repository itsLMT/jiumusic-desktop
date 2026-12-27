# 啾音乐 · JIU MUSIC v1.3.0

桌面端聚合音乐播放器：一个搜索框同时检索**网易云音乐、QQ 音乐、酷我音乐、酷狗音乐**四个平台的在线曲库，最多一次展示 480 首（每平台 120 首）；支持四平台公开歌单搜索与链接导入、在线歌手聚合页、四档音质偏好、最高清封面与歌手写真、全屏歌词背景轮播、完整歌曲下载、离线播放、真实同步歌词、多选批量管理与更精细的播放器体验。

全网歌曲不放进安装包：联网搜索时按需加载、全部展示并写入本机缓存；安装包保留 10 首内置无损热歌与 8 首原创母带。内置热歌/母带的原文件体积保持不变。

## GitHub 地址

- 仓库：<https://github.com/itsLMT/jiumusic-desktop>
- 发布页：<https://github.com/itsLMT/jiumusic-desktop/releases/tag/v1.3.0>
- 仓库包含完整应用源码、四平台适配、测试、截图、内置音频清单与全部界面素材；约 800MB 的预载 FLAC 与原创母带音频文件随 Release 安装包完整分发，`node_modules/`、`release/`、临时数据与 `assets/audio/*.flac`、`assets/preloaded/files/` 按 `.gitignore` 排除。

```powershell
git clone https://github.com/itsLMT/jiumusic-desktop.git
cd jiumusic-desktop
npm install
npm start
```

直接安装请从发布页下载 `JiuMusic-Setup-1.3.0.exe` 或 `SHA256SUMS-1.3.0.txt`。

源码克隆后若要补齐内置音频并在本机直接运行，可从发布页下载安装包，或从安装目录 `resources\app\assets\audio` 与 `resources\app\assets\preloaded\files` 复制到克隆目录的同名位置；仅开发界面与在线曲库时可直接 `npm start`。

---

## 1. 安装包与桌面升级

- 安装包：[release/JiuMusic-Setup-1.3.0.exe](release/JiuMusic-Setup-1.3.0.exe)
- 大小：926,463,477 字节（约 883.5 MiB）
- SHA-256：`9114DDCFCAC804A5B3132C6F527997FDAF3FC677F507EA6BECDB6B142D571012`
- 桌面上的已安装版已通过静默升级更新至 **1.3.0**：`%LOCALAPPDATA%\Programs\sonora-desktop\啾音乐.exe`（FileVersion 1.3.0 / ProductVersion 1.3.0.0），桌面快捷方式「啾音乐」指向同一位置；安装目录 `resources\app` 下的 `electron/online-service.cjs`、`main.cjs`、`preload.cjs`、`downloader.cjs`、`src/app.js`、`styles.css`、`index.html`、`package.json` 与发布包哈希一致。
- 实际启动安装版核对：版本 1.3.0，原有称呼、自定义头像、界面背景、强调色与 10 首内置热歌保留；默认音质偏好为播放中等 320k、下载缓存中等 320k，新增 IPC（`getTrackMedia`、`setPlayerState`、`window.setFullscreen`）均已就绪，顶部品质胶囊与右侧旧入口已移除，全屏歌词层已加载。

![啾音乐 v1.2 首页](docs/shots/01-home.png)

## 2. v1.3.0 新增与优化

### 2.1 播放器入口与精致化

- **底部播放栏左侧封面是进入播放器的唯一入口**：点击封面打开正在播放（歌词页）；右侧原本的「歌词同步」「沉浸歌词」入口按钮已取消，顶部头像旁的品质胶囊也已移除。
- 底部播放栏重新精修：封面悬停显示「打开播放器」遮罩；右侧保留音质徽章（可点击选择）、播放队列与音量；标题/歌手为纯展示（不再作为进入播放器的第二入口）；顶部栏更干净。
- 音质徽章带展开箭头与悬浮选择菜单；正在播放页新增单圈 **刷新按钮**（位于顶部品质胶囊与队列键之间，只有一个循环箭头图标），点击后重绘当前页面、刷新当前歌曲面板、重新获取高清封面/歌手写真与歌词，并提示「已刷新当前页面」。
- 正在播放页精修：高清封面更清晰、光晕与投影更细腻、标题层级与毛玻璃按钮更统一；底部播放栏与正在播放页的曲目信息随高清封面同步更新。

![正在播放：刷新按钮与高清封面](docs/shots/50-now-playing-v13.png)

### 2.2 播放品质与下载缓存品质（默认中等品质）

设置页新增 **音质偏好** 卡片，播放品质与下载缓存品质分别保存，默认均为 **中等 320k**：

| 档位 | 播放取链行为 | 下载/缓存取链行为 |
| --- | --- | --- |
| 标准 128k | 优先 128k MP3；失败时尝试 320k 兜底 | 请求 128k 完整流 |
| **中等 320k（默认）** | 标记 320k，只接受非损且 ≥256kbps 的完整流；失败降级 128k | 先 320k，再 128k |
| 高品质 FLAC | 先只请求 FLAC 无损，拿到首条即用；失败降级 320k→128k | 先 FLAC，再 320k→128k |
| 无损 · 最高音质 | 请求 FLAC 并优先保留 24bit/高采样率版本；失败逐级降级 | 优先 FLAC 高阶版本 |

- 播放器栏右侧品质徽章可直接点击切换播放品质（标准 / 中等 / 高品质 / 无损）；切换时若当前是在线曲目会立即重新匹配并在原进度附近续播，本地/已下载曲目保持原音质；切歌与后续预取都按新品质工作。解析缓存键包含品质档位，避免串用不同档位链接。
- 下载按钮与批量下载使用设置中的 **下载缓存品质**；设置页与「我的下载」页会明确显示当前下载品质。实测默认中等品质：在线《夜曲》实际取得 MP3 320kbps；切换标准得到 128k MP3；切换高品质得到无损 FLAC；下载《小幸运》默认得到 320k 高品质 MP3（10.1MB / 264s，文件头与时长复核通过）。
- 设置页新增 **播放与系统** 卡片：自动播放下一首、显示歌词翻译、播放时阻止电脑休眠、开机后自动启动啾音乐（Windows 安装版写入登录启动项）与歌词字号（标准 / 大 / 特大，作用于正在播放、沉浸歌词与全屏歌词）。每组设置独立保存，未保存改动在离开后不生效。

![设置：音质偏好与播放系统选项](docs/shots/52-settings-v13.png)

### 2.3 最高清封面与歌手写真

- 新增媒体服务 `electron/online-service.cjs#fetchTrackMedia` 与缓存目录 `online/media`、`online/artists`（7 天有效，跟随设置页「清空缓存」清理）：
  - 网易云：歌曲详情接口取原始封面并追加 `param=1080y1080`；歌手页取 `picUrl` 与 `img1v1Url` 两张 1080 写真；
  - QQ 音乐：单曲详情接口取 albummid，专辑封面升级为 `T002R1200x1200M`；歌手搜索取 `singerPic` 升级为 `T001R800x800M`；
  - 酷我：专辑封面 `/star/albumcover/500/` 升级为 `/1000/`，旧 `kwcdn.kuwo.cn` 域名继续使用兼容 http；
  - 酷狗：单曲信息取 `album_img` 并升级为 `stdmusic/1200`（播放列表封面也升级到 `collection/1200`）。
- 正在播放页大封面、底部播放栏封面、队列当前封面统一使用最高清版本；下载记录中只有 base64 缩略图时自动按原平台重新查询高清封面。歌词页与全屏歌词背景均使用同一张高清专辑图。
- 实测 QQ《夜曲》封面解析为 `T002R1200x1200M…`，歌手写真 3 张（网易云 2 张 1080 + QQ 1 张 800），背景轮播共 4 张（专辑封面 + 3 张歌手写真）。

### 2.4 全屏歌词：占满整个屏幕，专辑封面与歌手写真轮播

- 在正在播放歌词页与沉浸歌词页均可点击 **「全屏歌词」** 进入新全屏模式；通过主进程 `BrowserWindow.setFullScreen(true)` 真正占满整个显示器（实测 1920×1080，窗口全屏状态 true）。
- **背景轮播**：整屏背景在「当前专辑封面」与「歌手写真」之间每 6.5 秒自动淡入淡出切换，配缓慢 Ken Burns 缩放与深色渐变遮罩；左上显示专辑封面卡片与歌曲/歌手/专辑信息，左下显示当前背景类别与序号（如「专辑封面 · 1 / 4」→「歌手写真 1 · 2 / 4」）。多张图片在打开时预加载；切换歌曲时自动更新封面、写真与背景。
- 全屏歌词版式：左侧专辑封面信息，右侧超大滚动歌词（当前句高亮放大、邻近句提亮、上下淡出、译文副行）；底部保留上一首/播放暂停/下一首、可拖动进度条与时间；点击任一句歌词跳转，顶部保留单圈刷新按钮，可重新联网刷新歌词、封面与歌手写真。
- 退出与层级：顶部「退出全屏歌词」或 `Esc` 首先退出全屏歌词并恢复窗口；若从沉浸歌词进入则回到沉浸歌词，再按 `Esc` 才退出沉浸层；若从正在播放进入则回到正在播放。Space 仍可播放/暂停。

![全屏歌词：周杰伦《夜曲》专辑与歌手写真轮播](docs/shots/51-full-lyrics-v13.png)

### 2.5 收藏 / 最近播放 / 本地音乐 / 我的下载：勾选全选与批量删除

- 四个页面全部新增多选能力：每行首列复选框、表头全选复选框、顶部批量工具栏（全选、已选数量、取消选择、删除所选（N））。
- **我的收藏**：每行右侧新增取消收藏垃圾桶；勾选后可批量取消收藏，实时更新侧栏计数与红心。
- **最近播放**：每行新增从最近记录移除的垃圾桶；可单删、批量删除所选或清空全部；删除当前续播记录时同步清理最后播放进度。
- **本地音乐**：我的导入（本机音频）可单删/批量删，只移出曲库并保留磁盘原文件；内置 8 首母带也可勾选移出，页面出现「恢复已移出的 N 首内置母带」可一键恢复（默认 8 首全在）。
- **我的下载**：每行新增删除按钮并支持批量删除；删除时逐个调用下载器 `deleteDownload`，用户下载音频文件与预载条目都从本机移除，同步清理收藏/最近记录与索引；页面显示下载品质与批量工具栏。
- 所有删除操作完成后都会持久化状态、重绘当前页面并显示数量提示；实测四页全选/取消、单首删除与批量删除全部通过。

![我的下载：全选与批量删除](docs/shots/53-downloads-select.png)

### 2.6 歌单曲目完整性核对

- 四个平台的歌单详情都会返回 `declaredCount`（平台声明的曲目数）与 `complete`（实际收集是否达到声明数量），并写入本地歌单库；歌单详情页新增完整度徽章与文案：
  - 完整：绿色「已收全 X / X 首」，并写明曲目列表全部展示并缓存在本机；
  - 未收全：琥珀色「已收 X / 原歌单 Y 首（可点刷新歌单补全）」。
- 本轮实测四平台代表歌单全部收全，数量与平台声明一致：网易云「热歌榜」**200 / 200**；QQ 音乐「百听不厌的周杰伦」**99 / 99**；酷我「终于等到周杰伦…」**177 / 177**；酷狗「周杰伦必听热歌…」**194 / 194**。网易云缺失曲目补齐改用 `v3/song/detail` 批量接口；酷我分页 `rn=100` 取全；酷狗每页 100 取全；QQ 单次详情取全量列表。
- 全网搜索仍为四平台各最多 120 首、共 480 首全部展示并按轮播交错；歌单搜索每平台 20 张共 80 张；在线歌手页按四平台结果筛选聚合（周杰伦 446~447 首，随平台结果略有浮动）。

### 2.7 延续 v1.2.0 与 v1.1.0 能力

- 全网深度搜索与 10 分钟磁盘缓存、「联网刷新」、离线旧缓存回退；四平台歌单搜索/链接导入/详情/播放全部/随机/刷新/移出；歌单库 `library/playlists.json` 清缓存保留。
- 精简侧栏、我的歌单主题精选、真实同步歌词（网易云/QQ 直取、跨平台兜底、翻译合并、点击跳转）、沉浸歌词、界面定制三组独立保存与恢复默认、设置页缓存/下载目录、下载完成通知、托盘隐藏与退出、作者微信二维码（贷后小富 浙江杭州）、高级网易云 Cookie。
- 内置 10 首无损热歌（6 首 Hi-Res 24bit：夜曲、晴天、稻香、七里香、青花瓷、光年之外、孤勇者、起风了、江南、演员）+ 8 首原创 24bit/96kHz 母带；完整下载引擎保留文件头嗅探、完整时长校验与 ffprobe 复核。
- 歌单详情与选择器截图：[全网歌单搜索](docs/shots/42-picker-online.png)、[导入歌单详情（已收全徽章）](docs/shots/44-imported-kuwo-playlist.png)、[全网搜索](docs/shots/40-online-search.png)、[在线歌手](docs/shots/41-online-artist.png)。

## 3. 架构与关键文件

```
src/app.js                  渲染层：播放器入口/音质菜单/全屏歌词与轮播/高清封面/刷新/多选批量/新设置/既有全部功能
src/index.html              底部播放栏（已移除旧入口）、正在播放刷新键、全屏歌词层、全屏歌词按钮、设置新卡片
src/styles.css              播放器精致化、音质弹出菜单、全屏歌词与背景轮播、选择列/批量栏、新设置组件、亮/暗主题
electron/main.cjs           新增：player:state 电源锁、window:setFullscreen 全屏控制、music:getTrackMedia、音质/播放设置保存、开机自启
electron/preload.cjs        新增 getTrackMedia、setPlayerState、window.setFullscreen/isFullscreen/onFullscreenChange
electron/online-service.cjs 新增：getTrackMedia / fetchArtistImages / upgradeCoverUrl、歌单完整度字段；既有全网搜索/歌单/缓存
electron/downloader.cjs     新增四档音质偏好 normalizeQualityTier，快速/慢速取链与下载按档位选择；缓存键含品质
electron/lyrics-service.cjs 同步歌词解析/翻译合并/缓存（沿用）
electron/music-service.cjs  四平台小批量搜索（取链/歌词/下载匹配用）、ffprobe、本地导入、音频嗅探（沿用）
electron/lx-engine.cjs + vendor/lx-allinone.js  聚合取链适配器（沿用）
assets/                     10 首预载 FLAC、8 首原创母带、11 张壁纸、品牌图标、作者微信名片
tests/                      backend(17) / ui(17) / perf / packaged / tray
docs/shots/                 全套界面截图（50~53 为 v1.3.0 新增）
release/                    JiuMusic-Setup-1.3.0.exe 与 win-unpacked
```

## 4. 测试与验证记录（2026-12-27）

- `tests/backend.test.mjs`：**17 / 17 PASS**（约 35s）
  - 既有 15 项全部回归：母带参数、四平台搜索/取流、真实下载 FLAC、本地导入、热歌包、歌词、目录迁移、四平台深度搜索 480 首、歌单搜索 80 张与链接解析、四平台歌单详情/导入/刷新/移出、清缓存保留歌单库；
  - 歌单详情新增断言 `complete === true` 且 `declaredCount === tracks.length`（200/99/177/194）；
  - 新增「音质偏好」：QQ《夜曲》medium=MP3 320k、standard=MP3 128k、high=无损 FLAC、lossless=无损且与 medium/standard URL 不同；
  - 新增「高清封面与歌手写真」：四平台最高清 URL 规则、QQ《晴天》封面 1200 + 歌手写真 1080/800 共 ≥2 张、slides 结构、二次读取缓存命中。
- `tests/ui.test.mjs`：**17 / 17 PASS**，控制台错误 **0**；[docs/ui-report.json](docs/ui-report.json)：既有 13 步（精简侧栏/歌单/歌词/在线播放/下载/下载库/已下载歌词/全网 480 首与歌单导入/界面定制/设置与目录/托盘/外观）全部回归，新增 4 步：
  1. 播放器精品化：默认中等 320k MP3、菜单切换标准 128k → 高品质 FLAC → 中等，高清封面/3 张歌手写真、单圈刷新、全屏歌词 1920×1080 true、背景 4 张自动轮播（专辑→歌手写真）、Esc 层级；
  2. 设置新增：8 张卡片、默认值、下载品质高品质存档并恢复、自动接播/翻译/字号/开机自启存档、字号 1.13 生效、电源锁播放中 true→关闭 false→开启 true、恢复默认；
  3. 收藏/最近/本地/下载：全选/取消/单删/批量删除、本地导入真实音频删除且磁盘原文件保留、内置母带移出 1 首再恢复 8 首、下载 10→9；
  4. 既有设置目录迁移/清缓存/托盘命令/最终外观与控制台零错误。
- `tests/perf.test.mjs`：通过；[docs/perf-report.json](docs/perf-report.json) 最新数据（errors=0，GPU 合成/光栅/2D canvas 开启）：后端直取最佳音质快取链首次 1003ms、命中 0.2ms；本地母带连续切歌 **11.6–15.1ms**；默认中等品质在线首播 **2568ms**；下一首 **1445ms（320k）**；播放器开合同步 JS 0.60 / 0.10ms。
- `tests/packaged.test.mjs`：**PASS**（发布包 `release/win-unpacked/啾音乐.exe`，首页启动、品牌、侧栏 5 路由、头像/设置/沉浸层、预载 10 首无损、控制台错误 0）。
- `tests/tray.test.mjs`：**PASS**（生产打包版关闭窗口隐藏到托盘、窗口/进程保留、可重新显示并正常退出；设置版本 1.3.0）。
- 安装包已静默升级本机桌面版至 **1.3.0** 并完成验机：版本、快捷方式、安装目录与发布包文件哈希一致；实际启动保留原有称呼、头像、背景与 10 首内置热歌，新设置默认值与新增接口均正确。

## 5. 开发、测试与重新打包

```powershell
cd E:\deepseek工作区\code\sonora-desktop
$node = 'C:\deepseek\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
& $node --test tests\backend.test.mjs     # 后端 17 项
& $node tests\ui.test.mjs                 # 界面 17 步（临时 userData + SONORA_E2E_OFFSCREEN）
& $node tests\perf.test.mjs               # 性能
& $node tests\packaged.test.mjs           # 发布包 smoke
& $node tests\tray.test.mjs               # 生产打包版托盘
& $node node_modules\electron-builder\out\cli\cli.js --win nsis --x64   # 重新打包
Start-Process -FilePath (Resolve-Path 'release\JiuMusic-Setup-1.3.0.exe') -ArgumentList '/S' -Wait   # 静默升级
```

- 用户数据默认位置：`%APPDATA%\啾音乐`；下载：`downloads/`；缓存：`cache/`（`stream-cache.json`、`lyrics/`、`online/search`、`online/playlists`、`online/media`、`online/artists`）；导入歌单库：`library/playlists.json`；外观图片：`appearance/`；设置：`sonora-settings.json`。
- 自动化使用临时用户数据目录与 `SONORA_E2E=1`；开机自启在自动化环境只验证设置存档，真实注册在安装版 Windows 应用中生效。

## 6. 说明

- 在线检索、歌单搜索、歌单详情、封面与歌手写真依赖各平台公开接口当时返回；个别平台临时限流时其余平台照常展示，界面会标注并保留旧缓存供离线回看；歌单完整度以平台声明的 `trackCount/total` 与实际收集数量比对为准。
- 音质档位是「优先匹配」策略：目标档位没有完整可用流时按上述顺序降级到仍可完整播放的档位，界面与下载记录始终显示实际嗅探/探测到的编码与码率，试听片段自动剔除。
- 10 首内置热歌为构建阶段从公开聚合线路取得的完整文件；8 首原创母带为项目原创合成。聚合取链脚本来源 `https://github.com/pdone/lx-music-source`（`allinone/latest.js`，作者 pdone）；内部状态键与环境变量保留 `sonora` 前缀用于兼容旧数据，界面品牌统一为啾音乐。
