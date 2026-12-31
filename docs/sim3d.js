/* Real-time 3D F1 Grand Prix Stadium & Multi-Car Telemetry Simulator (Three.js + Real Downloaded GLB Cars, Stadiums, Grandstands, Paddock, Trees, Mountains & Helicopter) */
window.initF1World3D = function initF1World3D(opts) {
  const container = document.getElementById(opts.containerId);
  if (!container || typeof THREE === "undefined") return null;

  const DRIVER_COLORS = {
    VER: { body: 0x172554, accent: 0xef4444, hex: "#3b82f6", tyre: 0xfacc15, glb: "chassis-navy.glb", yaw: 0, spinAxis: "x", pace: 1.018, agg: 0.92, pitLap: 1, nextTyre: "#f8fafc" },
    NOR: { body: 0xff8000, accent: 0x111827, hex: "#ff8000", tyre: 0xf8fafc, glb: "chassis-mclaren.glb", yaw: 0, spinAxis: "x", pace: 1.014, agg: 0.88, pitLap: 2, nextTyre: "#ef4444" },
    LEC: { body: 0x005aff, accent: 0xf8fafc, hex: "#38bdf8", tyre: 0xff3b30, glb: "chassis-williams.glb", yaw: Math.PI / 2, spinAxis: "z", pace: 1.006, agg: 0.85, pitLap: 2, nextTyre: "#facc15" },
    PIA: { body: 0xf97316, accent: 0x0ea5e9, hex: "#fb923c", tyre: 0xfacc15, glb: "chassis-mclaren.glb", yaw: 0, spinAxis: "x", pace: 1.001, agg: 0.80, pitLap: 3, nextTyre: "#f8fafc" },
    HAM: { body: 0x94a3b8, accent: 0x14b8a6, hex: "#14b8a6", tyre: 0xf8fafc, glb: "chassis-silver.glb", yaw: Math.PI / 2, spinAxis: "z", pace: 0.996, agg: 0.78, pitLap: 3, nextTyre: "#ef4444" }
  };

  function skinCarTyreCompound(rootObj, tyreHexNum) {
    const wallCol = new THREE.Color(tyreHexNum).lerp(new THREE.Color(0x18181b), 0.35);
    rootObj.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const nextMats = mats.map((orig) => {
        const mn = (orig.name || "").toLowerCase();
        const isWall = mn.includes("sidewall") || mn === "ext_tyre" || mn === "tyres";
        const isRubber = mn.includes("slickrubber");
        if (!isWall && !isRubber) return orig;
        const m = orig.clone();
        if (isWall) m.color.copy(wallCol);
        else m.color.setHex(0x18181b);
        if (m.emissive) m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
        m.roughness = 0.74;
        return m;
      });
      node.material = Array.isArray(node.material) ? nextMats : nextMats[0];
    });
  }

  const MODEL_BASE = "https://anand0295.github.io/F1-Race-Engineering-Command-Centre/models/";
  const WORLD_BASE = MODEL_BASE + "world/";
  const glbCache = {};
  const glbPending = {};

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

  function loadGlb(url) {
    if (glbCache[url]) return Promise.resolve(glbCache[url]);
    if (glbPending[url]) return glbPending[url];
    glbPending[url] = ensureGltfLoader().then((loader) => new Promise((resolve) => {
      loader.load(
        url,
        (gltf) => {
          glbCache[url] = gltf.scene;
          resolve(gltf.scene);
        },
        undefined,
        () => resolve(null)
      );
    })).catch(() => null);
    return glbPending[url];
  }

  function groundClone(baseScene, scale, groundY) {
    const clone = baseScene.clone(true);
    clone.scale.setScalar(scale);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    clone.position.y += (groundY - box.min.y);
    clone.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return clone;
  }

  /* ---- Sky & Earth Textures ---- */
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
    for (let i = 0; i < 40; i++) {
      const cx = (i * 173 + 47) % 1024;
      const cy = 140 + ((i * 59) % 102);
      const rx = 55 + ((i * 23) % 72);
      const ry = 12 + ((i * 11) % 15);
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, "rgba(255,255,255,0.42)");
      cg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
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
  scene.fog = new THREE.FogExp2(0xbad9f2, 0.0014);

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 400;
  const camera = new THREE.PerspectiveCamera(48, w / h, 0.2, 1400);
  camera.position.set(18, 22, 54);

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

  scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x3b5c2b, 1.0));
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

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(640, 32, 20),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, fog: false })
  );
  skyDome.rotation.y = Math.PI * 0.2;
  worldGroup.add(skyDome);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(600, 64),
    new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 0.94, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // Load real Bell 429 Broadcast Helicopter GLB and Sculpted Alpine Mountain Peaks GLB for Earth skyline
  const chopperHolder = new THREE.Group();
  worldGroup.add(chopperHolder);
  loadGlb(WORLD_BASE + "bell_429_helicopter.glb").then((heliScene) => {
    if (!heliScene) return;
    const heli = heliScene.clone(true);
    heli.scale.setScalar(0.42);
    heli.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    chopperHolder.add(heli);
  });

  loadGlb(WORLD_BASE + "scenery_alpine_peak.glb").then((peakScene) => {
    if (!peakScene) return;
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const dist = 285 + (i % 4) * 32;
      const mtn = groundClone(peakScene, 2.2 + (i % 4) * 0.45, -1.0);
      mtn.position.x = Math.cos(ang) * dist;
      mtn.position.z = Math.sin(ang) * dist;
      mtn.rotation.y = ang + i * 0.4;
      worldGroup.add(mtn);
    }
  });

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
  let pitBoxSign = 1;
  let pitCrewSlots = [];
  let aiBrains = {};
  let simPitResetNonce = 0;
  let curveSides = [];
  let curveCurvatures = [];
  let racingLineOffsets = [];
  let crowdData = null;
  let buildToken = 0;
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

  function buildF1CarMesh(drv) {
    const pal = DRIVER_COLORS[drv] || DRIVER_COLORS.VER;
    const root = new THREE.Group();

    const badge = makeBadgeSprite(drv, pal.hex);
    root.add(badge);
    root.userData.badge = badge;
    root.scale.set(1.38, 1.38, 1.38);

    // Load downloaded F1 constructor GLB seamlessly
    loadGlb(MODEL_BASE + pal.glb).then((baseScene) => {
      if (!baseScene) return;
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

      const chassisPivot = new THREE.Group();
      chassisPivot.add(clone);
      root.add(chassisPivot);
      root.userData.chassisPivot = chassisPivot;
      if (glbWheels.length) root.userData.glbWheels = glbWheels;
      if (glbDrs) {
        root.userData.glbDrs = glbDrs;
        root.userData.glbDrsBase = glbDrs.rotation.x;
      }
      root.userData.spinAxis = pal.spinAxis;
      skinCarTyreCompound(clone, pal.tyre);
    });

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

  function populateRealGlbStadium(refPts, curve, myToken) {
    const up = new THREE.Vector3(0, 1, 0);

    Promise.all([
      loadGlb(WORLD_BASE + "kit_vip_grandstand.glb"),
      loadGlb(WORLD_BASE + "kit_f1_paddock.glb"),
      loadGlb(WORLD_BASE + "kit_fia_gantry.glb"),
      loadGlb(WORLD_BASE + "overheadLights.glb"),
      loadGlb(WORLD_BASE + "kit_floodlight_tower.glb"),
      loadGlb(WORLD_BASE + "kit_tire_barrier.glb"),
      loadGlb(WORLD_BASE + "kenney_flagCheckers.glb"),
      loadGlb(WORLD_BASE + "kenney_billboard.glb"),
      loadGlb(WORLD_BASE + "scenery_pine_tree.glb"),
      loadGlb(WORLD_BASE + "football_spectator.glb"),
      loadGlb(WORLD_BASE + "grandStandCovered.glb"),
      loadGlb(WORLD_BASE + "pit_crew.glb")
    ]).then(([
      vipStandScene,
      paddockScene,
      gantryScene,
      lightsArchScene,
      floodlightScene,
      tireScene,
      flagScene,
      billboardScene,
      pineScene,
      spectatorScene,
      kenneyStandScene,
      pitCrewScene
    ]) => {
      if (myToken !== buildToken) return;

      const s0 = curve[0], s1 = curve[Math.min(4, curve.length - 1)];
      const sDir = new THREE.Vector3().subVectors(s1, s0).normalize();
      const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();

      let pitSign = 1;
      const pPlus = new THREE.Vector3().copy(s0).addScaledVector(sSide, 15.5);
      const pMinus = new THREE.Vector3().copy(s0).addScaledVector(sSide, -15.5);
      if (minTrackDist(pMinus.x, pMinus.z) > minTrackDist(pPlus.x, pPlus.z)) pitSign = -1;

      // 1. Over-Track Downloaded FIA Start/Finish Gantry & DRS Sponsor Arch
      if (gantryScene) {
        [0, Math.floor(curve.length * 0.52)].forEach((idx, bi) => {
          const p = curve[idx], pN = curve[(idx + 1) % curve.length];
          const d = new THREE.Vector3().subVectors(pN, p).normalize();
          const rotY = Math.atan2(d.x, d.z);
          if (bi === 0 || !lightsArchScene) {
            const g = groundClone(gantryScene, 0.78, p.y - 0.05);
            g.position.x = p.x;
            g.position.z = p.z;
            g.rotation.y = rotY;
            stadiumGroup.add(g);
          } else {
            const s = new THREE.Vector3().crossVectors(d, up).normalize();
            const arch = groundClone(lightsArchScene, 14.0, p.y - 0.05);
            arch.position.x = p.x - s.x * 7.0;
            arch.position.z = p.z - s.z * 7.0;
            arch.rotation.y = rotY - Math.PI / 2;
            stadiumGroup.add(arch);
          }
        });
      }

      // 2. Downloaded F1 Pit-Lane Paddock Complex beside Start/Finish + Pit-Lane Ribbon & Animated Pit Crew
      pitBoxSign = pitSign;
      pitCrewSlots = [];
      if (paddockScene) {
        const px = s0.x + sSide.x * pitSign * 16.5;
        const pz = s0.z + sSide.z * pitSign * 16.5;
        if (minTrackDist(px, pz) >= 11.5) {
          const pad = groundClone(paddockScene, 0.72, s0.y - 0.05);
          pad.position.x = px;
          pad.position.z = pz;
          pad.rotation.y = Math.atan2(sDir.x, sDir.z) + (pitSign > 0 ? Math.PI : 0);
          stadiumGroup.add(pad);
        }
      }

      // Pit lane strip running cleanly alongside paddock (u = -0.07 .. +0.085)
      if (curve.length > 20) {
        const pitStripPts = [];
        const steps = 44;
        for (let k = 0; k <= steps; k++) {
          const uc = -0.07 + (k / steps) * 0.16;
          const uw = ((uc % 1) + 1) % 1;
          const fIdx = Math.floor(uw * (curve.length - 1));
          const pA = curve[fIdx], pB = curve[(fIdx + 1) % curve.length];
          const d = new THREE.Vector3().subVectors(pB, pA).normalize();
          const sd = new THREE.Vector3().crossVectors(d, up).normalize();
          let lat = 11.2;
          if (uc < -0.025) {
            const blend = Math.max(0, Math.min(1, (uc - -0.07) / 0.045));
            lat = 11.2 * (blend * blend * (3 - 2 * blend));
          } else if (uc > 0.045) {
            const blend = 1 - Math.max(0, Math.min(1, (uc - 0.045) / 0.045));
            lat = 11.2 * (blend * blend * (3 - 2 * blend));
          }
          pitStripPts.push(new THREE.Vector3(pA.x + sd.x * pitSign * lat, pA.y + 0.04, pA.z + sd.z * pitSign * lat));
        }
        const pitVerts = [];
        const pitIdx = [];
        for (let i = 0; i < pitStripPts.length; i++) {
          const prevP = pitStripPts[Math.max(0, i - 1)], nextP = pitStripPts[Math.min(pitStripPts.length - 1, i + 1)];
          const dir = new THREE.Vector3().subVectors(nextP, prevP).normalize();
          const nrm = new THREE.Vector3().crossVectors(dir, up).normalize();
          pitVerts.push(
            pitStripPts[i].x - nrm.x * 2.15, pitStripPts[i].y, pitStripPts[i].z - nrm.z * 2.15,
            pitStripPts[i].x + nrm.x * 2.15, pitStripPts[i].y, pitStripPts[i].z + nrm.z * 2.15
          );
          if (i < pitStripPts.length - 1) {
            const a = i * 2, b = a + 1, c = a + 2, d2 = a + 3;
            pitIdx.push(a, c, b, b, c, d2);
          }
        }
        const pitGeo = new THREE.BufferGeometry();
        pitGeo.setAttribute("position", new THREE.Float32BufferAttribute(pitVerts, 3));
        pitGeo.setIndex(pitIdx);
        pitGeo.computeVertexNormals();
        stadiumGroup.add(new THREE.Mesh(pitGeo, new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85, side: THREE.DoubleSide })));
      }

      if (pitCrewScene) {
        const teamKeys = ["VER", "NOR", "LEC", "PIA", "HAM"];
        teamKeys.forEach((drv, dIdx) => {
          const boxU = 0.002 + dIdx * 0.0075;
          const bIdx = Math.floor(boxU * (curve.length - 1));
          const bA = curve[bIdx], bB = curve[(bIdx + 1) % curve.length];
          const bDir = new THREE.Vector3().subVectors(bB, bA).normalize();
          const bSide = new THREE.Vector3().crossVectors(bDir, up).normalize();
          const bx = bA.x + bSide.x * pitSign * 11.2;
          const bz = bA.z + bSide.z * pitSign * 11.2;
          const carYaw = Math.atan2(bDir.x, bDir.z);
          const colHex = (DRIVER_COLORS[drv] && DRIVER_COLORS[drv].accent) || 0xef4444;
          const layout = [
            { df: 1.4, ds: 1.65, yawOff: Math.PI },
            { df: 1.4, ds: -1.65, yawOff: 0 },
            { df: -1.35, ds: 1.65, yawOff: Math.PI },
            { df: -1.35, ds: -1.65, yawOff: 0 },
          ];
          layout.forEach((sl, k) => {
            const crew = groundClone(pitCrewScene, 0.86, bA.y);
            crew.position.set(
              bx + bDir.x * sl.df + bSide.x * pitSign * sl.ds,
              bA.y,
              bz + bDir.z * sl.df + bSide.z * pitSign * sl.ds
            );
            crew.rotation.y = carYaw + sl.yawOff;
            crew.traverse((node) => {
              if (node.isMesh && node.material) {
                const m = node.material.clone();
                if (m.color && m.color.b > m.color.r * 1.2) m.color.setHex(colHex).multiplyScalar(0.8);
                node.material = m;
              }
            });
            stadiumGroup.add(crew);
            pitCrewSlots.push({ drv, obj: crew, baseY: bA.y, phase: k * 1.4 + dIdx });
          });
        });
      }

      // 3. Downloaded VIP Covered Grandstands + Crowd Slots
      const crowdSlots = [];
      const placedStands = [];
      const standCandidates = [0.02, 0.22, 0.45, 0.70, 0.88];
      standCandidates.forEach((u, idx) => {
        const ci = Math.floor(u * (curve.length - 1));
        const pA = curve[ci], pB = curve[(ci + 3) % curve.length];
        const dir = new THREE.Vector3().subVectors(pB, pA).normalize();
        const side = new THREE.Vector3().crossVectors(dir, up).normalize();

        for (const sign of [1, -1]) {
          const dist = 17.5;
          const cx = pA.x + side.x * sign * dist;
          const cz = pA.z + side.z * sign * dist;
          if (minTrackDist(cx, cz) < 12.5) continue;
          if (placedStands.some((s) => Math.hypot(s.x - cx, s.z - cz) < 28)) continue;

          const yaw = Math.atan2(-side.x * sign, -side.z * sign);
          if (vipStandScene) {
            const stScale = 0.78;
            const st = groundClone(vipStandScene, stScale, pA.y - 0.08);
            st.position.x = cx;
            st.position.z = cz;
            st.rotation.y = yaw;
            stadiumGroup.add(st);

            // Real football_spectator.glb anchors along GS_Seats rows (min.y = -2.5 shifted to 0)
            for (let t = 0; t < 6; t++) {
              const ly = (3.25 + 2.5 + t * 1.05) * stScale;
              const lz = (4.6 - t * 1.48) * stScale;
              for (let lx = -17.5; lx <= 17.5; lx += 1.65) {
                if (Math.abs(Math.round(lx * 7 + t * 11)) % 10 === 0) continue;
                const slx = lx * stScale;
                const wx = cx + Math.cos(yaw) * slx + Math.sin(yaw) * lz;
                const wz = cz - Math.sin(yaw) * slx + Math.cos(yaw) * lz;
                crowdSlots.push({ x: wx, y: pA.y + ly - 0.08, z: wz, phase: lx * 0.35 + t * 0.8 });
              }
            }
          } else if (kenneyStandScene && idx % 2 === 1) {
            const st = groundClone(kenneyStandScene, 14.0, pA.y - 0.08);
            st.position.x = cx;
            st.position.z = cz;
            st.rotation.y = yaw;
            stadiumGroup.add(st);
          }

          placedStands.push({ x: cx, z: cz });
          break;
        }
      });

      // Instanced Real 3D Spectators from football_spectator.glb
      if (spectatorScene && crowdSlots.length) {
        let specGeo = null;
        spectatorScene.traverse((obj) => {
          if (!specGeo && obj.isMesh) specGeo = obj.geometry.clone();
        });
        if (specGeo) {
          specGeo.computeBoundingBox();
          specGeo.translate(0, -specGeo.boundingBox.min.y, 0);
          const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.82 });
          const inst = new THREE.InstancedMesh(specGeo, crowdMat, crowdSlots.length);
          inst.castShadow = true;
          const dummy = new THREE.Object3D();
          const cols = [
            new THREE.Color(0xe10600),
            new THREE.Color(0xff8000),
            new THREE.Color(0x1d4ed8),
            new THREE.Color(0xf8fafc),
            new THREE.Color(0x14b8a6),
            new THREE.Color(0xfacc15)
          ];
          crowdSlots.forEach((sl, i) => {
            dummy.position.set(sl.x, sl.y, sl.z);
            dummy.scale.setScalar(1.1);
            dummy.rotation.set(0, (i * 0.7) % 6.28, 0);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
            inst.setColorAt(i, cols[i % cols.length]);
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          stadiumGroup.add(inst);
          crowdData = { mesh: inst, slots: crowdSlots, dummy: new THREE.Object3D() };
        }
      }

      // 4. Downloaded Stadium Floodlight Towers + Checkered Flags + Tire Barriers + Billboards
      if (floodlightScene) {
        for (let f = 0; f < 10; f++) {
          const ci = Math.floor((f / 10) * (curve.length - 1));
          const p = curve[ci], pN = curve[(ci + 1) % curve.length];
          const d = new THREE.Vector3().subVectors(pN, p).normalize();
          const s = new THREE.Vector3().crossVectors(d, up).normalize();
          const sign = f % 2 === 0 ? 1 : -1;
          const fx = p.x + s.x * sign * 22;
          const fz = p.z + s.z * sign * 22;
          if (minTrackDist(fx, fz) < 13) continue;
          const fl = groundClone(floodlightScene, 0.78, p.y - 0.1);
          fl.position.x = fx;
          fl.position.z = fz;
          fl.rotation.y = Math.atan2(-s.x * sign, -s.z * sign);
          stadiumGroup.add(fl);
        }
      }

      if (flagScene) {
        [-5.6, 5.6].forEach((off) => {
          const fx = s0.x + sSide.x * off;
          const fz = s0.z + sSide.z * off;
          const fl = groundClone(flagScene, 3.2, s0.y - 0.05);
          fl.position.x = fx;
          fl.position.z = fz;
          stadiumGroup.add(fl);
        });
      }

      if (tireScene) {
        for (let i = 6; i < refPts.length - 6; i += 22) {
          if ((refPts[i].brk || 0) > 0) {
            const p = curve[i], pN = curve[(i + 1) % curve.length];
            const d = new THREE.Vector3().subVectors(pN, p).normalize();
            const s = new THREE.Vector3().crossVectors(d, up).normalize();
            const sign = (refPts[i].ay || 0) >= 0 ? -1 : 1;
            const bx = p.x + s.x * sign * 6.5;
            const bz = p.z + s.z * sign * 6.5;
            if (minTrackDist(bx, bz) < 4.5) continue;
            const tb = groundClone(tireScene, 1.8, p.y - 0.05);
            tb.position.x = bx;
            tb.position.z = bz;
            stadiumGroup.add(tb);
          }
        }
      }

      if (billboardScene) {
        for (let b = 0; b < 6; b++) {
          const ci = Math.floor(((b + 0.5) / 6) * (curve.length - 1));
          const p = curve[ci], pN = curve[(ci + 1) % curve.length];
          const d = new THREE.Vector3().subVectors(pN, p).normalize();
          const s = new THREE.Vector3().crossVectors(d, up).normalize();
          const sign = b % 2 === 0 ? 1 : -1;
          const bx = p.x + s.x * sign * 9.5;
          const bz = p.z + s.z * sign * 9.5;
          if (minTrackDist(bx, bz) < 7.0) continue;
          const bb = groundClone(billboardScene, 4.8, p.y - 0.05);
          bb.position.x = bx;
          bb.position.z = bz;
          bb.rotation.y = Math.atan2(-s.x * sign, -s.z * sign);
          stadiumGroup.add(bb);
        }
      }

      // 5. Real Downloaded Pine Trees around Earth Terrain
      if (pineScene) {
        for (let i = 0; i < 65; i++) {
          const ang = (i * 2.39996) % 6.283;
          const rad = 32 + ((i * 41) % 200);
          const tx = Math.cos(ang) * rad;
          const tz = Math.sin(ang) * rad;
          if (minTrackDist(tx, tz) < 17.5) continue;
          if (placedStands.some((st) => Math.hypot(st.x - tx, st.z - tz) < 22)) continue;
          const tree = groundClone(pineScene, 0.72 + (i % 4) * 0.16, -0.18);
          tree.position.x = tx;
          tree.position.z = tz;
          tree.rotation.y = i * 1.1;
          stadiumGroup.add(tree);
        }
      }
    });
  }

  function buildTrack(raceName) {
    currentRace = raceName;
    buildToken += 1;
    const myToken = buildToken;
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

    // Compute track normals, signed curvature, and realistic Out-In-Out F1 racing line offsets
    const cn = curvePts.length;
    const upVec = new THREE.Vector3(0, 1, 0);
    curveSides = new Array(cn);
    curveCurvatures = new Array(cn).fill(0);
    for (let i = 0; i < cn; i++) {
      const pPrev = curvePts[(i - 1 + cn) % cn];
      const pCurr = curvePts[i];
      const pNext = curvePts[(i + 1) % cn];
      const d1 = new THREE.Vector3().subVectors(pCurr, pPrev).normalize();
      const d2 = new THREE.Vector3().subVectors(pNext, pCurr).normalize();
      const s = new THREE.Vector3().crossVectors(d2, upVec).normalize();
      curveSides[i] = s;
      curveCurvatures[i] = new THREE.Vector3().subVectors(d2, d1).dot(s);
    }
    const rawLat = new Array(cn).fill(0);
    for (let i = 0; i < cn; i++) {
      let entryT = 0, exitT = 0;
      const win = Math.max(4, Math.floor(cn * 0.035));
      for (let k = 2; k <= win; k++) {
        entryT += curveCurvatures[(i + k) % cn];
        exitT += curveCurvatures[(i - k + cn) % cn];
      }
      entryT /= (win - 1);
      exitT /= (win - 1);
      const apexT = curveCurvatures[i];
      // Clip inside apex (+curv direction), swing wide to outside kerb on entry & exit
      rawLat[i] = Math.max(-2.35, Math.min(2.35, apexT * 36 - entryT * 18 - exitT * 16));
    }
    for (let pass = 0; pass < 5; pass++) {
      const nxt = [...rawLat];
      const hw = Math.max(2, Math.floor(cn * 0.012));
      for (let i = 0; i < cn; i++) {
        let sum = 0;
        for (let k = -hw; k <= hw; k++) sum += rawLat[(i + k + cn) % cn];
        nxt[i] = sum / (hw * 2 + 1);
      }
      for (let i = 0; i < cn; i++) rawLat[i] = nxt[i];
    }
    racingLineOffsets = rawLat.map((v) => Math.max(-2.35, Math.min(2.35, v)));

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
      if (sample.brk > 0) c = new THREE.Color(0x3a2024);
      else if (sample.drs >= 10) c = new THREE.Color(0x1f312b);
      for (let v = 0; v < 6; v++) ribbonColors.push(c.r, c.g, c.b);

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
        ac = new THREE.Color(0xb89f74);
      } else {
        ac = new THREE.Color(0x1f3d68);
      }
      for (let v = 0; v < 6; v++) apronColors.push(ac.r, ac.g, ac.b);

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

    const p0 = curvePts[0], p1 = curvePts[1];
    const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
    const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();
    let pitSign = 1;
    const pPlus = new THREE.Vector3().copy(p0).addScaledVector(sSide, 15.5);
    const pMinus = new THREE.Vector3().copy(p0).addScaledVector(sSide, -15.5);
    if (minTrackDist(pMinus.x, pMinus.z) > minTrackDist(pPlus.x, pPlus.z)) pitSign = -1;
    const sfStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(halfW * 1.9, 1.8),
      new THREE.MeshStandardMaterial({ map: makeStartGridTex(), roughness: 0.6 })
    );
    sfStrip.rotation.x = -Math.PI / 2;
    sfStrip.rotation.z = -Math.atan2(sDir.x, sDir.z);
    sfStrip.position.set(p0.x, p0.y + 0.045, p0.z);
    trackGroup.add(sfStrip);

    // Populate 100% Real Downloaded GLB Grandstands, Paddock, FIA Gantries, Floodlights, Spectators & Pine Trees
    populateRealGlbStadium(refPts, curvePts, myToken);

    if (camMode === "orbit") {
      // Frame from clear elevated angle looking across Start Gantry & Paddock without roof foreground occlusion
      const camAnchor = new THREE.Vector3().copy(p0).addScaledVector(sDir, -24).addScaledVector(sSide, -pitSign * 14);
      camera.position.set(camAnchor.x, p0.y + 19.5, camAnchor.z);
      if (controls) {
        controls.target.set(p0.x + sDir.x * 12, p0.y + 2.0, p0.z + sDir.z * 12);
        controls.update();
      } else {
        camera.lookAt(p0.x + sDir.x * 12, p0.y + 2.0, p0.z + sDir.z * 12);
      }
    }

    activeDrivers.forEach((drv) => {
      const mesh = buildF1CarMesh(drv);
      carsGroup.add(mesh);
      carMeshes[drv] = mesh;
    });
  }

  function sampleCarState(drv, prog, extraLat = 0) {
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
    const lat0 = (racingLineOffsets[c0] || 0) + extraLat;
    const lat1 = (racingLineOffsets[c1] || 0) + extraLat;
    const lat = Math.max(-2.55, Math.min(2.55, lat0 + (lat1 - lat0) * cFrac));
    if (curveSides[c0] && curveSides[c1]) {
      const side = new THREE.Vector3().lerpVectors(curveSides[c0], curveSides[c1], cFrac).normalize();
      pos.addScaledVector(side, lat);
    }

    const cAhead = (c0 + 3) % cn;
    const look = curvePts[cAhead].clone();
    if (curveSides[cAhead]) {
      const latAhead = Math.max(-2.55, Math.min(2.55, (racingLineOffsets[cAhead] || 0) + extraLat));
      look.addScaledVector(curveSides[cAhead], latAhead);
    }

    return {
      pos, look,
      curv: curveCurvatures[c0] || 0,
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
  function computeF1PitOffset(uRaw, pitPhase) {
    if (pitPhase === "track") return 0;
    const u = ((uRaw % 1) + 1) % 1;
    const uc = u > 0.5 ? u - 1 : u;
    if (uc < -0.07) return 0;
    if (uc < -0.025) {
      const t = (uc - -0.07) / 0.045;
      return 11.2 * (t * t * (3 - 2 * t));
    }
    if (uc <= 0.045) return 11.2;
    if (uc <= 0.09) {
      const t = 1 - (uc - 0.045) / 0.045;
      return 11.2 * (t * t * (3 - 2 * t));
    }
    return 0;
  }

  function resetAiBrains(baseU) {
    aiBrains = {};
    const order = activeDrivers.length ? activeDrivers : ["VER", "NOR", "LEC", "PIA", "HAM"];
    order.forEach((drv, idx) => {
      const dc = DRIVER_COLORS[drv] || { pace: 1.0, agg: 0.8, pitLap: 2, nextTyre: "#f8fafc", tyre: 0xfacc15 };
      aiBrains[drv] = {
        u: ((baseU - idx * 0.011) % 1 + 1) % 1,
        lap: 1,
        pitLap: dc.pitLap || ((idx % 3) + 1),
        pitPhase: "track",
        pitTimer: 0,
        wear: 0.04 + idx * 0.03,
        latOff: idx % 2 === 0 ? 1.4 : -1.4,
        pace: dc.pace || 1.0,
        agg: dc.agg || 0.8,
        curSpd: 240,
        nextTyre: dc.nextTyre || "#f8fafc"
      };
    });
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTs) / 1000, 0.1);
    lastTs = now;

    if (activeDrivers.length && activeDrivers.some((d) => !aiBrains[d])) {
      resetAiBrains(simProgress);
    }

    const focusDrv = (focusDrvOverride && activeDrivers.includes(focusDrvOverride))
      ? focusDrvOverride
      : activeDrivers[0];

    const stepDt = playing && activeDrivers.length ? dt * playbackSpeed : 0;
    const isSc = !!(extraState && (extraState.sc || extraState.safetyCar));
    const speedScale = isSc ? 0.52 : 1.0;

    // Independent per-car AI brain update + autonomous pit stops
    if (stepDt > 0 && curvePts.length >= 2) {
      const uLen = activeDrivers.length;
      for (let i = 0; i < uLen; i++) {
        const drv = activeDrivers[i];
        const b = aiBrains[drv];
        if (!b) continue;
        const dc = DRIVER_COLORS[drv] || { tyre: 0xfacc15 };
        const sampled = sampleCarState(drv, b.u, 0);
        if (!sampled) continue;

        if (b.pitPhase === "track" && !isSc && b.lap >= b.pitLap && b.u >= 0.905 && b.u <= 0.935) {
          b.pitPhase = "entry";
          b.pitTimer = 0;
        }

        if (b.pitPhase !== "track") {
          const boxU = 0.002 + i * 0.0075;
          if (b.pitPhase === "entry" && Math.abs(b.u - boxU) < 0.0065) {
            b.pitPhase = "box";
            b.pitTimer = 2.4;
            b.curSpd = 0;
          } else if (b.pitPhase === "box") {
            b.curSpd = 0;
            b.pitTimer = Math.max(0, b.pitTimer - stepDt);
            if (b.pitTimer <= 0.01) {
              b.wear = 0.02;
              b.pitLap += 3;
              b.pitPhase = "exit";
              const swappedHex = parseInt(b.nextTyre.replace("#", ""), 16);
              if (carMeshes[drv]) skinCarTyreCompound(carMeshes[drv], swappedHex);
              b.nextTyre = b.nextTyre === "#f8fafc" ? "#ef4444" : "#facc15";
            }
          } else {
            b.curSpd = 80;
            b.u = (b.u + (80 / 3.6) * stepDt / 4800 * (lapDuration * 65 / 85)) % 1;
            if (b.pitPhase === "exit" && b.u > 0.092 && b.u < 0.3) b.pitPhase = "track";
          }
        } else {
          // Check traffic ahead for DRS slipstream overtake & lateral avoidance
          let blocked = false;
          let targetLat = Math.sin(b.u * Math.PI * 6 + i * 2.1) * 1.45;
          for (let j = 0; j < uLen; j++) {
            if (i === j) continue;
            const ob = aiBrains[activeDrivers[j]];
            if (!ob || ob.pitPhase !== "track") continue;
            const du = ((ob.u - b.u) + 1) % 1;
            if (du > 0.001 && du < 0.025) {
              blocked = true;
              targetLat = ob.latOff >= 0 ? -3.1 : 3.1;
              break;
            }
          }
          const drsBonus = blocked && sampled.drs >= 10 ? 1.045 : 1.0;
          const wearFactor = Math.max(0.88, 1 - b.wear * 0.14);
          const targetSpd = Math.max(60, (sampled.spd || 210) * b.pace * wearFactor * drsBonus * speedScale);
          b.curSpd += (targetSpd - b.curSpd) * Math.min(1, stepDt * 4.5);
          b.latOff += (targetLat - b.latOff) * Math.min(1, stepDt * (blocked ? 2.8 : 1.1));

          const prevU = b.u;
          const du = (b.curSpd / (sampled.spd || 210)) * (stepDt / lapDuration);
          b.u = (b.u + du) % 1;
          b.wear = Math.min(0.85, b.wear + du * 0.35);
          if (prevU > 0.85 && b.u < 0.15) b.lap += 1;
        }
      }
      if (focusDrv && aiBrains[focusDrv]) simProgress = aiBrains[focusDrv].u;
    }

    const hAng = now * 0.00018;
    chopperHolder.position.set(Math.cos(hAng) * 95, 52 + Math.sin(now * 0.0008) * 2.5, Math.sin(hAng) * 95);
    chopperHolder.rotation.y = -hAng + Math.PI;

    crowdTick += dt;
    if (crowdData && crowdTick > 0.04) {
      crowdTick = 0;
      const { mesh, slots, dummy } = crowdData;
      const tSec = now * 0.006;
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        const hop = Math.max(0, Math.sin(tSec + sl.phase)) * 0.16;
        dummy.position.set(sl.x, sl.y + hop, sl.z);
        dummy.scale.setScalar(1.1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Animate real pit_crew.glb mechanics during active team pit stops
    if (pitCrewSlots.length) {
      const cwSec = now * 0.015;
      for (let k = 0; k < pitCrewSlots.length; k++) {
        const slot = pitCrewSlots[k];
        const busy = aiBrains[slot.drv] && aiBrains[slot.drv].pitPhase === "box";
        if (busy) {
          slot.obj.position.y = slot.baseY - 0.15 + Math.abs(Math.sin(cwSec + slot.phase)) * 0.09;
          slot.obj.rotation.x = 0.28;
        } else {
          slot.obj.position.y = slot.baseY;
          slot.obj.rotation.x = 0;
        }
      }
    }

    let focusState = null;
    const mapPositions = [];
    const upVec = new THREE.Vector3(0, 1, 0);

    activeDrivers.forEach((drv) => {
      const b = aiBrains[drv];
      if (!b) return;
      const st = sampleCarState(drv, b.u, b.pitPhase === "track" ? b.latOff : 0);
      const mesh = carMeshes[drv];
      if (!st || !mesh) return;

      if (b.pitPhase !== "track") {
        const pitLat = computeF1PitOffset(b.u, b.pitPhase);
        const dir = new THREE.Vector3().subVectors(st.look, st.pos).normalize();
        const sd = new THREE.Vector3().crossVectors(dir, upVec).normalize();
        st.pos.addScaledVector(sd, pitBoxSign * pitLat);
        st.look.addScaledVector(sd, pitBoxSign * computeF1PitOffset(b.u + 0.005, b.pitPhase));
        st.spd = Math.round(b.curSpd);
        st.brk = b.pitPhase === "box" ? 100 : 0;
        st.drs = 0;
      } else {
        st.spd = Math.round(b.curSpd);
      }

      if (drv === focusDrv) focusState = st;
      mapPositions.push({ drv, pos: st.pos });

      mesh.position.copy(st.pos);
      mesh.position.y += 0.1;
      if (b.pitPhase !== "box") {
        mesh.lookAt(st.look.x, st.pos.y + 0.1, st.look.z);
      }

      // Authentic corner roll, brake nose-dive pitch & apex slip yaw
      if (mesh.userData.chassisPivot) {
        const pv = mesh.userData.chassisPivot;
        const targetPitch = st.brk > 0 ? 0.028 : ((st.ax || 0) > 0.35 ? -0.014 : 0);
        const targetRoll = b.pitPhase !== "track" ? 0 : Math.max(-0.055, Math.min(0.055, -(st.ay || st.curv * 18) * 0.016));
        const targetYaw = b.pitPhase !== "track" ? 0 : Math.max(-0.08, Math.min(0.08, (st.curv || 0) * 1.4));
        pv.rotation.x += (targetPitch - pv.rotation.x) * 0.22;
        pv.rotation.z += (targetRoll - pv.rotation.z) * 0.22;
        pv.rotation.y += (targetYaw - pv.rotation.y) * 0.22;
      }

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
      }
    });

    drawMinimap(mapPositions);

    if (focusState) {
      if (camMode === "chase") {
        const fwd = new THREE.Vector3().subVectors(focusState.look, focusState.pos).normalize();
        const backPos = new THREE.Vector3().copy(focusState.pos).addScaledVector(fwd, -7.4);
        camera.position.lerp(new THREE.Vector3(backPos.x, focusState.pos.y + 2.45, backPos.z), 0.28);
        camera.lookAt(focusState.pos.x + fwd.x * 16, focusState.pos.y + 0.9, focusState.pos.z + fwd.z * 16);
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
    setRace: (r) => { simProgress = 0; buildTrack(r); resetAiBrains(0); },
    setPlaying: (v) => { playing = v; },
    setSpeed: (s) => { playbackSpeed = s; },
    setProgress: (p) => { simProgress = p; resetAiBrains(p); },
    setCameraMode: (m) => {
      camMode = m;
      if (m === "orbit" && curvePts.length >= 2) {
        const p0 = curvePts[0], p1 = curvePts[1];
        const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
        const sSide = new THREE.Vector3().crossVectors(sDir, new THREE.Vector3(0, 1, 0)).normalize();
        let pitSign = 1;
        const pPlus = new THREE.Vector3().copy(p0).addScaledVector(sSide, 15.5);
        const pMinus = new THREE.Vector3().copy(p0).addScaledVector(sSide, -15.5);
        if (minTrackDist(pMinus.x, pMinus.z) > minTrackDist(pPlus.x, pPlus.z)) pitSign = -1;
        const camAnchor = new THREE.Vector3().copy(p0).addScaledVector(sDir, -24).addScaledVector(sSide, -pitSign * 14);
        camera.position.set(camAnchor.x, p0.y + 19.5, camAnchor.z);
        if (controls) { controls.target.set(p0.x + sDir.x * 12, p0.y + 2.0, p0.z + sDir.z * 12); controls.update(); }
      }
    },
    setExtraState: (s) => Object.assign(extraState, s),
    setFocusDriver: (d) => { focusDrvOverride = d; },
    getRaces: () => Object.keys(trackData)
  };
};
