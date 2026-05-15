const MAX_BUBBLES = 8;
const BASE_RADIUS = 66;
const POP_HIT_PAD = 14;

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function distance2(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}

function makeBubble(x, y, radius = BASE_RADIUS) {
  return {
    id: crypto.randomUUID(),
    x,
    y,
    tx: x,
    ty: y,
    vx: randomRange(-10, 10),
    vy: randomRange(-10, 10),
    radius,
    phase: randomRange(0, Math.PI * 2),
    age: 0,
    slot: 0,
    orbit: 0,
  };
}

export function createBubbleController(initialWidth, initialHeight) {
  const state = {
    bubbles: [makeBubble(initialWidth * 0.5, initialHeight * 0.5)],
    target: { x: initialWidth * 0.5, y: initialHeight * 0.5 },
  };

  function split() {
    if (state.bubbles.length >= MAX_BUBBLES) return;
    const source = state.bubbles[0];
    if (!source) return;

    source.radius = Math.max(44, source.radius * 0.78);
    const idx = state.bubbles.length;
    const angle = (idx * Math.PI * 2) / Math.max(2, idx + 1);
    const splitDistance = Math.max(source.radius * 2.2, 130);
    const sibling = makeBubble(
      source.x + Math.cos(angle) * splitDistance,
      source.y + Math.sin(angle) * splitDistance,
      source.radius * randomRange(0.92, 1.08)
    );
    sibling.slot = idx;
    sibling.orbit = angle;
    const kick = 180;
    sibling.vx = Math.cos(angle) * kick + randomRange(-20, 20);
    sibling.vy = Math.sin(angle) * kick + randomRange(-20, 20);
    state.bubbles.push(sibling);
  }

  function mergeAll() {
    if (state.bubbles.length <= 1) return;
    let sx = 0;
    let sy = 0;
    let totalArea = 0;
    for (const b of state.bubbles) {
      sx += b.x;
      sy += b.y;
      totalArea += Math.PI * b.radius * b.radius;
    }

    const mergedRadius = Math.max(55, Math.sqrt(totalArea / Math.PI) * 0.93);
    const merged = makeBubble(
      sx / state.bubbles.length,
      sy / state.bubbles.length,
      mergedRadius
    );
    merged.vx = 0;
    merged.vy = 0;
    state.bubbles = [merged];
  }

  return {
    setTarget(x, y) {
      state.target.x = x;
      state.target.y = y;
    },
    splitPrimaryBubble() {
      split();
    },
    mergeAllBubbles() {
      mergeAll();
    },
    popBubbleAt(x, y, width, height) {
      const bubbles = state.bubbles;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < bubbles.length; i += 1) {
        const b = bubbles[i];
        const d = distance2(x, y, b.x, b.y);
        if (d <= b.radius + POP_HIT_PAD && d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) return null;
      const hit = bubbles[bestIdx];
      const popped = {
        x: hit.x,
        y: hit.y,
        radius: hit.radius,
        phase: hit.phase,
      };
      bubbles.splice(bestIdx, 1);
      if (bubbles.length === 0) {
        state.bubbles = [makeBubble(width * 0.5, height * 0.5)];
      }
      return popped;
    },
    update(dt, width, height) {
      for (let i = 0; i < state.bubbles.length; i += 1) {
        const bubble = state.bubbles[i];
        bubble.age += dt;
        bubble.phase += dt * 1.2;

        const followWeight = i === 0 ? 0.22 : 0.1;
        const trailSpacing = 42;
        const orbit = bubble.orbit || bubble.slot || i;
        bubble.tx =
          state.target.x +
          Math.cos(bubble.phase * 0.75 + orbit) * (i * trailSpacing);
        bubble.ty =
          state.target.y +
          Math.sin(bubble.phase * 0.6 + orbit) * (i * trailSpacing * 0.72);

        bubble.vx = lerp(bubble.vx, (bubble.tx - bubble.x) * 6, followWeight);
        bubble.vy = lerp(bubble.vy, (bubble.ty - bubble.y) * 6, followWeight);
        bubble.x += bubble.vx * dt;
        bubble.y += bubble.vy * dt;

        const m = bubble.radius * 0.3;
        if (bubble.x < m) bubble.x = m;
        if (bubble.y < m) bubble.y = m;
        if (bubble.x > width - m) bubble.x = width - m;
        if (bubble.y > height - m) bubble.y = height - m;
      }
    },
    getBubbles() {
      return state.bubbles;
    },
    getCount() {
      return state.bubbles.length;
    },
  };
}
