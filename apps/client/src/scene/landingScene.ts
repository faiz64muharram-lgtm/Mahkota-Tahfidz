// Latar landing: kompleks pesantren procedural (placeholder sampai asset glTF tersedia, lihat docs/ARCHITECTURE.md).
import * as THREE from 'three';

export function startLandingScene(canvas: HTMLCanvasElement): { setActive(active: boolean): void } {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd9a479);
  scene.fog = new THREE.Fog(0xd9a479, 70, 220);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 400);

  scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x3d5b34, 1.4));
  const sun = new THREE.DirectionalLight(0xffd7a0, 2.6);
  sun.position.set(-40, 45, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 160 });
  scene.add(sun);

  const mat = (color: number, roughness = 0.85, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const wall = mat(0xf1e6d0), trim = mat(0x1f6b55, 0.6), gold = mat(0xd9b25f, 0.35, 0.7);
  const grass = mat(0x4f7a3c, 1), path = mat(0xcbb894, 1), glass = mat(0x24475a, 0.2, 0.4);

  function add(geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  // Tanah dengan bukit di sekeliling; area tengah tetap rata.
  const ground = new THREE.PlaneGeometry(320, 320, 96, 96);
  ground.rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const edge = THREE.MathUtils.smoothstep(Math.hypot(x, z), 55, 120);
    pos.setY(i, edge * (7 + 5 * Math.sin(x * 0.06) * Math.cos(z * 0.05)));
  }
  ground.computeVertexNormals();
  add(ground, grass, 0, 0, 0).castShadow = false;
  add(box(10, 0.2, 60), path, 0, 0.1, 30);
  add(box(36, 1.2, 26), path, 0, 0.6, -6);

  // Kubah bawang dari profil putar.
  const domeProfile = [[0, 2.35], [0.12, 2.0], [0.45, 1.7], [0.82, 1.3], [1.02, 0.8], [0.98, 0.35], [0.88, 0]]
    .reverse().map(([r, y]) => new THREE.Vector2(r, y));
  const domeGeo = new THREE.LatheGeometry(domeProfile, 40);
  function dome(x: number, y: number, z: number, s: number) {
    add(new THREE.CylinderGeometry(s * 0.92, s * 0.92, s * 0.5, 32), wall, x, y + s * 0.25, z);
    add(domeGeo, trim, x, y + s * 0.5, z).scale.setScalar(s);
    add(new THREE.SphereGeometry(s * 0.1, 16, 12), gold, x, y + s * 2.95, z);
  }

  // Lengkungan (pintu/jendela).
  const arch = new THREE.Shape();
  arch.moveTo(-1, 0); arch.lineTo(-1, 1.8); arch.quadraticCurveTo(-1, 2.7, 0, 3.2);
  arch.quadraticCurveTo(1, 2.7, 1, 1.8); arch.lineTo(1, 0);
  const archGeo = new THREE.ShapeGeometry(arch, 16);

  add(box(22, 8, 15), wall, 0, 5.2, -8);
  add(box(23, 0.7, 16), trim, 0, 9.5, -8);
  for (let x = -8; x <= 8; x += 4) add(archGeo, glass, x, 1.2, -0.45).scale.set(x === 0 ? 1.5 : 1.1, x === 0 ? 1.8 : 1.4, 1);
  dome(0, 9.8, -8, 5);
  for (const x of [-8.5, 8.5]) dome(x, 9.8, -3, 1.8);
  for (const x of [-15, 15]) for (const z of [-15, 3]) {
    add(new THREE.CylinderGeometry(0.9, 1.15, 19, 20), wall, x, 10.7, z);
    for (const y of [13, 18.5]) add(new THREE.CylinderGeometry(1.5, 1.2, 0.6, 20), trim, x, y, z);
    dome(x, 20.2, z, 1.15);
  }

  // Asrama di kiri dan kanan.
  [[-36, 6, 12, 0.35, 0x8a4b32], [38, 2, 15, -0.4, 0x35637a], [-34, -28, 10, 0.1, 0x6d6440]].forEach(([x, z, h, ry, roof]) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    add(box(16, h, 9), wall, 0, h / 2, 0, g);
    add(box(17, 0.8, 10), mat(roof), 0, h + 0.4, 0, g);
    for (let wx = -6; wx <= 6; wx += 3) for (let wy = 1.2; wy < h - 2; wy += 3.4)
      add(archGeo, glass, wx, wy, 4.55, g).scale.set(0.7, 0.7, 1);
  });

  // Pohon memakai InstancedMesh agar hemat draw call.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = 220;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6), mat(0x6b4a30), count);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 1), mat(0x376b35, 1), count * 3);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    let x = 0, z = 0;
    do { x = (rand() - 0.5) * 150; z = (rand() - 0.5) * 150; }
    while ((Math.abs(x) < 24 && z > -26) || Math.hypot(x, z) > 74 || (Math.abs(x) > 24 && Math.abs(x) < 50 && z > -36 && z < 16));
    const s = 0.7 + rand() * 0.7;
    const y = THREE.MathUtils.smoothstep(Math.hypot(x, z), 55, 120) * (7 + 5 * Math.sin(x * 0.06) * Math.cos(z * 0.05));
    dummy.position.set(x, y + 1.3 * s, z); dummy.scale.setScalar(s); dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    [[0, 3.3, 0, 1], [0.9, 2.7, 0.3, 0.7], [-0.8, 2.9, -0.4, 0.75]].forEach(([ox, oy, oz, os], k) => {
      dummy.position.set(x + ox * s, y + oy * s, z + oz * s); dummy.scale.setScalar(os * s); dummy.updateMatrix();
      crowns.setMatrixAt(i * 3 + k, dummy.matrix);
    });
  }
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, crowns);

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Di layar lebar geser pandangan supaya masjid tidak tertutup kartu login.
    if (w >= 900) camera.setViewOffset(w, h, -w * 0.18, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = (ms: number) => {
    const t = still ? 0 : ms / 1000;
    const a = Math.sin(t * 0.07) * 0.6;
    camera.position.set(Math.sin(a) * 66, 19 + Math.sin(t * 0.11) * 3, Math.cos(a) * 66);
    camera.lookAt(0, 10, -6);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(frame);

  // Dijeda saat layar permainan menutupinya.
  return {
    setActive(active) {
      renderer.setAnimationLoop(active ? frame : null);
      if (active) resize();
    },
  };
}
