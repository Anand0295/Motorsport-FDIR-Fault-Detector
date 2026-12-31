/* Real-time 3D F1 World & Multi-Car Telemetry Simulator using Three.js + real 2025 (x,y,z) telemetry + downloaded constructor GLBs */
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

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06090f);
  scene.fog = new THREE.FogExp2(0x06090f, 0.0038);

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 400;
  const camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 1000);
  camera.position.set(0, 82, 112);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const controls = typeof THREE.OrbitControls !== "undefined"
    ? new THREE.OrbitControls(camera, renderer.domElement)
    : null;
  if (controls) {
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 8;
    controls.maxDistance = 300;
  }

  scene.add(new THREE.AmbientLight(0xdbeafe, 0.9));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
  dirLight.position.set(80, 140, 60);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight(0x00e5ff, 0.65);
  rimLight.position.set(-90, 40, -80);
  scene.add(rimLight);

  const grid = new THREE.GridHelper(360, 48, 0x1e293b, 0x0f172a);
  grid.position.y = -0.35;
  scene.add(grid);

  const trackGroup = new THREE.Group();
  const carsGroup = new THREE.Group();
  scene.add(trackGroup);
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
  const trackHighlightMode = opts.mode || "default";
  const extraState = { drift: 0, safetyCar: false };

  function makeBadgeSprite(label, hex) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(7, 10, 16, 0.86)";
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
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(5.2, 1.95, 1);
    spr.position.set(0, 2.75, 0);
    return spr;
  }

  function attachRealGlb(root, drv, placeholderGroup) {
    const pal = DRIVER_COLORS[drv] || DRIVER_COLORS.VER;
    const url = MODEL_BASE + pal.glb;

    const applyScene = (baseScene) => {
      const clone = baseScene.clone(true);
      clone.rotation.y = pal.yaw;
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
        () => { /* Keep instant placeholder hull if CDN unavailable */ }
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
    placeholder.add(chassis);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.23, 1.6), accentMat);
    nose.position.set(0, 0.34, 2.6);
    placeholder.add(nose);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.34, 2.05), bodyMat);
    pod.position.set(0, 0.4, -0.2);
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

    // Persistent Brake / Rain LED + Brake Rotor Halos + Driver Badge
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
    root.scale.set(1.38, 1.38, 1.38);

    // Stream downloaded internet F1 constructor GLB seamlessly
    attachRealGlb(root, drv, placeholder);
    return root;
  }

  function normalizeTrackPoints(pts) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    pts.forEach(p => {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = minZ;
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const scale = 175 / span;
    return pts.map(p => new THREE.Vector3((p.x - cx) * scale, Math.max(0, (p.z - cz) * scale * 2.2), (p.y - cy) * scale));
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

  function buildTrack(raceName) {
    currentRace = raceName;
    while (trackGroup.children.length) trackGroup.remove(trackGroup.children[0]);
    while (carsGroup.children.length) carsGroup.remove(carsGroup.children[0]);
    carMeshes = {};

    const raceObj = trackData[raceName] || {};
    activeDrivers = Object.keys(raceObj);
    if (!activeDrivers.length) return;

    const refPts = raceObj[activeDrivers[0]];
    lapDuration = refPts[refPts.length - 1].t || 85;
    curvePts = normalizeTrackPoints(refPts);

    const ribbonPos = [];
    const ribbonColors = [];
    const kerbPos = [];
    const kerbColors = [];
    const up = new THREE.Vector3(0, 1, 0);
    const halfW = 3.4;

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

      ribbonPos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z, nL.x, nL.y, nL.z);
      ribbonPos.push(pR.x, pR.y, pR.z, nR.x, nR.y, nR.z, nL.x, nL.y, nL.z);

      const sample = refPts[i];
      let c = new THREE.Color(0x1f2937);
      if (trackHighlightMode === "sql") {
        const frac = i / curvePts.length;
        c = frac < 0.33 ? new THREE.Color(0x0284c7) : frac < 0.66 ? new THREE.Color(0xca8a04) : new THREE.Color(0x9333ea);
      } else if (sample.brk > 0) {
        c = new THREE.Color(0x991b1b);
      } else if (sample.drs >= 10) {
        c = new THREE.Color(0x065f46);
      }
      for (let v = 0; v < 6; v++) ribbonColors.push(c.r, c.g, c.b);

      if (sample.brk > 0 || Math.abs(sample.ay || 0) > 1.8) {
        const kc = new THREE.Color(i % 2 === 0 ? 0xe11d48 : 0xf8fafc);
        const kOut = side.clone().multiplyScalar(1.22);
        const kOutN = sideN.clone().multiplyScalar(1.22);
        const k0A = pR.clone(), k0B = p.clone().add(kOut);
        const k1A = nR.clone(), k1B = next.clone().add(kOutN);
        kerbPos.push(k0A.x, k0A.y + 0.03, k0A.z, k0B.x, k0B.y + 0.03, k0B.z, k1A.x, k1A.y + 0.03, k1A.z);
        kerbPos.push(k0B.x, k0B.y + 0.03, k0B.z, k1B.x, k1B.y + 0.03, k1B.z, k1A.x, k1A.y + 0.03, k1A.z);
        for (let v = 0; v < 6; v++) kerbColors.push(kc.r, kc.g, kc.b);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
    geom.setAttribute("color", new THREE.Float32BufferAttribute(ribbonColors, 3));
    geom.computeVertexNormals();
    trackGroup.add(new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })));

    if (kerbPos.length) {
      const kGeom = new THREE.BufferGeometry();
      kGeom.setAttribute("position", new THREE.Float32BufferAttribute(kerbPos, 3));
      kGeom.setAttribute("color", new THREE.Float32BufferAttribute(kerbColors, 3));
      kGeom.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(kGeom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })));
    }

    const closedPts = [...curvePts, curvePts[0]];
    const centerLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(closedPts), new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.72 }));
    centerLine.position.y = 0.08;
    trackGroup.add(centerLine);

    const p0 = curvePts[0], p1 = curvePts[1];
    const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
    const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();
    const gantry = new THREE.Group();
    const pillarGeo = new THREE.BoxGeometry(0.4, 5.2, 0.4);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe10600, emissive: 0xe10600, emissiveIntensity: 0.35 });
    const leftP = new THREE.Mesh(pillarGeo, pillarMat);
    leftP.position.copy(sSide).multiplyScalar(-halfW - 0.8); leftP.position.y = 2.6;
    const rightP = new THREE.Mesh(pillarGeo, pillarMat);
    rightP.position.copy(sSide).multiplyScalar(halfW + 0.8); rightP.position.y = 2.6;
    const beam = new THREE.Mesh(new THREE.BoxGeometry((halfW + 1.0) * 2, 0.75, 0.65), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    beam.position.y = 5.2;
    beam.rotation.y = Math.atan2(sSide.x, sSide.z) + Math.PI / 2;
    gantry.add(leftP, rightP, beam);
    gantry.position.copy(p0);
    trackGroup.add(gantry);

    const pitWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 24), new THREE.MeshStandardMaterial({ color: 0x111827, emissive: 0x0284c7, emissiveIntensity: 0.15 }));
    pitWall.position.copy(p0).addScaledVector(sSide, halfW + 4.5);
    pitWall.position.y = 1.1;
    pitWall.rotation.y = Math.atan2(sDir.x, sDir.z);
    trackGroup.add(pitWall);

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

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTs) / 1000, 0.1);
    lastTs = now;
    if (playing && activeDrivers.length) {
      simProgress = (simProgress + (dt * playbackSpeed) / lapDuration) % 1;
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
      mesh.position.y += 0.12;
      mesh.lookAt(st.look.x, st.pos.y + 0.12, st.look.z);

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
        const back = new THREE.Vector3().subVectors(focusState.pos, focusState.look).normalize().multiplyScalar(14);
        camera.position.lerp(new THREE.Vector3(focusState.pos.x + back.x, focusState.pos.y + 5.5, focusState.pos.z + back.z), 0.12);
        camera.lookAt(focusState.look.x, focusState.pos.y + 1.2, focusState.look.z);
        if (controls) controls.target.copy(focusState.pos);
      } else if (camMode === "onboard") {
        const back = new THREE.Vector3().subVectors(focusState.pos, focusState.look).normalize().multiplyScalar(1.2);
        camera.position.set(focusState.pos.x + back.x, focusState.pos.y + 2.35, focusState.pos.z + back.z);
        camera.lookAt(focusState.look.x, focusState.pos.y + 1.0, focusState.look.z);
        if (controls) controls.target.copy(focusState.look);
      } else if (camMode === "heli") {
        camera.position.lerp(new THREE.Vector3(focusState.pos.x + 25, focusState.pos.y + 45, focusState.pos.z + 25), 0.08);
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
      if (m === "orbit") { camera.position.set(0, 82, 112); if (controls) controls.target.set(0, 0, 0); }
    },
    setExtraState: (s) => Object.assign(extraState, s),
    setFocusDriver: (d) => { focusDrvOverride = d; },
    getRaces: () => Object.keys(trackData)
  };
};
