import { createBubbleController } from "./bubbles/bubbleController.js";
import { createBubbleRenderer } from "./render/bubbleRenderer.js";
import { createGestureEngine } from "./tracking/gestureEngine.js";
import { createHandTracker } from "./tracking/handTracker.js";
import { createDebugHud } from "./ui/debugHud.js";
import { ensureSupported } from "./utils/featureChecks.js";
import { createFpsMeter } from "./utils/perf.js";

const videoEl = document.getElementById("cameraFeed");
const canvasEl = document.getElementById("bubbleCanvas");
const statusPanelEl = document.getElementById("status");
const statusEl = document.getElementById("statusMessage");
const startButton = document.getElementById("startButton");

let running = false;
let rafId = 0;
let previousTs = 0;
let handTracker = null;
let renderer = null;

const hud = createDebugHud();
const fpsMeter = createFpsMeter(0.9);
const gestureEngine = createGestureEngine();
const controller = createBubbleController(window.innerWidth, window.innerHeight);

function setStatus(message) {
  statusEl.textContent = message;
}

function resize() {
  canvasEl.width = window.innerWidth;
  canvasEl.height = window.innerHeight;
  renderer?.resize(window.innerWidth, window.innerHeight);
}

async function setupCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

function smoothHandPoint(landmarks, previous) {
  const key = landmarks[9];
  const x = (1 - key.x) * window.innerWidth;
  const y = key.y * window.innerHeight;
  if (!previous) return { x, y };
  const t = 0.22;
  return {
    x: previous.x + (x - previous.x) * t,
    y: previous.y + (y - previous.y) * t,
  };
}

function indexTipScreen(landmarks) {
  const tip = landmarks[8];
  return {
    x: (1 - tip.x) * window.innerWidth,
    y: tip.y * window.innerHeight,
  };
}

function frame(now) {
  if (!running) return;
  if (!previousTs) previousTs = now;
  const dt = Math.min((now - previousTs) / 1000, 0.05);
  previousTs = now;

  const landmarks = handTracker.update(now);
  const gesture = gestureEngine.update(landmarks, now);

  if (landmarks) {
    frame.handPoint = smoothHandPoint(landmarks, frame.handPoint);
    controller.setTarget(frame.handPoint.x, frame.handPoint.y);
  }

  if (gesture === "pinch" && gestureEngine.shouldSplit(now)) {
    controller.splitPrimaryBubble();
  } else if (gesture === "point" && gestureEngine.shouldPop(now) && landmarks) {
    const tip = indexTipScreen(landmarks);
    const popped = controller.popBubbleAt(tip.x, tip.y, window.innerWidth, window.innerHeight);
    if (popped) {
      renderer.addPopEffect(popped, now / 1000, window.innerWidth, window.innerHeight);
    }
  } else if (gesture === "fist") {
    controller.mergeAllBubbles();
  }

  controller.update(dt, window.innerWidth, window.innerHeight);
  renderer.render(
    controller.getBubbles(),
    now / 1000,
    window.innerWidth,
    window.innerHeight,
    dt
  );

  const fps = fpsMeter.tick(now);
  hud.update(gesture, controller.getCount(), fps);
  rafId = requestAnimationFrame(frame);
}

async function start() {
  if (running) return;
  try {
    ensureSupported();
    setStatus("Starting camera and loading hand model...");
    startButton.disabled = true;
    await setupCamera();

    resize();
    renderer = createBubbleRenderer(canvasEl, videoEl);
    resize();
    handTracker = await createHandTracker(videoEl);
    setStatus("Live. Show open palm, pinch, or fist to control bubbles.");
    statusPanelEl?.classList.add("hidden");
    running = true;
    previousTs = 0;
    rafId = requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    setStatus(error?.message ?? "Failed to start experience.");
    startButton.disabled = false;
  }
}

function stop() {
  running = false;
  if (rafId) cancelAnimationFrame(rafId);
  handTracker?.dispose();
  renderer?.dispose();
}

window.addEventListener("resize", resize);
window.addEventListener("beforeunload", stop);
window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() === "d") {
    hud.toggle();
  }
});
startButton.addEventListener("click", start);

setStatus("Click Start Camera to begin.");
