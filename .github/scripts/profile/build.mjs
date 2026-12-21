// No dependencies. Run from the repo root: node .github/scripts/profile/build.mjs
// PROFILE_DATE=YYYY-MM-DD overrides the date for previews.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./builds.json', import.meta.url), 'utf8'));
const ist = new Date(Date.now() + 5.5 * 3600e3);
const today = process.env.PROFILE_DATE || ist.toISOString().slice(0, 10);

// ---------- data ----------

async function fetchRepos(user) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'profile-builder' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const repos = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/users/${user}/repos?type=owner&per_page=100&page=${page}`, { headers });
    if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
    const batch = await res.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return new Map(repos.filter(r => !r.fork && !r.private).map(r => [r.name, r]));
}

const repos = await fetchRepos(cfg.user);

const BUILD_TOPICS = ['threejs', 'three-js', 'webgl', 'webgpu', 'react-three-fiber', 'game'];
const latest = [...repos.values()]
  .filter(r => r.topics?.some(t => BUILD_TOPICS.includes(t)))
  .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

const top = [...repos.values()]
  .filter(r => !r.archived && r.name !== cfg.user && r.name !== '.github')
  .sort((a, b) => b.stargazers_count - a.stargazers_count)
  .slice(0, cfg.top);

const RAMP = ' .:-=+*#%@';
const avatarRaw = readFileSync(new URL('./avatar.txt', import.meta.url), 'utf8').trimEnd().split(/\r?\n/);

function avatarRows(invert) {
  const g = avatarRaw.map(l => [...l]);
  const edge = (x, y) => y === 0 || x === 0 || y === g.length - 1 || x === g[y].length - 1;
  // El fondo es el carácter más frecuente en los bordes de la imagen.
  const count = {};
  g.forEach((row, y) => row.forEach((ch, x) => { if (edge(x, y)) count[ch] = (count[ch] || 0) + 1; }));
  const BG = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
  const stack = [];
  g.forEach((row, y) => row.forEach((ch, x) => { if (edge(x, y) && ch === BG) stack.push([x, y]); }));
  while (stack.length) {
    const [x, y] = stack.pop();
    if (g[y]?.[x] !== BG) continue;
    g[y][x] = null;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return g.map(row => row.map(ch => (ch === null ? ' ' : invert ? RAMP[RAMP.length - 1 - RAMP.indexOf(ch)] ?? ch : ch)).join(''));
}

function ago(iso) {
  const days = Math.round((Date.parse(today) - Date.parse(iso.slice(0, 10))) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

function age(born) {
  const [by, bm, bd] = born.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

// ---------- look ----------

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

const THEMES = {
  // Obsidiana, sangre, oro viejo y un destello arcano cian.
  dark: { bg: '#08060d', bg2: '#1a0b1c', fg: '#e8deea', dim: '#8d7f99', blood: '#ff2a4d', deep: '#6d0a26', gold: '#e6b85c', arc: '#4df3ff' },
  // Grimorio en pergamino.
  light: { bg: '#f1e9da', bg2: '#e4d5c0', fg: '#241820', dim: '#6f5f66', blood: '#a80f2b', deep: '#d9606f', gold: '#8a5a00', arc: '#006d80' },
};

const W = 900, TOP = 146, LH = 26, FS = 14, CW = 8.4, X = 40;
const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`;
const GOTHIC = `'UnifrakturCook', 'Old English Text MT', Luminari, 'Palatino Linotype', Georgia, serif`;

// ---------- lines ----------

const maxStars = Math.max(1, ...top.map(r => r.stargazers_count));
const cmd = text => ({ cmd: true, segs: [['☾ ', 'blood'], ['~ ', 'arc'], ['» ', 'dim'], [text, 'fg']] });
const out = (segs, bar) => ({ cmd: false, segs, bar });

const lines = [
  cmd('whoami'),
  out([[`${cfg.user}. developer. asado first, deploy later.`, 'fg']]),
  cmd('ls ~/relics --sort=stars'),
  ...top.map((r, i) => out(
    [[cut(r.name, 22).padEnd(24), i === 0 ? 'gold' : 'fg'], [' '.repeat(18), 'dim'], [`★ ${r.stargazers_count}`, 'gold']],
    { col: 24, ratio: r.stargazers_count / maxStars },
  )),
  ...(latest ? [cmd('summon --latest'), out([[cut(latest.name, 30) + '  ', 'blood'], [`shipped ${ago(latest.created_at)}`, 'dim']])] : []),
  cmd('which cli'),
  out([['auvryon.dev/cli', 'arc']]),
  cmd(''),
];

const H = TOP + lines.length * LH + 34;

// ---------- timeline ----------

const TYPE = 42, AFTER_CMD = 320, OUT_GAP = 90, START = 700;
let t = START;
const timeline = lines.map(line => {
  const total = line.segs.reduce((n, [s]) => n + s.length, 0);
  const steps = [];
  if (line.cmd) {
    const prompt = total - line.segs[3][0].length;
    for (let i = 0; i <= total - prompt; i++) steps.push([t + i * TYPE, prompt + i]);
    t += (total - prompt) * TYPE + AFTER_CMD;
  } else {
    steps.push([t, total]);
    t += OUT_GAP;
  }
  return steps;
});
const CYCLE = t + 200;

function keyTimes(times) {
  const ks = [0, ...times.map(ms => ms / CYCLE)];
  return ks.map((k, i) => (i === 0 ? 0 : Math.max(k, ks[i - 1] + 1e-5)).toFixed(5)).join(';');
}

const once = (attr, values, times) =>
  `<animate attributeName="${attr}" calcMode="discrete" dur="${CYCLE}ms" fill="freeze" values="${values.join(';')}" keyTimes="${keyTimes(times)}"/>`;

// ---------- svg ----------

function embers(c) {
  // Posiciones deterministas: el SVG no cambia entre builds sin motivo.
  return Array.from({ length: 26 }, (_, i) => {
    const x = (i * 137.5) % (W - 40) + 20, dur = 6 + (i % 7), r = 0.8 + (i % 3) * 0.6;
    return `<circle cx="${x.toFixed(1)}" cy="${H + 8}" r="${r}" fill="${i % 4 ? c.blood : c.gold}">
<animate attributeName="cy" from="${H + 8}" to="${TOP - (i % 5) * 20}" dur="${dur}s" begin="-${(i * 1.3).toFixed(1)}s" repeatCount="indefinite"/>
<animate attributeName="opacity" values="0;.8;0" dur="${dur}s" begin="-${(i * 1.3).toFixed(1)}s" repeatCount="indefinite"/></circle>`;
  }).join('');
}

function portrait(c, theme) {
  const x = 594, y = 138, w = 270, h = H - y - 30, cx = x + w / 2;
  const arch = (i) => `M${x + i} ${y + h - i}V${y + 130}Q${x + i} ${y + 40} ${cx} ${y + i}Q${x + w - i} ${y + 40} ${x + w - i} ${y + 130}V${y + h - i}Z`;
  const cols = Math.max(...avatarRaw.map(l => l.length));
  const aw = w - 36, cw = aw / cols;
  const lh = Math.min(cw * 2, (h - 90) / avatarRaw.length);
  const ay = y + h - 16 - avatarRaw.length * lh;
  const start = timeline[1][0][0];

  const art = avatarRows(theme === 'light').map((row, i) => {
    const s = row.trim(), lead = row.length - row.trimStart().length;
    if (!s) return '';
    return `<text x="${(x + 18 + lead * cw).toFixed(1)}" y="${(ay + (i + 0.8) * lh).toFixed(1)}" textLength="${(s.length * cw).toFixed(1)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve" opacity="0">${esc(s)}${once('opacity', [0, 1], [Math.min(start + i * 30, CYCLE - 1)])}</text>`;
  }).join('');

  return `<g clip-path="url(#arch-clip)">
<circle cx="${cx}" cy="${y + 118}" r="88" fill="url(#sun)"><animate attributeName="r" values="84;94;84" dur="5s" repeatCount="indefinite"/></circle>
<g font-family="${MONO}" font-size="${(lh * 0.95).toFixed(2)}" fill="${c.fg}">${art}</g>
<rect class="fx" x="${x}" width="${w}" height="2" fill="${c.arc}" opacity=".45"><animate attributeName="y" values="${y};${y + h}" dur="4.5s" repeatCount="indefinite"/></rect>
</g>
<clipPath id="arch-clip"><path d="${arch(0)}"/></clipPath>
<path d="${arch(0)}" fill="none" stroke="${c.gold}" stroke-width="1.5"/>
<path d="${arch(7)}" fill="none" stroke="${c.blood}" opacity=".5"/>
<path d="M${cx} ${y - 14}l7 14-7 14-7-14z" fill="${c.bg}" stroke="${c.gold}"/>`;
}

function terminalSvg(theme) {
  const c = THEMES[theme];
  const clips = [], texts = [], stops = [];

  lines.forEach((line, i) => {
    const y = TOP + i * LH + FS;
    const steps = timeline[i];
    const widths = [0, ...steps.map(([, n]) => (line.cmd ? X + n * CW + 1 : 580).toFixed(1))];
    clips.push(`<clipPath id="l${i}"><rect x="0" y="${y - FS - 4}" height="${LH}" width="0">${once('width', widths, steps.map(([ms]) => ms))}</rect></clipPath>`);
    let col = 0;
    const parts = line.segs.map(([s, role]) => {
      const x = X + col * CW;
      col += s.length;
      return s.trim() ? `<text x="${x.toFixed(1)}" y="${y}" fill="${c[role]}" textLength="${(s.length * CW).toFixed(1)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${esc(s)}</text>` : '';
    });
    // Barra de poder: 16 runas, proporcional al repo con más estrellas.
    if (line.bar) {
      const filled = line.bar.ratio > 0 ? Math.max(1, Math.round(line.bar.ratio * 16)) : 0;
      for (let k = 0; k < 16; k++) {
        const bx = X + line.bar.col * CW + k * 8.4;
        parts.push(`<path d="M${(bx + 3).toFixed(1)} ${y - 11}h6l-3 12h-6z" fill="${k < filled ? c.blood : c.dim}" opacity="${k < filled ? 1 : 0.22}"/>`);
      }
    }
    texts.push(`<g clip-path="url(#l${i})">${parts.join('')}</g>`);
    steps.forEach(([ms, n]) => stops.push([ms, X + n * CW + 2, y - FS]));
  });

  const times = stops.map(s => s[0]);
  const cursor = `<rect x="-20" y="${TOP}" width="${CW}" height="${FS + 3}" fill="${c.blood}">
${once('x', [-20, ...stops.map(s => s[1].toFixed(1))], times)}${once('y', [TOP, ...stops.map(s => s[2])], times)}
<animate attributeName="fill-opacity" calcMode="discrete" dur="1.06s" repeatCount="indefinite" values="1;0" keyTimes="0;0.5"/></rect>`;

  const name = esc(cfg.user);
  const title = (fill, dx, extra = '') =>
    `<text x="${X + dx}" y="88" font-family="${GOTHIC}" font-size="62" font-weight="700" fill="${fill}"${extra ? ' class="fx" opacity="0"' : ' '}>${name}${extra}</text>`;
  const glitch = (dx) =>
    `<animate attributeName="opacity" calcMode="discrete" dur="6s" repeatCount="indefinite" values="0;.8;0;.6;0" keyTimes="0;.9;.92;.95;.97"/><animate attributeName="x" calcMode="discrete" dur="6s" repeatCount="indefinite" values="${X + dx};${X - dx}" keyTimes="0;.95"/>`;

  // Esquinas tipo HUD.
  const corners = [[14, 14, 1, 1], [W - 14, 14, -1, 1], [14, H - 14, 1, -1], [W - 14, H - 14, -1, -1]]
    .map(([x, y, sx, sy]) => `<path d="M${x} ${y + 34 * sy}V${y + 10 * sy}L${x + 10 * sx} ${y}H${x + 34 * sx}" fill="none" stroke="${c.gold}" stroke-width="2"/><circle cx="${x + 8 * sx}" cy="${y + 8 * sy}" r="2" fill="${c.blood}"/>`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${name}, developer, making red sun shine">
<style>@media (prefers-reduced-motion: reduce) { .fx { display: none } }</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.bg}"/><stop offset="1" stop-color="${c.bg2}"/></linearGradient>
<radialGradient id="sun"><stop offset="0" stop-color="${c.blood}"/><stop offset=".72" stop-color="${c.deep}" stop-opacity=".85"/><stop offset="1" stop-color="${c.deep}" stop-opacity="0"/></radialGradient>
<linearGradient id="rule"><stop offset="0" stop-color="${c.blood}"/><stop offset=".6" stop-color="${c.gold}"/><stop offset="1" stop-color="${c.gold}" stop-opacity="0"/></linearGradient>
${clips.join('')}<clipPath id="win"><rect width="${W}" height="${H}" rx="6"/></clipPath>
</defs>
<g clip-path="url(#win)">
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<g class="fx">${embers(c)}</g>
${title(c.arc, -3, glitch(-4))}${title(c.blood, 3, glitch(4))}${title(c.fg, 0)}
<text x="${X}" y="114" font-family="${MONO}" font-size="13" fill="${c.dim}">level ${age(cfg.born)} developer, making red sun shine</text>
<rect x="${X}" y="126" width="510" height="1.5" fill="url(#rule)"/>
${portrait(c, theme)}
<g font-family="${MONO}" font-size="${FS}">${texts.join('\n')}</g>
${cursor}
</g>
${corners}
</svg>
`;
}

// ---------- write ----------

mkdirSync('assets', { recursive: true });
writeFileSync('assets/terminal-dark.svg', terminalSvg('dark'));
writeFileSync('assets/terminal-light.svg', terminalSvg('light'));

console.log(`[profile] ${today} · top: ${top.map(r => r.name).join(', ')} · latest build: ${latest?.name ?? 'none'} · terminal cycle ${(CYCLE / 1000).toFixed(1)}s`);
