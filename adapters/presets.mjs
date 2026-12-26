// Known client presets for adapters/cdp-inject.mjs.
// Paths are Windows-first; override anything from the CLI.

import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const home = os.homedir();
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
const codexProfiles = ['chatgpt-desktop', 'Codex'].map((name) => path.join(appData, 'Codex', 'web', name));
const codexProfile = codexProfiles.find((dir) => fs.existsSync(path.join(dir, 'DevToolsActivePort'))) || codexProfiles.find((dir) => fs.existsSync(dir)) || codexProfiles[0];

export const PRESETS = {
  antigravity: {
    label: 'Antigravity 2.x desktop',
    exe: [path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe')],
    userDataDir: path.join(appData, 'Antigravity'),
    pageMatch: '127.0.0.1',
    // The id literally contains a dot, so it needs an attribute selector.
    target: '[id="antigravity.agentSidePanelInputBox"]',
    card: '.surface-composer-card',
    input: null,
    // Antigravity ships its own Seasonal touches; hide it so the two do not stack.
    suppressCss:
      '[data-testid="holiday-snow-overlay"],[data-testid="holiday-frost-overlay"]{display:none !important;}',
    options: { above: 101, sidePad: 16 },
    verified: 'Selectors read from the live DOM of Antigravity 2.38.0 (Windows).',
  },

  codex: {
    label: 'Codex desktop app (Chromium shell)',
    exe: [
      path.join(localAppData, 'Microsoft', 'WindowsApps', 'chatgpt-desktop.exe'),
      'chatgpt-desktop.exe',
    ],
    userDataDir: codexProfile,
    pageMatch: '',
    target: '[data-codex-composer-root]',
    card: 'auto',
    input: null,
    suppressCss: '',
    options: { above: 101, sidePad: 16 },
    verified:
      'Selector and dedicated adapter tested in live OpenAI.Codex 26.1218.6710.0 on Windows. Prefer npm run codex for the dedicated adapter.',
  },

  dsh: {
    label: 'DeepSeek Harness desktop (Electron)',
    exe: [],
    userDataDir: path.join(appData, '@deepseek-ai', 'dsh-desktop'),
    pageMatch: '',
    target: '[data-composer-input]',
    card: 'auto',
    input: '[data-composer-input]',
    suppressCss: '',
    options: { above: 101, sidePad: 16 },
    verified:
      'Composer selector comes from the DSH client-plugin docs; the supported route for DSH is adapters/dsh (client plugin). Use this preset only as a CDP fallback.',
  },

  generic: {
    label: 'Any Chromium/Electron app',
    exe: [],
    userDataDir: '',
    pageMatch: '',
    target: 'textarea,[contenteditable="true"],[role="textbox"]',
    card: 'auto',
    input: null,
    suppressCss: '',
    options: { above: 101, sidePad: 16 },
    verified: 'Generic auto-detection; pass --selector/--card for anything specific.',
  },
};

export function resolvePreset(name) {
  const p = PRESETS[name];
  if (!p) {
    throw new Error(`unknown --app "${name}". Known: ${Object.keys(PRESETS).join(', ')}`);
  }
  return p;
}
