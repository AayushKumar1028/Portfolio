/* Interactive project previews.
 *
 * The four featured projects have no screenshots in their repositories, so
 * each one gets a small, clearly labelled interactive preview instead of a
 * fake image. Every preview is built from facts in the project's README:
 *
 *   gramchat   the Windows-style shell: feed, DMs, and Reels blocked
 *   proxima    route badges and the live workbench (CAD / code / research)
 *   orrery     six real planetary systems on a 2D canvas, time-compressed
 *   fps        a grid raycaster drawn on a 2D canvas: drag to look, click to fire
 *
 * Each mount is <div data-preview="name">. mountPreviews() fills every mount
 * in a root element; unmountPreviews() stops loops and observers before Barba
 * swaps the page. The previews need no libraries and no network.
 */

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/* ------------------------------------------------------------------- tabs */

/** Wire a role="tablist" group with roving tabindex and arrow keys. */
function wireTabs(buttons, onChange) {
  const activate = (button, focus = false) => {
    for (const item of buttons) {
      const on = item === button;
      item.setAttribute("aria-selected", String(on));
      item.tabIndex = on ? 0 : -1;
    }
    onChange(button);
    if (focus) button.focus();
  };

  for (const button of buttons) {
    button.tabIndex = button.getAttribute("aria-selected") === "true" ? 0 : -1;
    button.addEventListener("click", () => activate(button));
    button.addEventListener("keydown", (event) => {
      const index = buttons.indexOf(button);
      let next = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") next = buttons[(index + 1) % buttons.length];
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = buttons[(index - 1 + buttons.length) % buttons.length];
      else if (event.key === "Home") next = buttons[0];
      else if (event.key === "End") next = buttons[buttons.length - 1];
      if (next) {
        event.preventDefault();
        activate(next, true);
      }
    });
  }
}

const dots = `<span class="pv-window__dots" aria-hidden="true"><i></i><i></i><i></i></span>`;

/* ---------------------------------------------------------------- GramChat */

function gramchat(mount) {
  mount.innerHTML = `
    <div class="pv pv-gram">
      <div class="pv-window">
        <div class="pv-window__bar">
          ${dots}
          <span class="pv-window__title">GramChat — Windows</span>
          <span class="pv-window__chip pv-window__chip--accent">Reels + Explore blocked</span>
        </div>
        <div class="pv-gram__body">
          <div class="pv-gram__rail" role="tablist" aria-label="GramChat preview: pick a view">
            <button type="button" role="tab" id="pv-g-feed" aria-controls="pv-g-panel-feed" aria-selected="true" data-pv-tab="feed">Home</button>
            <button type="button" role="tab" id="pv-g-dm" aria-controls="pv-g-panel-dm" aria-selected="false" data-pv-tab="dm">Messages</button>
            <button type="button" role="tab" id="pv-g-reels" aria-controls="pv-g-panel-reels" aria-selected="false" data-pv-tab="reels">Reels</button>
          </div>
          <div class="pv-gram__main">
            <div class="pv-gram__panel" id="pv-g-panel-feed" role="tabpanel" aria-labelledby="pv-g-feed" data-pv-panel="feed">
              <div class="pv-gram__stories" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
              <div class="pv-gram__post">
                <span class="pv-gram__avatar pv-gram__avatar--a" aria-hidden="true"></span>
                <div class="pv-gram__lines" aria-hidden="true"><b></b><i></i><i></i><i></i></div>
              </div>
              <div class="pv-gram__post">
                <span class="pv-gram__avatar pv-gram__avatar--b" aria-hidden="true"></span>
                <div class="pv-gram__lines" aria-hidden="true"><b></b><i></i><i></i></div>
              </div>
              <p class="pv-gram__caption">Feed, profiles, follow requests and private accounts — the full web experience.</p>
            </div>
            <div class="pv-gram__panel" id="pv-g-panel-dm" role="tabpanel" aria-labelledby="pv-g-dm" data-pv-panel="dm" hidden>
              <div class="pv-gram__thread">
                <span class="pv-gram__avatar pv-gram__avatar--c" aria-hidden="true"></span>
                <div><strong>Direct Messages</strong><p>Voice and video calls over WebRTC</p></div>
                <span class="pv-gram__pill">Call</span>
              </div>
              <div class="pv-gram__thread">
                <span class="pv-gram__avatar pv-gram__avatar--a" aria-hidden="true"></span>
                <div><strong>@friend</strong><p>Voice call · 00:42</p></div>
                <span class="pv-gram__pill">Video</span>
              </div>
              <p class="pv-gram__caption">Messages stay inside the app. External links open in your system browser.</p>
            </div>
            <div class="pv-gram__panel pv-gram__blocked" id="pv-g-panel-reels" role="tabpanel" aria-labelledby="pv-g-reels" data-pv-panel="reels" hidden>
              <p class="pv-gram__stamp">Blocked</p>
              <p class="pv-gram__caption">Reels and Explore are hard-blocked by a native guard and an in-page guard.</p>
            </div>
          </div>
        </div>
      </div>
      <p class="pv__note"><span class="pv__dot" aria-hidden="true"></span>Interactive preview · drawn from the README, not a screenshot</p>
    </div>`;

  const buttons = [...mount.querySelectorAll("[data-pv-tab]")];
  const panels = [...mount.querySelectorAll("[data-pv-panel]")];
  wireTabs(buttons, (button) => {
    for (const panel of panels) panel.hidden = panel.dataset.pvPanel !== button.dataset.pvTab;
  });
}

/* ----------------------------------------------------------------- Proxima */

const PROXIMA_ROUTES = {
  cad: {
    prompt: "“Design a wall bracket for a 20 mm pipe and give me the STL.”",
    badge: "CAD · OPENSCAD",
    reply: "Bracket compiled in a Web Worker. The part opens in a rotatable 3D viewport, and the STL is ready to download.",
    tab: "3D part",
    meta: "Ollama QA pass · .scad kept · STL ready",
    art: `<svg class="pv-prox__part" viewBox="0 0 220 120" aria-hidden="true"><path d="M52 88 V50 Q52 34 68 34 H152 Q168 34 168 50 V88 M88 88 A22 22 0 0 1 132 88 M52 70 H30 M168 70 H190 M76 48 H144" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>`,
  },
  code: {
    prompt: "“Rewrite my landing page so it loads without JavaScript.”",
    badge: "CODE · COPILOT",
    reply: "The website rewriter produced a clean HTML file. The original was backed up first; Proxima never writes to disk on its own.",
    tab: "Live preview",
    meta: "Original backed up · diff ready · Save rewritten…",
    art: `<div class="pv-prox__code" aria-hidden="true"><span><i>&lt;main&gt;</i></span><span><i>&lt;h1&gt;</i> Snackbook Pro <i>&lt;/h1&gt;</i></span><span><i>&lt;p&gt;</i> Reads with scripts off. <i>&lt;/p&gt;</i></span><span><i>&lt;/main&gt;</i></span></div>`,
  },
  research: {
    prompt: "“Compare three classroom-safe bioplastics and cite sources.”",
    badge: "RESEARCH · PERPLEXITY",
    reply: "A structured research brief with sources, saved as Markdown and kept with the chat so it can be exported later.",
    tab: "Research brief",
    meta: "Markdown · sources included · export ready",
    art: `<div class="pv-prox__brief" aria-hidden="true"><b>Research brief</b><span></span><span></span><span></span><span class="short"></span></div>`,
  },
};

function proxima(mount) {
  mount.innerHTML = `
    <div class="pv pv-prox">
      <div class="pv-window">
        <div class="pv-window__bar">
          ${dots}
          <span class="pv-window__title">Proxima</span>
          <span class="pv-window__chip pv-window__chip--ok">HOME LAN</span>
          <span class="pv-window__ver">v1.5.1</span>
        </div>
        <div class="pv-prox__body">
          <p class="pv-prox__user"><span class="pv-prox__you">you</span><span data-pv-prompt>${PROXIMA_ROUTES.cad.prompt}</span></p>
          <div class="pv-prox__routes" role="tablist" aria-label="Proxima preview: pick a route">
            <button type="button" role="tab" id="pv-p-cad" aria-controls="pv-p-panel" aria-selected="true" data-pv-route="cad">CAD · OPENSCAD</button>
            <button type="button" role="tab" id="pv-p-code" aria-controls="pv-p-panel" aria-selected="false" data-pv-route="code">CODE · COPILOT</button>
            <button type="button" role="tab" id="pv-p-research" aria-controls="pv-p-panel" aria-selected="false" data-pv-route="research">RESEARCH · PERPLEXITY</button>
          </div>
          <div class="pv-prox__reply" id="pv-p-panel" role="tabpanel" aria-labelledby="pv-p-cad">
            <p class="pv-prox__message"><span class="pv-prox__badge" data-pv-badge>${PROXIMA_ROUTES.cad.badge}</span><span data-pv-reply>${PROXIMA_ROUTES.cad.reply}</span></p>
            <div class="pv-prox__workbench">
              <div class="pv-prox__wbhead" aria-hidden="true"><span class="is-on" data-pv-wbtab>${PROXIMA_ROUTES.cad.tab}</span><span>Code</span><span>Console</span></div>
              <div class="pv-prox__stage" data-pv-art>${PROXIMA_ROUTES.cad.art}</div>
            </div>
            <p class="pv-prox__meta" data-pv-meta>${PROXIMA_ROUTES.cad.meta}</p>
          </div>
        </div>
      </div>
      <p class="pv__note"><span class="pv__dot" aria-hidden="true"></span>Interface preview · route badges and workbench from the README</p>
    </div>`;

  const buttons = [...mount.querySelectorAll("[data-pv-route]")];
  const prompt = mount.querySelector("[data-pv-prompt]");
  const badge = mount.querySelector("[data-pv-badge]");
  const reply = mount.querySelector("[data-pv-reply]");
  const art = mount.querySelector("[data-pv-art]");
  const meta = mount.querySelector("[data-pv-meta]");
  const wbTab = mount.querySelector("[data-pv-wbtab]");
  const panel = mount.querySelector("#pv-p-panel");

  wireTabs(buttons, (button) => {
    const data = PROXIMA_ROUTES[button.dataset.pvRoute];
    if (!data) return;
    prompt.textContent = data.prompt;
    badge.textContent = data.badge;
    reply.textContent = data.reply;
    art.innerHTML = data.art;
    meta.textContent = data.meta;
    wbTab.textContent = data.tab;
    panel.setAttribute("aria-labelledby", button.id);
  });
}

/* ------------------------------------------------------------------ Orrery */

/* Real systems and rounded published values, matching the six systems the
 * Orrery simulator models. `period` is in years when `unit` is "yr", days
 * otherwise. `visual` periods are compressed for the preview only. */
const SOLAR_BODIES = [
  { name: "Mercury", a: 0.387, period: 0.241, color: "#b9b1a5", note: "0.39 AU · 88 days" },
  { name: "Venus", a: 0.723, period: 0.615, color: "#e6bf7c", note: "0.72 AU · 225 days" },
  { name: "Earth", a: 1, period: 1, color: "#6fa8ff", note: "1.00 AU · 365 days" },
  { name: "Mars", a: 1.524, period: 1.881, color: "#e2684a", note: "1.52 AU · 687 days" },
  { name: "Jupiter", a: 5.204, period: 11.86, color: "#d9a066", note: "5.20 AU · 11.9 years" },
  { name: "Saturn", a: 9.583, period: 29.46, color: "#e6cf9a", note: "9.58 AU · 29.5 years" },
  { name: "Uranus", a: 19.19, period: 84.01, color: "#8fd6d2", note: "19.19 AU · 84 years" },
  { name: "Neptune", a: 30.07, period: 164.8, color: "#5b7fe0", note: "30.07 AU · 164.8 years" },
  { name: "Pluto", a: 39.48, period: 247.9, color: "#c9b7a6", note: "39.48 AU · 248 years" },
];

const ORRERY_SYSTEMS = [
  {
    id: "solar",
    name: "Solar System",
    star: "G2V star",
    note: "Sun · 8 planets and Pluto · 18 moons",
    bodies: SOLAR_BODIES,
  },
  {
    id: "trappist",
    name: "TRAPPIST-1",
    star: "M8V ultracool dwarf",
    note: "Seven terrestrial planets",
    bodies: [
      { name: "b", a: 0.0115, period: 1.51, color: "#d9a066", note: "0.012 AU · 1.5 days" },
      { name: "c", a: 0.0158, period: 2.42, color: "#c9b7a6", note: "0.016 AU · 2.4 days" },
      { name: "d", a: 0.0223, period: 4.05, color: "#e2684a", note: "0.022 AU · 4.1 days" },
      { name: "e", a: 0.0293, period: 6.1, color: "#6fa8ff", note: "0.029 AU · 6.1 days" },
      { name: "f", a: 0.0385, period: 9.21, color: "#8fd6d2", note: "0.039 AU · 9.2 days" },
      { name: "g", a: 0.0469, period: 12.35, color: "#e6cf9a", note: "0.047 AU · 12.4 days" },
      { name: "h", a: 0.0619, period: 18.77, color: "#b9b1a5", note: "0.062 AU · 18.8 days" },
    ],
    suffix: "TRAPPIST-1",
  },
  {
    id: "proxima",
    name: "Proxima Centauri",
    star: "M5.5Ve flare star",
    note: "Planets d, b and the candidate c",
    bodies: [
      { name: "d", a: 0.0289, period: 5.12, color: "#e2684a", note: "0.029 AU · 5.1 days" },
      { name: "b", a: 0.0485, period: 11.19, color: "#6fa8ff", note: "0.049 AU · 11.2 days" },
      { name: "c", a: 1.49, period: 1900, color: "#d9a066", note: "Candidate · ≈1.49 AU · ≈1,900 days" },
    ],
    suffix: "Proxima",
  },
  {
    id: "kepler90",
    name: "Kepler-90",
    star: "G-type star",
    note: "Eight planets, including Kepler-90 i",
    bodies: [
      { name: "b", a: 0.074, period: 7.01, color: "#d9a066", note: "0.074 AU · 7.0 days" },
      { name: "c", a: 0.089, period: 8.72, color: "#c9b7a6", note: "0.089 AU · 8.7 days" },
      { name: "i", a: 0.107, period: 14.45, color: "#e2684a", note: "0.107 AU · 14.4 days" },
      { name: "d", a: 0.32, period: 59.74, color: "#6fa8ff", note: "0.32 AU · 59.7 days" },
      { name: "e", a: 0.42, period: 91.94, color: "#8fd6d2", note: "0.42 AU · 91.9 days" },
      { name: "f", a: 0.48, period: 124.91, color: "#e6cf9a", note: "0.48 AU · 124.9 days" },
      { name: "g", a: 0.71, period: 210.87, color: "#b9b1a5", note: "0.71 AU · 210.9 days" },
      { name: "h", a: 1.01, period: 331.6, color: "#9a8fd6", note: "1.01 AU · 331.6 days" },
    ],
    suffix: "Kepler-90",
  },
  {
    id: "cancri",
    name: "55 Cancri",
    star: "Orange subgiant",
    note: "A lava super-Earth and three gas giants",
    bodies: [
      { name: "e", a: 0.0154, period: 0.736, color: "#e2684a", note: "Lava super-Earth · 0.015 AU · 0.74 days" },
      { name: "b", a: 0.113, period: 14.65, color: "#d9a066", note: "0.11 AU · 14.7 days" },
      { name: "c", a: 0.237, period: 44.4, color: "#6fa8ff", note: "0.24 AU · 44.4 days" },
      { name: "d", a: 5.45, period: 4860, color: "#8fd6d2", note: "5.45 AU · 4,860 days" },
    ],
    suffix: "55 Cnc",
  },
  {
    id: "centauri",
    name: "Alpha Centauri",
    star: "G2V + K1V binary",
    note: "Binary with two disputed planet candidates",
    bodies: [
      { name: "Ab", a: 1.15, period: null, color: "#c9b7a6", note: "Disputed planet candidate (unconfirmed)" },
      { name: "Bb", a: 1.6, period: null, color: "#b9b1a5", note: "Disputed planet candidate (unconfirmed)" },
    ],
    binary: true,
    suffix: "Alpha Centauri",
  },
];

function orrery(mount) {
  const tabs = ORRERY_SYSTEMS.map(
    (system, index) =>
      `<button type="button" role="tab" id="pv-o-${system.id}" aria-controls="pv-o-panel" aria-selected="${index === 0}" data-pv-system="${system.id}">${system.name}</button>`
  ).join("");

  mount.innerHTML = `
    <div class="pv pv-orrery" data-pv-orrery>
      <div class="pv-orrery__tabs" role="tablist" aria-label="Orrery preview: pick a system">${tabs}</div>
      <div class="pv-orrery__stage" id="pv-o-panel" role="tabpanel" aria-labelledby="pv-o-solar">
        <canvas class="pv-orrery__canvas" aria-label="Orrery preview: click a body to read its orbit"></canvas>
        <div class="pv-orrery__readout" aria-live="off">
          <strong data-pv-body-name>Sun</strong>
          <span data-pv-body-note>G2V star</span>
        </div>
        <button type="button" class="pv-orrery__pause" data-pv-pause aria-pressed="false">Pause</button>
      </div>
      <p class="pv__note"><span class="pv__dot" aria-hidden="true"></span>Stylised 2D preview · six real systems, time-compressed periods</p>
    </div>`;

  const canvas = mount.querySelector(".pv-orrery__canvas");
  const ctx = canvas.getContext("2d");
  const nameNode = mount.querySelector("[data-pv-body-name]");
  const noteNode = mount.querySelector("[data-pv-body-note]");
  const pauseButton = mount.querySelector("[data-pv-pause]");
  const stage = mount.querySelector(".pv-orrery__stage");
  if (!ctx) return;

  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const buttons = [...mount.querySelectorAll("[data-pv-system]")];

  let system = ORRERY_SYSTEMS[0];
  let selected = -1; // -1 = star
  let elapsed = 0;
  let raf = 0;
  let last = 0;
  let visible = true;
  let paused = still.matches;
  let width = 0;
  let height = 0;
  let positions = [];

  if (still.matches) pauseButton.hidden = true;

  function palette() {
    const style = getComputedStyle(document.documentElement);
    return {
      ink: style.getPropertyValue("--ink").trim() || "#f4f1ea",
      mute: style.getPropertyValue("--mute").trim() || "#8b8f98",
      accent: style.getPropertyValue("--accent").trim() || "#ff5a1c",
    };
  }

  function compressed(body, index) {
    const max = Math.max(...system.bodies.map((item) => item.a));
    const min = Math.min(...system.bodies.map((item) => item.a));
    const ratio = max > min ? (Math.sqrt(body.a) - Math.sqrt(min)) / (Math.sqrt(max) - Math.sqrt(min)) : 0;
    return 0.24 + 0.76 * ratio + index * 0.0001;
  }

  function visualPeriod(body) {
    if (!body.period) return 14 + (body.a % 3) * 4;
    const max = Math.max(...system.bodies.map((item) => item.period || 0));
    const raw = system.bodies.map((item) => item.period || 0).filter(Boolean);
    const slowest = max || 1;
    const fastest = Math.min(...raw);
    /* Compressed but ordered: outer bodies still move, inner ones stay readable. */
    const span = Math.log(slowest / fastest || 2);
    const place = span > 0 ? Math.log((body.period || fastest) / fastest) / span : 0;
    return 5 + 21 * place;
  }

  function setReadout() {
    const item = selected < 0 ? { name: "Sun", note: system.star } : system.bodies[selected];
    const prefix = selected < 0 || !system.suffix || system.id === "solar" ? "" : `${system.suffix} `;
    nameNode.textContent = `${prefix}${item.name}`;
    noteNode.textContent = selected < 0 ? `${system.star} · ${system.note}` : item.note;
  }

  function select(index) {
    selected = index;
    setReadout();
    render();
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    width = Math.max(200, rect.width);
    height = Math.max(180, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function render() {
    if (!width || !height) return;
    const colors = palette();
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2;
    const maxRadius = Math.min(width, height) * 0.43;

    /* Orbit rings. */
    ctx.lineWidth = 1;
    for (let i = 0; i < system.bodies.length; i += 1) {
      const body = system.bodies[i];
      const r = compressed(body, i) * maxRadius;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.strokeStyle = i === selected ? colors.accent : colors.ink;
      ctx.globalAlpha = i === selected ? 0.75 : 0.16;
      ctx.setLineDash(body.note.includes("Disputed") || body.note.includes("Candidate") ? [4, 5] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    /* Star glow. */
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 46);
    glow.addColorStop(0, colors.accent);
    glow.addColorStop(0.22, `${colors.accent}cc`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, TAU);
    ctx.fill();

    /* Bodies. */
    positions = [{ x: cx, y: cy, index: -1, r: 12 }];
    for (let i = 0; i < system.bodies.length; i += 1) {
      const body = system.bodies[i];
      const r = compressed(body, i) * maxRadius;
      const speed = system.bodies.length > 1 ? TAU / visualPeriod(body) : 0;
      const angle = system.phase ?? (i * 2.1 + (system.id.length % 5) * 0.7);
      const theta = angle + elapsed * speed * (system.bodies.length > 1 ? 1 : 0);
      const x = cx + Math.cos(theta) * r;
      const y = cy + Math.sin(theta) * r * 0.86;
      const size = body.name.length <= 1 || system.id === "solar" ? (body.a > 4 ? 7 : 4.5) : 5;
      positions.push({ x, y, index: i, r: size + 8, body });

      if (i === selected) {
        ctx.beginPath();
        ctx.arc(x, y, size + 5, 0, TAU);
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.fillStyle = body.color;
      ctx.fill();
    }
    if (selected === -1 && system.binary) {
      /* Second star in the Alpha Centauri binary. */
      ctx.beginPath();
      ctx.arc(cx + 14, cy - 6, 4, 0, TAU);
      ctx.fillStyle = "#e6cf9a";
      ctx.fill();
    }

    /* Label the selection. */
    const chosen = selected < 0 ? { x: cx, y: cy, label: "Sun" } : positions[selected + 1];
    if (chosen) {
      const label = selected < 0 ? "Sun" : `${system.id === "solar" ? "" : `${system.suffix || ""} `}${system.bodies[selected].name}`;
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = colors.ink;
      ctx.textAlign = "center";
      ctx.fillText(label.trim(), clamp(chosen.x, 44, width - 44), clamp(chosen.y - (selected < 0 ? 20 : 16), 16, height - 8));
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!visible || paused || document.hidden || still.matches) return;
    elapsed += dt;
    render();
  }

  function start() {
    cancelAnimationFrame(raf);
    last = 0;
    if (!paused && !still.matches) raf = requestAnimationFrame(frame);
  }

  const localPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const nearest = (point) => {
    let best = null;
    let bestDistance = 26;
    for (const item of positions) {
      const distance = Math.hypot(item.x - point.x, item.y - point.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = item;
      }
    }
    return best;
  };

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    canvas.style.cursor = nearest(localPoint(event)) ? "pointer" : "default";
  });
  canvas.addEventListener("click", (event) => {
    const hit = nearest(localPoint(event));
    if (hit) select(hit.index);
  });

  pauseButton.addEventListener("click", () => {
    paused = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Play" : "Pause";
    if (!paused) start();
  });

  wireTabs(buttons, (button) => {
    const next = ORRERY_SYSTEMS.find((item) => item.id === button.dataset.pvSystem);
    if (!next) return;
    system = next;
    selected = -1;
    elapsed = 0;
    stage.setAttribute("aria-labelledby", button.id);
    setReadout();
    render();
  });

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(stage);

  const intersection = new IntersectionObserver(
    (records) => {
      visible = records.some((record) => record.isIntersecting);
    },
    { threshold: 0.05 }
  );
  intersection.observe(stage);

  const onPreference = () => {
    if (still.matches) {
      cancelAnimationFrame(raf);
      paused = true;
      pauseButton.hidden = true;
      render();
    } else {
      pauseButton.hidden = false;
      paused = false;
      pauseButton.setAttribute("aria-pressed", "false");
      pauseButton.textContent = "Pause";
      start();
    }
  };
  still.addEventListener("change", onPreference);

  const onTheme = () => render();
  document.addEventListener("ui:theme", onTheme);

  resize();
  setReadout();
  start();

  return () => {
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    still.removeEventListener("change", onPreference);
    document.removeEventListener("ui:theme", onTheme);
  };
}

/* --------------------------------------------------------- First-Person-Shooter */

const FPS_MAP = [
  "1111111111111111",
  "1000000010000001",
  "1000000010000001",
  "1022200000000001",
  "1000200000111001",
  "1000000000100001",
  "1000010000100001",
  "1000010000000001",
  "1000010000222001",
  "1000000000200001",
  "1000000000200001",
  "1001110000000001",
  "1000000000010001",
  "1000000000010001",
  "1000000000000001",
  "1111111111111111",
];

function fps(mount) {
  mount.innerHTML = `
    <div class="pv pv-fps">
      <div class="pv-fps__screen">
        <canvas class="pv-fps__canvas" width="640" height="400" tabindex="0" role="img" aria-label="Interactive raycast preview. Drag or press A and D to look around; click to fire."></canvas>
        <div class="pv-fps__hud" aria-hidden="true">
          <span class="pv-fps__tag">FPS · preview</span>
          <span class="pv-fps__ammo" data-pv-ammo>AMMO 12</span>
        </div>
        <p class="pv-fps__hint">Drag to look · click to fire · A / D to turn</p>
      </div>
      <p class="pv__note"><span class="pv__dot" aria-hidden="true"></span>Interactive preview · a small 2D-canvas raycaster, not the C++ build</p>
    </div>`;

  const canvas = mount.querySelector(".pv-fps__canvas");
  const ctx = canvas.getContext("2d");
  const ammoNode = mount.querySelector("[data-pv-ammo]");
  const hint = mount.querySelector(".pv-fps__hint");
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const COLS = 160;
  const COLUMN = W / COLS;
  const FOV = 0.66;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");

  let px = 2.5;
  let py = 13.5;
  let angle = -Math.PI / 2;
  let bob = 0;
  let recoil = 0;
  let flash = 0;
  let ammo = 12;
  let reload = 0;
  let raf = 0;
  let last = 0;
  let visible = true;
  const drag = { active: false, id: -1, x: 0, moved: false };
  const keys = new Set();

  const cell = (x, y) => {
    const row = FPS_MAP[Math.floor(y)];
    if (!row) return 1;
    const value = row[Math.floor(x)];
    return value ? Number(value) : 0;
  };

  function setAmmo() {
    ammoNode.textContent = reload > 0 ? "RELOAD…" : `AMMO ${String(ammo).padStart(2, "0")}`;
  }

  function fire() {
    if (reload > 0 || ammo <= 0) return;
    ammo -= 1;
    flash = 0.09;
    recoil = 1;
    if (ammo === 0) reload = 0.9;
    setAmmo();
    if (still.matches) draw();
  }

  function update(dt) {
    const turnSpeed = 2.3;
    if (keys.has("a") || keys.has("arrowleft")) angle -= turnSpeed * dt;
    if (keys.has("d") || keys.has("arrowright")) angle += turnSpeed * dt;

    if (reload > 0) {
      reload -= dt;
      if (reload <= 0) {
        reload = 0;
        ammo = 12;
        setAmmo();
      }
    }
    if (flash > 0) flash = Math.max(0, flash - dt);
    if (recoil > 0) recoil = Math.max(0, recoil - dt * 5);
    bob += dt * 6;
  }

  function draw() {
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const planeX = -dirY * FOV;
    const planeY = dirX * FOV;

    /* Ceiling and floor. */
    const ceiling = ctx.createLinearGradient(0, 0, 0, H / 2);
    ceiling.addColorStop(0, "#07080a");
    ceiling.addColorStop(1, "#111419");
    ctx.fillStyle = ceiling;
    ctx.fillRect(0, 0, W, H / 2);
    const floor = ctx.createLinearGradient(0, H / 2, 0, H);
    floor.addColorStop(0, "#111419");
    floor.addColorStop(1, "#22262d");
    ctx.fillStyle = floor;
    ctx.fillRect(0, H / 2, W, H / 2);

    /* Walls — one DDA ray per column. */
    for (let col = 0; col < COLS; col += 1) {
      const cameraX = (2 * col) / COLS - 1;
      const rayX = dirX + planeX * cameraX;
      const rayY = dirY + planeY * cameraX;

      let mapX = Math.floor(px);
      let mapY = Math.floor(py);
      const deltaX = Math.abs(1 / (rayX || 1e-6));
      const deltaY = Math.abs(1 / (rayY || 1e-6));
      const stepX = rayX < 0 ? -1 : 1;
      const stepY = rayY < 0 ? -1 : 1;
      let sideX = (rayX < 0 ? px - mapX : mapX + 1 - px) * deltaX;
      let sideY = (rayY < 0 ? py - mapY : mapY + 1 - py) * deltaY;
      let side = 0;
      let tile = 0;

      for (let guard = 0; guard < 64; guard += 1) {
        if (sideX < sideY) {
          sideX += deltaX;
          mapX += stepX;
          side = 0;
        } else {
          sideY += deltaY;
          mapY += stepY;
          side = 1;
        }
        tile = cell(mapX, mapY);
        if (tile) break;
      }

      const raw = side === 0 ? sideX - deltaX : sideY - deltaY;
      const distance = Math.max(0.08, raw);
      const height = Math.min(H * 1.6, H / distance);
      const top = (H - height) / 2 + Math.sin(bob) * 2;

      const fog = clamp(1 - distance / 17, 0.12, 1);
      const shade = (side === 1 ? 0.72 : 1) * fog;
      const base = tile === 2 ? [255, 90, 28] : [208, 202, 190];
      ctx.fillStyle = `rgb(${Math.round(base[0] * shade)}, ${Math.round(base[1] * shade)}, ${Math.round(base[2] * shade)})`;
      ctx.fillRect(Math.floor(col * COLUMN), top, Math.ceil(COLUMN) + 1, height);

      /* A faint darker seam on each slice reads as brick joints. */
      if (side === 1) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
        ctx.fillRect(Math.floor(col * COLUMN), top, 1, height);
      }
    }

    /* Crosshair. */
    ctx.fillStyle = "#ff5a1c";
    ctx.fillRect(W / 2 - 6, H / 2 - 1, 4, 2);
    ctx.fillRect(W / 2 + 2, H / 2 - 1, 4, 2);
    ctx.fillRect(W / 2 - 1, H / 2 - 6, 2, 4);
    ctx.fillRect(W / 2 - 1, H / 2 + 2, 2, 4);

    /* Gun — blocky pistol in the Doom tradition, drawn with rectangles. */
    const offset = recoil * 10;
    const sway = Math.sin(bob * 0.5) * 3;
    const gx = W / 2 + 26 + sway;
    const gy = H - 88 + offset + Math.cos(bob) * 2;
    ctx.fillStyle = "#2a2e36";
    ctx.fillRect(gx - 26, gy, 54, 22);
    ctx.fillStyle = "#3a404b";
    ctx.fillRect(gx - 14, gy - 34, 28, 36);
    ctx.fillStyle = "#1b1e24";
    ctx.fillRect(gx - 8, gy - 46, 16, 14);
    ctx.fillStyle = "#565e6c";
    ctx.fillRect(gx - 14, gy - 34, 6, 36);
    ctx.fillStyle = "#ff5a1c";
    ctx.fillRect(gx - 3, gy - 52, 6, 6);

    if (flash > 0) {
      ctx.fillStyle = "rgba(255, 196, 120, 0.92)";
      ctx.beginPath();
      ctx.moveTo(gx, gy - 78);
      ctx.lineTo(gx + 16, gy - 52);
      ctx.lineTo(gx, gy - 58);
      ctx.lineTo(gx - 16, gy - 52);
      ctx.closePath();
      ctx.fill();
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!visible || document.hidden || still.matches) return;
    update(dt);
    draw();
  }

  function start() {
    cancelAnimationFrame(raf);
    last = 0;
    if (!still.matches) raf = requestAnimationFrame(frame);
    else draw();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button > 0) return;
    drag.active = true;
    drag.id = event.pointerId;
    drag.x = event.clientX;
    drag.moved = false;
    canvas.setPointerCapture?.(event.pointerId);
    hint.classList.add("is-hidden");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag.active || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    drag.x = event.clientX;
    if (Math.abs(dx) > 1) drag.moved = true;
    angle += dx * 0.007;
    if (still.matches) draw();
  });
  const release = (event) => {
    if (!drag.active || event.pointerId !== drag.id) return;
    drag.active = false;
    canvas.releasePointerCapture?.(event.pointerId);
    if (!drag.moved && event.type === "pointerup") fire();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  canvas.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["a", "d", "arrowleft", "arrowright"].includes(key)) {
      keys.add(key);
      event.preventDefault();
    } else if (key === " " || key === "enter") {
      event.preventDefault();
      fire();
      if (still.matches) draw();
    }
  });
  canvas.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  canvas.addEventListener("blur", () => keys.clear());
  canvas.addEventListener("focus", () => hint.classList.add("is-hidden"));

  const intersection = new IntersectionObserver(
    (records) => {
      visible = records.some((record) => record.isIntersecting);
    },
    { threshold: 0.05 }
  );
  intersection.observe(canvas);

  const onPreference = () => start();
  still.addEventListener("change", onPreference);

  setAmmo();
  start();

  return () => {
    cancelAnimationFrame(raf);
    intersection.disconnect();
    still.removeEventListener("change", onPreference);
  };
}

/* ---------------------------------------------------------------- registry */

const BUILDERS = { gramchat, proxima, orrery, fps };
const mounted = new Map();

/** Build every [data-preview] mount inside `root` that is not built yet. */
export function mountPreviews(root = document) {
  const scope = root?.querySelectorAll ? root : document;
  for (const mount of scope.querySelectorAll("[data-preview]")) {
    if (mounted.has(mount)) continue;
    const build = BUILDERS[mount.dataset.preview];
    if (!build) continue;
    let cleanup = null;
    try {
      cleanup = build(mount) || null;
    } catch {
      /* A preview that cannot start leaves its fallback line in place. */
    }
    mounted.set(mount, typeof cleanup === "function" ? cleanup : () => {});
  }
}

/** Stop every preview and empty its mount (called before a Barba swap). */
export function unmountPreviews() {
  for (const [mount, cleanup] of mounted) {
    try {
      cleanup();
    } catch {
      /* already gone with the old container */
    }
    if (mount.isConnected) mount.replaceChildren();
  }
  mounted.clear();
}
