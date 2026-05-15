const PINCH_THRESHOLD = 0.06;
const OPEN_PALM_MIN = 0.74;
const FIST_MAX = 0.36;
const GESTURE_HOLD_MS = 140;
const EXTEND_RATIO = 1.12;
const CURL_RATIO = 1.12;

function distance2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function tipPastPip(landmarks, tipIndex, pipIndex, ratio = EXTEND_RATIO) {
  const wrist = landmarks[0];
  return distance2D(landmarks[tipIndex], wrist) > distance2D(landmarks[pipIndex], wrist) * ratio;
}

function isPointing(landmarks) {
  const pinchDistance = distance2D(landmarks[4], landmarks[8]);
  if (pinchDistance < PINCH_THRESHOLD) return false;
  if (!tipPastPip(landmarks, 8, 6)) return false;
  if (tipPastPip(landmarks, 12, 10, CURL_RATIO)) return false;
  if (tipPastPip(landmarks, 16, 14, CURL_RATIO)) return false;
  if (tipPastPip(landmarks, 20, 18, CURL_RATIO)) return false;
  return true;
}

function fingerExtensionScore(landmarks) {
  const wrist = landmarks[0];
  const fingerTips = [8, 12, 16, 20];
  const fingerMids = [6, 10, 14, 18];
  let extended = 0;

  for (let i = 0; i < fingerTips.length; i += 1) {
    const tip = landmarks[fingerTips[i]];
    const mid = landmarks[fingerMids[i]];
    const tipToWrist = distance2D(tip, wrist);
    const midToWrist = distance2D(mid, wrist);
    if (tipToWrist > midToWrist * EXTEND_RATIO) {
      extended += 1;
    }
  }

  const thumbTip = landmarks[4];
  const thumbMid = landmarks[3];
  const thumbToWrist = distance2D(thumbTip, wrist);
  const thumbMidToWrist = distance2D(thumbMid, wrist);
  if (thumbToWrist > thumbMidToWrist * 1.06) {
    extended += 1;
  }

  return extended / 5;
}

export function createGestureEngine() {
  const state = {
    stableGesture: "none",
    rawGesture: "none",
    lastGestureAt: 0,
    splitCooldownUntil: 0,
    popCooldownUntil: 0,
  };

  return {
    update(landmarks, nowMs) {
      if (!landmarks) {
        state.rawGesture = "none";
      } else {
        const pinchDistance = distance2D(landmarks[4], landmarks[8]);
        const extension = fingerExtensionScore(landmarks);
        if (pinchDistance < PINCH_THRESHOLD) {
          state.rawGesture = "pinch";
        } else if (isPointing(landmarks)) {
          state.rawGesture = "point";
        } else if (extension >= OPEN_PALM_MIN) {
          state.rawGesture = "openPalm";
        } else if (extension <= FIST_MAX) {
          state.rawGesture = "fist";
        } else {
          state.rawGesture = "neutral";
        }
      }

      if (state.rawGesture !== state.stableGesture) {
        if (nowMs - state.lastGestureAt >= GESTURE_HOLD_MS) {
          state.stableGesture = state.rawGesture;
          state.lastGestureAt = nowMs;
        }
      } else {
        state.lastGestureAt = nowMs;
      }

      return state.stableGesture;
    },
    shouldSplit(nowMs) {
      const canSplit = nowMs >= state.splitCooldownUntil;
      if (!canSplit) return false;
      state.splitCooldownUntil = nowMs + 380;
      return true;
    },
    shouldPop(nowMs) {
      const canPop = nowMs >= state.popCooldownUntil;
      if (!canPop) return false;
      state.popCooldownUntil = nowMs + 320;
      return true;
    },
  };
}
