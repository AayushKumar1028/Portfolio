/* Three.js — the interactive orrery in the hero.
 *
 * A small, stylised model of the Solar System that ties the hero to the Orrery
 * project (work/orrery): the Sun, nine bodies out to Pluto, compressed
 * orbits, real relative periods and unlit colours that read like the
 * simulator's flat top-down art.
 *
 * Interaction
 *   drag        tilt the orbital plane (X) and turn the system (Y), damped
 *   click/tap   select the nearest body; the readout shows its real
 *               semi-major axis and orbital period, and its orbit lights up
 *
 * Static fallback
 *   The stage carries an inline SVG poster. This module only requests the
 *   Three.js chunk on mid tier and up, on idle, after a WebGL probe; it sets
 *   data-state="live" after the first frame, and CSS cross-fades the canvas
 *   over the poster only then. Phones, reduced motion, low tier, a missing
 *   chunk or a failed context all keep the poster. destroy() stops the loop,
 *   disposes every geometry/material, releases the GL context and puts the
 *   poster back.
 *
 * Performance
 *   Render loop pauses while the stage is off screen or the tab is hidden,
 *   and runs at ~30 fps (the orbits are slow). DPR is capped at 2, geometry
 *   is low-poly, materials are unlit and antialiasing is off; nothing
 *   re-renders when the stage is static or the pointer is idle.
 */

import { defineModule } from "./module.js";

/* Semi-major axis (AU) and orbital period (Julian years), rounded from
 * published values. Orbit radii are compressed on screen with a square-root
 * power law (the same idea as Orrery's compressed view): the drawing is not
 * to scale, the ordering is. */
const BODIES = [
  { name: "Mercury", a: 0.387, period: 0.2408, radius: 0.07, color: 0xb9b1a5, detail: "0.39 AU · 88 days" },
  { name: "Venus", a: 0.723, period: 0.6152, radius: 0.105, color: 0xe6bf7c, detail: "0.72 AU · 225 days" },
  { name: "Earth", a: 1, period: 1, radius: 0.115, color: 0x6fa8ff, detail: "1.00 AU · 365 days" },
  { name: "Mars", a: 1.524, period: 1.881, radius: 0.09, color: 0xe2684a, detail: "1.52 AU · 687 days" },
  { name: "Jupiter", a: 5.204, period: 11.86, radius: 0.225, color: 0xd9a066, detail: "5.20 AU · 11.9 years" },
  { name: "Saturn", a: 9.583, period: 29.46, radius: 0.185, color: 0xe6cf9a, ring: true, detail: "9.58 AU · 29.5 years" },
  { name: "Uranus", a: 19.19, period: 84.01, radius: 0.14, color: 0x8fd6d2, detail: "19.19 AU · 84 years" },
  { name: "Neptune", a: 30.07, period: 164.8, radius: 0.135, color: 0x5b7fe0, detail: "30.07 AU · 164.8 years" },
  { name: "Pluto", a: 39.48, period: 247.9, radius: 0.055, color: 0xc9b7a6, detail: "39.48 AU · 248 years" },
];

const SUN = { name: "Sun", detail: "G2V star · 8 planets and Pluto" };
/* Fallback colours; the live values come from the CSS custom properties
 * (--ink, --accent) so the orbit lines stay visible in the light theme. */
const FALLBACK_INK = "#f4f1ea";
const FALLBACK_ACCENT = "#ff5a1c";
const ORBIT_RADIUS = (a) => 0.55 + 0.56 * Math.sqrt(a);
/* Seconds per orbit on screen: Earth ≈ 10 s, Mercury ≈ 4.9 s, Pluto ≈ 157 s. */
const VISUAL_PERIOD = (years) => 10 * Math.sqrt(years);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

async function start(ctx) {
  const stage = document.querySelector("[data-orrery-stage]");
  const canvas = stage?.querySelector("[data-orrery-canvas]");
  if (!stage || !canvas) return null;

  let THREE;
  try {
    THREE = await ctx.loader.vendor("three");
  } catch {
    return null; // poster stays
  }
  if (!THREE?.WebGLRenderer) return null;

  let renderer;
  try {
    /* antialias: false — the scene is flat, unlit geometry drawn at up to 2x
       DPR, so supersampling already keeps edges clean and the frame costs
       less on integrated GPUs and remote desktops. */
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "default" });
  } catch {
    return null; // no WebGL context: poster stays
  }

  /* Colours follow the page palette (dark by default, light on request). */
  const readPalette = () => {
    const style = getComputedStyle(document.documentElement);
    return {
      ink: new THREE.Color(style.getPropertyValue("--ink").trim() || FALLBACK_INK),
      accent: new THREE.Color(style.getPropertyValue("--accent").trim() || FALLBACK_ACCENT),
    };
  };
  let palette = readPalette();

  const { EASE } = ctx.tokens;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const nameNode = stage.querySelector("[data-orrery-name]");
  const detailNode = stage.querySelector("[data-orrery-detail]");

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  camera.position.set(0, 6.4, 9.4);
  camera.lookAt(0, 0, 0);

  const system = new THREE.Group();
  scene.add(system);

  /* The Sun. */
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 32, 20),
    new THREE.MeshBasicMaterial({ color: palette.accent })
  );
  system.add(sun);

  /* Orbits, planets and their pivots. */
  const bodies = BODIES.map((data, index) => {
    const radius = ORBIT_RADIUS(data.a);

    const points = [];
    for (let i = 0; i < 160; i += 1) {
      const angle = (i / 160) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
    const orbitMaterial = new THREE.LineBasicMaterial({ color: palette.ink, transparent: true, opacity: 0.15 });
    const orbit = new THREE.LineLoop(geometry, orbitMaterial);
    system.add(orbit);

    const pivot = new THREE.Group();
    system.add(pivot);

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(data.radius, data.radius > 0.15 ? 28 : 18, data.radius > 0.15 ? 18 : 12),
      new THREE.MeshBasicMaterial({ color: data.color })
    );
    mesh.position.set(radius, 0, 0);
    pivot.add(mesh);

    if (data.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(data.radius * 1.55, data.radius * 2.25, 48),
        new THREE.MeshBasicMaterial({ color: data.color, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2 + 0.42;
      ring.rotation.y = 0.18;
      mesh.add(ring);
    }

    return {
      ...data,
      size: data.radius, // drawn radius; `radius` is the orbit distance in scene units
      orbitRadius: radius,
      orbit,
      orbitMaterial,
      pivot,
      mesh,
      phase: index * 2.39996, // golden angle: spread the start positions
      visualPeriod: VISUAL_PERIOD(data.period),
    };
  });

  /* Selection halo (repositioned every frame, always faces the camera). */
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1, 1.16, 48),
    new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
  );
  halo.visible = false;
  scene.add(halo);

  /* ------------------------------------------------------------------ state */

  let selected = -1; // -1 = Sun, otherwise index into bodies
  const target = { y: -0.42, tilt: 0.06 };
  const current = { y: target.y, tilt: target.tilt };
  let elapsed = 0;
  let raf = 0;
  let last = 0;
  let lastPaint = 0;
  let visible = true;
  let started = false;

  const scratch = new THREE.Vector3();

  function setReadout(index) {
    const item = index < 0 ? SUN : bodies[index];
    if (nameNode) nameNode.textContent = item.name;
    if (detailNode) detailNode.textContent = item.detail;
    bodies.forEach((body, i) => {
      const active = i === index;
      body.orbitMaterial.color.copy(active ? palette.accent : palette.ink);
      body.orbitMaterial.opacity = active ? 0.6 : 0.15;
    });
    stage.dataset.selected = item.name.toLowerCase();
  }
  setReadout(selected);

  /* Palette flip (dark ↔ light): recolour the orbits, Sun and halo. */
  const onTheme = () => {
    palette = readPalette();
    sun.material.color.copy(palette.accent);
    halo.material.color.copy(palette.accent);
    setReadout(selected);
    render();
  };

  function resize() {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    /* Pull the camera back on narrow stages so Pluto's orbit stays in frame. */
    const fit = Math.max(1, 1.18 / aspect);
    camera.position.set(0, 6.4 * fit, 9.4 * fit);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  function updateHalo() {
    if (selected < 0) {
      halo.visible = false;
      sun.scale.setScalar(1.06);
      return;
    }
    sun.scale.setScalar(1);
    const body = bodies[selected];
    body.mesh.getWorldPosition(scratch);
    halo.position.copy(scratch);
    halo.quaternion.copy(camera.quaternion);
    halo.scale.setScalar(body.size * 1.95);
    halo.visible = true;
  }

  function render() {
    system.rotation.y = current.y;
    system.rotation.x = current.tilt;
    for (const body of bodies) {
      body.pivot.rotation.y = body.phase + (elapsed / body.visualPeriod) * Math.PI * 2;
    }
    updateHalo();
    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    /* The planets orbit in seconds, not milliseconds, so ~30 fps looks the
       same as 60 and leaves the GPU free for scroll compositing. */
    if (now - lastPaint < 32) return;
    const dt = last ? Math.min(0.06, (now - last) / 1000) : 0;
    last = now;
    lastPaint = now;
    if (!visible || document.hidden || reduce.matches) return;

    elapsed += dt;
    const ease = 1 - Math.pow(1 - 0.085, dt * 60);
    current.y += (target.y - current.y) * ease;
    current.tilt += (target.tilt - current.tilt) * ease;
    render();

    if (!started) {
      started = true;
      stage.dataset.state = "live";
    }
  }

  /* --------------------------------------------------------------- pointers */

  const drag = { active: false, id: -1, x: 0, y: 0, moved: false };

  const onDown = (event) => {
    if (event.button > 0) return;
    drag.active = true;
    drag.id = event.pointerId;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.moved = false;
    canvas.setPointerCapture?.(event.pointerId);
    canvas.style.cursor = "grabbing";
  };

  const onMove = (event) => {
    if (!drag.active || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
    target.y += dx * 0.0065;
    target.tilt = clamp(target.tilt + dy * 0.0045, -0.38, 0.58);
  };

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = ((clientX - rect.left) / rect.width) * 2 - 1;
    const py = -(((clientY - rect.top) / rect.height) * 2 - 1);

    const candidates = [{ index: -1, position: new THREE.Vector3(0, 0, 0) }];
    for (let i = 0; i < bodies.length; i += 1) {
      const position = new THREE.Vector3();
      bodies[i].mesh.getWorldPosition(position);
      candidates.push({ index: i, position });
    }

    let best = null;
    let bestDistance = 40; // px
    for (const candidate of candidates) {
      const projected = candidate.position.clone().project(camera);
      if (projected.z > 1) continue;
      const dx = ((projected.x - px) * rect.width) / 2;
      const dy = ((projected.y - py) * rect.height) / 2;
      const distance = Math.hypot(dx, dy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate.index;
      }
    }
    if (best !== null) select(best);
  }

  function select(index) {
    if (index === selected) return;
    selected = index;
    setReadout(index);
  }

  const onUp = (event) => {
    if (!drag.active || event.pointerId !== drag.id) return;
    drag.active = false;
    canvas.releasePointerCapture?.(event.pointerId);
    canvas.style.cursor = "grab";
    if (!drag.moved && event.type === "pointerup") pick(event.clientX, event.clientY);
  };

  const offs = [
    ctx.on(canvas, "pointerdown", onDown),
    ctx.on(canvas, "pointermove", onMove),
    ctx.on(canvas, "pointerup", onUp),
    ctx.on(canvas, "pointercancel", onUp),
    ctx.on(document, "ui:theme", onTheme),
    /* Keyboard: arrow keys nudge the view when the stage has focus. */
    ctx.on(canvas, "keydown", (event) => {
      if (event.key === "ArrowLeft") target.y -= 0.12;
      else if (event.key === "ArrowRight") target.y += 0.12;
      else if (event.key === "ArrowUp") target.tilt = clamp(target.tilt - 0.06, -0.38, 0.58);
      else if (event.key === "ArrowDown") target.tilt = clamp(target.tilt + 0.06, -0.38, 0.58);
      else return;
      event.preventDefault();
    }),
  ];

  const resizeObserver = new ResizeObserver(() => {
    resize();
    render();
  });
  resizeObserver.observe(stage);

  const intersection = new IntersectionObserver(
    (records) => {
      visible = records.some((record) => record.isIntersecting);
    },
    { threshold: 0.02 }
  );
  intersection.observe(stage);

  const onPreference = () => {
    /* The controller tears the module down when reduce turns on; stopping the
       loop here also covers a flip that arrives before the controller's. */
    if (!reduce.matches) {
      last = 0;
      if (started) stage.dataset.state = "live";
    }
  };
  reduce.addEventListener("change", onPreference);

  canvas.style.cursor = "grab";
  /* The canvas is focusable and labelled only while the live scene runs, so a
     hidden decorative canvas never takes a tab stop. */
  canvas.removeAttribute("aria-hidden");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Interactive orrery: drag to tilt, click a planet to read its orbit");
  canvas.setAttribute("aria-describedby", "orrery-readout");

  resize();
  render();
  raf = requestAnimationFrame(frame);

  /* Mark live after the first painted frame so the poster never fades to an
     empty canvas. */
  requestAnimationFrame(() => {
    stage.dataset.state = "live";
  });

  return {
    destroy() {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      reduce.removeEventListener("change", onPreference);
      offs.forEach((off) => off());
      scene.traverse((node) => {
        node.geometry?.dispose?.();
        if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose?.());
        else node.material?.dispose?.();
      });
      renderer.dispose();
      renderer.forceContextLoss?.();
      stage.dataset.state = "poster";
      delete stage.dataset.selected;
      canvas.setAttribute("aria-hidden", "true");
      canvas.removeAttribute("tabindex");
      canvas.removeAttribute("aria-label");
      canvas.removeAttribute("aria-describedby");
      canvas.style.cursor = "";
      if (nameNode) nameNode.textContent = SUN.name;
      if (detailNode) detailNode.textContent = SUN.detail;
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
