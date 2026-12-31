/* Real-time 3D F1 World & Multi-Car Telemetry Simulator using Three.js + real 2025 (x,y,z) data */
window.initF1World3D = function initF1World3D(opts) {
  const container = document.getElementById(opts.containerId);
  if (!container || typeof THREE === "undefined") return null;

  const DRIVER_COLORS = {
    VER: { body: 0x1e3a8a, accent: 0xfacc15, hex: "#3b82f6", tyre: 0xfacc15 },
    NOR: { body: 0xff8000, accent: 0x111827, hex: "#ff8000", tyre: 0xf8fafc },
    LEC: { body: 0xdc2626, accent: 0xfef08a, hex: "#ef4444", tyre: 0xff3b30 },
    PIA: { body: 0xf97316, accent: 0x0ea5e9, hex: "#fb923c", tyre: 0xfacc15 },
    HAM: { body: 0xb91c1c, accent: 0xf8fafc, hex: "#f87171", tyre: 0xf8fafc }
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06090f);
  scene.fog = new THREE.FogExp2(0x06090f, 0.0042);

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 420;
  const camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 1000);
  camera.position.set(0, 85, 115);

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
    controls.minDistance = 10;
    controls.maxDistance = 300;
  }

  scene.add(new THREE.AmbientLight(0xdbeafe, 0.75));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
  dirLight.position.set(80, 140, 60);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight(0x00e5ff, 0.55);
  rimLight.position.set(-90, 40, -80);
  scene.add(rimLight);

  const grid = new THREE.GridHelper(360, 48, 0x1e293b, 0x0f172a);
  grid.position.y = -0.35;
  scene.add(grid);

  const trackGroup = new THREE.Group();
  const carsGroup = new THREE.Group();
  scene.add(trackGroup);
  scene.add(carsGroup);

  let trackData = opts.tracksData;
  let currentRace = opts.initialRace || Object.keys(trackData)[0];
  let camMode = "orbit"; // "orbit" | "chase" | "heli"
  let playing = true;
  let playbackSpeed = 1.0;
  let simProgress = 0; // 0..1 along lap
  let lastTs = performance.now();
  let lapDuration = 85;
  let activeDrivers = [];
  let focusDrvOverride = null;
  let carMeshes = {};
  let curvePts = [];
  let trackHighlightMode = opts.mode || "default";
  let extraState = { drift: 0, anomalyRate: 0.05, pitOpen: false, safetyCar: false };

  function buildF1CarMesh(drv) {
    const pal = DRIVER_COLORS[drv] || { body: 0x38bdf8, accent: 0xffffff, hex: "#38bdf8", tyre: 0xfacc15 };
    const root = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: pal.body, metalness: 0.45, roughness: 0.3 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.3, roughness: 0.6 });
    const accentMat = new THREE.MeshStandardMaterial({ color: pal.accent, metalness: 0.4, roughness: 0.35 });
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
    const rimMat = new THREE.MeshStandardMaterial({ color: pal.tyre, emissive: pal.tyre, emissiveIntensity: 0.25 });

    // Monocoque & Nose
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 4.4), bodyMat);
    chassis.position.set(0, 0.45, 0);
    root.add(chassis);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.25, 1.5), accentMat);
    nose.position.set(0, 0.35, 2.55);
    root.add(nose);

    // Sidepods
    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.36, 1.9), bodyMat);
    pod.position.set(0, 0.42, -0.2);
    root.add(pod);

    // Halo & Helmet
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 16, Math.PI), darkMat);
    halo.rotation.y = Math.PI / 2;
    halo.position.set(0, 0.72, 0.4);
    root.add(halo);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), accentMat);
    helmet.position.set(0, 0.75, 0.25);
    root.add(helmet);

    // Front & Rear Wings
    const fw = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.09, 0.6), darkMat);
    fw.position.set(0, 0.22, 3.05);
    root.add(fw);

    const rw = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.1, 0.55), bodyMat);
    rw.position.set(0, 0.95, -2.15);
    root.add(rw);
    root.userData.rearWing = rw;

    // Rain / Brake Light
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff1111, emissive: 0x330000, emissiveIntensity: 0.4 });
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.12), tailMat);
    tailLight.position.set(0, 0.42, -2.28);
    root.add(tailLight);
    root.userData.tailMat = tailMat;

    // 4 Wheels + Tyre Compound Glow Rings
    const wheelCoords = [
      [-0.98, 0.35, 1.75], [0.98, 0.35, 1.75],
      [-0.98, 0.35, -1.55], [0.98, 0.35, -1.55]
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
      root.add(wg);
    });

    root.scale.set(1.35, 1.35, 1.35);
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

    // Asphalt Track Ribbon + Telemetry Segments (Braking / DRS / Sector colors)
    const ribbonPos = [];
    const ribbonColors = [];
    const up = new THREE.Vector3(0, 1, 0);
    const halfW = 3.2;

    for (let i = 0; i < curvePts.length; i++) {
      const p = curvePts[i];
      const next = curvePts[(i + 1) % curvePts.length];
      const dir = new THREE.Vector3().subVectors(next, p).normalize();
      const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(halfW);
      const pL = new THREE.Vector3().subVectors(p, side);
      const pR = new THREE.Vector3().addVectors(p, side);
      const nextN = curvePts[(i + 1) % curvePts.length];
      const next2 = curvePts[(i + 2) % curvePts.length];
      const dirN = new THREE.Vector3().subVectors(next2, nextN).normalize();
      const sideN = new THREE.Vector3().crossVectors(dirN, up).normalize().multiplyScalar(halfW);
      const nL = new THREE.Vector3().subVectors(nextN, sideN);
      const nR = new THREE.Vector3().addVectors(nextN, sideN);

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
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
    geom.setAttribute("color", new THREE.Float32BufferAttribute(ribbonColors, 3));
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    trackGroup.add(new THREE.Mesh(geom, mat));

    // Glowing Center Racing Line
    const closedPts = [...curvePts, curvePts[0]];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(closedPts);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.75 });
    const centerLine = new THREE.Line(lineGeo, lineMat);
    centerLine.position.y = 0.08;
    trackGroup.add(centerLine);

    // Start/Finish Gantry at point 0
    const p0 = curvePts[0];
    const p1 = curvePts[1];
    const sDir = new THREE.Vector3().subVectors(p1, p0).normalize();
    const sSide = new THREE.Vector3().crossVectors(sDir, up).normalize();
    const gantry = new THREE.Group();
    const pillarGeo = new THREE.BoxGeometry(0.4, 5.0, 0.4);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe10600, emissive: 0xe10600, emissiveIntensity: 0.35 });
    const leftP = new THREE.Mesh(pillarGeo, pillarMat);
    leftP.position.copy(sSide).multiplyScalar(-halfW - 0.8); leftP.position.y = 2.5;
    const rightP = new THREE.Mesh(pillarGeo, pillarMat);
    rightP.position.copy(sSide).multiplyScalar(halfW + 0.8); rightP.position.y = 2.5;
    const beam = new THREE.Mesh(new THREE.BoxGeometry((halfW + 1.0) * 2, 0.7, 0.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    beam.position.y = 5.0;
    beam.rotation.y = Math.atan2(sSide.x, sSide.z) + Math.PI / 2;
    gantry.add(leftP, rightP, beam);
    gantry.position.copy(p0);
    trackGroup.add(gantry);

    // Build Multi-Car 3D Grid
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

    activeDrivers.forEach((drv, idx) => {
      const stagger = idx === 0 ? 0 : -idx * 0.012;
      const st = sampleCarState(drv, simProgress + stagger);
      const mesh = carMeshes[drv];
      if (!st || !mesh) return;
      if (drv === focusDrv) focusState = st;

      mesh.position.copy(st.pos);
      mesh.position.y += 0.12;
      mesh.lookAt(st.look.x, st.pos.y + 0.12, st.look.z);

      // Brake & DRS visual actuation
      const tailMat = mesh.userData.tailMat;
      if (tailMat) {
        tailMat.emissiveIntensity = st.brk > 0 ? 3.5 : (extraState.safetyCar ? 1.8 : 0.35);
      }
      if (mesh.userData.rearWing) {
        mesh.userData.rearWing.rotation.x = st.drs >= 10 ? 0.35 : 0;
      }
    });

    if (focusState) {
      if (camMode === "chase") {
        const back = new THREE.Vector3().subVectors(focusState.pos, focusState.look).normalize().multiplyScalar(14);
        camera.position.lerp(new THREE.Vector3(focusState.pos.x + back.x, focusState.pos.y + 5.5, focusState.pos.z + back.z), 0.12);
        camera.lookAt(focusState.look.x, focusState.pos.y + 1.2, focusState.look.z);
        if (controls) controls.target.copy(focusState.pos);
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
    const nh = container.clientHeight || 420;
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
      if (m === "orbit") { camera.position.set(0, 85, 115); if (controls) controls.target.set(0, 0, 0); }
    },
    setExtraState: (s) => Object.assign(extraState, s),
    setFocusDriver: (d) => { focusDrvOverride = d; },
    getRaces: () => Object.keys(trackData)
  };
};
