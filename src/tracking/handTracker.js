import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

export async function createHandTracker(videoElement) {
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  const handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.58,
    minHandPresenceConfidence: 0.58,
    minTrackingConfidence: 0.52,
  });

  let latest = null;

  return {
    update(nowMs) {
      if (!videoElement.videoWidth || !videoElement.videoHeight) return null;
      const result = handLandmarker.detectForVideo(videoElement, nowMs);
      latest = result?.landmarks?.[0] ?? null;
      return latest;
    },
    getLatest() {
      return latest;
    },
    dispose() {
      handLandmarker.close();
    },
  };
}
