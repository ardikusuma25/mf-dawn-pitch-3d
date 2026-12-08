// Keyboard and mouse for the one player you steer. The camera sits on the +z side
// looking across, so screen-up is -z (away), screen-right is +x: W runs away from
// the camera, D runs right. Space is read as a held key by game.js, which times
// the charge itself; a pass is an edge — one press, one pass.
export function createInput() {
  const keys = new Set();
  let passQueued = false;
  let clickQueued = false; // a mouse click also starts the match (title/full time)
  const PASS_KEYS = new Set(['KeyX', 'KeyK']);

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (PASS_KEYS.has(e.code) && !e.repeat) passQueued = true;
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('mousedown', () => {
    passQueued = true;
    clickQueued = true;
  });
  window.addEventListener('blur', () => keys.clear());

  const down = (code) => keys.has(code);
  return {
    /** The run direction the keys ask for, in pitch coordinates, not normalised. */
    moveVector() {
      const x = (down('KeyD') || down('ArrowRight') ? 1 : 0) - (down('KeyA') || down('ArrowLeft') ? 1 : 0);
      const z = (down('KeyS') || down('ArrowDown') ? 1 : 0) - (down('KeyW') || down('ArrowUp') ? 1 : 0);
      return { x, z };
    },
    sprint() {
      return down('ShiftLeft') || down('ShiftRight');
    },
    shootHeld() {
      return down('Space');
    },
    /** True once per pass press; reading it spends it. */
    takePass() {
      const was = passQueued;
      passQueued = false;
      return was;
    },
    /** True while a pass press is still queued; reading it does NOT spend it. */
    peekPass() {
      return passQueued;
    },
    /** True once per click or key press; a click is spent on first read. */
    anyKey() {
      if (clickQueued) {
        clickQueued = false;
        return true;
      }
      return keys.size > 0;
    },
  };
}
