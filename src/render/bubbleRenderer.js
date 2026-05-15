import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";

const POP_DURATION_SEC = 0.62;
const POP_RING_COUNT = 3;
const POP_PARTICLE_COUNT = 28;

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

const POP_RING_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POP_RING_FRAGMENT = `
uniform float uProgress;
uniform float uRingOffset;
varying vec2 vUv;

void main() {
  vec2 c = (vUv - 0.5) * 2.0;
  float r = length(c);
  if (r > 1.0) discard;

  float travel = uProgress * 2.15 + uRingOffset * 0.28;
  float shell = abs(r - travel);
  float ring = smoothstep(0.14, 0.0, shell) * smoothstep(0.0, 0.55, travel);
  float alpha = (1.0 - uProgress) * ring * 0.72;
  if (alpha < 0.02) discard;

  vec3 color = mix(vec3(0.55, 0.88, 1.0), vec3(0.92, 0.98, 1.0), smoothstep(0.2, 0.95, r));
  gl_FragColor = vec4(color, alpha);
}
`;

const POP_PARTICLE_VERTEX = `
attribute float aSize;
attribute float aFade;
varying float vFade;
void main() {
  vFade = aFade;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * 5.5, 3.0, 72.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const POP_PARTICLE_FRAGMENT = `
varying float vFade;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d);
  if (r > 0.5) discard;
  float soft = 1.0 - smoothstep(0.25, 0.5, r);
  float alpha = soft * vFade * 0.85;
  if (alpha < 0.02) discard;
  vec3 color = mix(vec3(0.65, 0.9, 1.0), vec3(1.0, 1.0, 1.0), 0.35);
  gl_FragColor = vec4(color, alpha);
}
`;

const VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = `
uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uCamera;
varying vec2 vUv;

void main() {
  vec2 centered = vUv - 0.5;
  float r = length(centered);
  if (r > 0.5) discard;

  float wobble = sin((centered.x + centered.y) * 14.0 + uTime * 2.3) * 0.015;
  float noise = sin(centered.x * 44.0 + uTime * 1.4) * sin(centered.y * 44.0 + uTime * 1.1) * 0.008;
  vec2 distortion = normalize(centered + 0.001) * (0.08 * (0.5 - r)) + vec2(wobble + noise);
  vec2 uv = vUv + distortion;

  vec4 cameraColor = texture2D(uCamera, uv);
  float fresnel = pow(1.0 - smoothstep(0.0, 0.5, r), 1.6);
  vec3 rim = vec3(0.72, 0.9, 1.0) * pow(smoothstep(0.23, 0.5, r), 1.7) * 1.4;
  vec3 core = cameraColor.rgb * (0.84 + fresnel * 0.2) + rim;
  float alpha = smoothstep(0.5, 0.18, r) * 0.5 + 0.22;
  gl_FragColor = vec4(core, alpha);
}
`;

export function createBubbleRenderer(canvas, videoElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const popScene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  camera.position.z = 1;

  const geometry = new THREE.PlaneGeometry(1, 1);
  const ringGeometry = new THREE.PlaneGeometry(1, 1);
  const videoTexture = new THREE.VideoTexture(videoElement);
  videoTexture.minFilter = THREE.LinearFilter;
  videoTexture.magFilter = THREE.LinearFilter;
  videoTexture.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uCamera: { value: videoTexture },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });

  const baseRingMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0 },
      uRingOffset: { value: 0 },
    },
    vertexShader: POP_RING_VERTEX,
    fragmentShader: POP_RING_FRAGMENT,
  });

  const particleMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {},
    vertexShader: POP_PARTICLE_VERTEX,
    fragmentShader: POP_PARTICLE_FRAGMENT,
  });

  /** @type {Array<{ start: number, anchorX: number, anchorY: number, radius: number, rings: THREE.Mesh[], points: THREE.Points, particles: Array<{ px: number, py: number, vx: number, vy: number, life: number }>, geom: THREE.BufferGeometry }>} */
  const activePops = [];

  let lastElapsedSec = 0;

  function makePopParticles(cx, cy, radius) {
    const particles = [];
    const speed = 95 + radius * 1.1;
    for (let i = 0; i < POP_PARTICLE_COUNT; i += 1) {
      const a = (i / POP_PARTICLE_COUNT) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.45 + Math.random() * 0.95);
      particles.push({
        px: cx,
        py: cy,
        vx: Math.cos(a) * sp + (Math.random() - 0.5) * 40,
        vy: Math.sin(a) * sp + (Math.random() - 0.5) * 40 - 35,
        life: 0.38 + Math.random() * 0.42,
      });
    }
    return particles;
  }

  function addPopEffect(popped, elapsedSec, width, height) {
    if (!popped) return;
    const rings = [];
    for (let r = 0; r < POP_RING_COUNT; r += 1) {
      const mat = baseRingMaterial.clone();
      mat.uniforms.uRingOffset.value = r;
      const mesh = new THREE.Mesh(ringGeometry, mat);
      mesh.renderOrder = 10;
      rings.push(mesh);
      popScene.add(mesh);
    }

    const pGeom = new THREE.BufferGeometry();
    const pos = new Float32Array(POP_PARTICLE_COUNT * 3);
    const sizes = new Float32Array(POP_PARTICLE_COUNT);
    const fades = new Float32Array(POP_PARTICLE_COUNT);
    pGeom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pGeom.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    pGeom.setAttribute("aFade", new THREE.BufferAttribute(fades, 1));

    const points = new THREE.Points(pGeom, particleMaterial.clone());
    points.renderOrder = 11;
    popScene.add(points);

    const particles = makePopParticles(popped.x, popped.y, popped.radius);
    const posAttrInit = pGeom.getAttribute("position");
    for (let i = 0; i < POP_PARTICLE_COUNT; i += 1) {
      sizes[i] = 8 + Math.random() * 10;
      fades[i] = 1;
      const part = particles[i];
      posAttrInit.setXYZ(i, part.px / width, 1 - part.py / height, 0);
    }
    posAttrInit.needsUpdate = true;

    activePops.push({
      start: elapsedSec,
      anchorX: popped.x,
      anchorY: popped.y,
      radius: popped.radius,
      rings,
      points,
      particles,
      geom: pGeom,
    });
  }

  function updatePopEffects(elapsedSec, dt, width, height) {
    const aspect = height / width;
    const step = Math.min(0.05, Math.max(0, dt));
    for (let i = activePops.length - 1; i >= 0; i -= 1) {
      const pop = activePops[i];
      const t = (elapsedSec - pop.start) / POP_DURATION_SEC;
      if (t >= 1) {
        for (const mesh of pop.rings) {
          popScene.remove(mesh);
          mesh.material.dispose();
        }
        popScene.remove(pop.points);
        pop.points.material.dispose();
        pop.geom.dispose();
        activePops.splice(i, 1);
        continue;
      }

      const e = easeOutQuad(t);
      const nx = pop.anchorX / width;
      const ny = 1 - pop.anchorY / height;

      const ringScaleBase = (pop.radius * 2) / height;
      const expand = 1 + e * 2.85;

      for (let r = 0; r < pop.rings.length; r += 1) {
        const mesh = pop.rings[r];
        const size = ringScaleBase * expand * (0.92 + r * 0.06);
        mesh.position.set(nx, ny, 0);
        mesh.scale.set(size * aspect, size, 1);
        mesh.material.uniforms.uProgress.value = t;
      }

      const posAttr = pop.geom.getAttribute("position");
      const fadeAttr = pop.geom.getAttribute("aFade");
      for (let p = 0; p < POP_PARTICLE_COUNT; p += 1) {
        const part = pop.particles[p];
        part.px += part.vx * step;
        part.py += part.vy * step;
        part.vy += 420 * step;
        part.vx *= Math.pow(0.985, step * 60);
        part.life -= step;
        const nxP = part.px / width;
        const nyP = 1 - part.py / height;
        posAttr.setXYZ(p, nxP, nyP, 0);
        const fade = Math.max(0, Math.min(1, part.life / 0.45)) * (1 - t);
        fadeAttr.setX(p, fade);
      }
      posAttr.needsUpdate = true;
      fadeAttr.needsUpdate = true;
    }
  }

  function resize(width, height) {
    renderer.setSize(width, height, false);
    material.uniforms.uResolution.value.set(width, height);
  }

  function render(bubbles, elapsedSec, width, height, frameDt) {
    const dt =
      frameDt != null && frameDt > 0
        ? frameDt
        : Math.min(0.05, Math.max(0, elapsedSec - lastElapsedSec || 1 / 60));
    lastElapsedSec = elapsedSec;

    material.uniforms.uTime.value = elapsedSec;
    while (scene.children.length < bubbles.length) {
      scene.add(new THREE.Mesh(geometry, material.clone()));
    }
    while (scene.children.length > bubbles.length) {
      const mesh = scene.children[scene.children.length - 1];
      if (mesh) scene.remove(mesh);
    }

    for (let i = 0; i < bubbles.length; i += 1) {
      const bubble = bubbles[i];
      const mesh = scene.children[i];
      const nx = bubble.x / width;
      const ny = 1 - bubble.y / height;
      const size = (bubble.radius * 2) / height;
      const aspect = height / width;
      mesh.position.set(nx, ny, 0);
      mesh.scale.set(size * aspect, size, 1);
      mesh.material.uniforms.uTime.value = elapsedSec + bubble.phase * 0.5;
    }

    updatePopEffects(elapsedSec, dt, width, height);

    renderer.autoClear = true;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.render(popScene, camera);
    renderer.autoClear = true;
  }

  function dispose() {
    for (let i = activePops.length - 1; i >= 0; i -= 1) {
      const pop = activePops[i];
      for (const mesh of pop.rings) {
        popScene.remove(mesh);
        mesh.material.dispose();
      }
      popScene.remove(pop.points);
      pop.points.material.dispose();
      pop.geom.dispose();
    }
    activePops.length = 0;
    renderer.dispose();
    geometry.dispose();
    ringGeometry.dispose();
    material.dispose();
    baseRingMaterial.dispose();
    particleMaterial.dispose();
    videoTexture.dispose();
  }

  return { resize, render, dispose, addPopEffect };
}
