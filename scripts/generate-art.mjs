import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const covers = path.join(root, 'assets', 'covers');
const avatars = path.join(root, 'assets', 'avatars');
fs.mkdirSync(covers, { recursive: true });
fs.mkdirSync(avatars, { recursive: true });

const W = 1024;
const wrap = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">\n<defs>${defs}</defs>\n${body}\n</svg>\n`;
const grain = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.14"/></feComponentTransfer><feBlend in="SourceGraphic" mode="overlay"/></filter>`;
const T = (x, y, text, size, fill, opts = {}) => `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-family="${opts.font || "Arial, 'Microsoft YaHei', sans-serif"}" font-weight="${opts.weight || 700}" letter-spacing="${opts.ls || 0}" opacity="${opts.op ?? 1}" text-anchor="${opts.anchor || 'start'}" ${opts.style ? `font-style="${opts.style}"` : ''}>${text}</text>`;

function cover(name, svg) {
  fs.writeFileSync(path.join(covers, name), svg, 'utf8');
}

/* 01 霓虹雨季 */
{
  const rain = Array.from({ length: 54 }, (_, i) => {
    const x = 40 + ((i * 97) % 940);
    const y = -60 + ((i * 173) % 720);
    const len = 34 + ((i * 41) % 90);
    const op = 0.06 + ((i * 13) % 16) / 100;
    return `<line x1="${x}" y1="${y}" x2="${x - len * 0.28}" y2="${y + len}" stroke="#bff7ff" stroke-width="${1 + (i % 3) * 0.5}" opacity="${op}"/>`;
  }).join('');
  const skyline = Array.from({ length: 22 }, (_, i) => {
    const w = 28 + ((i * 17) % 36);
    const h = 38 + ((i * 43) % 105);
    const x = i * 50 - 10;
    return `<rect x="${x}" y="${870 - h}" width="${w}" height="${h + 160}" fill="#031014" opacity="0.86"/><rect x="${x + 7}" y="${880 - h}" width="4" height="16" fill="#ffcf7b" opacity="0.5"/>`;
  }).join('');
  cover('neon-rain.svg', wrap(`
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#051b22"/><stop offset="0.5" stop-color="#0c3b45"/><stop offset="1" stop-color="#071217"/></linearGradient>
    <radialGradient id="sun" cx="0.45" cy="0.42" r="0.65"><stop offset="0" stop-color="#ffe7b0"/><stop offset="0.42" stop-color="#ffb36b"/><stop offset="0.72" stop-color="#ff6c48"/><stop offset="1" stop-color="#ff5e43" stop-opacity="0"/></radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4ffd0"/><stop offset="0.38" stop-color="#ffb36b"/><stop offset="0.7" stop-color="#ff6c48"/><stop offset="1" stop-color="#0f4b53"/></linearGradient>
    <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fd845d" stop-opacity="0"/><stop offset="0.6" stop-color="#fd845d" stop-opacity="0.3"/><stop offset="1" stop-color="#fd845d" stop-opacity="0"/></linearGradient>
    <radialGradient id="glow" cx="0.78" cy="0.46" r="0.6"><stop offset="0" stop-color="#ff8d5f" stop-opacity="0.48"/><stop offset="1" stop-color="#ff8d5f" stop-opacity="0"/></radialGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#bg)"/>
    <rect width="1024" height="1024" fill="url(#glow)"/>
    <circle cx="728" cy="432" r="330" fill="url(#sun)" opacity="0.86"/>
    <g opacity="0.5" fill="none" stroke="#ffd8a5">
      <circle cx="728" cy="432" r="300" stroke-width="1"/><circle cx="728" cy="432" r="350" stroke-width="1" opacity="0.5"/>
      <circle cx="728" cy="432" r="400" stroke-width="1" opacity="0.3"/>
    </g>
    <circle cx="728" cy="432" r="238" fill="none" stroke="url(#ring)" stroke-width="34"/>
    <circle cx="728" cy="432" r="238" fill="none" stroke="#fff5db" stroke-width="2" opacity="0.5" stroke-dasharray="3 11"/>
    <path d="M0 632 C260 572 520 636 1024 552 L1024 610 C680 676 320 620 0 700 Z" fill="url(#haze)"/>
    ${rain}
    <g opacity="0.9">${skyline}</g>
    <rect x="0" y="0" width="1024" height="1024" fill="none" stroke="#d8ff72" stroke-opacity="0.38" stroke-width="18"/>
    ${T(72, 116, 'SONORA ORIGINALS · 01', 19, '#d8ff72', { ls: 3.4 })}
    ${T(64, 838, '霓虹雨季', 104, '#f7f4ea', { weight: 800, ls: 2 })}
    ${T(70, 902, 'NEON RAIN AFTER DARK', 24, '#b7d6d3', { ls: 5.5, weight: 500 })}
    ${T(952, 952, '24 / 96', 20, '#ffcf9e', { anchor: 'end', ls: 2.5, weight: 500 })}
  `));
}

/* 02 午夜漫游 */
{
  const grid = [];
  for (let i = -10; i <= 10; i++) {
    grid.push(`<line x1="${512 + i * 28}" y1="650" x2="${512 + i * 195}" y2="1024" stroke="#ffc56e" stroke-width="1.4" opacity="${0.15 + (i % 3) * 0.05}"/>`);
  }
  for (let i = 0; i < 9; i++) {
    const y = 650 + Math.pow(i / 8, 2.2) * 378;
    grid.push(`<line x1="0" y1="${y}" x2="1024" y2="${y}" stroke="#ffc56e" stroke-width="1.3" opacity="0.22"/>`);
  }
  const stars = Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 137 + 53) % 990 + 15}" cy="${(i * 71 + 23) % 380 + 20}" r="${0.8 + (i % 3) * 0.7}" fill="#fff2dd" opacity="${0.3 + (i % 5) * 0.12}"/>`).join('');
  cover('midnight-drive.svg', wrap(`
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0624"/><stop offset="0.38" stop-color="#34124f"/><stop offset="0.62" stop-color="#b13b6d"/><stop offset="0.66" stop-color="#ff8a4c"/><stop offset="0.72" stop-color="#160d30"/><stop offset="1" stop-color="#08061a"/></linearGradient>
    <linearGradient id="sun2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.45" stop-color="#ffb44f"/><stop offset="1" stop-color="#ff4f8a"/></linearGradient>
    <radialGradient id="h" cx="0.5" cy="0.66" r="0.55"><stop offset="0" stop-color="#ff9455" stop-opacity="0.6"/><stop offset="1" stop-color="#ff9455" stop-opacity="0"/></radialGradient>
    <clipPath id="sunclip"><circle cx="512" cy="470" r="250"/></clipPath>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#sky)"/>
    ${stars}
    <rect width="1024" height="1024" fill="url(#h)"/>
    <circle cx="512" cy="470" r="250" fill="url(#sun2)"/>
    <g clip-path="url(#sunclip)" fill="#2a1048">
      <rect x="240" y="500" width="560" height="9"/><rect x="240" y="540" width="560" height="14"/>
      <rect x="240" y="586" width="560" height="20"/><rect x="240" y="638" width="560" height="28"/>
      <rect x="240" y="696" width="560" height="38"/>
    </g>
    <circle cx="512" cy="470" r="250" fill="none" stroke="#ffe6b0" stroke-opacity="0.4" stroke-width="2"/>
    <rect x="0" y="650" width="1024" height="374" fill="#0b0820"/>
    ${grid.join('')}
    <path d="M432 1024 L492 650 L532 650 L592 1024 Z" fill="#0b0820" stroke="#ffd07c" stroke-opacity="0.35" stroke-width="2"/>
    <line x1="512" y1="668" x2="512" y2="1000" stroke="#ffe6a8" stroke-width="4" stroke-dasharray="30 28" opacity="0.85"/>
    <rect x="0" y="0" width="1024" height="1024" fill="none" stroke="#ffcf8a" stroke-opacity="0.28" stroke-width="18"/>
    ${T(66, 118, '午夜漫游', 100, '#fff4e6', { weight: 800, ls: 3 })}
    ${T(72, 182, 'MIDNIGHT DRIVE', 31, '#ffc780', { font: 'Georgia, serif', style: 'italic', weight: 400, ls: 2 })}
    ${T(72, 238, '108 BPM · SYNTHWAVE', 19, '#d1b8e8', { ls: 3.6, weight: 500 })}
    ${T(952, 954, 'SIDE B / 02', 20, '#ffd597', { anchor: 'end', ls: 2.5, weight: 500 })}
  `));
}

/* 03 潮汐来信 */
{
  const envelope = `<g transform="translate(472 505) rotate(-9)"><rect x="-215" y="-142" width="430" height="284" rx="8" fill="#fffaf0" stroke="#113a57" stroke-width="5"/><path d="M-215 -142 L0 36 L215 -142" fill="none" stroke="#113a57" stroke-width="5" stroke-linejoin="round"/><path d="M-215 142 L-52 2 M215 142 L52 2" stroke="#113a57" stroke-width="5" opacity="0.7"/><circle cx="0" cy="34" r="40" fill="#ff7558"/><circle cx="0" cy="34" r="27" fill="none" stroke="#ffd9cb" stroke-width="2" stroke-dasharray="4 5"/><path d="M-30 86 H190 M-30 107 H120" stroke="#113a57" stroke-width="4" opacity="0.45"/></g>`;
  cover('tidal-letters.svg', wrap(`
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf4e4"/><stop offset="1" stop-color="#e9dcc4"/></linearGradient>
    <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#164f71"/><stop offset="1" stop-color="#09283f"/></linearGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#paper)"/>
    <circle cx="744" cy="284" r="150" fill="#ff7d5c"/>
    <circle cx="744" cy="284" r="108" fill="none" stroke="#ffd3ba" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="4 12"/>
    <path d="M0 640 C160 580 280 706 470 646 C660 586 800 676 1024 590 L1024 1024 L0 1024 Z" fill="#2d8790"/>
    <path d="M0 720 C190 650 330 780 540 706 C760 628 880 742 1024 680 L1024 1024 L0 1024 Z" fill="#155674"/>
    <path d="M0 806 C220 724 360 860 590 782 C800 710 900 802 1024 762 L1024 1024 L0 1024 Z" fill="url(#deep)"/>
    <path d="M0 892 C200 836 380 920 600 860 C820 800 930 888 1024 852 L1024 1024 L0 1024 Z" fill="#071d30"/>
    <g fill="none" stroke="#fff4df" stroke-width="3" opacity="0.55">
      <path d="M40 672 C190 610 290 730 470 678 M560 734 C720 676 840 734 990 676"/>
      <path d="M100 846 C260 790 380 860 552 810 M660 828 C790 790 870 842 960 814"/>
    </g>
    <g transform="translate(90 380)" opacity="0.9">
      <path d="M0 0 L210 -70 L165 46 L54 12 L26 88 Z" fill="#fffaf0" stroke="#113a57" stroke-width="5" stroke-linejoin="round"/>
      <path d="M210 -70 L54 12 L92 42" fill="none" stroke="#113a57" stroke-width="4"/>
    </g>
    ${envelope}
    <g transform="translate(900 590) rotate(7)"><rect x="-52" y="-34" width="104" height="68" rx="4" fill="none" stroke="#ff7d5c" stroke-width="4" stroke-dasharray="7 5"/><circle cx="0" cy="0" r="14" fill="#ff7d5c"/></g>
    ${T(66, 152, '潮汐来信', 108, '#103750', { weight: 800, ls: 3 })}
    ${T(74, 220, 'Letters from the tide', 36, '#1e6578', { font: 'Georgia, serif', style: 'italic', weight: 400 })}
    ${T(74, 274, 'DREAM POP · 76 BPM', 19, '#526a73', { ls: 4, weight: 600 })}
    ${T(952, 952, 'SEA MAIL / 03', 20, '#f5ead6', { anchor: 'end', ls: 2.5, weight: 600 })}
  `));
}

/* 04 云上电台 */
{
  const dots = Array.from({ length: 36 }, (_, i) => `<circle cx="${-56 + (i % 9) * 14}" cy="${-22 + Math.floor(i / 9) * 14}" r="3.4" fill="#213257" opacity="0.82"/>`).join('');
  const knobs = [0, 1, 2, 3].map(i => `<circle cx="${-84 + i * 56}" cy="102" r="18" fill="#213257"/><circle cx="${-84 + i * 56}" cy="102" r="11" fill="#ff7e63"/><line x1="${-84 + i * 56}" y1="102" x2="${-80 + i * 56}" y2="91" stroke="#fff3cf" stroke-width="3" stroke-linecap="round"/>`).join('');
  cover('cloud-radio.svg', wrap(`
    <linearGradient id="skyc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ba9ff"/><stop offset="0.55" stop-color="#b8ddff"/><stop offset="1" stop-color="#ffe4dc"/></linearGradient>
    <radialGradient id="cloudg" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff"/><stop offset="0.7" stop-color="#f6fbff"/><stop offset="1" stop-color="#d8ecff"/></radialGradient>
    <pattern id="check" width="64" height="64" patternUnits="userSpaceOnUse"><rect width="64" height="64" fill="#fff2df"/><rect width="32" height="32" fill="#183153"/><rect x="32" y="32" width="32" height="32" fill="#183153"/></pattern>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#skyc)"/>
    <g fill="url(#cloudg)">
      <ellipse cx="180" cy="740" rx="230" ry="96"/><ellipse cx="360" cy="700" rx="180" ry="110"/><ellipse cx="520" cy="748" rx="250" ry="96"/>
      <ellipse cx="850" cy="230" rx="180" ry="70"/><ellipse cx="780" cy="200" rx="100" ry="74"/><ellipse cx="900" cy="190" rx="95" ry="60"/>
    </g>
    <rect x="0" y="896" width="1024" height="128" fill="url(#check)"/>
    <g transform="translate(535 565) rotate(-6)">
      <line x1="120" y1="-190" x2="220" y2="-330" stroke="#213257" stroke-width="9" stroke-linecap="round"/><circle cx="222" cy="-334" r="15" fill="#ff7e63"/>
      <rect x="-270" y="-196" width="540" height="392" rx="46" fill="#f4ee72" stroke="#213257" stroke-width="12"/>
      <rect x="-236" y="-160" width="220" height="238" rx="28" fill="#fff8d6" stroke="#213257" stroke-width="8"/>
      <g transform="translate(-126 -42)">${dots}</g>
      <circle cx="-126" cy="-46" r="62" fill="none" stroke="#ff7e63" stroke-width="8" opacity="0.9"/>
      <rect x="18" y="-156" width="210" height="92" rx="16" fill="#213257"/><text x="36" y="-94" fill="#ffdf6d" font-family="'Courier New', monospace" font-weight="700" font-size="44" letter-spacing="4">84.0</text>
      <text x="36" y="-112" fill="#b8ddff" font-family="'Courier New', monospace" font-size="17" letter-spacing="2">FM · CLOUD RADIO</text>
      <g transform="translate(150 56)">${knobs}</g>
      <rect x="-44" y="194" width="88" height="26" rx="10" fill="#213257"/><rect x="-214" y="194" width="44" height="22" rx="10" fill="#213257"/><rect x="170" y="194" width="44" height="22" rx="10" fill="#213257"/>
      <path d="M-236 -12 H-196 M-236 12 H-196 M-236 36 H-196" stroke="#213257" stroke-width="6" stroke-linecap="round" opacity="0.35"/>
    </g>
    ${T(66, 150, '云上电台', 104, '#153157', { weight: 800, ls: 3 })}
    ${T(72, 212, 'Cloud Radio · 84.0 FM', 34, '#1f5d9b', { font: 'Georgia, serif', style: 'italic', weight: 400 })}
    ${T(72, 266, 'LO-FI AFTERNOON', 19, '#31587d', { ls: 4.2, weight: 700 })}
    <g transform="translate(820 388)" opacity="0.9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M0 0 C28 -30 52 -30 80 0 M18 20 C38 -2 56 -2 76 20 M34 40 C46 26 58 26 70 40"/></g>
    ${T(952, 952, 'ON AIR / 04', 20, '#f8f3e6', { anchor: 'end', ls: 2.5, weight: 600 })}
  `));
}

/* 05 琥珀时间 */
{
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2;
    const r1 = 244, r2 = i % 5 === 0 ? 276 : 262;
    return `<line x1="${Math.cos(a) * r1}" y1="${Math.sin(a) * r1}" x2="${Math.cos(a) * r2}" y2="${Math.sin(a) * r2}" stroke="#4a1b0b" stroke-width="${i % 5 === 0 ? 6 : 2.5}" opacity="0.72"/>`;
  }).join('');
  cover('amber-hours.svg', wrap(`
    <radialGradient id="amberbg" cx="0.7" cy="0.34" r="0.85"><stop offset="0" stop-color="#ffd27b"/><stop offset="0.32" stop-color="#e8792e"/><stop offset="0.68" stop-color="#762b17"/><stop offset="1" stop-color="#26100d"/></radialGradient>
    <radialGradient id="clockface" cx="0.4" cy="0.36" r="0.75"><stop offset="0" stop-color="#fff0c0"/><stop offset="0.55" stop-color="#f5a847"/><stop offset="1" stop-color="#b64c25"/></radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe6a8" stop-opacity="0.42"/><stop offset="1" stop-color="#ffe6a8" stop-opacity="0"/></linearGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#amberbg)"/>
    <polygon points="0,0 330,0 1024,760 1024,1024 690,1024 0,260" fill="url(#beam)" opacity="0.45"/>
    <g transform="translate(720 358)" opacity="0.95">
      <circle r="316" fill="#2b0e0a" opacity="0.28"/>
      <circle r="292" fill="none" stroke="#ffe8b2" stroke-width="2" opacity="0.5"/>
      <circle r="244" fill="url(#clockface)" stroke="#4a1b0b" stroke-width="7"/>
      <circle r="210" fill="none" stroke="#4a1b0b" stroke-width="1.5" opacity="0.28"/>
      ${ticks}
      <line x1="0" y1="0" x2="-94" y2="76" stroke="#3b140a" stroke-width="14" stroke-linecap="round"/>
      <line x1="0" y1="0" x2="120" y2="-130" stroke="#3b140a" stroke-width="9" stroke-linecap="round"/>
      <circle r="17" fill="#3b140a"/><circle r="7" fill="#ffd884"/>
    </g>
    <g fill="none" stroke="#ffd995" opacity="0.26" stroke-width="2"><path d="M0 760 C170 700 290 812 470 748 C660 680 820 770 1024 700"/><path d="M0 808 C220 744 340 852 560 786 C780 724 890 798 1024 760"/><path d="M0 856 C200 802 400 880 640 822 C830 776 920 840 1024 815"/></g>
    ${T(66, 154, '琥珀时间', 108, '#fff3dc', { weight: 800, ls: 3 })}
    ${T(72, 218, 'Amber hours', 38, '#ffd08a', { font: 'Georgia, serif', style: 'italic', weight: 400 })}
    ${T(72, 272, 'NEO-CLASSICAL · 68 BPM', 19, '#f1bd8a', { ls: 4, weight: 600 })}
    ${T(952, 952, 'SLOW DUSK / 05', 20, '#ffdcae', { anchor: 'end', ls: 2.5, weight: 500 })}
  `));
}

/* 06 玻璃花园 */
{
  const leaves = [
    [470, 310, 130, 42, -32, '#d8ff75'], [620, 410, 160, 48, 24, '#75f0dc'], [440, 530, 170, 52, 52, '#d8ff75'],
    [600, 650, 145, 45, -18, '#58cbb8'], [350, 430, 125, 35, -65, '#61dfcf'], [700, 560, 120, 34, 68, '#efffb5'],
  ].map(([x, y, rx, ry, rot, c]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${x} ${y})" fill="${c}" opacity="0.42" stroke="#f2ffd0" stroke-opacity="0.55" stroke-width="2"/>`).join('');
  const arches = [0, 1, 2].map(i => `<path d="M${270 + i * 68} 780 L${270 + i * 68} ${420 + i * 34} A${174 - i * 34} ${174 - i * 34} 0 0 1 ${618 - i * 68} ${420 + i * 34} L${618 - i * 68} 780 Z" fill="none" stroke="#dbff8d" stroke-width="${3 - i * 0.5}" opacity="${0.7 - i * 0.16}"/>`).join('');
  cover('glass-garden.svg', wrap(`
    <linearGradient id="gbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#05201e"/><stop offset="0.48" stop-color="#0a443c"/><stop offset="1" stop-color="#051412"/></linearGradient>
    <radialGradient id="g1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#e4ff85" stop-opacity="0.72"/><stop offset="0.5" stop-color="#7deacb" stop-opacity="0.25"/><stop offset="1" stop-color="#7deacb" stop-opacity="0"/></radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8ff75" stop-opacity="0.28"/><stop offset="0.5" stop-color="#5de3cf" stop-opacity="0.08"/><stop offset="1" stop-color="#104a42" stop-opacity="0.12"/></linearGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#gbg)"/>
    <circle cx="512" cy="480" r="440" fill="url(#g1)"/>
    <g transform="translate(0 10)">
      <path d="M250 770 L250 454 A262 262 0 0 1 774 454 L774 770 Z" fill="url(#glass)" stroke="#d8ff75" stroke-width="4" stroke-opacity="0.75"/>
      ${arches}
      ${leaves}
      <path d="M512 770 L512 330 M330 500 L694 500 M370 600 L654 600" stroke="#e9ffd0" stroke-width="2" opacity="0.28"/>
      <ellipse cx="512" cy="772" rx="300" ry="36" fill="#041a17" opacity="0.9"/>
      <ellipse cx="512" cy="760" rx="250" ry="18" fill="none" stroke="#d8ff75" stroke-width="2" opacity="0.4"/>
    </g>
    <g fill="#e6ffab" opacity="0.75"><circle cx="120" cy="180" r="2.5"/><circle cx="170" cy="300" r="2"/><circle cx="900" cy="210" r="2.5"/><circle cx="840" cy="130" r="2"/><circle cx="880" cy="700" r="2.2"/><circle cx="150" cy="620" r="2"/></g>
    <rect x="0" y="0" width="1024" height="1024" fill="none" stroke="#d8ff75" stroke-opacity="0.28" stroke-width="18"/>
    ${T(64, 128, '玻璃花园', 104, '#f3ffe8', { weight: 800, ls: 3 })}
    ${T(72, 186, 'GLASS GARDEN', 24, '#c7f7a4', { ls: 6.2, weight: 500 })}
    ${T(72, 902, 'FUTURE GARAGE · 118 BPM', 20, '#b7e4cc', { ls: 3.8, weight: 500 })}
    ${T(952, 952, 'SONORA ORIGINALS 06', 18, '#d8ff75', { anchor: 'end', ls: 2.2, weight: 500 })}
  `));
}

/* 07 星河入梦 */
{
  const stars = Array.from({ length: 115 }, (_, i) => {
    const x = (i * 193 + 47) % 1000 + 12;
    const y = (i * 137 + 71) % 760 + 12;
    const r = 0.7 + (i % 7) * 0.32;
    const op = 0.25 + (i % 9) * 0.075;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 11 === 0 ? '#ffd8a0' : '#e7ecff'}" opacity="${op}"/>`;
  }).join('');
  cover('stellar-lullaby.svg', wrap(`
    <linearGradient id="space" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#05071b"/><stop offset="0.48" stop-color="#15103c"/><stop offset="1" stop-color="#090816"/></linearGradient>
    <radialGradient id="neb1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#7766ff" stop-opacity="0.55"/><stop offset="1" stop-color="#7766ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ff8f72" stop-opacity="0.45"/><stop offset="1" stop-color="#ff8f72" stop-opacity="0"/></radialGradient>
    <radialGradient id="planet" cx="0.34" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff0c4"/><stop offset="0.4" stop-color="#ffb17d"/><stop offset="0.75" stop-color="#c165a0"/><stop offset="1" stop-color="#5c4cc1"/></radialGradient>
    <linearGradient id="orbit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3ac"/><stop offset="0.5" stop-color="#ffa084"/><stop offset="1" stop-color="#8c85ff"/></linearGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#space)"/>
    <circle cx="770" cy="260" r="330" fill="url(#neb1)"/><circle cx="260" cy="650" r="300" fill="url(#neb2)" opacity="0.6"/>
    ${stars}
    <g transform="translate(668 390) rotate(-24)">
      <ellipse rx="360" ry="112" fill="none" stroke="url(#orbit)" stroke-width="5" opacity="0.85"/>
      <ellipse rx="430" ry="142" fill="none" stroke="#a7a5ff" stroke-width="1.5" opacity="0.38"/>
      <circle cx="-330" cy="-60" r="14" fill="#d8ff75"/><circle cx="338" cy="68" r="9" fill="#ffb17d"/>
    </g>
    <circle cx="668" cy="390" r="190" fill="url(#planet)"/>
    <ellipse cx="735" cy="460" rx="205" ry="95" fill="#0b0b22" opacity="0.3" transform="rotate(-24 735 460)"/>
    <circle cx="668" cy="390" r="190" fill="none" stroke="#fff0d0" stroke-width="2" opacity="0.35"/>
    <path d="M160 360 L210 328 L266 350 L314 300 L360 322" fill="none" stroke="#e6dcff" stroke-width="1.6" opacity="0.5" stroke-dasharray="3 8"/>
    <circle cx="160" cy="360" r="4" fill="#fff"/><circle cx="314" cy="300" r="5" fill="#ffd39c"/>
    ${T(66, 856, '星河入梦', 108, '#f5f1ff', { weight: 800, ls: 3 })}
    ${T(72, 916, 'A lullaby for the stars', 35, '#c1b9ff', { font: 'Georgia, serif', style: 'italic', weight: 400 })}
    ${T(72, 144, '夜航星图 · 07', 22, '#d8ff75', { ls: 5.4, weight: 500 })}
    ${T(952, 960, '72 BPM · AMBIENT', 19, '#c0b4ff', { anchor: 'end', ls: 3.4, weight: 500 })}
  `));
}

/* 08 橘色日落 */
{
  const birds = [[150, 270], [202, 236], [252, 286]].map(([x, y]) => `<path d="M${x} ${y} q12 -13 24 0 q12 -13 24 0" fill="none" stroke="#57203f" stroke-width="3.4" stroke-linecap="round"/>`).join('');
  cover('tangerine-dusk.svg', wrap(`
    <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd687"/><stop offset="0.34" stop-color="#ffa25d"/><stop offset="0.62" stop-color="#ef5f63"/><stop offset="0.82" stop-color="#8a3263"/><stop offset="1" stop-color="#3c1d42"/></linearGradient>
    <radialGradient id="sund" cx="0.5" cy="0.46" r="0.56"><stop offset="0" stop-color="#fff6c7"/><stop offset="0.62" stop-color="#ffd675"/><stop offset="1" stop-color="#ffae5a"/></radialGradient>
    ${grain}
  `, `
    <rect width="1024" height="1024" fill="url(#dusk)"/>
    <circle cx="646" cy="446" r="262" fill="url(#sund)"/>
    <circle cx="646" cy="446" r="320" fill="none" stroke="#ffe7b3" stroke-width="2" opacity="0.35"/>
    <circle cx="646" cy="446" r="372" fill="none" stroke="#ffe7b3" stroke-width="1.4" opacity="0.2"/>
    ${birds}
    <path d="M0 658 C120 610 230 650 342 622 C480 586 560 672 710 636 C850 602 930 640 1024 610 L1024 1024 L0 1024 Z" fill="#9a3c62"/>
    <path d="M0 736 C120 690 232 730 384 702 C560 668 640 756 790 716 C900 686 960 718 1024 700 L1024 1024 L0 1024 Z" fill="#692c59"/>
    <path d="M0 816 C160 760 300 832 480 792 C660 752 780 846 1024 774 L1024 1024 L0 1024 Z" fill="#361b43"/>
    <path d="M560 1024 C520 900 660 860 610 796 C590 770 610 752 646 742 C584 768 570 800 590 834 C626 894 452 934 470 1024 Z" fill="#1e112f"/>
    <path d="M540 1024 C520 930 654 892 612 838" fill="none" stroke="#ffc46b" stroke-width="4" stroke-dasharray="20 18" opacity="0.8"/>
    <rect x="0" y="0" width="1024" height="1024" fill="none" stroke="#3c1d42" stroke-opacity="0.3" stroke-width="18"/>
    ${T(66, 154, '橘色日落', 108, '#35162f', { weight: 800, ls: 3 })}
    ${T(72, 216, 'TANGERINE DUSK', 27, '#54213f', { ls: 6.4, weight: 600 })}
    ${T(72, 270, 'INDIE POP · 100 BPM', 19, '#6b2c4e', { ls: 4, weight: 600 })}
    ${T(952, 956, 'HIGHWAY 08', 20, '#ffdba9', { anchor: 'end', ls: 3.2, weight: 500 })}
  `));
}

/* 音乐人头像式专辑封面 */
function avatar(name, { bg1, bg2, glow, ink, glyph, latin, accent }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <defs>
    <radialGradient id="a" cx="0.3" cy="0.22" r="0.92"><stop offset="0" stop-color="${glow}"/><stop offset="0.5" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></radialGradient>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity="0.85"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient>
    ${grain}
  </defs>
  <rect width="640" height="640" fill="url(#a)"/>
  <circle cx="490" cy="140" r="270" fill="url(#b)" opacity="0.4"/>
  <circle cx="110" cy="540" r="230" fill="none" stroke="${ink}" stroke-opacity="0.14" stroke-width="2"/>
  <circle cx="110" cy="540" r="280" fill="none" stroke="${ink}" stroke-opacity="0.1" stroke-width="2"/>
  <g opacity="0.2" fill="none" stroke="${ink}" stroke-width="2">
    <path d="M0 170 C150 120 270 220 430 168 C520 138 580 150 640 126"/>
    <path d="M0 205 C150 155 270 255 430 203 C520 173 580 185 640 161"/>
  </g>
  <text x="320" y="416" text-anchor="middle" fill="${ink}" opacity="0.94" font-family="'STZhongsong','SimSun','Microsoft YaHei',serif" font-size="292" font-weight="700">${glyph}</text>
  <text x="44" y="590" fill="${ink}" opacity="0.72" font-family="Arial, sans-serif" font-size="20" font-weight="600" letter-spacing="6">${latin}</text>
  <text x="596" y="590" text-anchor="end" fill="${ink}" opacity="0.6" font-family="'Courier New', monospace" font-size="18" letter-spacing="2">SONORA ARTIST</text>
  <rect x="22" y="22" width="596" height="596" rx="28" fill="none" stroke="${ink}" stroke-opacity="0.18" stroke-width="2"/>
  <rect width="640" height="640" fill="transparent" filter="url(#grain)" opacity="0.5"/>
</svg>`;
  fs.writeFileSync(path.join(avatars, name), svg, 'utf8');
}
avatar('lanyu.svg', { bg1: '#0a3c3b', bg2: '#06171d', glow: '#38b29b', ink: '#f4ffe9', glyph: '岚', latin: 'LANYU · 岚屿', accent: '#ff9a62' });
avatar('n30.svg', { bg1: '#3b145c', bg2: '#110826', glow: '#ff6c7a', ink: '#fff3dd', glyph: '北', latin: 'NORTH 30 · 北纬三十', accent: '#ffb968' });
avatar('linshen.svg', { bg1: '#0f3e68', bg2: '#071328', glow: '#61c8e8', ink: '#f2fbff', glyph: '林', latin: 'LINSHEN · 林深', accent: '#ffcf87' });
avatar('xiaoman.svg', { bg1: '#f6c84c', bg2: '#e7784d', glow: '#fff0a6', ink: '#2b1b3a', glyph: '满', latin: 'XIAOMAN FM · 小满电台', accent: '#ff5e6e' });

/* 搜索引擎占位图案与品牌图标 */
const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e4ff7a"/><stop offset="0.55" stop-color="#c2f04c"/><stop offset="1" stop-color="#8cd957"/></linearGradient>
    <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.38"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="136" fill="url(#lg)"/>
  <rect x="16" y="16" width="480" height="240" rx="136" fill="url(#sh)"/>
  <g fill="#0b1512">
    <rect x="128" y="212" width="44" height="88" rx="22"/>
    <rect x="196" y="140" width="44" height="232" rx="22"/>
    <rect x="264" y="172" width="44" height="168" rx="22"/>
    <rect x="332" y="104" width="44" height="304" rx="22"/>
  </g>
  <circle cx="358" cy="124" r="24" fill="#0b1512"/>
  <circle cx="358" cy="124" r="9" fill="#e4ff7a"/>
</svg>`;
fs.writeFileSync(path.join(root, 'assets', 'logo.svg'), logo, 'utf8');
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
fs.writeFileSync(path.join(root, 'build', 'icon.svg'), logo, 'utf8');

console.log('Artwork generated:', fs.readdirSync(covers).length, 'covers,', fs.readdirSync(avatars).length, 'avatars');
