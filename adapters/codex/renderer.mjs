// This function runs inside the Codex renderer, with no Node or host privileges.
export function installCodexEffects(options = {}, installSnowScene, createSnowWorld) {
  const rootSelector = '[data-codex-composer-root]';
  const inputSelector = '[contenteditable="true"],textarea';
  const key = 'codex-seasonal-touches';
  const previous = window.__codexSeasonalTouches;
  if (previous) previous.destroy();

  const read = (name) => {
    try { return localStorage.getItem(`${key}.${name}`); } catch { return null; }
  };
  const write = (name, value) => {
    try { localStorage.setItem(`${key}.${name}`, value); } catch { /* storage unavailable */ }
  };
  if (options.enable) write('disabled', '0');
  let preferences = {};
  try { preferences = JSON.parse(read('settings') || '{}') || {}; } catch { /* invalid preference */ }
  const settings = { ...preferences, ...options.settings };
  let fx = null;
  let snow = null;
  let input = null;
  let card = null;
  let target = null;
  let timer = null;
  let observer = null;
  let interval = null;

  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 30 && rect.height > 10 && el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true });
  };
  const findComposer = () => {
    const inputs = [...new Set([...document.querySelectorAll(rootSelector)].flatMap((root) => [...root.querySelectorAll(inputSelector)]))].filter(visible);
    const editor = inputs.find((el) => el.contains(document.activeElement)) || (inputs.includes(input) ? input : inputs[0]);
    if (!editor) return null;
    const root = editor.closest(rootSelector);
    let surface = root;
    for (let el = editor.parentElement; el && root.contains(el); el = el.parentElement) {
      const style = getComputedStyle(el);
      if (parseFloat(style.borderTopLeftRadius) >= 6 && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && visible(el)) {
        surface = el;
        break;
      }
    }
    // The Codex input surface scrolls internally. Place the sky on a nearby
    // unclipped wrapper while keeping the frost and snow ridge on the card.
    let host = surface;
    const unclipped = (el) => {
      const style = getComputedStyle(el);
      return style.overflowX === 'visible' && style.overflowY === 'visible' && style.clipPath === 'none';
    };
    if (!unclipped(surface)) {
      const rect = surface.getBoundingClientRect();
      for (let el = surface.parentElement, depth = 0; el && depth < 5; el = el.parentElement, depth++) {
        const box = el.getBoundingClientRect();
        if (visible(el) && unclipped(el) && box.width <= rect.width + 80 && box.height <= rect.height + 120) {
          host = el;
          break;
        }
      }
    }
    return { editor, card: surface, target: host };
  };
  const unmount = () => {
    snow?.destroy();
    snow = null;
    fx?.destroy();
    fx = input = card = target = null;
  };
  const update = () => {
    if (read('disabled') === '1') { unmount(); return 'disabled'; }
    const composer = findComposer();
    if (!composer) { unmount(); return 'waiting'; }
    if (fx && input === composer.editor && card === composer.card && target === composer.target && fx.sky?.isConnected) return 'mounted';
    unmount();
    input = composer.editor;
    card = composer.card;
    target = composer.target;
    fx = window.SeasonalTouches.mount(target, {
      season: 'winter', theme: 'auto', fps: 30, above: 85,
      ...settings,
      input, card, ridgeBox: card, restoreChip: true, language: 'en', interactive: false,
      storageKey: `${key}.hidden`,
      onSettingsChange(next) {
        Object.assign(settings, next);
        write('settings', JSON.stringify(settings));
      },
    });
    snow = installSnowScene(fx, card, createSnowWorld);
    return 'mounted';
  };
  const schedule = () => {
    if (timer === null) timer = setTimeout(() => { timer = null; update(); }, 200);
  };
  const controller = {
    get status() { return fx ? 'mounted' : read('disabled') === '1' ? 'disabled' : 'waiting'; },
    get state() { return fx?.state || null; },
    get winterState() { return snow?.state || null; },
    get seasonalState() { return snow?.state || null; },
    destroy(disable = false) {
      if (disable) write('disabled', '1');
      clearTimeout(timer);
      clearInterval(interval);
      observer?.disconnect();
      document.removeEventListener('focusin', schedule);
      unmount();
      delete window.__codexSeasonalTouches;
    },
  };
  window.__codexSeasonalTouches = controller;
  observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { subtree: true, childList: true });
  interval = setInterval(update, 1000);
  document.addEventListener('focusin', schedule);
  return update();
}
