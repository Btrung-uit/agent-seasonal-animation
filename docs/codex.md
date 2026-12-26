# Codex Seasonal Touches for Windows

Frost, snow dust, and the other seasonal effects are rendered in the Codex prompt composer. The adapter uses the existing Canvas engine through Chrome DevTools Protocol (CDP). It does not require a WPF overlay or changes to the installed application package.

## Requirements

- Windows with the Codex desktop app and its `chatgpt-desktop.exe` execution alias.
- Node.js 22 or later.
- A checkout of this repository. The compiled Canvas bundle is included.

## Start

1. Save current work and fully exit Codex, including its tray process if present.
2. Open PowerShell or Windows Terminal outside Codex and change to the repository directory.
3. Run:

   ```powershell
   npm run codex -- launch
   ```

The adapter launches the installed app with a loopback debugging endpoint and waits for a composer. It monitors newly opened renderer pages and reattaches after reloads. Keep this terminal open for that behavior. Winter is the default; saved preferences take precedence after the first run.

You can set the initial appearance explicitly:

```powershell
npm run codex -- launch --season winter --theme dark --intensity 0.8
```

Use the gear beside the effect to change settings in English, and the Show control to restore a hidden effect. The renderer stores only animation preferences in local storage. It reacts to the editor's text length locally to animate frost melting and snow clearing.

## Commands

| Command | Behavior |
| --- | --- |
| `npm run codex -- launch` | Start Codex if necessary, enable the effect, and watch its windows. |
| `npm run codex -- attach` | Enable the effect in an already debuggable Codex session. |
| `npm run codex -- watch` | Attach and keep monitoring renderer pages. |
| `npm run codex -- status` | Report whether a marked composer has the effect. |
| `npm run codex -- remove` | Remove the effect from detected renderers and mark it disabled. |

To stop watching, press Ctrl+C in the launcher terminal. To remove the effect immediately, run `remove` in a second terminal. To disable the debugging endpoint itself, fully exit Codex and launch it normally.

If the execution alias is unavailable, pass `--exe` followed by the full path to the installed `ChatGPT.exe`. The adapter checks `%APPDATA%\Codex\web\chatgpt-desktop\DevToolsActivePort` and the older `%APPDATA%\Codex\web\Codex\DevToolsActivePort` to discover the current endpoint.

## Verification and limitations

The composer marker `[data-codex-composer-root]` and the dedicated adapter were tested in the live Windows Codex package `26.1218.6710.0`. The adapter looks for a visible editable element within that marker and identifies the rounded input card. It mounts the sky on an unclipped wrapper when the input surface uses `overflow: auto`, while keeping frost on the rounded card. It does not inject into unrelated page targets.

Automated regression tests run against a local Chromium fixture with nested Codex composer markers, replacement composers, a separate unmarked page, and settings controls:

```powershell
npm run test:codex
npm run check
npm run test:inject
```

Live smoke testing confirmed the loopback DevTools endpoint, a single snow and frost canvas, animated frames, the actual 22px composer corner radius, the settings controls, and removal/re-attachment. The effect was visually inspected in Light Mode. Dark Mode and typing/clearing are covered by the Chromium fixtures. Codex updates can change the composer markup. CDP is an unofficial integration and exposes renderer debugging to local processes while enabled; close the app and launch normally when the endpoint is no longer required.
