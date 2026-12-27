"""
啾音乐应用图标生成器（与啾录屏 / 啾快传 / 啾链接同一产品家族风格）
- 橙红渐变圆角方形底，配色对齐桌面上另外三款产品图标
- 中央为粗圆角白色双八分音符音乐标识，小尺寸依然清晰
- 输出 build/icon.png（1024）、build/icon.ico（多尺寸）、assets/brand-icon.png（512）与品牌预览
运行：python scripts/build_brand_icon.py
"""
from pathlib import Path
import math, io, struct, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "source"
SRC.mkdir(parents=True, exist_ok=True)
BUILD, ASSETS, DOCS = ROOT / "build", ROOT / "assets", ROOT / "docs"
for d in (BUILD, ASSETS, DOCS):
    d.mkdir(parents=True, exist_ok=True)

# 其它三款产品的参考图标（来自其安装包图标资源；仅作家族风格对照与预览）
REF_KUAI = SRC / "ref-kuaichuan.png"
if not REF_KUAI.exists():
    candidate = Path(r"E:\deepseek工作区\jiukuaichuan\desktop\assets\icon.png")
    if candidate.exists():
        shutil.copyfile(candidate, REF_KUAI)

S = 1024
SS = 4
W = S * SS

def build_tile():
    """橙红渐变 + 大圆角方形（与同系列产品一致：铺满画布、圆角约 22%）"""
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / (S - 1)
    v = yy / (S - 1)
    top = np.array([255.0, 148.0, 70.0])     # 参考啾录屏 / 啾快传顶部取色
    mid = np.array([255.0, 110.0, 34.0])     # 参考啾链接中段取色
    bot = np.array([242.0, 72.0, 18.0])      # 底部略深的暖橙红
    t = v[..., None]
    base = np.where(t < 0.52, top + (mid - top) * (t / 0.52), mid + (bot - mid) * ((t - 0.52) / 0.48))
    # 左上柔光
    d = np.sqrt(((u - 0.26) / 0.82) ** 2 + ((v - 0.08) / 0.9) ** 2)
    glow = np.clip(1.0 - d, 0.0, 1.0) ** 2.0
    base = base + np.array([0.0, 22.0, 18.0]) * glow[..., None]
    # 右下轻微压暗（贴合参考图底部暖红）
    d2 = np.sqrt(((u - 0.88) / 0.9) ** 2 + ((v - 0.92) / 0.9) ** 2)
    shade = np.clip(1.0 - d2, 0.0, 1.0) ** 1.7
    base = base - np.array([6.0, 14.0, 8.0]) * shade[..., None]
    base = np.clip(base, 0, 255).astype(np.uint8)
    rgb = Image.fromarray(base, "RGB").convert("RGBA")
    # 高分辨率圆角蒙版：铺满画布，圆角半径 22.6%
    mask_big = Image.new("L", (W, W), 0)
    md = ImageDraw.Draw(mask_big)
    md.rounded_rectangle((0, 0, W - 1, W - 1), radius=int(0.226 * W), fill=255)
    mask = mask_big.resize((S, S), Image.LANCZOS)
    rgb.putalpha(mask)
    return rgb

def draw_music_mark():
    """在 4x 透明画布上绘制白色双八分音符；坐标基于 1024 设计稿"""
    layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    white = (255, 255, 255, 255)
    def sc(v): return v * SS
    def rounded_line(points, width):
        w = sc(width)
        pts = [(sc(x), sc(y)) for x, y in points]
        for a, b in zip(pts[:-1], pts[1:]):
            d.line([a, b], fill=white, width=int(w))
        r = w / 2.0
        for x, y in pts:
            d.ellipse((x - r, y - r, x + r, y + r), fill=white)
    def rotated_ellipse(cx, cy, rx, ry, deg):
        pts = []
        rad = math.radians(deg)
        c, s_ = math.cos(rad), math.sin(rad)
        for i in range(72):
            a = 2 * math.pi * i / 72
            px = rx * math.cos(a); py = ry * math.sin(a)
            pts.append((sc(cx + px * c - py * s_), sc(cy + px * s_ + py * c)))
        d.polygon(pts, fill=white)
    # 符干与横梁（粗圆角，接近同系列产品的白色图标笔画粗细）
    beam_w, stem_w = 78, 70
    rounded_line([(414, 726), (414, 300)], stem_w)          # 左符干（末端藏进符头）
    rounded_line([(750, 638), (750, 236)], stem_w)          # 右符干
    rounded_line([(414, 300), (750, 236)], beam_w)          # 顶部斜横梁
    # 两个倾斜的圆润符头
    rotated_ellipse(320, 730, 134, 96, -22)
    rotated_ellipse(662, 646, 134, 96, -22)
    return layer.resize((S, S), Image.LANCZOS)

master = Image.alpha_composite(build_tile(), draw_music_mark())
master.save(BUILD / "icon.png")
master.save(ASSETS / "brand-logo-full.png")
compact = master.resize((512, 512), Image.LANCZOS)
compact.save(ASSETS / "brand-icon.png")
for old in list(ASSETS.glob("brand-mark-*.png")) + list(ASSETS.glob("brand-glyph-*.png")):
    try: old.unlink()
    except Exception: pass

# 多尺寸 ICO（PNG 压缩条目，Vista+ 原生支持）
ico_sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
frames = [master.resize((sz, sz), Image.LANCZOS) for sz in ico_sizes]
payloads = []
for im in frames:
    buf = io.BytesIO(); im.save(buf, format="PNG"); payloads.append(buf.getvalue())
out = io.BytesIO(); out.write(struct.pack("<HHH", 0, 1, len(frames)))
offset = 6 + 16 * len(frames)
for im, data in zip(frames, payloads):
    w = 0 if im.width >= 256 else im.width; h = 0 if im.height >= 256 else im.height
    out.write(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(data), offset)); offset += len(data)
for data in payloads: out.write(data)
(BUILD / "icon.ico").write_bytes(out.getvalue())
# 兼容旧引用的同名 SVG（右侧音符造型的简洁矢量版）
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9446"/><stop offset=".52" stop-color="#ff6e22"/><stop offset="1" stop-color="#f24812"/></linearGradient></defs>
  <rect width="1024" height="1024" rx="231" fill="url(#g)"/>
  <g fill="#fff" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
    <path d="M432 735V300l342-64v412" fill="none" stroke-width="70"/>
    <path d="M432 300l342-64" fill="none" stroke-width="78"/>
    <ellipse cx="356" cy="770" rx="132" ry="96" transform="rotate(-22 356 770)" stroke="none"/>
    <ellipse cx="698" cy="686" rx="132" ry="96" transform="rotate(-22 698 686)" stroke="none"/>
  </g>
</svg>
'''
(BUILD / "icon.svg").write_text(svg, encoding="utf-8")
(ASSETS / "logo.svg").write_text(svg, encoding="utf-8")

# 品牌预览：与其它三款产品并排，以及小尺寸展示
preview = Image.new("RGBA", (1500, 700), (250, 246, 240, 255))
pd = ImageDraw.Draw(preview)
try:
    font = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 22)
    small = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 17)
except Exception:
    font = small = ImageFont.load_default()
cards = [
    (SRC / "ref-recorder.png", "啾录屏", "录制圆环标识"),
    (REF_KUAI, "啾快传", "快传箭头标识"),
    (SRC / "ref-link.png", "啾链接", "链接箭头标识"),
    (master, "啾音乐 · 全新", "双八分音符音乐标识"),
]
for i, (path, title, sub) in enumerate(cards):
    x = 62 + i * 350
    try:
        src_img = path if isinstance(path, Image.Image) else Image.open(path)
        ref = src_img.convert("RGBA").resize((210, 210), Image.LANCZOS)
        # 参考图透明底：垫一块同色柔光卡片便于观看
        preview.alpha_composite(ref, (x, 80))
    except Exception:
        pass
    fill = (196, 74, 26, 255) if i == 3 else (70, 60, 52, 255)
    pd.text((x + 4, 318), title, font=font, fill=fill)
    pd.text((x + 4, 356), sub, font=small, fill=(130, 118, 106, 255))
pd.line((62, 415, 1438, 415), fill=(228, 215, 202, 255), width=2)
x = 64
for sz in (16, 20, 24, 32, 48, 64, 96, 128):
    im = master.resize((sz, sz), Image.LANCZOS)
    preview.alpha_composite(im, (x, 470))
    x += sz + 32
# 大尺寸 160 展示在右侧
preview.alpha_composite(master.resize((160, 160), Image.LANCZOS), (1120, 466))
pd.text((64, 656), "啾音乐 · 多尺寸图标（16 / 20 / 24 / 32 / 48 / 64 / 96 / 128 / 160 · 16px 仍清晰可辨）", font=small, fill=(130, 118, 106, 255))
preview.convert("RGB").save(DOCS / "brand-preview.png")

ico = Image.open(BUILD / "icon.ico")
print("new icon generated:", (BUILD / "icon.png").stat().st_size, (BUILD / "icon.ico").stat().st_size, (ASSETS / "brand-icon.png").stat().st_size)
print("ico frames:", sorted(ico.info.get("sizes", [])))
