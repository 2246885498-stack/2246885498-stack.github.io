(() => {
  const root = document.documentElement;
  const themeButton = document.querySelector('#theme-toggle');
  const modes = [...document.querySelectorAll('[data-mode]')];
  const note = document.querySelector('#viz-note');
  const pauseButton = document.querySelector('#motion-toggle');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;

  function setTheme(theme) {
    root.dataset.theme = theme;
    const description = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
    themeButton.setAttribute('aria-label', description);
    themeButton.title = description;
    document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f6f8ff' : '#151833';
  }

  function setPause(value) {
    paused = value;
    const description = paused ? 'Play animation' : 'Pause animation';
    pauseButton.setAttribute('aria-label', description);
    pauseButton.title = description;
    pauseButton.classList.toggle('is-paused', paused);
    window.dispatchEvent(new CustomEvent('signal-pause', {detail: paused}));
  }

  let theme = 'light';
  try {
    if (localStorage.getItem('hu-shi-theme') === 'dark') theme = 'dark';
  } catch { /* The page still works when browser storage is unavailable. */ }
  setTheme(theme);
  themeButton.hidden = false;
  themeButton.addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem('hu-shi-theme', next); } catch {}
  });

  if (!document.querySelector('#packet-canvas').getContext('2d')) return;
  modes[0].parentElement.hidden = false;
  pauseButton.hidden = false;
  for (const button of modes) {
    button.addEventListener('click', () => {
      const mode = button.dataset.mode;
      const isTCP = mode === 'tcp';
      for (const option of modes) option.setAttribute('aria-pressed', String(option === button));
      document.querySelector('.instrument').dataset.protocol = mode;
      note.replaceChildren();
      const dot = document.createElement('i');
      dot.className = 'legend-dot';
      note.append(dot, isTCP ? 'TCP illustration · ordered byte stream' : 'UDP illustration · independent datagrams');
      window.dispatchEvent(new CustomEvent('signal-mode', {detail: mode}));
    });
  }
  pauseButton.addEventListener('click', () => setPause(!paused));
  reduced.addEventListener('change', event => setPause(event.matches));
  setPause(paused);
})();
