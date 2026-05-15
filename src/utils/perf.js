export function createFpsMeter(smoothing = 0.9) {
  let fps = 0;
  let lastTs = performance.now();

  return {
    tick(now) {
      const dt = Math.max((now - lastTs) / 1000, 1 / 240);
      const instant = 1 / dt;
      fps = fps === 0 ? instant : fps * smoothing + instant * (1 - smoothing);
      lastTs = now;
      return fps;
    },
  };
}
