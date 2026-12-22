import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { membership, ratingToTfn } from "./fuzzy";

const COLS = 140;
const ROWS = 85;
const WIDTH = 11;
const SPACING = 2.1;
const COUNT = 4;
const DEPTH = SPACING * COUNT;
const HEIGHT = 3.6;
const LOOK = 1.9;
const COLORS = ["#ff9d4d", "#4fb3ff"];

const ridgeZ = (i) => (i - (COUNT - 1) / 2) * SPACING;

// l, m, u and height for every criterion, flattened so they can be eased together.
const toParams = (ratings, weights) =>
  ratings.flatMap((r, i) => {
    // Unscored criteria stay flat.
    const t = ratingToTfn(r ?? 3);
    return [t.l, t.m, t.u, r ? weights[i] / 5 : 0];
  });

function makeSurface(color) {
  const n = COLS * ROWS;
  const position = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const faces = [];
  const segments = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const i = r * COLS + c;
      segments.push(i, i + 1);
      if (r < ROWS - 1) faces.push(i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1);
    }
  }
  const build = (index) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", position);
    g.setAttribute("color", tint);
    g.setIndex(index);
    return g;
  };
  const shared = { vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const fill = new THREE.Mesh(build(faces), new THREE.MeshBasicMaterial({ ...shared, opacity: 0.16, side: THREE.DoubleSide }));
  const lines = new THREE.LineSegments(build(segments), new THREE.LineBasicMaterial({ ...shared, opacity: 0.6 }));
  fill.frustumCulled = lines.frustumCulled = false;
  return { position, tint, fill, lines, color: new THREE.Color(color) };
}

function shape({ position, tint, color }, p) {
  for (let r = 0; r < ROWS; r++) {
    const z = (r / (ROWS - 1) - 0.5) * DEPTH;
    const near = Math.min(COUNT - 1, Math.max(0, Math.round(z / SPACING + (COUNT - 1) / 2)));
    // Each criterion is its own ridge, fading out halfway to the next one.
    const away = Math.min(1, Math.abs(z - ridgeZ(near)) / (SPACING / 2));
    const ridge = Math.cos((away * Math.PI) / 2) ** 2;
    const [l, m, u, w] = p.slice(near * 4, near * 4 + 4);
    for (let c = 0; c < COLS; c++) {
      const x = c / (COLS - 1);
      const h = membership(x, l, m, u) * w * ridge;
      const i = r * COLS + c;
      const glow = h === 0 ? 0.035 : 0.12 + 0.95 * h;
      position.setXYZ(i, (x - 0.5) * WIDTH, h * HEIGHT, z);
      tint.setXYZ(i, color.r * glow, color.g * glow, color.b * glow);
    }
  }
  position.needsUpdate = tint.needsUpdate = true;
}

/** Both answers' membership functions as a live 3D surface, one ridge per criterion. */
export default function Terrain({ ratings, weights, labels = [], backdrop = false }) {
  const hostRef = useRef(null);
  const labelRefs = useRef([]);
  const target = useRef([]);

  useEffect(() => {
    target.current = ratings.map((r) => toParams(r, weights));
  }, [ratings, weights]);

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      host.dataset.failed = "true";
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    const pivot = new THREE.Group();
    // The dashboard panel is wide and short: keep ridges below the scores, and leave room on the left for labels.
    if (!backdrop) { pivot.scale.y = 0.98; pivot.position.x = 0.9; }
    scene.add(pivot);
    const surfaces = COLORS.map(makeSurface);
    surfaces.forEach((s) => pivot.add(s.fill, s.lines));

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let controls;
    // Mouse only: on touch screens a drag should scroll the page.
    if (!backdrop && window.matchMedia("(pointer: fine)").matches) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableZoom = controls.enablePan = false;
      controls.enableDamping = true;
      controls.minPolarAngle = 0.5;
      controls.maxPolarAngle = 1.45;
      controls.target.set(0, LOOK, 0);
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      // Step back on narrow screens so the full scale stays in view.
      const back = Math.max(1, 1.75 / camera.aspect);
      camera.position.set(0, 4.2 * back, 13 * back);
      camera.lookAt(0, backdrop ? 2.4 : LOOK, 0);
      camera.updateProjectionMatrix();
    };
    const sizes = new ResizeObserver(resize);
    sizes.observe(host);
    resize();

    // Ridges rise from flat on first paint.
    const now = target.current.map((p) => p.map((v, i) => (i % 4 === 3 ? 0 : v)));
    surfaces.forEach((s, k) => shape(s, now[k]));
    const point = new THREE.Vector3();

    const draw = (time) => {
      surfaces.forEach((s, k) => {
        let moving = false;
        target.current[k].forEach((goal, i) => {
          const gap = goal - now[k][i];
          if (gap === 0) return;
          moving = true;
          now[k][i] = still || Math.abs(gap) < 0.001 ? goal : now[k][i] + gap * 0.1;
        });
        if (moving) shape(s, now[k]);
      });
      pivot.rotation.y = -0.32 + (still ? 0 : Math.sin(time / 5200) * 0.16);
      controls?.update();
      renderer.render(scene, camera);
      labelRefs.current.forEach((el, i) => {
        if (!el) return;
        point.set(-WIDTH / 2 - 0.5, 0, ridgeZ(i)).applyMatrix4(pivot.matrixWorld).project(camera);
        const x = ((point.x + 1) / 2) * host.clientWidth;
        const y = ((1 - point.y) / 2) * host.clientHeight;
        el.style.transform = `translate(${x}px, ${y}px) translate(-100%, -50%)`;
      });
    };
    const visible = new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? draw : null));
    visible.observe(host);

    return () => {
      renderer.setAnimationLoop(null);
      visible.disconnect();
      sizes.disconnect();
      controls?.dispose();
      surfaces.forEach((s) => [s.fill, s.lines].forEach((o) => { o.geometry.dispose(); o.material.dispose(); }));
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [backdrop]);

  return (
    <div className="terrain" ref={hostRef} aria-hidden="true">
      {labels.map((l, i) => <span key={l} ref={(el) => { labelRefs.current[i] = el; }}>{l}</span>)}
    </div>
  );
}
