// WebGL-слой визуализатора: three.js подгружается лениво (code-split),
// пока он не нужен — бандл не тяжелеет. Сцены тем: космос и океан.
import * as THREE from 'three';

export interface GLSpectrum {
  bands: number[];
  bass: number;
  mid: number;
  treble: number;
}

export interface GLHandle {
  render: (mode: string, t: number, sp: GLSpectrum) => void;
  resize: (w: number, h: number) => void;
  dispose: () => void;
}

const BANDS = 24;

interface Scene3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number, sp: GLSpectrum) => void;
}

// ---------- КОСМОС ----------
const buildSpace = (T: typeof THREE): Scene3D => {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(0, 0.4, 6);

  // звёзды
  const starGeo = new T.BufferGeometry();
  const starPos = new Float32Array(1200 * 3);
  for (let i = 0; i < 1200; i += 1) {
    starPos[i * 3] = (Math.random() - 0.5) * 60;
    starPos[i * 3 + 1] = (Math.random() - 0.5) * 40;
    starPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
  }
  starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
  scene.add(new T.Points(starGeo, new T.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85 })));

  // туманности: аддитивные спрайты-градиенты
  const nebulaTexture = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  })();
  const nebulas = [[-4, 1.5, 300], [4.5, -1, 190], [0.5, 3, 330]].map(([x, y, hue], i) => {
    const mat = new T.SpriteMaterial({ map: nebulaTexture, transparent: true, opacity: 0.07, blending: T.AdditiveBlending });
    mat.color = new T.Color(`hsl(${hue}, 70%, 55%)`);
    const sprite = new T.Sprite(mat);
    sprite.position.set(x as number, y as number, -6 - i);
    sprite.scale.setScalar(8 + i * 2);
    scene.add(sprite);
    return { sprite, ph: i * 2 };
  });

  // планета
  const planet = new T.Mesh(
    new T.SphereGeometry(1.35, 48, 48),
    new T.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.65, metalness: 0.1 }),
  );
  scene.add(planet);
  // атмосфера (аддитивная оболочка)
  const atmosphere = new T.Mesh(
    new T.SphereGeometry(1.55, 48, 48),
    new T.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.22, side: T.BackSide, blending: T.AdditiveBlending }),
  );
  scene.add(atmosphere);

  // свет: солнце жёстко справа-сверху + мягкий заполняющий
  const sun = new T.DirectionalLight(0xfff2d0, 2.2);
  sun.position.set(4, 3, 2);
  scene.add(sun);
  scene.add(new T.AmbientLight(0x334466, 0.8));

  // кольцо астероидов: instanced «камни» по эллипсу, масштаб = полоса
  const rockGeo = new T.DodecahedronGeometry(0.07, 0);
  const rockMat = new T.MeshStandardMaterial({ roughness: 0.8, metalness: 0.3 });
  const ringCount = 64;
  const ring = new T.InstancedMesh(rockGeo, rockMat, ringCount);
  const dummy = new T.Object3D();
  const ringParams = Array.from({ length: ringCount }, (_, i) => ({
    a: (i / ringCount) * Math.PI * 2,
    r: 2.3 + (i % 5) * 0.12,
    hue: (i / ringCount) * 300,
    band: i % BANDS,
    spin: Math.random() * Math.PI,
  }));
  ring.instanceColor = new T.InstancedBufferAttribute(new Float32Array(ringCount * 3), 3);
  scene.add(ring);
  const ringGroup = new T.Group();
  ringGroup.rotation.x = 0.42; // ракурс кольца
  scene.add(ringGroup);
  ringGroup.add(ring);

  // метеоры: линии
  const meteorMat = new T.LineBasicMaterial({ color: 0x9fd8ff, transparent: true });
  const meteors: Array<{ line: InstanceType<typeof T.Line>; vel: InstanceType<typeof T.Vector3>; life: number }> = [];
  let lastMeteor = 0;
  let lastT = -1;

  return {
    scene,
    camera,
    update: (t, sp) => {
      const dt = lastT < 0 ? 16 : Math.min(64, t - lastT);
      lastT = t;
      // вращение планеты и мерцание атмосферы от баса
      planet.rotation.y += dt * 0.00005;
      (atmosphere.material as { opacity: number }).opacity = 0.16 + sp.bass * 0.16;
      // туманности дышат средними
      nebulas.forEach((n) => { n.sprite.material.opacity = 0.05 + sp.mid * 0.06; });
      // звёздная параллакс-дрейф
      scene.rotation.y = Math.sin(t * 0.00003) * 0.05;

      // кольцо: каждый камень — свой масштаб по полосе
      ringParams.forEach((rp, i) => {
        const a = rp.a + t * 0.00012;
        const v = sp.bands[rp.band] ?? 0;
        dummy.position.set(Math.cos(a) * rp.r * 1.15, 0, Math.sin(a) * rp.r);
        dummy.rotation.set(rp.spin + t * 0.0003, rp.spin, 0);
        const s = 0.5 + v * 2.6;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        ring.setMatrixAt(i, dummy.matrix);
        const col = new T.Color(`hsl(${rp.hue}, 80%, ${45 + v * 30}%)`);
        ring.setColorAt(i, col);
      });
      ring.instanceMatrix.needsUpdate = true;
      if (ring.instanceColor) ring.instanceColor.needsUpdate = true;

      // метеоры на верхах
      if (sp.treble > 0.4 && t - lastMeteor > 800) {
        const geo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, 1)]);
        const line = new T.Line(geo, meteorMat.clone());
        line.position.set((Math.random() - 0.5) * 10, 3 + Math.random() * 3, -2);
        meteors.push({ line, vel: new T.Vector3((Math.random() - 0.5) * 0.02, -0.02, 0), life: 1 });
        scene.add(line);
        lastMeteor = t;
      }
      for (let i = meteors.length - 1; i >= 0; i -= 1) {
        const m = meteors[i];
        m.life -= dt * 0.0012;
        m.line.position.addScaledVector(m.vel, dt);
        (m.line.material as { opacity: number }).opacity = m.life;
        if (m.life <= 0) {
          scene.remove(m.line);
          m.line.geometry.dispose();
          meteors.splice(i, 1);
        }
      }
    },
  };
};

// ---------- ОКЕАН ----------
const buildOcean = (T: typeof THREE): Scene3D => {
  const scene = new T.Scene();
  scene.background = new T.Color(0x0d466b);   // вся вода — сцена заполнена
  scene.fog = new T.FogExp2(0x0d466b, 0.075);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, 0.3, 5.5);
  camera.lookAt(0, -0.2, 0);

  const hemi = new T.HemisphereLight(0x7fd0ff, 0x0a2540, 0.9);
  scene.add(hemi);
  const sunbeam = new T.DirectionalLight(0xbfe8ff, 1.4);
  sunbeam.position.set(1.5, 6, 1);
  scene.add(sunbeam);

  // поверхность воды (вид снизу: светлый светящийся потолок)
  const surface = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.35, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }),
  );
  surface.rotation.x = Math.PI / 2;
  surface.position.y = 2.4;
  scene.add(surface);

  // дно
  const floor = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.MeshStandardMaterial({ color: 0x0b2b44, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.2;
  scene.add(floor);

  // лучи света (аддитивные плоскости от поверхности)
  const rays: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const ray = new T.Mesh(
      new T.PlaneGeometry(0.5, 14),
      new T.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.06, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }),
    );
    ray.position.set(-3 + i * 1.2, 0.4, -2);
    ray.rotation.z = 0.2 - i * 0.07;
    scene.add(ray);
    rays.push(ray);
  }

  // косяк рыб: instanced вытянутые сферы, бобинг = полоса
  const fishGeo = new T.SphereGeometry(0.12, 12, 10);
  fishGeo.scale(1.9, 0.7, 0.45);
  const fishMat = new T.MeshStandardMaterial({ color: 0x5aa8d8, roughness: 0.5, metalness: 0.2 });
  const fishCount = 14;
  const school = new T.InstancedMesh(fishGeo, fishMat, fishCount);
  const dummy = new T.Object3D();
  const fishParams = Array.from({ length: fishCount }, (_, i) => ({ band: i % BANDS, off: i / fishCount }));
  scene.add(school);
  const tailGeo = new T.ConeGeometry(0.09, 0.22, 6);
  tailGeo.rotateZ(Math.PI / 2);
  const tails = new T.InstancedMesh(tailGeo, fishMat, fishCount);
  scene.add(tails);

  // пузырьки: instanced сферы, скорость от верхов
  const bubbleGeo = new T.SphereGeometry(0.03, 8, 8);
  const bubbleMat = new T.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.55, roughness: 0.1 });
  const bubbleCount = 30;
  const bubbles = new T.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  const bubbleParams = Array.from({ length: bubbleCount }, (_, i) => ({
    x: (i * 173) % 100 / 50 - 1,
    y: (i * 57) % 100 / 100,
    sp: 0.1 + (i * 41) % 30 / 200,
  }));
  scene.add(bubbles);

  // водоросли: конусы с покачиванием
  const kelps: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const kelp = new T.Mesh(
      new T.ConeGeometry(0.09, 1.6 + (i % 3) * 0.5, 6),
      new T.MeshStandardMaterial({ color: 0x1a6b45, roughness: 0.9 }),
    );
    kelp.position.set(-2.6 + i * 1.05, -2.2 + 0.8, -1.5);
    kelp.geometry.translate(0, 0.8, 0); // точка вращения у корня
    scene.add(kelp);
    kelps.push(kelp);
  }

  let lastT = -1;
  return {
    scene,
    camera,
    update: (t, sp) => {
      const dt = lastT < 0 ? 16 : Math.min(64, t - lastT);
      lastT = t;
      const flow = (t * 0.00004 * (1 + sp.mid * 2)) % 1.4 - 0.2;

      // лучи качаются, яркость от баса
      rays.forEach((ray, i) => {
        ray.rotation.z = 0.2 - i * 0.07 + Math.sin(t * 0.00012 + i * 1.3) * 0.05;
        (ray.material as { opacity: number }).opacity = 0.05 + sp.bass * 0.08;
      });

      // косяк: x плывёт, вертикальный бобинг = полоса
      fishParams.forEach((fp, i) => {
        const v = sp.bands[fp.band] ?? 0;
        const x = ((fp.off - flow + 1) % 1.4 - 0.2) * 9;
        const y = 1.2 - (fp.band / BANDS) * 1.8 + Math.sin(t * 0.001 + i) * 0.08;
        dummy.position.set(x, y, -0.5 + (i % 3) * 0.5);
        dummy.rotation.y = -Math.PI / 2;
        dummy.scale.setScalar(0.7 + v * 1.6);
        dummy.updateMatrix();
        school.setMatrixAt(i, dummy.matrix);
      });
      school.instanceMatrix.needsUpdate = true;
      // хвосты теми же матрицами (смещены назад по ходу)
      fishParams.forEach((fp, i) => {
        dummy.position.x -= 0.28;
        dummy.scale.setScalar(0.5 + (sp.bands[fp.band] ?? 0) * 1.4);
        dummy.updateMatrix();
        tails.setMatrixAt(i, dummy.matrix);
      });
      tails.instanceMatrix.needsUpdate = true;

      // пузырьки
      bubbleParams.forEach((bp, i) => {
        bp.y -= bp.sp * dt * 0.0004 * (1 + sp.treble * 2);
        if (bp.y < -2.2) bp.y = 2.4;
        dummy.position.set(bp.x + Math.sin(t * 0.001 + i) * 0.08, bp.y, -1 + (i % 4) * 0.6);
        dummy.scale.setScalar(0.7 + sp.bass * 1.4);
        dummy.updateMatrix();
        bubbles.setMatrixAt(i, dummy.matrix);
      });
      bubbles.instanceMatrix.needsUpdate = true;

      // водоросли качаются
      kelps.forEach((k, i) => {
        k.rotation.z = Math.sin(t * 0.0006 + i * 1.4) * (0.1 + sp.mid * 0.15);
      });

      // камера слегка дышит
      camera.position.y = 0.5 + Math.sin(t * 0.0002) * 0.08;
      camera.lookAt(0, 0.3, 0);
    },
  };
};

// ---------- фабрика ----------
export const createGL = async (canvas: HTMLCanvasElement): Promise<GLHandle> => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);

  const scenes: Record<string, Scene3D> = {
    space: buildSpace(THREE),
    ocean: buildOcean(THREE),
  };
  let active: Scene3D | null = null;
  let sized = false;
  let w = 1;
  let h = 1;

  const activate = (scene: Scene3D) => {
    if (active !== scene) {
      active = scene;
      if (sized) {
        renderer.setSize(w, h, false);
        scene.camera.aspect = w / Math.max(1, h);
        scene.camera.updateProjectionMatrix();
      }
    }
  };

  return {
    render(mode: string, t: number, sp: GLSpectrum) {
      const scene = scenes[mode];
      if (!scene) return;
      activate(scene);
      scene.update(t, sp);
      renderer.render(scene.scene, scene.camera);
    },
    resize(nw: number, nh: number) {
      w = nw;
      h = nh;
      sized = true;
      renderer.setSize(nw, nh, false);
      Object.values(scenes).forEach((s) => {
        s.camera.aspect = nw / Math.max(1, nh);
        s.camera.updateProjectionMatrix();
      });
    },
    dispose() {
      renderer.dispose();
    },
  };
};
