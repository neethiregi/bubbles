export function getFeatureSupport() {
  return {
    mediaDevices: !!navigator.mediaDevices?.getUserMedia,
    webgl: !!window.WebGLRenderingContext,
  };
}

export function ensureSupported() {
  const support = getFeatureSupport();
  if (!support.mediaDevices) {
    throw new Error("Camera API is not available in this browser.");
  }
  if (!support.webgl) {
    throw new Error("WebGL is required for bubble rendering.");
  }
}
