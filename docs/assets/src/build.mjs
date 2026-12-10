// 零依赖宣传素材生成器：直接从 src/renderer/index.html 抽取真实的 CSS、面板 DOM 与哈基米像素矩阵，
// 生成 README 头图 / 状态一览 / 社交封面（PNG，经本机 Chrome/Edge 无头截图）与 6 态动画 SVG。
//
// 用法：node docs/assets/src/build.mjs
// 可选：CHROME_PATH 指定浏览器路径。中间 HTML 写入系统临时目录，不在仓库里留任何依赖或缓存。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.resolve(HERE, '..');
const SRC_HTML = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aij-assets-'));

// ---------- 1. 从真实渲染层抽取素材 ----------
const STYLE = SRC_HTML.slice(SRC_HTML.indexOf('<style>') + 7, SRC_HTML.indexOf('</style>'));

function extractDivById(id) {
  const at = SRC_HTML.indexOf(`id="${id}"`);
  if (at < 0) throw new Error(`panel ${id} not found`);
  const open = SRC_HTML.lastIndexOf('<div', at);
  let i = open;
  let depth = 0;
  const re = /<\/?div\b/g;
  re.lastIndex = open;
  let m;
  while ((m = re.exec(SRC_HTML))) {
    depth += m[0] === '<div' ? 1 : -1;
    if (depth === 0) {
      i = SRC_HTML.indexOf('>', m.index) + 1;
      break;
    }
  }
  return SRC_HTML.slice(open, i);
}

function extractSvg(marker) {
  const at = SRC_HTML.indexOf(marker);
  if (at < 0) throw new Error(`svg ${marker} not found`);
  const open = SRC_HTML.lastIndexOf('<svg', at);
  const close = SRC_HTML.indexOf('</svg>', at) + 6;
  return SRC_HTML.slice(open, close);
}

const PANELS = Object.fromEntries(
  ['compact', 'active', 'toast', 'monitor', 'settings'].map((k) => [k, extractDivById(`panel-${k}`)])
);

// 哈基米 6 态（与渲染层完全同源的像素矩阵）
const CATS = {
  sleep: extractSvg('class="cat-svg compact-cat compact-cat-sleep g-sleep"'),
  think: extractSvg('class="cat-svg cat-mood cat-mood-thinking g-think"'),
  work: extractSvg('class="cat-svg cat-mood cat-mood-working g-work"'),
  multi: extractSvg('class="cat-svg cat-mood cat-mood-multi g-multi"'),
  done: extractSvg('class="cat-svg g-done"'),
  err: extractSvg('class="cat-svg g-err"'),
  idle: extractSvg('class="cat-svg compact-cat compact-cat-awake pet-idle"'),
};

// 动画规则：去掉 `.panel.active ` 前缀，保留原始节奏与关键帧
const ANIM_RULES = STYLE.split('\n')
  .filter((l) => l.trim().startsWith('.panel.active .'))
  .map((l) => l.trim().replace('.panel.active ', ''))
  .join('\n');
const KEYFRAMES = (() => {
  const out = [];
  const re = /@keyframes\s+(cat\w+|pet\w+)\s*\{/g;
  let m;
  while ((m = re.exec(STYLE))) {
    let depth = 0;
    let j = m.index;
    for (; j < STYLE.length; j++) {
      if (STYLE[j] === '{') depth++;
      else if (STYLE[j] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    out.push(STYLE.slice(m.index, j + 1).replace(/\s+/g, ' '));
  }
  return out.join('\n');
})();

// 把 cat svg 变成可嵌套的纯净 <svg>（去掉 24px 尺寸类与内联尺寸）
function nestCat(svg, { x, y, cell }) {
  const vb = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const [vx, vy, vw, vh] = vb;
  const cls = (svg.match(/class="([^"]+)"/) || [, ''])[1]
    .split(/\s+/)
    .filter((c) => !['cat-svg', 'compact-cat', 'compact-cat-sleep', 'compact-cat-awake', 'cat-mood',
      'cat-mood-thinking', 'cat-mood-working', 'cat-mood-multi'].includes(c))
    .join(' ');
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  // 统一把身体 y=0 对齐到 y + 1 格
  const px = x + vx * cell;
  const py = y + (vy + 1) * cell;
  return `<svg class="${cls}" x="${px}" y="${py}" width="${vw * cell}" height="${vh * cell}" viewBox="${vx} ${vy} ${vw} ${vh}" overflow="visible" shape-rendering="crispEdges">${inner}</svg>`;
}

const FONT = `"Segoe UI Variable Display", "Segoe UI Variable", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif`;
const MONO = `"JetBrains Mono", "SF Mono", "Cascadia Mono", Consolas, ui-monospace, monospace`;

// ---------- 2. 哈基米 6 态动画 SVG（zh / en） ----------
const PET_STATES = [
  { key: 'sleep', zh: ['打盹', '静置 3 分钟闭眼飘 z'], en: ['Nap', 'Idle 3 min, floating z'] },
  { key: 'think', zh: ['思考', '转耳 · 侧目 · 摆尾'], en: ['Thinking', 'Ear twitch, side glance'] },
  { key: 'work', zh: ['踩奶', '多步工具链连贯执行'], en: ['Kneading', 'Multi-step tool chain'] },
  { key: 'multi', zh: ['追星', '≥2 个对话并发'], en: ['Chasing', '2+ concurrent sessions'] },
  { key: 'done', zh: ['庆祝', '任务完成 · 像素红心'], en: ['Celebrate', 'Task done, pixel heart'] },
  { key: 'err', zh: ['异常', '飞机耳 · > < 眼'], en: ['Alert', 'Airplane ears, > < eyes'] },
];

function buildPetsSvg(lang) {
  const tileW = 276;
  const tileH = 232;
  const gap = 16;
  const cols = 3;
  const W = cols * tileW + (cols - 1) * gap;
  const H = 2 * tileH + gap;
  const cell = 10;
  const tiles = PET_STATES.map((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const tx = col * (tileW + gap);
    const ty = row * (tileH + gap);
    const catW = 15 * cell;
    const cx = tx + (tileW - catW) / 2;
    const cy = ty + 52;
    const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const [name, desc] = s[lang].map(esc);
    const idx = String(i + 1).padStart(2, '0');
    return `
  <g>
    <rect x="${tx + 0.5}" y="${ty + 0.5}" width="${tileW - 1}" height="${tileH - 1}" rx="22" fill="#050506" stroke="rgba(255,255,255,0.08)"/>
    <ellipse cx="${tx + tileW / 2}" cy="${cy + 104}" rx="92" ry="9" fill="url(#floor)"/>
    ${nestCat(CATS[s.key], { x: cx, y: cy, cell })}
    <text x="${tx + 22}" y="${ty + 190}" class="name">${name}</text>
    <text x="${tx + tileW - 22}" y="${ty + 190}" class="idx" text-anchor="end">${idx}</text>
    <text x="${tx + 22}" y="${ty + 212}" class="desc">${desc}</text>
  </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hakimi pixel pet: 6 animated states">
  <defs>
    <radialGradient id="floor" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#9B85E0" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#9B85E0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <style><![CDATA[
    .name { font: 600 17px ${FONT}; fill: #fff; letter-spacing: -0.01em; }
    .desc { font: 400 13px ${FONT}; fill: rgba(255,255,255,0.5); }
    .idx  { font: 500 12px ${MONO}; fill: rgba(196,181,253,0.55); }
    ${ANIM_RULES}
    ${KEYFRAMES}
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
  ]]></style>${tiles}
</svg>
`;
}

// ---------- 3. HTML 页面（用真实 CSS + 真实面板 DOM 渲染） ----------
const BASE_CSS = `
${STYLE}
html, body { width: auto !important; height: auto !important; overflow: visible !important; background: #000 !important; }
body { -webkit-font-smoothing: antialiased; }
.panel { position: relative !important; top: 0 !important; left: 0 !important; opacity: 1 !important;
  transform: none !important; transition: none !important; pointer-events: none !important; }
.freeze * { animation: none !important; }
.shell { position: relative; background: #000; flex-shrink: 0;
  box-shadow: inset 0 0 0 0.75px rgba(255,255,255,0.11); }
.shell > .panel { margin: 0; }
.dock { position: relative; width: 94px; height: 5px; background: #000; border-radius: 0 0 5px 5px;
  box-shadow: 0 2px 9px rgba(155,133,224,0.28), inset 0 0 0 0.5px rgba(155,133,224,0.24); }
.dock::before { content: ""; position: absolute; left: 20px; width: 54px; height: 2.4px; top: 1.5px; border-radius: 1.2px;
  background: rgba(155,133,224,0.18); }
.dock::after { content: ""; position: absolute; left: 24px; width: 46px; height: 2.4px; top: 1.5px; border-radius: 1.2px;
  background: linear-gradient(90deg, rgba(155,133,224,0), rgba(155,133,224,0.94) 28%, #e9d5ff 50%, rgba(155,133,224,0.94) 72%, rgba(155,133,224,0));
  box-shadow: 0 0 5px rgba(155,133,224,0.48); }
`;

const SPEC = { compact: [136, 32, 16], active: [188, 32, 16], toast: [316, 52, 26], monitor: [328, 148, 28], settings: [328, 186, 28] };

function shell(mode, { glow = false } = {}) {
  const [w, h, r] = SPEC[mode];
  const shadow = glow
    ? 'box-shadow: inset 0 0 0 0.75px rgba(255,255,255,0.12), 0 0 0 0.5px rgba(155,133,224,0.10), 0 18px 60px rgba(155,133,224,0.16);'
    : '';
  return `<div class="shell" style="width:${w}px;height:${h}px;border-radius:${r}px;${shadow}">${PANELS[mode]}</div>`;
}

// 统一的演示数据（与真实界面文案 / 计算规则一致）
const FILL_SCRIPT = `
<script>
  // 页面里不一定包含全部面板，缺失元素用哑对象兜底，保证后续数据照常填充
  const dummy = () => ({ textContent: '', className: '', style: {}, classList: { add() {} } });
  const $ = (id) => document.getElementById(id) || dummy();
  document.querySelectorAll('.panel').forEach((el) => el.classList.add('active'));
  $('compactQuota').textContent = '72%'; $('compactQuota').className = 'compact-pct tabular c-norm';
  $('activeLabel').textContent = 'Neon'; $('activeTimer').textContent = '00:42';
  $('toastTitle').textContent = 'Neon 任务完成'; $('toastSub').textContent = '5 步工具 · 用时 8.2 秒';
  $('monTitle').textContent = 'Antigravity 就绪'; $('monSub').textContent = '上次：Neon · 实时进度已连接';
  $('btnRefreshQuota').textContent = '刚刚';
  const bar = (p, f, r, pct, txt) => { $(p).textContent = pct + '%'; $(f).style.width = pct + '%';
    $(f).style.backgroundColor = '#9B85E0'; $(r).textContent = '· ' + txt;
    if (pct <= 20) { $(p).classList.add('is-crit'); } else { $(p).style.color = '#fff'; } };
  bar('agy5Pct', 'agy5Fill', 'agy5Reset', 72, '2时53分后');
  bar('agy7Pct', 'agy7Fill', 'agy7Reset', 41, '5天14时后');
  ['[data-set-form="float"]', '[data-set-autohide="true"]'].forEach((s) => {
    const el = document.querySelector(s); if (el) el.classList.add('on'); });
  ['btnToggleDone', 'btnToggleSound', 'btnToggleHook'].forEach((id) => $(id).classList.add('on'));
</script>`;

function page(body, css = '') {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>${BASE_CSS}${css}</style></head>
<body data-cat-work="working" data-cat-sleep="0">${body}${FILL_SCRIPT}</body></html>`;
}

// 大号像素哈基米（HTML 内联 SVG）
function bigCat(key, cell, extraAttrs = '') {
  const s = CATS[key];
  const vb = s.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const cls = (s.match(/class="([^"]+)"/) || [, ''])[1].replace('cat-svg', '').trim();
  const inner = s.slice(s.indexOf('>') + 1, s.lastIndexOf('</svg>'));
  return `<svg class="${cls}" ${extraAttrs} width="${vb[2] * cell}" height="${vb[3] * cell}" viewBox="${vb.join(' ')}" shape-rendering="crispEdges" overflow="visible">${inner}</svg>`;
}

const HERO_CSS = `
.canvas { position: relative; width: 1280px; height: 600px; overflow: hidden; background: #000; font-family: ${FONT}; }
.halo { position: absolute; left: 50%; top: -260px; width: 1100px; height: 700px; transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(155,133,224,0.20), rgba(155,133,224,0.06) 55%, rgba(0,0,0,0) 100%); }
.edge { position: absolute; left: 0; right: 0; top: 0; height: 1px;
  background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.14) 30%, rgba(255,255,255,0.14) 70%, rgba(255,255,255,0)); }
.grain { position: absolute; inset: 0; background-image: radial-gradient(rgba(255,255,255,0.045) 0.6px, transparent 0.7px);
  background-size: 22px 22px; mask-image: radial-gradient(ellipse 70% 60% at 50% 30%, #000 30%, transparent 80%); }
.island { position: absolute; left: 50%; top: 34px; transform: translateX(-50%); zoom: 2; }
.island .shell { box-shadow: inset 0 0 0 0.6px rgba(255,255,255,0.14), 0 10px 40px rgba(155,133,224,0.22); }
.cat { position: absolute; left: 50%; top: 168px; transform: translateX(-50%); filter: drop-shadow(0 0 28px rgba(155,133,224,0.35)); }
.floor { position: absolute; left: 50%; top: 322px; width: 360px; height: 26px; transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(155,133,224,0.30), rgba(155,133,224,0)); }
.title { position: absolute; left: 0; right: 0; top: 380px; text-align: center; color: #fff;
  font-size: 58px; font-weight: 650; letter-spacing: -0.035em; }
.title span { color: #c4b5fd; }
.tag { position: absolute; left: 0; right: 0; top: 458px; text-align: center; color: rgba(255,255,255,0.56);
  font-size: 20px; letter-spacing: -0.005em; }
.chips { position: absolute; left: 0; right: 0; top: 514px; display: flex; justify-content: center; gap: 10px; }
.chip { font: 500 13px ${MONO}; color: rgba(255,255,255,0.62); padding: 7px 13px; border-radius: 999px;
  background: rgba(255,255,255,0.04); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); }
.chip b { color: #c4b5fd; font-weight: 500; }
`;

function heroPage({ height = 600 } = {}) {
  const chips = ['<b>180Hz</b> spring motion', '<b>OLED</b> #000 shell', '<b>6</b> pixel-pet states', '<b>5h / 7d</b> quota'];
  return page(`
<div class="canvas" style="height:${height}px">
  <div class="halo"></div><div class="grain"></div><div class="edge"></div>
  <div class="island">${shell('active')}</div>
  <div class="cat">${bigCat('work', 14)}</div>
  <div class="floor"></div>
  <div class="title">Antigravity Island <span>Joule</span></div>
  <div class="tag">A pixel-sharp Dynamic Island for Google Antigravity on Windows 11</div>
  <div class="chips">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}</div>
</div>`, HERO_CSS + `
body * { animation-play-state: paused !important; }
`);
}

const STATES = {
  zh: {
    title: '一块胶囊，六种形态',
    sub: '同一个纯黑壳体由弹簧物理连续形变，尺寸为真实 CSS 像素。',
    rows: [
      ['00', '贴顶隐身', '94 × 5', '无操作自动收起，静止时动画循环休眠'],
      ['01', '空闲胶囊', '136 × 32', '哈基米 + 5h 剩余额度，≤20% 转柔红'],
      ['02', '运行胶囊', '188 × 32', '模型短名 + 本轮计时，猫咪随阶段换动作'],
      ['03', '同心通知', '316 × 52', '任务完成 / 异常时弹出，可一键前往'],
      ['04', '展开大卡', '328 × 148', '左键胶囊：5h / 7d 额度与重置倒计时'],
      ['05', '设置面板', '328 × 186', '右键胶囊或大卡：原位切入 4 行设置'],
    ],
  },
  en: {
    title: 'One capsule, six shapes',
    sub: 'A single pure-black shell morphs with spring physics. Sizes are real CSS pixels. (UI text is Simplified Chinese.)',
    rows: [
      ['00', 'Docked', '94 × 5', 'Hides at the top edge; render loop sleeps when still'],
      ['01', 'Idle pill', '136 × 32', 'Hakimi + 5h quota left, turns soft red at ≤20%'],
      ['02', 'Active pill', '188 × 32', 'Model short name + run timer, cat follows the phase'],
      ['03', 'Toast', '316 × 52', 'Pops on task done / error, one click to jump back'],
      ['04', 'Monitor card', '328 × 148', 'Left-click: 5h / 7d quota and reset countdown'],
      ['05', 'Settings', '328 × 186', 'Right-click: 4-row settings, in place'],
    ],
  },
};

const STATES_CSS = `
.sheet { width: 1040px; padding: 56px 64px 60px; background: #000; font-family: ${FONT}; position: relative; overflow: hidden; }
.sheet::before { content: ""; position: absolute; left: 50%; top: -220px; width: 900px; height: 520px; transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(155,133,224,0.13), rgba(155,133,224,0)); }
.h { position: relative; color: #fff; font-size: 30px; font-weight: 650; letter-spacing: -0.03em; }
.s { position: relative; color: rgba(255,255,255,0.5); font-size: 15px; margin-top: 8px; }
.rows { position: relative; margin-top: 36px; display: flex; flex-direction: column; }
.row { display: grid; grid-template-columns: 330px 1fr; align-items: center; gap: 24px; padding: 22px 0;
  border-top: 1px solid rgba(255,255,255,0.07); }
.meta { display: grid; grid-template-columns: 34px 1fr; row-gap: 5px; }
.idx { font: 500 12px ${MONO}; color: rgba(196,181,253,0.6); padding-top: 4px; }
.nm { color: #fff; font-size: 18px; font-weight: 600; letter-spacing: -0.01em; display: flex; align-items: baseline; gap: 10px; }
.dim { font: 500 12.5px ${MONO}; color: #c4b5fd; background: rgba(155,133,224,0.12); padding: 2px 7px; border-radius: 6px; }
.ds { grid-column: 2; color: rgba(255,255,255,0.5); font-size: 13.5px; line-height: 1.45; }
.stage-cell { display: flex; justify-content: center; align-items: center; }
.zoom { zoom: 1.5; display: flex; justify-content: center; }
.edge-line { position: relative; width: 100%; display: flex; justify-content: center; }
.edge-line::before { content: ""; position: absolute; left: 10%; right: 10%; top: 0; height: 1px;
  background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.16), rgba(255,255,255,0)); }
`;

function statesPage(lang) {
  const t = STATES[lang];
  const vis = ['dock', 'compact', 'active', 'toast', 'monitor', 'settings'];
  const rows = t.rows.map(([idx, nm, dim, ds], i) => {
    const v = vis[i];
    const inner = v === 'dock' ? '<div class="edge-line"><div class="dock"></div></div>' : shell(v);
    return `<div class="row"><div class="meta"><span class="idx">${idx}</span><span class="nm">${nm}<span class="dim">${dim}</span></span><span class="ds">${ds}</span></div>
      <div class="stage-cell"><div class="zoom" style="${v === 'dock' ? 'width:100%' : ''}">${inner}</div></div></div>`;
  }).join('');
  return page(`<div class="sheet freeze"><div class="h">${t.title}</div><div class="s">${t.sub}</div><div class="rows">${rows}</div></div>`, STATES_CSS);
}

const SOCIAL_CSS = `
.canvas { position: relative; width: 1280px; height: 640px; overflow: hidden; background: #000; font-family: ${FONT}; }
.halo { position: absolute; right: -180px; top: -140px; width: 900px; height: 900px;
  background: radial-gradient(closest-side, rgba(155,133,224,0.22), rgba(155,133,224,0.05) 60%, rgba(0,0,0,0)); }
.grain { position: absolute; inset: 0; background-image: radial-gradient(rgba(255,255,255,0.05) 0.6px, transparent 0.7px);
  background-size: 24px 24px; mask-image: radial-gradient(ellipse 50% 60% at 72% 45%, #000 20%, transparent 80%); }
.left { position: absolute; left: 88px; top: 0; bottom: 0; width: 600px; display: flex; flex-direction: column; justify-content: center; }
.eyebrow { font: 500 15px ${MONO}; color: #c4b5fd; letter-spacing: 0.02em; }
.title { margin-top: 18px; color: #fff; font-size: 68px; line-height: 1.02; font-weight: 650; letter-spacing: -0.04em; }
.title span { color: #c4b5fd; }
.tag { margin-top: 22px; color: rgba(255,255,255,0.56); font-size: 22px; line-height: 1.45; }
.foot { margin-top: 34px; font: 500 14px ${MONO}; color: rgba(255,255,255,0.4); }
.right { position: absolute; right: 70px; top: 0; bottom: 0; width: 520px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 42px; }
.island { zoom: 1.6; }
.island .shell { box-shadow: inset 0 0 0 0.6px rgba(255,255,255,0.14), 0 10px 40px rgba(155,133,224,0.20); }
.cat { filter: drop-shadow(0 0 26px rgba(155,133,224,0.35)); }
body * { animation-play-state: paused !important; }
`;

function socialPage() {
  return page(`
<div class="canvas">
  <div class="halo"></div><div class="grain"></div>
  <div class="left">
    <div class="eyebrow">WINDOWS 11 · GOOGLE ANTIGRAVITY</div>
    <div class="title">Antigravity<br>Island <span>Joule</span></div>
    <div class="tag">A 180Hz pure-black Dynamic Island with a pixel cat that naps, kneads and celebrates while your agent works.</div>
    <div class="foot">github.com/72joules/antigravity-island-joule</div>
  </div>
  <div class="right">
    <div class="island">${shell('toast')}</div>
    <div class="cat">${bigCat('done', 16)}</div>
  </div>
</div>`, SOCIAL_CSS);
}

// ---------- 4. 截图 ----------
function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  const hit = cands.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('未找到 Chrome / Edge，可设置 CHROME_PATH');
  return hit;
}

function shot(name, html, w, h, scale) {
  const file = path.join(TMP, `${name}.html`);
  fs.writeFileSync(file, html);
  const out = path.join(OUT, `${name}.png`);
  execFileSync(findChrome(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${path.join(TMP, 'profile')}`,
    `--force-device-scale-factor=${scale}`, `--window-size=${w},${h}`,
    '--virtual-time-budget=1500', '--default-background-color=000000ff',
    `--screenshot=${out}`, pathToFileURL(file).href,
  ], { stdio: 'ignore' });
  fs.writeFileSync(path.join(TMP, `${name}.keep.html`), html);
  console.log('png ', path.relative(ROOT, out));
}

fs.writeFileSync(path.join(OUT, 'hakimi-states.svg'), buildPetsSvg('zh'));
fs.writeFileSync(path.join(OUT, 'hakimi-states-en.svg'), buildPetsSvg('en'));
console.log('svg  docs/assets/hakimi-states.svg, hakimi-states-en.svg');

shot('hero', heroPage(), 1280, 600, 2);
shot('island-states', statesPage('zh'), 1040, 1180, 2);
shot('island-states-en', statesPage('en'), 1040, 1180, 2);
shot('social-preview', socialPage(), 1280, 640, 1);

if (process.argv.includes('--keep')) console.log('html ', TMP);
else fs.rmSync(TMP, { recursive: true, force: true });
