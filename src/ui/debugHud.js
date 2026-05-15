export function createDebugHud() {
  const root = document.getElementById("hud");
  const gestureEl = document.getElementById("hudGesture");
  const countEl = document.getElementById("hudCount");
  const fpsEl = document.getElementById("hudFps");
  let visible = false;

  function setVisible(nextVisible) {
    visible = nextVisible;
    root.classList.toggle("hidden", !visible);
  }

  return {
    toggle() {
      setVisible(!visible);
    },
    update(gesture, count, fps) {
      gestureEl.textContent = gesture;
      countEl.textContent = String(count);
      fpsEl.textContent = String(Math.round(fps));
    },
    setVisible,
  };
}
