#!/usr/bin/env node
/**
 * Terminal edition of Seasonal Touches, for agent clients that have no DOM
 * (Codex CLI, Claude Code, any TUI). It cannot attach to the agent's own input
 * box, so it is a companion animation: run it in a split pane above the agent,
 * or use it as a "waiting" banner.
 *
 *   node adapters/terminal/terminal-snow.mjs --season winter --seconds 20
 *   node adapters/terminal/terminal-snow.mjs --season autumn --rows 6 --width 90
 *
 * Keys: any key thins the ridge (like typing does in the DOM version), q / Ctrl+C quits.
 */

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};

const SEASONS = {
  winter: { flake: [255, 255, 255], ridge: [236, 244, 255], glyphs: ['·', '•', '*'], label: 'snow' },
  spring: { flake: [255, 176, 208], ridge: [255, 205, 226], glyphs: ['❀', '•', '·'], label: 'petals' },
  summer: { flake: [200, 255, 130], ridge: [255, 236, 170], glyphs: ['✦', '·', '·'], label: 'fireflies' },
  autumn: { flake: [242, 160, 61], ridge: [214, 130, 60], glyphs: ['◆', '•', '~'], label: 'leaves' },
};
const season = SEASONS[opt('season', 'winter')] ? opt('season', 'winter') : 'winter';
const S = SEASONS[season];
const W = Math.max(20, Math.min(Number(opt('width', process.stdout.columns || 80)), 200));
const H = Math.max(2, Math.min(Number(opt('rows', 5)), 20));
const FPS = Math.max(4, Math.min(Number(opt('fps', 18)), 60));
const seconds = Number(opt('seconds', 0));
const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
const rgb = (c, s) => `\u001b[38;2;${c[0]};${c[1]};${c[2]}${s}\u001b[0m`;
const rand = (a, b) => a + Math.random() * (b - a);

const flakes = Array.from({ length: Math.round(W / 5) }, () => ({
  x: rand(0, W),
  y: rand(0, H),
  v: rand(0.18, 0.5),
  sw: rand(0.4, 1.2),
  ph: rand(0, 6.28),
  g: S.glyphs[Math.floor(Math.random() * S.glyphs.length)],
}));
const ridge = new Float32Array(W);
for (let x = 0; x < W; x++) ridge[x] = 0.55 + 0.3 * Math.sin(x * 0.21) + 0.2 * Math.sin(x * 0.07 + 1);

const out = process.stdout;
out.write('\n'.repeat(H + 1));
out.write('\u001b[?25l'); // hide cursor

let rows = 0;
function render(t) {
  const grid = Array.from({ length: H }, () => new Array(W).fill(' '));
  for (const f of flakes) {
    f.y += f.v;
    f.x += Math.sin(t * f.sw + f.ph) * 0.35;
    if (f.y >= H) {
      const c = Math.round(f.x);
      if (c >= 0 && c < W) ridge[c] = Math.min(1.8, ridge[c] + 0.12);
      f.y = -0.3;
      f.x = rand(0, W);
    }
    const r = Math.floor(f.y);
    const c = Math.round(f.x);
    if (r >= 0 && r < H && c >= 0 && c < W) grid[r][c] = f.g;
  }
  let buf = rows ? `\u001b[${rows}A` : '';
  for (let r = 0; r < H; r++) buf += `\u001b[2K${rgb(S.flake, grid[r].join(''))}\n`;
  let line = '';
  for (let x = 0; x < W; x++) line += BLOCKS[Math.max(0, Math.min(7, Math.round((ridge[x] / 1.8) * 8) - 1))];
  buf += `\u001b[2K${rgb(S.ridge, line)}\n`;
  rows = H + 1;
  out.write(buf);
}

function thin() {
  for (let x = 0; x < W; x++) ridge[x] = Math.max(0.15, ridge[x] * 0.74);
}

let frames = 0;
const start = Date.now();
const timer = setInterval(() => {
  render((Date.now() - start) / 1000);
  frames += 1;
  if (seconds && (Date.now() - start) / 1000 >= seconds) quit();
}, 1000 / FPS);

function quit() {
  clearInterval(timer);
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  out.write('\u001b[?25h'); // show cursor
  out.write(`\n\u001b[2Kseasonal-touches · ${S.label} · ${frames} frames · q to quit\n`);
  process.exit(0);
}

if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', (buf) => {
    const key = buf.toString();
    if (key === 'q' || key === '\u0003') quit();
    thin();
  });
}
process.on('SIGINT', quit);
