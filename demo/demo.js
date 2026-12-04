/* Demo wiring: mounts Seasonal Touches on the mock Antigravity composer and drives the panel. */
(() => {
  const { SeasonalTouches, holidayWindow } = window.SeasonalTouches;
  const q = new URLSearchParams(location.search);
  const html = document.documentElement;
  const app = document.getElementById('app');
  const composer = document.getElementById('composer');
  const $ = (id) => document.getElementById(id);

  const state = {
    season: q.get('season') || 'auto',
    theme: q.get('theme') || 'dark',
    intensity: Number(q.get('intensity') || 1),
    cornerRadius: q.get('radius') === null ? null : Number(q.get('radius')),
    hideButton: q.get('hide') !== '0',
    contextMenu: q.get('menu') !== '0',
    interactive: q.get('interact') !== '0',
    overlay: q.get('overlay') !== '0',
    restoreChip: q.get('chip') === '1',
    dateGate: q.get('gate') === '1',
  };
  if (q.get('panel') === '0') app.classList.add('no-panel');
  if (state.theme === 'light' || state.theme === 'dark') html.setAttribute('data-theme', state.theme);

  let fx = null;
  function remount() {
    if (fx) fx.destroy();
    fx = SeasonalTouches.mount('#antigravity', {
      card: '.surface-composer-card',
      season: state.season,
      theme: 'auto',
      intensity: state.intensity,
      cornerRadius: state.cornerRadius,
      hideButton: state.hideButton,
      contextMenu: state.contextMenu,
      interactive: state.interactive,
      overlay: state.overlay,
      restoreChip: state.restoreChip,
      dateGate: state.dateGate ? holidayWindow() : null,
      storageKey: q.get('persist') === '0' ? null : 'seasonal-touches.demo.hidden',
    });
    window.fx = fx;
    syncUi();
  }

  function syncUi() {
    for (const b of document.querySelectorAll('#seasonSeg button')) {
      b.setAttribute('aria-pressed', String(b.dataset.season === state.season));
    }
    for (const b of document.querySelectorAll('#themeSeg button')) {
      b.setAttribute('aria-pressed', String(b.dataset.theme === state.theme));
    }
    $('intVal').textContent = state.intensity.toFixed(1);
    $('intensity').value = String(state.intensity);
    $('radiusAuto').checked = state.cornerRadius === null;
    $('radius').disabled = state.cornerRadius === null;
    $('radiusVal').textContent = state.cornerRadius === null ? '自动' : `${state.cornerRadius}px`;
    if (state.cornerRadius !== null) $('radius').value = String(state.cornerRadius);
    $('optHide').checked = state.hideButton;
    $('optMenu').checked = state.contextMenu;
    $('optInteract').checked = state.interactive;
    $('optOverlay').checked = state.overlay;
    $('optChip').checked = state.restoreChip;
    $('optGate').checked = state.dateGate;
    if (fx) {
      $('seasonBadge').textContent = fx.state.season;
      $('settingSwitch').setAttribute('aria-checked', String(!fx.hidden));
    }
  }

  remount();
  if (q.get('warm')) fx.warmup(Number(q.get('warm')));
  if (q.get('text')) {
    composer.textContent = q.get('text');
    composer.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- panel ---------- */
  document.querySelector('#seasonSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.season = b.dataset.season;
    if (state.season === 'auto') fx.setSeason('auto');
    else fx.setSeason(state.season);
    syncUi();
  });

  document.querySelector('#themeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.theme = b.dataset.theme;
    html.setAttribute('data-theme', state.theme);
    syncUi();
  });

  $('intensity').addEventListener('input', (e) => {
    state.intensity = Number(e.target.value);
    $('intVal').textContent = state.intensity.toFixed(1);
    fx.o.intensity = state.intensity;
    fx._ensureParticles();
  });

  $('radius').addEventListener('input', (e) => {
    state.cornerRadius = Number(e.target.value);
    fx.setCornerRadius(state.cornerRadius);
    syncUi();
  });

  $('zIndex').addEventListener('input', (e) => {
    const z = Number(e.target.value);
    $('zVal').textContent = String(z);
    fx.setZIndex(z);
  });

  $('radiusAuto').addEventListener('change', (e) => {
    state.cornerRadius = e.target.checked ? null : Number($('radius').value);
    fx.setCornerRadius(state.cornerRadius);
    syncUi();
  });

  const bindToggle = (id, key) =>
    $(id).addEventListener('change', (e) => {
      state[key] = e.target.checked;
      remount();
      fx.warmup(2);
    });
  bindToggle('optHide', 'hideButton');
  bindToggle('optMenu', 'contextMenu');
  bindToggle('optInteract', 'interactive');
  bindToggle('optOverlay', 'overlay');
  bindToggle('optChip', 'restoreChip');
  bindToggle('optGate', 'dateGate');

  $('settingSwitch').addEventListener('click', () => {
    fx.toggle();
    syncUi();
  });

  $('panelBtn').addEventListener('click', () => {
    app.classList.toggle('no-panel');
  });

  /* ---------- composer behaviour ---------- */
  function send() {
    if (!composer.textContent.trim()) return;
    const chat = $('chat');
    const msg = document.createElement('div');
    msg.className = 'msg user';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = composer.textContent.trim();
    msg.appendChild(bubble);
    chat.appendChild(msg);
    composer.textContent = '';
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    chat.scrollTop = chat.scrollHeight;
  }

  $('sendBtn').addEventListener('click', send);
  composer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  });

  setInterval(() => {
    if (!fx) return;
    const s = fx.state;
    $('stateOut').textContent = JSON.stringify(s, null, 2);
    $('seasonBadge').textContent = s.season;
    $('settingSwitch').setAttribute('aria-checked', String(!s.hidden));
  }, 400);
})();
