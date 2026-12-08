// The heads-up display is plain DOM over the canvas: a scoreboard with the clock,
// the controlled player's stamina bar, the shot-power meter that makes a charged
// shot telegraphed, a big centre banner for goals and the whistle moments, a
// one-line statistics strip while play runs, an event ticker along the bottom,
// the full-time statistics panel, and the title menu with its three difficulty
// levels. index.html owns the elements; this file only writes into them.
export function createHud() {
  const el = (id) => document.getElementById(id);
  const score = el('hud-score');
  const clock = el('hud-clock');
  const half = el('hud-half');
  const banner = el('hud-banner');
  const bannerTitle = el('hud-banner-title');
  const bannerSub = el('hud-banner-sub');
  const powerWrap = el('hud-power');
  const powerFill = el('hud-power-fill');
  const staminaFill = el('hud-stamina-fill');
  const activeName = el('hud-active');
  const statsStrip = el('hud-stats');
  const ticker = el('hud-ticker');
  const statsPanel = el('hud-stats-panel');
  const statsRows = el('hud-stats-rows');
  const menu = el('menu');
  const menuButtons = [...menu.querySelectorAll('[data-difficulty]')];
  let bannerTimer = null;
  let lastStatsLine = null;

  return {
    setScore(dawn, dusk) {
      score.textContent = `DAWN ${dawn} — ${dusk} DUSK`;
    },
    setClock(h, mm, ss) {
      half.textContent = h === 1 ? '1ST HALF' : '2ND HALF';
      clock.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    },
    /** A centre banner; stays until hidden when `seconds` is 0. */
    showBanner(title, sub = '', seconds = 2.2) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add('show');
      if (bannerTimer) clearTimeout(bannerTimer);
      if (seconds > 0) bannerTimer = setTimeout(() => banner.classList.remove('show'), seconds * 1000);
    },
    hideBanner() {
      if (bannerTimer) clearTimeout(bannerTimer);
      banner.classList.remove('show');
    },
    /** The charge meter: null hides it, 0..1 fills it. */
    setPower(v) {
      if (v === null) {
        powerWrap.classList.remove('show');
        return;
      }
      powerWrap.classList.add('show');
      powerFill.style.width = `${Math.round(v * 100)}%`;
      powerFill.style.background = v < 0.55 ? '#7bc47f' : v < 0.85 ? '#f2c94c' : '#e5534b';
    },
    setStamina(v) {
      staminaFill.style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
    },
    setActive(text) {
      activeName.textContent = text;
    },
    /** The live statistics strip (top right); hidden until a match is running. */
    setStatsVisible(visible) {
      statsStrip.classList.toggle('show', visible);
      if (!visible) lastStatsLine = null;
    },
    /** One compact line of match numbers, Dawn first, Dusk second. */
    setStatsLine(text) {
      if (text === lastStatsLine) return;
      lastStatsLine = text;
      statsStrip.textContent = text;
    },
    /** The event ticker: the latest thing that happened, in words. */
    pushEvent(text) {
      ticker.textContent = text;
      ticker.classList.add('show');
    },
    /** The full-time statistics panel: rows of [label, dawnValue, duskValue]. */
    showStatsPanel(rows) {
      statsRows.replaceChildren();
      for (const [label, dawnValue, duskValue] of rows) {
        const row = document.createElement('div');
        row.className = 'srow';
        const d = document.createElement('span');
        d.className = 'sv dawn';
        d.textContent = dawnValue;
        const l = document.createElement('span');
        l.className = 'sl';
        l.textContent = label;
        const u = document.createElement('span');
        u.className = 'sv dusk';
        u.textContent = duskValue;
        row.append(d, l, u);
        statsRows.append(row);
      }
      statsPanel.classList.add('show');
    },
    hideStatsPanel() {
      statsPanel.classList.remove('show');
    },
    /** The title menu; `selected` names the difficulty in force. */
    showMenu(selected) {
      for (const b of menuButtons) b.classList.toggle('selected', b.dataset.difficulty === selected);
      menu.classList.add('show');
    },
    hideMenu() {
      menu.classList.remove('show');
    },
    /** Marks a different difficulty as the one in force, menu open or not. */
    markDifficulty(selected) {
      for (const b of menuButtons) b.classList.toggle('selected', b.dataset.difficulty === selected);
    },
    /** Clicks on the menu's difficulty buttons reach `fn(name)`. */
    onDifficulty(fn) {
      for (const b of menuButtons) b.addEventListener('click', () => fn(b.dataset.difficulty));
    },
  };
}
