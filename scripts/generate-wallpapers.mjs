import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'assets', 'wallpapers');
fs.mkdirSync(outDir, { recursive: true });
const W = 1920, H = 1080;
const wrap = (name, defs, body) => fs.writeFileSync(path.join(outDir, name), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">\n<defs>${defs}</defs>\n${body}\n</svg>\n`, 'utf8');
const rnd = (i, n = 1000) => ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1 * n;

/* 1. 极光长夜 */
{
  const stars = Array.from({ length: 100 }, (_, i) => `<circle cx="${(rnd(i + 1) * 1900).toFixed(0)}" cy="${(rnd(i + 51) * 620).toFixed(0)}" r="${(0.7 + rnd(i + 9) * 1.6).toFixed(1)}" fill="#e9f3ff" opacity="${(0.25 + rnd(i + 2) * 0.55).toFixed(2)}"/>`).join('');
  wrap('aurora-night.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040713"/><stop offset="0.5" stop-color="#07162b"/><stop offset="1" stop-color="#030811"/></linearGradient>
    <linearGradient id="a1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8dffc0" stop-opacity="0"/><stop offset="0.35" stop-color="#7dffb4" stop-opacity="0.85"/><stop offset="0.65" stop-color="#3fd8d0" stop-opacity="0.7"/><stop offset="1" stop-color="#6f66ff" stop-opacity="0"/></linearGradient>
    <linearGradient id="a2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5d5cff" stop-opacity="0"/><stop offset="0.45" stop-color="#7b8cff" stop-opacity="0.7"/><stop offset="0.75" stop-color="#c98cff" stop-opacity="0.5"/><stop offset="1" stop-color="#5d5cff" stop-opacity="0"/></linearGradient>
    <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#102b3c"/><stop offset="1" stop-color="#030810"/></linearGradient>
    <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081826"/><stop offset="1" stop-color="#02050b"/></linearGradient>
    <filter id="blur1" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="34"/></filter>
    <filter id="blur2" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="60"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    ${stars}
    <g filter="url(#blur2)" opacity="0.85">
      <path d="M-120 390 C260 110 540 420 860 220 C1170 30 1470 300 2060 120 L2060 370 C1560 470 1260 240 880 470 C560 660 260 380 -120 620 Z" fill="url(#a1)"/>
      <path d="M-80 520 C360 300 640 560 1010 340 C1340 150 1660 420 2000 280 L2000 460 C1600 560 1340 380 1020 590 C660 820 340 560 -80 760 Z" fill="url(#a2)" opacity="0.7"/>
    </g>
    <g filter="url(#blur1)" opacity="0.5">
      <path d="M180 260 C520 80 760 300 1080 160 C1330 50 1600 180 1860 80" fill="none" stroke="#bbffd7" stroke-width="26" opacity="0.38"/>
    </g>
    <path d="M0 830 L210 720 L380 800 L560 675 L760 810 L930 735 L1120 830 L1300 710 L1490 810 L1680 705 L1920 820 L1920 1080 L0 1080 Z" fill="url(#m1)" opacity="0.92"/>
    <path d="M0 925 L180 850 L390 930 L600 820 L840 940 L1080 860 L1310 960 L1550 850 L1780 950 L1920 890 L1920 1080 L0 1080 Z" fill="url(#m2)"/>
    <g opacity="0.6" fill="#a4ffcf"><circle cx="240" cy="980" r="2"/><circle cx="510" cy="1010" r="1.6"/><circle cx="1300" cy="1000" r="2"/><circle cx="1660" cy="990" r="1.8"/></g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.5"/>
  `);
}

/* 2. 赤霞落日 */
{
  const stars = Array.from({ length: 45 }, (_, i) => `<circle cx="${(rnd(i + 3) * 1900).toFixed(0)}" cy="${(rnd(i + 77) * 330).toFixed(0)}" r="${(0.8 + rnd(i + 15) * 1.3).toFixed(1)}" fill="#ffe9d2" opacity="${(0.25 + rnd(i + 21) * 0.45).toFixed(2)}"/>`).join('');
  wrap('sunset-dunes.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#130b2b"/><stop offset="0.38" stop-color="#511c50"/><stop offset="0.66" stop-color="#d44a5a"/><stop offset="0.84" stop-color="#ff9960"/><stop offset="1" stop-color="#ffd487"/></linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.46" r="0.55"><stop offset="0" stop-color="#fff6c7"/><stop offset="0.55" stop-color="#ffd377"/><stop offset="1" stop-color="#ff9a5a"/></radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffd28b" stop-opacity="0.7"/><stop offset="1" stop-color="#ff9a5a" stop-opacity="0"/></radialGradient>
    <linearGradient id="d1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a94a5d"/><stop offset="1" stop-color="#57224e"/></linearGradient>
    <linearGradient id="d2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#64264f"/><stop offset="1" stop-color="#2a153d"/></linearGradient>
    <linearGradient id="d3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b163e"/><stop offset="1" stop-color="#100a20"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    ${stars}
    <circle cx="1220" cy="520" r="500" fill="url(#glow)"/>
    <circle cx="1220" cy="520" r="250" fill="url(#sun)"/>
    <circle cx="1220" cy="520" r="330" fill="none" stroke="#ffe2ae" stroke-opacity="0.28" stroke-width="2"/>
    <circle cx="1220" cy="520" r="410" fill="none" stroke="#ffe2ae" stroke-opacity="0.16" stroke-width="2"/>
    <g fill="none" stroke="#37194a" stroke-width="5" stroke-linecap="round" opacity="0.9">
      <path d="M340 330 q22 -22 44 0 q22 -22 44 0"/><path d="M440 280 q16 -16 32 0 q16 -16 32 0"/><path d="M800 220 q18 -18 36 0 q18 -18 36 0"/>
    </g>
    <path d="M0 720 C260 660 430 730 700 690 C980 648 1170 735 1500 690 C1700 662 1820 700 1920 676 L1920 1080 L0 1080 Z" fill="url(#d1)"/>
    <path d="M0 820 C260 745 480 840 760 790 C1040 740 1280 846 1560 790 C1740 754 1840 792 1920 772 L1920 1080 L0 1080 Z" fill="url(#d2)"/>
    <path d="M0 925 C320 840 560 955 900 892 C1230 830 1520 950 1920 870 L1920 1080 L0 1080 Z" fill="url(#d3)"/>
    <path d="M1120 1080 C1040 970 1360 930 1270 840 C1230 800 1280 772 1340 760 C1230 792 1206 830 1240 880 C1300 974 920 998 970 1080 Z" fill="#0d081b" opacity="0.9"/>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.45"/>
  `);
}

/* 3. 深海回声 */
{
  wrap('deep-echo.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#031522"/><stop offset="0.5" stop-color="#063545"/><stop offset="1" stop-color="#031019"/></linearGradient>
    <radialGradient id="g1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#6fe8ff" stop-opacity="0.55"/><stop offset="0.55" stop-color="#2ba3c9" stop-opacity="0.2"/><stop offset="1" stop-color="#2ba3c9" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#5c8cff" stop-opacity="0.35"/><stop offset="1" stop-color="#5c8cff" stop-opacity="0"/></radialGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="22"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.055"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1280" cy="510" r="520" fill="url(#g1)"/>
    <circle cx="300" cy="860" r="450" fill="url(#g2)"/>
    <g fill="none" stroke="#7be8ff" opacity="0.36">
      <circle cx="1280" cy="510" r="120" stroke-width="2"/><circle cx="1280" cy="510" r="210" stroke-width="2"/><circle cx="1280" cy="510" r="315" stroke-width="2"/><circle cx="1280" cy="510" r="430" stroke-width="2"/><circle cx="1280" cy="510" r="560" stroke-width="2"/>
    </g>
    <g fill="none" stroke-linecap="round" opacity="0.65">
      <path d="M-80 360 C240 240 420 470 760 330 C1040 214 1250 390 1540 300 C1720 245 1840 300 2020 260" stroke="#3ed2e6" stroke-width="3" opacity="0.5"/>
      <path d="M-80 430 C260 310 460 540 820 400 C1100 292 1310 460 1600 370 C1770 320 1870 360 2020 330" stroke="#8df3ff" stroke-width="2" opacity="0.4"/>
      <path d="M-80 780 C220 690 500 840 800 740 C1120 636 1380 800 1700 700 C1820 664 1880 686 2020 660" stroke="#5fcfe6" stroke-width="3" opacity="0.38"/>
      <path d="M-80 880 C280 780 520 920 860 830 C1180 744 1440 890 1760 800 C1860 772 1920 790 2020 770" stroke="#9bf4ff" stroke-width="2" opacity="0.32"/>
    </g>
    <g fill="#bff8ff" opacity="0.55">
      <circle cx="410" cy="250" r="4"/><circle cx="470" cy="180" r="2.4"/><circle cx="390" cy="140" r="2"/><circle cx="1640" cy="760" r="3.4"/><circle cx="1700" cy="690" r="2"/><circle cx="1560" cy="850" r="2.6"/><circle cx="980" cy="880" r="2"/><circle cx="240" cy="620" r="2.6"/>
    </g>
    <g filter="url(#b1)" opacity="0.3"><ellipse cx="500" cy="560" rx="340" ry="90" fill="#3fe0f0"/></g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.45"/>
  `);
}

/* 4. 樱雾微光 */
{
  wrap('sakura-mist.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1029"/><stop offset="0.42" stop-color="#4d2049"/><stop offset="0.76" stop-color="#b14d70"/><stop offset="1" stop-color="#f19a9c"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffe4da" stop-opacity="0.75"/><stop offset="0.5" stop-color="#ffb0bd" stop-opacity="0.28"/><stop offset="1" stop-color="#ffb0bd" stop-opacity="0"/></radialGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="46"/></filter>
    <filter id="b2"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1380" cy="420" r="520" fill="url(#glow)"/>
    <circle cx="1380" cy="420" r="170" fill="#ffe8db" opacity="0.88"/>
    <g filter="url(#b1)" opacity="0.65">
      <ellipse cx="320" cy="820" rx="520" ry="150" fill="#ffb7c8"/><ellipse cx="980" cy="900" rx="620" ry="160" fill="#d97aa6"/><ellipse cx="1620" cy="860" rx="480" ry="120" fill="#ffd0c4"/>
      <ellipse cx="480" cy="260" rx="420" ry="110" fill="#b27cff" opacity="0.55"/>
    </g>
    <g filter="url(#b2)" fill="#fff1ea" opacity="0.28">
      <ellipse cx="700" cy="700" rx="360" ry="48"/><ellipse cx="1360" cy="690" rx="280" ry="36"/><ellipse cx="1120" cy="790" rx="420" ry="40"/>
    </g>
    <g fill="#ffd9df" opacity="0.85">
      ${Array.from({ length: 42 }, (_, i) => { const x = 80 + rnd(i + 200) * 1760, y = 120 + rnd(i + 260) * 840, r = 3 + rnd(i + 300) * 7; return `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${r.toFixed(1)}" ry="${(r * 0.55).toFixed(1)}" transform="rotate(${(rnd(i + 11) * 180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" opacity="${(0.3 + rnd(i + 12) * 0.55).toFixed(2)}"/>`; }).join('')}
    </g>
    <path d="M0 980 C320 920 560 1000 860 958 C1180 912 1500 1004 1920 938 L1920 1080 L0 1080 Z" fill="#170d25" opacity="0.72"/>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.5"/>
  `);
}

/* 5. 琥珀黄昏 */
{
  wrap('amber-dusk.svg', `
    <radialGradient id="bg" cx="0.7" cy="0.42" r="0.9"><stop offset="0" stop-color="#ffd27c"/><stop offset="0.3" stop-color="#d77430"/><stop offset="0.62" stop-color="#6b2a1a"/><stop offset="1" stop-color="#1b0c0c"/></radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3a6" stop-opacity="0.35"/><stop offset="1" stop-color="#ffe3a6" stop-opacity="0"/></linearGradient>
    <linearGradient id="arc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe8b4" stop-opacity="0.9"/><stop offset="1" stop-color="#ff9d55" stop-opacity="0.25"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.065"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <polygon points="0,0 620,0 1920,960 1920,1080 1320,1080 0,420" fill="url(#beam)" opacity="0.42"/>
    <g fill="none" transform="translate(1380 480)">
      <circle r="380" fill="#ffd27b" opacity="0.2"/>
      <circle r="300" stroke="url(#arc)" stroke-width="30" opacity="0.72"/>
      <circle r="238" stroke="#ffecc3" stroke-width="2" opacity="0.45" stroke-dasharray="3 14"/>
      <circle r="160" stroke="#ffdf9f" stroke-width="2" opacity="0.4"/>
      <circle r="92" fill="#ffe4a8" opacity="0.55"/>
    </g>
    <g fill="none" stroke="#ffd595" opacity="0.32" stroke-width="2.2">
      <path d="M0 760 C300 690 520 790 820 720 C1120 650 1380 750 1700 680 C1800 660 1870 676 1920 664"/>
      <path d="M0 820 C300 750 560 850 870 780 C1180 710 1440 810 1760 740 C1840 724 1890 736 1920 730"/>
      <path d="M0 890 C320 822 600 912 920 848 C1240 784 1500 878 1810 816 C1870 804 1900 810 1920 806"/>
      <path d="M0 960 C350 890 640 976 980 918 C1320 860 1580 944 1920 892"/>
    </g>
    <g fill="#ffe4ad" opacity="0.5">
      <circle cx="260" cy="220" r="2.4"/><circle cx="330" cy="160" r="1.6"/><circle cx="180" cy="320" r="2"/><circle cx="560" cy="260" r="1.8"/><circle cx="1760" cy="920" r="2.4"/><circle cx="1680" cy="980" r="1.6"/>
    </g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.5"/>
  `);
}

/* 6. 星图航线 */
{
  const stars = Array.from({ length: 140 }, (_, i) => `<circle cx="${(rnd(i + 1) * 1900).toFixed(0)}" cy="${(rnd(i + 41) * 1060).toFixed(0)}" r="${(0.6 + rnd(i + 7) * 1.9).toFixed(1)}" fill="${i % 13 === 0 ? '#ffd39b' : '#e5ebff'}" opacity="${(0.25 + rnd(i + 5) * 0.6).toFixed(2)}"/>`).join('');
  wrap('star-map.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#04061a"/><stop offset="0.5" stop-color="#120f3c"/><stop offset="1" stop-color="#060713"/></linearGradient>
    <radialGradient id="n1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#7763ff" stop-opacity="0.6"/><stop offset="1" stop-color="#7763ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="n2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ff8b76" stop-opacity="0.45"/><stop offset="1" stop-color="#ff8b76" stop-opacity="0"/></radialGradient>
    <radialGradient id="pl" cx="0.34" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff0c5"/><stop offset="0.42" stop-color="#ffb07c"/><stop offset="0.78" stop-color="#bb62a2"/><stop offset="1" stop-color="#5747be"/></radialGradient>
    <linearGradient id="orb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3ae"/><stop offset="0.5" stop-color="#ff9f84"/><stop offset="1" stop-color="#8a82ff"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.05"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1500" cy="300" r="560" fill="url(#n1)"/><circle cx="380" cy="850" r="540" fill="url(#n2)" opacity="0.65"/>
    ${stars}
    <g transform="translate(1460 460) rotate(-22)">
      <ellipse rx="520" ry="160" fill="none" stroke="url(#orb)" stroke-width="5" opacity="0.82"/>
      <ellipse rx="630" ry="198" fill="none" stroke="#a5a3ff" stroke-width="2" opacity="0.34"/>
      <circle cx="-480" cy="-80" r="13" fill="#c8ff75"/><circle cx="500" cy="82" r="9" fill="#ffb17d"/>
    </g>
    <circle cx="1460" cy="460" r="250" fill="url(#pl)"/>
    <ellipse cx="1540" cy="540" rx="270" ry="120" fill="#0a0a22" opacity="0.32" transform="rotate(-22 1540 540)"/>
    <circle cx="1460" cy="460" r="250" fill="none" stroke="#fff0d0" stroke-width="2" opacity="0.32"/>
    <g fill="none" stroke="#ded6ff" stroke-width="2" opacity="0.48" stroke-dasharray="4 11">
      <path d="M240 300 L420 400 L360 590 L640 660 L840 560"/><path d="M640 660 L720 840 L960 900"/><path d="M420 400 L560 250 L790 320"/>
    </g>
    <g fill="#fff"><circle cx="240" cy="300" r="5"/><circle cx="420" cy="400" r="4"/><circle cx="360" cy="590" r="5"/><circle cx="640" cy="660" r="6" fill="#ffd59c"/><circle cx="840" cy="560" r="4"/><circle cx="720" cy="840" r="4"/><circle cx="960" cy="900" r="5" fill="#c8ff75"/><circle cx="560" cy="250" r="4"/><circle cx="790" cy="320" r="5" fill="#ffd59c"/></g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.45"/>
  `);
}

/* ============================ 亮色 / 白色系壁纸 ============================ */

/* 7. 奶白晨雾（亮色） */
{
  wrap('cream-mist.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="#fffdf8"/><stop offset="0.48" stop-color="#fff6ea"/><stop offset="0.8" stop-color="#fbe9d7"/><stop offset="1" stop-color="#fff7ee"/></linearGradient>
    <radialGradient id="warm" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffd7a6" stop-opacity="0.78"/><stop offset="0.55" stop-color="#ffe6c9" stop-opacity="0.35"/><stop offset="1" stop-color="#ffe6c9" stop-opacity="0"/></radialGradient>
    <radialGradient id="peach" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffb98a" stop-opacity="0.55"/><stop offset="1" stop-color="#ffb98a" stop-opacity="0"/></radialGradient>
    <linearGradient id="silk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.72"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="38"/></filter>
    <filter id="b2"><feGaussianBlur stdDeviation="78"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.045"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1540" cy="180" r="600" fill="url(#warm)" opacity="0.7"/>
    <circle cx="160" cy="980" r="560" fill="url(#peach)" opacity="0.55"/>
    <g filter="url(#b2)" opacity="0.8">
      <ellipse cx="480" cy="760" rx="620" ry="210" fill="#ffffff"/><ellipse cx="1430" cy="820" rx="560" ry="220" fill="#fff8ef"/><ellipse cx="1040" cy="250" rx="560" ry="150" fill="#fffdf9"/>
    </g>
    <g filter="url(#b1)" opacity="0.7" fill="#ffe8d2">
      <ellipse cx="1330" cy="470" rx="330" ry="120"/><ellipse cx="270" cy="360" rx="250" ry="80"/>
    </g>
    <g fill="none" stroke="#ffffff" stroke-linecap="round">
      <path d="M-80 700 C300 540 560 810 1020 640 C1370 512 1600 650 2020 520" stroke-width="86" opacity="0.55"/>
      <path d="M-80 830 C360 700 660 920 1100 780 C1430 680 1700 792 2020 690" stroke-width="34" opacity="0.66"/>
      <path d="M-80 900 C360 790 640 990 1100 860 C1450 765 1720 860 2020 780" stroke-width="8" opacity="0.8"/>
    </g>
    <g fill="#ffffff" opacity="0.9">
      <circle cx="1700" cy="420" r="7"/><circle cx="1756" cy="470" r="3.5"/><circle cx="1648" cy="470" r="3"/><circle cx="1800" cy="380" r="3"/><circle cx="420" cy="210" r="4"/><circle cx="480" cy="170" r="2.5"/>
    </g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.7"/>
  `);
}

/* 8. 初雪晴空（亮色） */
{
  wrap('snow-sky.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe7fb"/><stop offset="0.42" stop-color="#e8f4ff"/><stop offset="0.72" stop-color="#fbfdff"/><stop offset="1" stop-color="#e6f0fa"/></linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#fffdf4"/><stop offset="1" stop-color="#fff5dc" stop-opacity="0.6"/></radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe1f0"/></linearGradient>
    <linearGradient id="h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6fbff"/><stop offset="1" stop-color="#b6d2e6"/></linearGradient>
    <linearGradient id="h3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3f0fa"/><stop offset="1" stop-color="#9fc5df"/></linearGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="42"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.04"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <g filter="url(#b1)" opacity="0.85" fill="#ffffff">
      <ellipse cx="380" cy="250" rx="300" ry="58"/><ellipse cx="620" cy="300" rx="240" ry="48"/><ellipse cx="1540" cy="180" rx="320" ry="52"/><ellipse cx="1260" cy="360" rx="220" ry="36"/>
    </g>
    <circle cx="1330" cy="400" r="310" fill="url(#glow)"/>
    <circle cx="1330" cy="400" r="128" fill="url(#sun)"/>
    <circle cx="1330" cy="400" r="188" fill="none" stroke="#ffffff" stroke-opacity="0.8" stroke-width="2" stroke-dasharray="4 13"/>
    <circle cx="1330" cy="400" r="256" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="2"/>
    <path d="M0 800 C300 720 480 790 760 735 C1030 682 1280 772 1540 720 C1720 684 1840 716 1920 700 L1920 1080 L0 1080 Z" fill="url(#h1)" opacity="0.98"/>
    <path d="M0 870 C290 790 560 862 860 800 C1140 742 1410 842 1700 790 C1800 772 1880 790 1920 782 L1920 1080 L0 1080 Z" fill="url(#h2)"/>
    <path d="M0 960 C350 890 620 972 960 908 C1290 846 1580 948 1920 880 L1920 1080 L0 1080 Z" fill="url(#h3)"/>
    <g fill="#ffffff" opacity="0.95"><circle cx="260" cy="880" r="6"/><circle cx="520" cy="940" r="3"/><circle cx="1480" cy="910" r="5"/><circle cx="1640" cy="870" r="3.5"/><circle cx="780" cy="840" r="2.6"/></g>
    <g fill="#ffffff" opacity="0.8"><circle cx="240" cy="180" r="3"/><circle cx="760" cy="140" r="4"/><circle cx="980" cy="230" r="2.5"/><circle cx="1680" cy="300" r="3"/></g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.6"/>
  `);
}

/* 9. 樱粉纸笺（亮色） */
{
  wrap('blush-paper.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf6"/><stop offset="0.45" stop-color="#fff0ec"/><stop offset="0.8" stop-color="#ffe4e2"/><stop offset="1" stop-color="#fff7f2"/></linearGradient>
    <radialGradient id="p1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffc3c9" stop-opacity="0.72"/><stop offset="1" stop-color="#ffc3c9" stop-opacity="0"/></radialGradient>
    <radialGradient id="p2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffe0b8" stop-opacity="0.7"/><stop offset="1" stop-color="#ffe0b8" stop-opacity="0"/></radialGradient>
    <linearGradient id="pet" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="1" stop-color="#ffd6dc" stop-opacity="0.6"/></linearGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="45"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.045"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1580" cy="200" r="560" fill="url(#p1)"/>
    <circle cx="220" cy="920" r="540" fill="url(#p2)"/>
    <g filter="url(#b1)" opacity="0.9"><ellipse cx="980" cy="860" rx="720" ry="150" fill="#ffffff"/><ellipse cx="420" cy="280" rx="380" ry="110" fill="#fff8f4"/></g>
    <g fill="none" stroke="#ffcbd2" stroke-width="2" opacity="0.7">
      <path d="M0 760 C340 610 640 850 1020 700 C1360 566 1650 730 1920 620"/><path d="M0 830 C360 700 660 920 1060 780 C1400 660 1680 800 1920 710"/><path d="M0 900 C380 790 680 980 1100 850 C1430 748 1700 870 1920 790"/>
    </g>
    <g fill="url(#pet)" opacity="0.9">
      <ellipse cx="360" cy="330" rx="42" ry="22" transform="rotate(-28 360 330)"/><ellipse cx="430" cy="390" rx="32" ry="16" transform="rotate(24 430 390)"/>
      <ellipse cx="1430" cy="250" rx="46" ry="24" transform="rotate(18 1430 250)"/><ellipse cx="1510" cy="330" rx="30" ry="15" transform="rotate(-32 1510 330)"/>
      <ellipse cx="1180" cy="650" rx="38" ry="19" transform="rotate(-15 1180 650)"/><ellipse cx="1240" cy="720" rx="26" ry="13" transform="rotate(30 1240 720)"/>
      <ellipse cx="720" cy="270" rx="26" ry="13" transform="rotate(34 720 270)"/><ellipse cx="1740" cy="760" rx="34" ry="17" transform="rotate(-22 1740 760)"/>
    </g>
    <g fill="none" stroke="#ffffff" stroke-width="2.4" opacity="0.9">
      <circle cx="1500" cy="270" r="160"/><circle cx="1500" cy="270" r="225" stroke-dasharray="3 12"/><circle cx="380" cy="800" r="190"/>
    </g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.6"/>
  `);
}

/* 10. 薄荷白云（亮色） */
{
  wrap('mint-cloud.svg', `
    <linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#f7fffc"/><stop offset="0.45" stop-color="#e5f8f2"/><stop offset="0.8" stop-color="#d1f0ea"/><stop offset="1" stop-color="#f4fcfa"/></linearGradient>
    <radialGradient id="g1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.96"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#b9f0df" stop-opacity="0.62"/><stop offset="1" stop-color="#b9f0df" stop-opacity="0"/></radialGradient>
    <filter id="b1"><feGaussianBlur stdDeviation="40"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.04"/></feComponentTransfer></filter>
  `, `
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="1520" cy="330" r="540" fill="url(#g1)"/>
    <circle cx="260" cy="880" r="520" fill="url(#g2)"/>
    <g filter="url(#b1)" fill="#ffffff" opacity="0.95">
      <ellipse cx="430" cy="300" rx="320" ry="86"/><ellipse cx="720" cy="350" rx="270" ry="66"/><ellipse cx="1180" cy="720" rx="340" ry="80"/><ellipse cx="1520" cy="780" rx="300" ry="88"/><ellipse cx="1010" cy="170" rx="260" ry="48"/>
    </g>
    <g fill="none" stroke="#ffffff" stroke-linecap="round" opacity="0.9">
      <path d="M-80 780 C300 620 560 900 1040 730 C1400 602 1620 760 2020 640" stroke-width="54" opacity="0.62"/><path d="M-80 880 C340 760 640 980 1100 840 C1450 738 1720 840 2020 760" stroke-width="14" opacity="0.86"/><path d="M-80 940 C340 830 620 1020 1100 900 C1450 814 1710 900 2020 830" stroke-width="3.5" opacity="0.8"/>
    </g>
    <g fill="#ffffff" opacity="0.9"><circle cx="1540" cy="280" r="7"/><circle cx="1600" cy="230" r="3"/><circle cx="1470" cy="220" r="3.5"/><circle cx="1680" cy="420" r="2.6"/><circle cx="300" cy="540" r="3"/><circle cx="360" cy="600" r="2"/></g>
    <rect width="1920" height="1080" filter="url(#grain)" opacity="0.65"/>
  `);
}

console.log('Wallpapers generated:', fs.readdirSync(outDir).filter((f) => f.endsWith('.svg')).length);
