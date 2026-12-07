// The heads-up display is plain DOM over the canvas: a scoreboard with the clock,
// the controlled player's stamina bar, the shot-power meter that makes a charged
// shot telegraphed, and a big centre banner for goals and the whistle moments.
// index.html owns the elements; this file only writes into them.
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
  let bannerTimer = null;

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
  };
}
