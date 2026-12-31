/* Real-time 3D F1 Grand Prix Stadium, Earth Terrain & Multi-Car Telemetry Simulator (Three.js + GLB fleet) */
window.initF1World3D = function initF1World3D(opts) {
  const container = document.getElementById(opts.containerId);
  if (!container || typeof THREE === "undefined") return null;

  const DRIVER_COLORS = {
    VER: { body: 0x172554, accent: 0xef4444, hex: "#3b82f6", tyre: 0xfacc15, glb: "chassis-navy.glb", yaw: 0, spinAxis: "x" },
    NOR: { body: 0xff8000, accent: 0x111827, hex: "#ff8000", tyre: 0xf8fafc, glb: "chassis-mclaren.glb", yaw: 0, spinAxis: "x" },
    LEC: { body: 0x005aff, accent: 0xf8fafc, hex: "#38bdf8", tyre: 0xff3b30, glb: "chassis-williams.glb", yaw: Math.PI / 2, spinAxis: "z" },
    PIA: { body: 0xf97316, accent: 0x0ea5e9, hex: "#fb923c", tyre: 0xfacc15, glb: "chassis-mclaren.glb", yaw: 0, spinAxis: "x" },
    HAM: { body: 0x94a3b8, accent: 0x14b8a6, hex: "#14b8a6", tyre: 0xf8fafc, glb: "chassis-silver.glb", yaw: Math.PI / 2, spinAxis: "z" }
  };

  const MODEL_BASE = "https://anand0295.github.io/F1-Race-Engineering-Command-Centre/models/";
  const glbCache = {};

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", () => resolve(), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  let loaderPromise = null;
  function ensureGltfLoader() {
    if (loaderPromise) return loaderPromise;
    loaderPromise = Promise.all([
      typeof window.MeshoptDecoder === "undefined"
        ? loadScriptOnce("https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/libs/meshopt_decoder.js")
        : Promise.resolve(),
      typeof THREE.GLTFLoader === "undefined"
        ? loadScriptOnce("https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js")
        : Promise.resolve()
    ]).then(async () => {
      if (window.MeshoptDecoder && window.MeshoptDecoder.ready) {
        await window.MeshoptDecoder.ready;
      }
      const loader = new THREE.GLTFLoader();
      if (window.MeshoptDecoder) loader.setMeshoptDecoder(window.MeshoptDecoder);
      return loader;
    });
    return loaderPromise;
  }

  /* ---- Procedural Textures (Zero External Assets Required) ---- */
  function makeSkyTexture() {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, "#0b2e5e");
    g.addColorStop(0.28, "#1d63b8");
    g.addColorStop(0.47, "#6bb6ee");
    g.addColorStop(0.53, "#d8edff");
    g.addColorStop(0.58, "#f7e0b5");
    g.addColorStop(1.0, "#243b24");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);

    // Soft afternoon cumulus bands
    for (let i = 0; i < 42; i++) {
      const cx = (i * 173 + 47) % 1024;
      const cy = 140 + ((i * 59) % 105);
      const rx = 55 + ((i * 23) % 75);
      const ry = 12 + ((i * 11) % 16);
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, "rgba(255,255,255,0.42)");
      cg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Golden-hour broadcast sun halo
    const sg = ctx.createRadialGradient(210, 185, 6, 210, 185, 110);
    sg.addColorStop(0, "rgba(255,252,230,1)");
    sg.addColorStop(0.2, "rgba(255,236,170,0.65)");
    sg.addColorStop(1, "rgba(255,210,120,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(90, 65, 240, 240);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding || 3001;
    return tex;
  }

  function makeGrassTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2b4d22";
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? "rgba(74, 128, 44, 0.14)" : "rgba(24, 48, 18, 0.14)";
      ctx.fillRect(0, y, 512, 32);
    }
    for (let i = 0; i < 6500; i++) {
      const gx = (i * 197 + 13) % 512;
      const gy = (i * 311 + 29) % 512;
      ctx.fillStyle = i % 3 === 0 ? "rgba(116,158,68,0.18)" : "rgba(18,38,14,0.2)";
      ctx.fillRect(gx, gy, 3, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(42, 42);
    tex.encoding = THREE.sRGBEncoding || 3001;
    return tex;
  }

  function makeSponsorBannerTex(text, bg, fg, accent) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 10);
    ctx.fillRect(0, 86, 512, 10);
    ctx.fillStyle = fg;
    ctx.font = "900 42px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding || 3001;
    return tex;
  }

  function makeStartGridTex() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#f8fafc" : "#0f172a";
        ctx.fillRect(x * 32, y * 32, 32, 32);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    return tex;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ec5ef);
  scene.fog = new THREE.FogExp2(0xbad9f2, 0.00145);

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 400;
  const camera = new THREE.PerspectiveCamera(48, w / h, 0.2, 1400);
  camera.position.set(18, 32, 68);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (typeof THREE.ACESFilmicToneMapping !== "undefined") {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
  }
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const controls = typeof THREE.OrbitControls !== "undefined"
    ? new THREE.OrbitControls(camera, renderer.domElement)
    : null;
  if (controls) {
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.minDistance = 8;
    controls.maxDistance = 320;
  }

  /* ---- Sun, Sky & Stadium Lighting ---- */
  const hemiLight = new THREE.HemisphereLight(0xbfe3ff, 0x3b5c2b, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e0, 1.85);
  sunLight.position.set(-140, 165, -95);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 520;
  const dCam = 135;
  sunLight.shadow.camera.left = -dCam;
  sunLight.shadow.camera.right = dCam;
  sunLight.shadow.camera.top = dCam;
  sunLight.shadow.camera.bottom = -dCam;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.45);
  fillLight.position.set(110, 55, 110);
  scene.add(fillLight);

  /* ---- Sky Dome + Vast Earth Terrain + Distant Mountain Horizon ---- */
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(620, 32, 20),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, fog: false })
  );
  skyDome.rotation.y = Math.PI * 0.2;
  worldGroup.add(skyDome);

  const grassMat = new THREE.MeshStandardMaterial({
    map: makeGrassTexture(),
    roughness: 0.94,
    metalness: 0.02
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(580, 64), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // Rolling distant Earth hills & grandstand mountain backdrop
  const ridgeGeo = new THREE.ConeGeometry(42, 34, 7);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x2d4834, roughness: 0.96, flatShading: true });
  const ridgeMat2 = new THREE.MeshStandardMaterial({ color: 0x3b5941, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const dist = 290 + (i % 4) * 32;
    const mtn = new THREE.Mesh(ridgeGeo, i % 2 === 0 ? ridgeMat : ridgeMat2);
    const sx = 1.2 + ((i * 7) % 5) * 0.35;
    const sy = 0.65 + ((i * 11) % 6) * 0.28;
    mtn.scale.set(sx, sy, sx * 0.9);
    mtn.position.set(Math.cos(ang) * dist, 12 * sy - 1.5, Math.sin(ang) * dist);
    mtn.rotation.y = ang + i * 0.4;
    worldGroup.add(mtn);
  }

  // Broadcast helicopter circling high above the Grand Prix
  const chopper = new THREE.Group();
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 4.2), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.3 }));
  const cGlass = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.5), new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.85, roughness: 0.15 }));
  cGlass.position.set(0, 0.1, 1.6);
  const cTail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 3.2), new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.4 }));
  cTail.position.set(0, 0.25, -3.2);
  const cRotor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.32), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
  cRotor.position.set(0, 0.72, 0.2);
  const cBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
  cBeacon.position.set(0, -0.58, 0);
  chopper.add(cBody, cGlass, cTail, cRotor, cBeacon);
  worldGroup.add(chopper);

  const trackGroup = new THREE.Group();
  const stadiumGroup = new THREE.Group();
  const carsGroup = new THREE.Group();
  scene.add(trackGroup);
  scene.add(stadiumGroup);
  scene.add(carsGroup);

  const trackData = opts.tracksData;
  let currentRace = opts.initialRace || Object.keys(trackData)[0];
  let camMode = opts.initialCamera || "orbit";
  let playing = true;
  let playbackSpeed = 1.0;
  let simProgress = 0;
  let lastTs = performance.now();
  let lapDuration = 85;
  let activeDrivers = [];
  let focusDrvOverride = null;
  let carMeshes = {};
  let curvePts = [];
  let crowdData = null;
  const trackHighlightMode = opts.mode || "default";
  const extraState = { drift: 0, safetyCar: false };

  function makeBadgeSprite(label, hex) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(7, 10, 16, 0.88)";
      ctx.strokeStyle = hex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(6, 6, 116, 36, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 22px ui-monospace, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 64, 25);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(3.2, 1.2, 1);
    spr.position.set(0, 2.35, 0);
    return spr;
  }

  function attachRealGlb(root, drv, placeholderGroup) {
    const pal = DRIVER_COLORS[drv] || DRIVER_COLORS.VER;
    const url = MODEL_BASE + pal.glb;

    const applyScene = (baseScene) => {
      const clone = baseScene.clone(true);
      clone.rotation.y = pal.yaw;
      clone.traverse((m) => {
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = 5.4 / Math.max(size.z, 0.5);
      clone.scale.setScalar(scale);
      clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      const glbWheels = [];
      let glbDrs = null;
      clone.traverse((obj) => {
        if (/^(FL_Tyre|FR_Tyre|RL_Tyre|RR_Tyre|Rim_|WHEEL_LF$|WHEEL_RF$|WHEEL_LR$|WHEEL_RR$|wheel_FL$|wheel_FR$|wheel_RL$|wheel_RR$)/i.test(obj.name)) {
          glbWheels.push(obj);
        }
        if (/^(WING_REAR_DRS|RearWing_Element_1)$/i.test(obj.name)) {
          glbDrs = obj;
        }
      });

      root.add(clone);
      placeholderGroup.visible = false;
      if (glbWheels.length) root.userData.glbWheels = glbWheels;
      if (glbDrs) {
        root.userData.glbDrs = glbDrs;
        root.userData.glbDrsBase = glbDrs.rotation.x;
      }
      root.userData.spinAxis = pal.spinAxis;
    };

    if (glbCache[url]) {
      applyScene(glbCache[url]);
      return;
    }

    ensureGltfLoader().then((loader) => {
      loader.load(
        url,
        (gltf) => {
          glbCache[url] = gltf.scene;
          applyScene(gltf.scene);
        },
        undefined,
        () => { /* Keep fallback geometry if offline */ }
      );
    }).catch(() => {});
  }

  function buildF1CarMesh(drv) {
    const pal = DRIVER_COLORS[drv] || { body: 0x38bdf8, accent: 0xffffff, hex: "#38bdf8", tyre: 0xfacc15 };
    const root = new THREE.Group();
    const placeholder = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: pal.body, metalness: 0.5, roughness: 0.28 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.35, roughness: 0.55 });
    const accentMat = new THREE.MeshStandardMaterial({ color: pal.accent, metalness: 0.45, roughness: 0.3 });
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.82 });
    const rimMat = new THREE.MeshStandardMaterial({ color: pal.tyre, emissive: pal.tyre, emissiveIntensity: 0.35 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.42, 4.35), bodyMat);
    chassis.position.set(0, 0.44, 0.05);
    chassis.castShadow = true;
    placeholder.add(chassis);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.23, 1.6), accentMat);
    nose.position.set(0, 0.34, 2.6);
    nose.castShadow = true;
    placeholder.add(nose);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.34, 2.05), bodyMat);
    pod.position.set(0, 0.4, -0.2);
    pod.castShadow = true;
    placeholder.add(pod);

    const rw = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 0.56), accentMat);
    rw.position.set(0, 0.96, -2.18);
    placeholder.add(rw);
    root.userData.rearWing = rw;

    const fw = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.08, 0.62), darkMat);
    fw.position.set(0, 0.2, 3.08);
    placeholder.add(fw);

    const wheelCoords = [
      [-1.0, 0.35, 1.76], [1.0, 0.35, 1.76],
      [-1.0, 0.35, -1.56], [1.0, 0.35, -1.56]
    ];
    wheelCoords.forEach(([wx, wy, wz]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.38, 16), tyreMat);
      tire.rotation.z = Math.PI / 2;
      wg.add(tire);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.045, 8, 16), rimMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = wx > 0 ? 0.19 : -0.19;
      wg.add(ring);
      placeholder.add(wg);
    });
    root.add(placeholder);

    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff1111, emissive: 0x440000, emissiveIntensity: 0.45 });
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.12), tailMat);
    tailLight.position.set(0, 0.36, -2.55);
    root.add(tailLight);
    root.userData.tailMat = tailMat;

    const discMats = [];
    wheelCoords.forEach(([wx, wy, wz]) => {
      const dMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, emissive: 0xf97316, emissiveIntensity: 0.08 });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12), dMat);
      disc.rotation.z = Math.PI / 2;
      disc.position.set(wx > 0 ? wx - 0.22 : wx + 0.22, wy, wz);
      root.add(disc);
      discMats.push(dMat);
    });
    root.userData.discMats = discMats;

    const badge = makeBadgeSprite(drv, pal.hex);
    root.add(badge);
    root.userData.badge = badge;
    root.scale.set(1.38, 1.38, 1.38);

    attachRealGlb(root, drv, placeholder);
    return root;
  }

  function normalizeTrackPoints(pts) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity;
    pts.forEach(p => {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
    });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = minZ;
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const scale = 175 / span;
    return pts.map(p => new THREE.Vector3((p.x - cx) * scale, Math.max(0, (p.z - cz) * scale * 2.2), (p.y - cy) * scale));
  }

  function minTrackDist(x, z) {
    let minD2 = Infinity;
    for (let i = 0; i < curvePts.length; i += 2) {
      const dx = curvePts[i].x - x;
      const dz = curvePts[i].z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2);
  }

  function drawMinimap(carPositions) {
    if (!opts.minimapId) return;
    const canvas = document.getElementById(opts.minimapId);
    if (!canvas || !curvePts.length) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cw = canvas.width, ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    curvePts.forEach(p => {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    });
    const pad = 14;
    const s = Math.min((cw - pad * 2) / Math.max(1, maxX - minX), (ch - pad * 2) / Math.max(1, maxZ - minZ));
    const ox = (cw - (maxX - minX) * s) * 0.5 - minX * s;
    const oz = (ch - (maxZ - minZ) * s) * 0.5 - minZ * s;

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 4;
    ctx.beginPath();
    curvePts.forEach((p, idx) => {
      const px = p.x * s + ox, py = p.z * s + oz;
      if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "#e11d48";
    ctx.fillRect(curvePts[0].x * s + ox - 3, curvePts[0].z * s + oz - 3, 6, 6);

    carPositions.forEach(({ drv, pos }) => {
      const pal = DRIVER_COLORS[drv] || { hex: "#38bdf8" };
      ctx.fillStyle = pal.hex;
      ctx.beginPath();
      ctx.arc(pos.x * s + ox, pos.z * s + oz, drv === (focusDrvOverride || activeDrivers[0]) ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function buildStadiumEnvironment(refPts, curve) {
    const up = new THREE.Vector3(0, 1, 0);
    const crowdSlots = [];

    // Helper: create a multi-tier covered Grand Prix grandstand facing the track
    function addGrandstand(cx, cy, cz, yaw, length, tiers, bannerTex) {
      const g = new THREE.Group();
      g.position.set(cx, cy, cz);
      g.rotation.y = yaw;

      // Structural concrete base
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.2 });
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.4 });

      const depth = tiers * 1.45;
      const topH = tiers * 1.15;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(length, topH + 1.5, 0.7), baseMat);
      backWall.position.set(0, (topH + 1.5) * 0.5, -depth * 0.5);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      g.add(backWall);

      // Stepped concrete seating tiers & spectator anchor slots
      for (let t = 0; t < tiers; t++) {
        const ty = 0.7 + t * 1.05;
        const tz = depth * 0.5 - 0.9 - t * 1.38;
        const step = new THREE.Mesh(new THREE.BoxGeometry(length, 1.05, 1.4), seatMat);
        step.position.set(0, ty * 0.5 + 0.1, tz);
        step.castShadow = true;
        step.receiveShadow = true;
        g.add(step);

        // Populate densely with spectator coordinates
        for (let sx = -length * 0.47; sx <= length * 0.47; sx += 1.08) {
          if (((Math.abs(Math.round(sx * 7 + t * 13))) % 11) === 0) continue; // natural small gaps
          const wx = cx + Math.cos(-yaw) * sx + Math.sin(yaw) * tz;
          const wz = cz + Math.sin(-yaw) * sx + Math.cos(yaw) * tz;
          crowdSlots.push({ x: wx, y: cy + ty + 0.52, z: wz, phase: sx * 0.35 + t * 0.7 });
        }
      }

      // Swept grandstand canopy roof & columns
      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1.4, 0.42, depth + 3.2), roofMat);
      roof.position.set(0, topH + 3.2, 0.3);
      roof.rotation.x = 0.14;
      roof.castShadow = true;
      g.add(roof);

      [-length * 0.45, -length * 0.15, length * 0.15, length * 0.45].forEach((px) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, topH + 3.3, 8), pillarMat);
        col.position.set(px, (topH + 3.3) * 0.5, -depth * 0.45);
        g.add(col);
      });

      // Roof front sponsor fascia
      if (bannerTex) {
        const fascia = new THREE.Mesh(
          new THREE.BoxGeometry(length, 1.25, 0.18),
          new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.35 })
        );
        fascia.position.set(0, topH + 2.45, depth * 0.5 + 1.5);
        g.add(fascia);
      }

      stadiumGroup.add(g);
    }

    // Build Grandstands around clear straight / high-speed zones
    const sponsorTexA = makeSponsorBannerTex("GRAND PRIX STADIUM", "#0f172a", "#f8fafc", "#e10600");
    const sponsorTexB = makeSponsorBannerTex("F1 PADDOCK CLUB", "#111827", "#facc15", "#0284c7");
    const sponsorTexC = makeSponsorBannerTex("SECTOR APEX FANZONE", "#090d16", "#38bdf8", "#e10600");

    const standCandidates = [0.02, 0.22, 0.46, 0.72, 0.88];
    const placedStands = [];
    standCandidates.forEach((u, idx) => {
      const ci = Math.floor(u * (curve.length - 1));
      const pA = curve[ci];
      const pB = curve[(ci + 3) % curve.length];
      const dir = new THREE.Vector3().subVectors(pB, pA).normalize();
      const side = new THREE.Vector3().crossVectors(dir, up).normalize();

      for (const sign of [1, -1]) {
        const dist = 16.5;
        const cx = pA.x + side.x * sign * dist;
        const cz = pA.z + side.z * sign * dist;
        if (minTrackDist(cx, cz) < 12.5) continue;
        // Avoid overlapping an already placed grandstand
        const tooClose = placedStands.some((s) => Math.hypot(s.x - cx, s.z - cz) < 28);
        if (tooClose) continue;

        const yaw = Math.atan2(-side.x * sign, -side.z * sign);
        const tex = idx % 3 === 0 ? sponsorTexA : idx % 3 === 1 ? sponsorTexB : sponsorTexC;
        addGrandstand(cx, pA.y, cz, yaw, 28, 7, tex);
        placedStands.push({ x: cx, z: cz });
        break;
      }
    });

    // F1 Pit-Lane Complex & Branded Team Garages near start/finish
    const s0 = curve[0], s1 = curve[Math.min(4, curve.length - 1)];
    const sDir = new THREE.Vector3().subVectors(s1, s0).normalize();
    const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();
    let pitSign = 1;
    const pPlus = new THREE.Vector3().copy(s0).addScaledVector(sSide, 12.5);
    const pMinus = new THREE.Vector3().copy(s0).addScaledVector(sSide, -12.5);
    if (minTrackDist(pMinus.x, pMinus.z) > minTrackDist(pPlus.x, pPlus.z)) pitSign = -1;

    const pitCenter = new THREE.Vector3().copy(s0).addScaledVector(sSide, pitSign * 12.2);
    if (minTrackDist(pitCenter.x, pitCenter.z) >= 8.5) {
      const pitComplex = new THREE.Group();
      pitComplex.position.copy(pitCenter);
      pitComplex.rotation.y = Math.atan2(sDir.x, sDir.z);

      // Pit-lane asphalt apron
      const pitLane = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.08, 44),
        new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.78 })
      );
      pitLane.position.set(-pitSign * 3.8, 0.04, 0);
      pitLane.receiveShadow = true;
      pitComplex.add(pitLane);

      // Garage building & glass Paddock Club second floor
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 5.2, 42),
        new THREE.MeshStandardMaterial({ color: 0x151923, roughness: 0.65, metalness: 0.25 })
      );
      building.position.set(pitSign * 2.1, 2.6, 0);
      building.castShadow = true;
      pitComplex.add(building);

      const glassDeck = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 2.0, 41),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.75, roughness: 0.18, transparent: true, opacity: 0.72 })
      );
      glassDeck.position.set(pitSign * 1.9, 4.1, 0);
      pitComplex.add(glassDeck);

      // 4 Branded Constructor Garage Bays (Red Bull, Mercedes-AMG, McLaren, Williams)
      const teamCols = [0x1d4ed8, 0x14b8a6, 0xff8000, 0x005aff];
      teamCols.forEach((col, ti) => {
        const door = new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 2.4, 8.2),
          new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.22 })
        );
        door.position.set(-pitSign * 1.35, 1.25, -14.5 + ti * 9.6);
        pitComplex.add(door);
      });

      stadiumGroup.add(pitComplex);
    }

    // Iconic Illuminated Scoring Tower near Start/Finish
    const towerPos = new THREE.Vector3().copy(s0).addScaledVector(sSide, -pitSign * 11.5).addScaledVector(sDir, 14);
    if (minTrackDist(towerPos.x, towerPos.z) >= 8.5) {
      const tower = new THREE.Group();
      tower.position.set(towerPos.x, s0.y, towerPos.z);
      const pylon = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 17, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.35 })
      );
      pylon.position.y = 8.5;
      pylon.castShadow = true;
      tower.add(pylon);
      [0xe10600, 0x3b82f6, 0xff8000, 0x14b8a6, 0x38bdf8].forEach((c, idx) => {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 1.15, 2.55),
          new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.85 })
        );
        strip.position.y = 14.5 - idx * 1.65;
        tower.add(strip);
      });
      stadiumGroup.add(tower);
    }

    // Over-Track Sponsor Bridges & F1 Start-Lights Gantry
    const bridgeTex = makeSponsorBannerTex("FORMULA 1 GRAND PRIX", "#0f172a", "#ffffff", "#e10600");
    const bridge2Tex = makeSponsorBannerTex("PIRELLI · DRS ZONE", "#18181b", "#facc15", "#e10600");

    [0, Math.floor(curve.length * 0.52)].forEach((idx, bi) => {
      const p = curve[idx];
      const pNext = curve[(idx + 1) % curve.length];
      const d = new THREE.Vector3().subVectors(pNext, p).normalize();
      const s = new THREE.Vector3().crossVectors(d, up).normalize();
      const gantry = new THREE.Group();
      gantry.position.copy(p);

      const postMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.6, roughness: 0.4 });
      const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.6, 0.55), postMat);
      leftP.position.copy(s).multiplyScalar(-5.4); leftP.position.y = 4.3; leftP.castShadow = true;
      const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.6, 0.55), postMat);
      rightP.position.copy(s).multiplyScalar(5.4); rightP.position.y = 4.3; rightP.castShadow = true;

      const rotY = Math.atan2(s.x, s.z) + Math.PI / 2;
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(11.8, 1.45, 0.8),
        new THREE.MeshStandardMaterial({ map: bi === 0 ? bridgeTex : bridge2Tex, roughness: 0.35 })
      );
      beam.position.y = 8.1;
      beam.rotation.y = rotY;
      beam.castShadow = true;
      gantry.add(leftP, rightP, beam);

      if (bi === 0) {
        // 5 F1 Starting Light Pods
        for (let l = -2; l <= 2; l++) {
          const pod = new THREE.Mesh(
            new THREE.BoxGeometry(0.55, 0.85, 0.95),
            new THREE.MeshStandardMaterial({ color: 0x090d16 })
          );
          pod.position.set(s.x * l * 1.45, 7.05, s.z * l * 1.45);
          pod.rotation.y = rotY;
          const led = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshStandardMaterial({ color: 0xff1111, emissive: 0xff1111, emissiveIntensity: 1.8 })
          );
          led.position.set(0, -0.15, 0);
          pod.add(led);
          gantry.add(pod);
        }
      }
      stadiumGroup.add(gantry);
    });

    // Stadium Floodlight Towers ringing the circuit
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.35 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
    for (let f = 0; f < 10; f++) {
      const ci = Math.floor((f / 10) * (curve.length - 1));
      const p = curve[ci], pN = curve[(ci + 1) % curve.length];
      const d = new THREE.Vector3().subVectors(pN, p).normalize();
      const s = new THREE.Vector3().crossVectors(d, up).normalize();
      const sign = f % 2 === 0 ? 1 : -1;
      const fx = p.x + s.x * sign * 22;
      const fz = p.z + s.z * sign * 22;
      if (minTrackDist(fx, fz) < 13) continue;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 19, 8), poleMat);
      pole.position.set(fx, p.y + 9.5, fz);
      pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 0.6), lampMat);
      head.position.set(fx, p.y + 19.2, fz);
      head.lookAt(p.x, p.y, p.z);
      stadiumGroup.add(pole, head);
    }

    // Instanced Animated Crowd in Grandstands (~1,500–2,500 spectators!)
    if (crowdSlots.length) {
      const torsoGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.72, 6);
      const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
      const inst = new THREE.InstancedMesh(torsoGeo, crowdMat, crowdSlots.length);
      inst.castShadow = true;
      const dummy = new THREE.Object3D();
      const shirtColors = [
        new THREE.Color(0xe10600),
        new THREE.Color(0xff8000),
        new THREE.Color(0x1d4ed8),
        new THREE.Color(0xf8fafc),
        new THREE.Color(0x14b8a6),
        new THREE.Color(0xfacc15),
        new THREE.Color(0xec4899)
      ];
      crowdSlots.forEach((slot, i) => {
        dummy.position.set(slot.x, slot.y, slot.z);
        dummy.rotation.set(0, (i * 0.7) % 6.28, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, shirtColors[i % shirtColors.length]);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      stadiumGroup.add(inst);
      crowdData = { mesh: inst, slots: crowdSlots, dummy: new THREE.Object3D() };
    } else {
      crowdData = null;
    }

    // Instanced Trackside Trees & Foliage around Earth Infield / Perimeter
    const treePositions = [];
    for (let i = 0; i < 360; i++) {
      const ang = (i * 2.39996) % 6.283;
      const rad = 32 + ((i * 37) % 210);
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;
      if (minTrackDist(tx, tz) < 17.5) continue;
      if (placedStands.some((st) => Math.hypot(st.x - tx, st.z - tz) < 18)) continue;
      treePositions.push({ x: tx, z: tz, sc: 0.65 + (i % 4) * 0.2 });
    }
    if (treePositions.length) {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.0, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.95 });
      const crownGeo = new THREE.ConeGeometry(1.35, 4.4, 8);
      const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
      crowns.castShadow = true;
      const dummy = new THREE.Object3D();
      const leafCols = [new THREE.Color(0x1f5129), new THREE.Color(0x2a6633), new THREE.Color(0x36753d)];
      treePositions.forEach((t, i) => {
        dummy.position.set(t.x, 0.9 * t.sc - 0.15, t.z);
        dummy.scale.setScalar(t.sc);
        dummy.rotation.y = i;
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(t.x, 3.8 * t.sc - 0.15, t.z);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
        crowns.setColorAt(i, leafCols[i % leafCols.length]);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      stadiumGroup.add(trunks, crowns);
    }

    // Braking distance marker boards (150 / 100 / 50)
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const redBoardMat = new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.4 });
    for (let i = 4; i < refPts.length - 4; i += 14) {
      if ((refPts[i].brk || 0) > 0 && (refPts[i - 2].brk || 0) === 0) {
        const p = curve[i], pN = curve[(i + 1) % curve.length];
        const d = new THREE.Vector3().subVectors(pN, p).normalize();
        const s = new THREE.Vector3().crossVectors(d, up).normalize();
        const sign = (refPts[i].ay || 0) >= 0 ? -1 : 1;
        const bx = p.x + s.x * sign * 6.2;
        const bz = p.z + s.z * sign * 6.2;
        if (minTrackDist(bx, bz) < 4.5) continue;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.35), (i % 2 === 0) ? redBoardMat : boardMat);
        b.position.set(bx, p.y + 0.9, bz);
        b.rotation.y = Math.atan2(d.x, d.z);
        stadiumGroup.add(b);
      }
    }
  }

  function buildTrack(raceName) {
    currentRace = raceName;
    while (trackGroup.children.length) trackGroup.remove(trackGroup.children[0]);
    while (stadiumGroup.children.length) stadiumGroup.remove(stadiumGroup.children[0]);
    while (carsGroup.children.length) carsGroup.remove(carsGroup.children[0]);
    carMeshes = {};
    crowdData = null;

    const raceObj = trackData[raceName] || {};
    activeDrivers = Object.keys(raceObj);
    if (!activeDrivers.length) return;

    const refPts = raceObj[activeDrivers[0]];
    lapDuration = refPts[refPts.length - 1].t || 85;
    curvePts = normalizeTrackPoints(refPts);

    const ribbonPos = [];
    const ribbonColors = [];
    const apronPos = [];
    const apronColors = [];
    const kerbPos = [];
    const kerbColors = [];
    const barrierPos = [];
    const up = new THREE.Vector3(0, 1, 0);
    const halfW = 3.5;

    for (let i = 0; i < curvePts.length; i++) {
      const p = curvePts[i];
      const next = curvePts[(i + 1) % curvePts.length];
      const next2 = curvePts[(i + 2) % curvePts.length];
      const dir = new THREE.Vector3().subVectors(next, p).normalize();
      const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(halfW);
      const pL = new THREE.Vector3().subVectors(p, side);
      const pR = new THREE.Vector3().addVectors(p, side);
      const dirN = new THREE.Vector3().subVectors(next2, next).normalize();
      const sideN = new THREE.Vector3().crossVectors(dirN, up).normalize().multiplyScalar(halfW);
      const nL = new THREE.Vector3().subVectors(next, sideN);
      const nR = new THREE.Vector3().addVectors(next, sideN);

      ribbonPos.push(pL.x, pL.y + 0.02, pL.z, pR.x, pR.y + 0.02, pR.z, nL.x, nL.y + 0.02, nL.z);
      ribbonPos.push(pR.x, pR.y + 0.02, pR.z, nR.x, nR.y + 0.02, nR.z, nL.x, nL.y + 0.02, nL.z);

      const sample = refPts[i];
      let c = new THREE.Color(0x232830);
      if (sample.brk > 0) {
        c = new THREE.Color(0x3a2024);
      } else if (sample.drs >= 10) {
        c = new THREE.Color(0x1f312b);
      }
      for (let v = 0; v < 6; v++) ribbonColors.push(c.r, c.g, c.b);

      // FIA Gravel / Tarmac Runoff & SQL Sector Aprons flanking track
      const frac = i / curvePts.length;
      const apronScale = trackHighlightMode === "sql" ? 2.15 : ((sample.brk > 0 || Math.abs(sample.ay || 0) > 1.3) ? 2.45 : 1.55);
      const a0L = p.clone().addScaledVector(side, -apronScale);
      const a0R = p.clone().addScaledVector(side, apronScale);
      const a1L = next.clone().addScaledVector(sideN, -apronScale);
      const a1R = next.clone().addScaledVector(sideN, apronScale);
      apronPos.push(a0L.x, a0L.y - 0.05, a0L.z, a0R.x, a0R.y - 0.05, a0R.z, a1L.x, a1L.y - 0.05, a1L.z);
      apronPos.push(a0R.x, a0R.y - 0.05, a0R.z, a1R.x, a1R.y - 0.05, a1R.z, a1L.x, a1L.y - 0.05, a1L.z);

      let ac;
      if (trackHighlightMode === "sql") {
        ac = frac < 0.33 ? new THREE.Color(0x0284c7) : frac < 0.66 ? new THREE.Color(0xd97706) : new THREE.Color(0x7c3aed);
      } else if (sample.brk > 0 || Math.abs(sample.ay || 0) > 1.8) {
        ac = new THREE.Color(0xb89f74); // Beige Grand Prix gravel trap
      } else {
        ac = new THREE.Color(0x1f3d68); // FIA blue painted tarmac runoff
      }
      for (let v = 0; v < 6; v++) apronColors.push(ac.r, ac.g, ac.b);

      // Red & White FIA Serrated Apex Kerbs
      if (sample.brk > 0 || Math.abs(sample.ay || 0) > 1.3) {
        const kc = new THREE.Color(i % 2 === 0 ? 0xe10600 : 0xf8fafc);
        const kOut = side.clone().multiplyScalar(1.22);
        const kOutN = sideN.clone().multiplyScalar(1.22);
        const k0A = pR.clone(), k0B = p.clone().add(kOut);
        const k1A = nR.clone(), k1B = next.clone().add(kOutN);
        kerbPos.push(k0A.x, k0A.y + 0.05, k0A.z, k0B.x, k0B.y + 0.05, k0B.z, k1A.x, k1A.y + 0.05, k1A.z);
        kerbPos.push(k0B.x, k0B.y + 0.05, k0B.z, k1B.x, k1B.y + 0.05, k1B.z, k1A.x, k1A.y + 0.05, k1A.z);
        for (let v = 0; v < 6; v++) kerbColors.push(kc.r, kc.g, kc.b);
      }

      // Outer Concrete & Steel Guardrail Walls on sweeping/braking sections
      if (sample.brk > 0 || Math.abs(sample.ay || 0) > 1.4 || i % 3 === 0) {
        const wallOff = (sample.ay || 0) >= 0 ? -apronScale * 0.96 : apronScale * 0.96;
        const w0 = p.clone().addScaledVector(side, wallOff);
        const w1 = next.clone().addScaledVector(sideN, wallOff);
        barrierPos.push(w0.x, w0.y, w0.z, w0.x, w0.y + 1.05, w0.z, w1.x, w1.y, w1.z);
        barrierPos.push(w0.x, w0.y + 1.05, w0.z, w1.x, w1.y + 1.05, w1.z, w1.x, w1.y, w1.z);
      }
    }

    const aGeom = new THREE.BufferGeometry();
    aGeom.setAttribute("position", new THREE.Float32BufferAttribute(apronPos, 3));
    aGeom.setAttribute("color", new THREE.Float32BufferAttribute(apronColors, 3));
    aGeom.computeVertexNormals();
    const apronMesh = new THREE.Mesh(aGeom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    apronMesh.receiveShadow = true;
    trackGroup.add(apronMesh);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
    geom.setAttribute("color", new THREE.Float32BufferAttribute(ribbonColors, 3));
    geom.computeVertexNormals();
    const roadMesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.14, side: THREE.DoubleSide }));
    roadMesh.receiveShadow = true;
    trackGroup.add(roadMesh);

    if (kerbPos.length) {
      const kGeom = new THREE.BufferGeometry();
      kGeom.setAttribute("position", new THREE.Float32BufferAttribute(kerbPos, 3));
      kGeom.setAttribute("color", new THREE.Float32BufferAttribute(kerbColors, 3));
      kGeom.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(kGeom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
    }

    if (barrierPos.length) {
      const bGeom = new THREE.BufferGeometry();
      bGeom.setAttribute("position", new THREE.Float32BufferAttribute(barrierPos, 3));
      bGeom.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(bGeom, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.3, side: THREE.DoubleSide })));
    }

    // White asphalt boundary edge stripes + checkered Start/Finish strip
    const edgeL = [], edgeR = [];
    for (let i = 0; i < curvePts.length; i++) {
      const p = curvePts[i];
      const next = curvePts[(i + 1) % curvePts.length];
      const dir = new THREE.Vector3().subVectors(next, p).normalize();
      const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(halfW - 0.12);
      edgeL.push(new THREE.Vector3().subVectors(p, side).add(new THREE.Vector3(0, 0.045, 0)));
      edgeR.push(new THREE.Vector3().addVectors(p, side).add(new THREE.Vector3(0, 0.045, 0)));
    }
    edgeL.push(edgeL[0]);
    edgeR.push(edgeR[0]);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.72 });
    trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgeL), edgeMat));
    trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgeR), edgeMat));

    if (trackHighlightMode === "sql") {
      const closedPts = [...curvePts, curvePts[0]];
      const centerLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(closedPts),
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
      );
      centerLine.position.y = 0.06;
      trackGroup.add(centerLine);
    }

    // Checkered Start/Finish Strip
    const p0 = curvePts[0], p1 = curvePts[1];
    const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
    const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();
    const sfStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(halfW * 1.9, 1.8),
      new THREE.MeshStandardMaterial({ map: makeStartGridTex(), roughness: 0.6 })
    );
    sfStrip.rotation.x = -Math.PI / 2;
    sfStrip.rotation.z = -Math.atan2(sDir.x, sDir.z);
    sfStrip.position.set(p0.x, p0.y + 0.045, p0.z);
    trackGroup.add(sfStrip);

    // Populate Full Grand Prix Stadium, Garages, Crowd & Landscape
    buildStadiumEnvironment(refPts, curvePts);

    // Aim default stadium orbit camera right down the Start/Finish straight & grandstands
    if (camMode === "orbit") {
      const camAnchor = new THREE.Vector3().copy(p0).addScaledVector(sDir, -24).addScaledVector(sSide, 16);
      camera.position.set(camAnchor.x, p0.y + 15.5, camAnchor.z);
      if (controls) {
        controls.target.set(p0.x + sDir.x * 10, p0.y + 1.5, p0.z + sDir.z * 10);
        controls.update();
      } else {
        camera.lookAt(p0.x + sDir.x * 10, p0.y + 1.5, p0.z + sDir.z * 10);
      }
    }

    activeDrivers.forEach((drv) => {
      const mesh = buildF1CarMesh(drv);
      carsGroup.add(mesh);
      carMeshes[drv] = mesh;
    });
  }

  function sampleCarState(drv, prog) {
    const arr = (trackData[currentRace] || {})[drv];
    if (!arr || !arr.length || !curvePts.length) return null;
    const progNorm = ((prog % 1) + 1) % 1;
    const n = arr.length;
    const idxF = progNorm * (n - 1);
    const i0 = Math.floor(idxF);
    const i1 = Math.min(n - 1, i0 + 1);
    const frac = idxF - i0;
    const p0 = arr[i0], p1 = arr[i1];

    const cn = curvePts.length;
    const cIdxF = progNorm * (cn - 1);
    const c0 = Math.floor(cIdxF);
    const c1 = (c0 + 1) % cn;
    const cFrac = cIdxF - c0;
    const pos = new THREE.Vector3().lerpVectors(curvePts[c0], curvePts[c1], cFrac);
    const look = curvePts[(c0 + 2) % cn];
    return {
      pos, look,
      spd: Math.round(p0.spd + (p1.spd - p0.spd) * frac),
      rpm: Math.round(p0.rpm + (p1.rpm - p0.rpm) * frac),
      gear: p0.gear,
      thr: Math.round(p0.thr + (p1.thr - p0.thr) * frac),
      brk: p0.brk,
      drs: p0.drs,
      ax: p0.ax,
      ay: p0.ay,
      t: p0.t
    };
  }

  let crowdTick = 0;
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTs) / 1000, 0.1);
    lastTs = now;
    if (playing && activeDrivers.length) {
      simProgress = (simProgress + (dt * playbackSpeed) / lapDuration) % 1;
    }

    // Animate broadcast helicopter circling stadium
    const hAng = now * 0.00018;
    chopper.position.set(Math.cos(hAng) * 95, 54 + Math.sin(now * 0.0008) * 2.5, Math.sin(hAng) * 95);
    chopper.rotation.y = -hAng;
    cRotor.rotation.y += dt * 28;

    // Animate spectators cheering in stadium grandstands (lightweight 30Hz batch)
    crowdTick += dt;
    if (crowdData && crowdTick > 0.035) {
      crowdTick = 0;
      const { mesh, slots, dummy } = crowdData;
      const tSec = now * 0.006;
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        const hop = Math.max(0, Math.sin(tSec + sl.phase)) * 0.14;
        dummy.position.set(sl.x, sl.y + hop, sl.z);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    const focusDrv = (focusDrvOverride && activeDrivers.includes(focusDrvOverride))
      ? focusDrvOverride
      : activeDrivers[0];
    let focusState = null;
    const mapPositions = [];

    activeDrivers.forEach((drv, idx) => {
      const stagger = idx === 0 ? 0 : -idx * 0.012;
      const st = sampleCarState(drv, simProgress + stagger);
      const mesh = carMeshes[drv];
      if (!st || !mesh) return;
      if (drv === focusDrv) focusState = st;
      mapPositions.push({ drv, pos: st.pos });

      mesh.position.copy(st.pos);
      mesh.position.y += 0.1;
      mesh.lookAt(st.look.x, st.pos.y + 0.1, st.look.z);
      if (mesh.userData.badge) {
        mesh.userData.badge.visible = mesh.position.distanceTo(camera.position) > 10.5 && camMode !== "onboard";
      }

      const spinDelta = (st.spd / 3.6) * dt * playbackSpeed * 0.65;
      if (mesh.userData.glbWheels) {
        const ax = mesh.userData.spinAxis || "x";
        mesh.userData.glbWheels.forEach((w) => {
          if (ax === "z") w.rotation.z += spinDelta; else w.rotation.x += spinDelta;
        });
      }
      if (mesh.userData.glbDrs) {
        mesh.userData.glbDrs.rotation.x = (mesh.userData.glbDrsBase || 0) + (st.drs >= 10 ? 0.36 : 0);
      } else if (mesh.userData.rearWing) {
        mesh.userData.rearWing.rotation.x = st.drs >= 10 ? 0.36 : 0;
      }

      if (mesh.userData.discMats) {
        const dGlow = st.brk > 0 ? 2.2 : 0.08;
        mesh.userData.discMats.forEach((m) => { m.emissiveIntensity = dGlow; });
      }
      const tailMat = mesh.userData.tailMat;
      if (tailMat) {
        const scPulse = extraState.safetyCar && Math.sin(now * 0.015) > 0;
        tailMat.emissiveIntensity = st.brk > 0 ? 3.8 : (scPulse ? 3.2 : 0.35);
      }
    });

    drawMinimap(mapPositions);

    if (focusState) {
      if (camMode === "chase") {
        const fwd = new THREE.Vector3().subVectors(focusState.look, focusState.pos).normalize();
        const backPos = new THREE.Vector3().copy(focusState.pos).addScaledVector(fwd, -8.5);
        camera.position.lerp(new THREE.Vector3(backPos.x, focusState.pos.y + 3.0, backPos.z), 0.28);
        camera.lookAt(focusState.pos.x + fwd.x * 16, focusState.pos.y + 1.0, focusState.pos.z + fwd.z * 16);
        if (controls) controls.target.copy(focusState.pos);
      } else if (camMode === "onboard") {
        const fwd = new THREE.Vector3().subVectors(focusState.look, focusState.pos).normalize();
        camera.position.set(focusState.pos.x + fwd.x * 0.4, focusState.pos.y + 2.1, focusState.pos.z + fwd.z * 0.4);
        camera.lookAt(focusState.pos.x + fwd.x * 22, focusState.pos.y + 0.85, focusState.pos.z + fwd.z * 22);
        if (controls) controls.target.copy(focusState.look);
      } else if (camMode === "heli") {
        camera.position.lerp(new THREE.Vector3(focusState.pos.x + 25, focusState.pos.y + 40, focusState.pos.z + 25), 0.08);
        camera.lookAt(focusState.pos);
        if (controls) controls.target.copy(focusState.pos);
      } else if (controls) {
        controls.update();
      }
      if (opts.onTick) opts.onTick({ progress: simProgress, focusDrv, state: focusState, activeDrivers, race: currentRace, carStateFn: sampleCarState });
    }
    renderer.render(scene, camera);
  }

  function handleResize() {
    const nw = container.clientWidth || 800;
    const nh = container.clientHeight || 400;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  }
  window.addEventListener("resize", handleResize);

  buildTrack(currentRace);
  requestAnimationFrame(animate);

  return {
    setRace: (r) => { simProgress = 0; buildTrack(r); },
    setPlaying: (v) => { playing = v; },
    setSpeed: (s) => { playbackSpeed = s; },
    setProgress: (p) => { simProgress = p; },
    setCameraMode: (m) => {
      camMode = m;
      if (m === "orbit" && curvePts.length >= 2) {
        const p0 = curvePts[0], p1 = curvePts[1];
        const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
        const sSide = new THREE.Vector3().crossVectors(sDir, new THREE.Vector3(0, 1, 0)).normalize();
        const camAnchor = new THREE.Vector3().copy(p0).addScaledVector(sDir, -24).addScaledVector(sSide, 16);
        camera.position.set(camAnchor.x, p0.y + 15.5, camAnchor.z);
        if (controls) { controls.target.set(p0.x + sDir.x * 10, p0.y + 1.5, p0.z + sDir.z * 10); controls.update(); }
      }
    },
    setExtraState: (s) => Object.assign(extraState, s),
    setFocusDriver: (d) => { focusDrvOverride = d; },
    getRaces: () => Object.keys(trackData)
  };
};
