import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const SIZE = 8;
const HEIGHT = 3.6;
const COLORS = ["#ff9d4d", "#4fb3ff"];
const LOW = new THREE.Color("#1b2a63");
const HIGH = new THREE.Color("#b9c6ff");

// Substance runs left to right, delivery front to back, quality upwards. All 0-100.
const place = (substance, delivery, quality) =>
  new THREE.Vector3((substance / 100 - 0.5) * SIZE, (quality / 100) * HEIGHT, (0.5 - delivery / 100) * SIZE);

function makeSurface(heights) {
  const n = heights.length;
  const positions = [];
  const colors = [];
  const faces = [];
  const lines = [];
  heights.forEach((row, d) => row.forEach((q, s) => {
    positions.push(...place((100 * s) / (n - 1), (100 * d) / (n - 1), q));
    colors.push(...LOW.clone().lerp(HIGH, q / 100));
    const i = d * n + s;
    if (s < n - 1) lines.push(i, i + 1);
    if (d < n - 1) lines.push(i, i + n);
    if (s < n - 1 && d < n - 1) faces.push(i, i + 1, i + n, i + 1, i + n + 1, i + n);
  }));
  const build = (index) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(index);
    return g;
  };
  return [
    new THREE.Mesh(build(faces), new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false,
    })),
    new THREE.LineSegments(build(lines), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })),
  ];
}

function makeMarker(color) {
  const group = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 24), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  const ring = new THREE.Mesh(new THREE.SphereGeometry(0.23, 32, 24), new THREE.MeshBasicMaterial({ color: "#ffffff", depthTest: false, transparent: true }));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  stem.renderOrder = 1;
  ring.renderOrder = 2;
  ball.renderOrder = 3;
  group.add(stem, ring, ball);
  group.visible = false;
  return { group, ball, ring, stem };
}

const AXES = [
  { text: "Substance", at: [50, -8, 0] },
  { text: "Delivery", at: [109, 50, 0] },
];

/** The real decision surface of the last rule table, with each answer standing on it. */
export default function Surface({ heights, points = null, backdrop = false }) {
  const hostRef = useRef(null);
  const labelRefs = useRef([]);
  const target = useRef(points);

  useEffect(() => { target.current = points; }, [points]);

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
    scene.add(pivot);
    pivot.add(...makeSurface(heights));
    const markers = COLORS.map(makeMarker);
    markers.forEach((m) => pivot.add(m.group));

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const look = backdrop ? 2.2 : 1.55;
    // Leave room for the verdict on the left.
    if (!backdrop) pivot.position.x = 0.8;
    let controls;
    // Mouse only: on touch screens a drag should scroll the page.
    if (!backdrop && window.matchMedia("(pointer: fine)").matches) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableZoom = controls.enablePan = false;
      controls.enableDamping = true;
      controls.minPolarAngle = 0.5;
      controls.maxPolarAngle = 1.45;
      controls.target.set(0, look, 0);
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      const back = Math.max(backdrop ? 1 : 1.2, 1.5 / camera.aspect);
      camera.position.set(0, 6.6 * back, 14.5 * back);
      camera.lookAt(0, look, 0);
      camera.updateProjectionMatrix();
    };
    const sizes = new ResizeObserver(resize);
    sizes.observe(host);
    resize();

    const now = [null, null];
    const point = new THREE.Vector3();
    const draw = (time) => {
      markers.forEach((m, k) => {
        const goal = target.current?.[k];
        m.group.visible = Boolean(goal);
        if (!goal) { now[k] = null; return; }
        now[k] ??= [goal[0], goal[1], 0];
        now[k] = now[k].map((v, i) => (still || Math.abs(goal[i] - v) < 0.05 ? goal[i] : v + (goal[i] - v) * 0.14));
        const p = place(...now[k]);
        m.ball.position.copy(p);
        m.ring.position.copy(p);
        m.stem.position.set(p.x, p.y / 2, p.z);
        m.stem.scale.y = Math.max(0.001, p.y);
      });
      pivot.rotation.y = -0.55 + (still ? 0 : Math.sin(time / 6000) * 0.14);
      controls?.update();
      renderer.render(scene, camera);
      labelRefs.current.forEach((el, i) => {
        if (!el) return;
        point.copy(place(...AXES[i].at)).applyMatrix4(pivot.matrixWorld).project(camera);
        el.style.transform = `translate(${((point.x + 1) / 2) * host.clientWidth}px, ${((1 - point.y) / 2) * host.clientHeight}px) translate(-50%, -50%)`;
      });
    };
    const visible = new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? draw : null));
    visible.observe(host);

    return () => {
      renderer.setAnimationLoop(null);
      visible.disconnect();
      sizes.disconnect();
      controls?.dispose();
      pivot.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [heights, backdrop]);

  return (
    <div className="terrain" ref={hostRef} aria-hidden="true">
      {!backdrop && AXES.map((a, i) => <span key={a.text} ref={(el) => { labelRefs.current[i] = el; }}>{a.text}</span>)}
    </div>
  );
}
