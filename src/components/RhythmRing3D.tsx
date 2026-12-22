import { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  PatternMetrics,
  TimeSignatureId,
  TrackState,
  VariationBank,
} from '../engine/types';
import { TIME_SIGNATURES } from '../engine/rhythmEngine';

interface RhythmRing3DProps {
  tracks: TrackState[];
  timeSignature: TimeSignatureId;
  currentStep: number;
  globalStep: number;
  isPlaying: boolean;
  editingBank: VariationBank;
  metrics: PatternMetrics;
}

const RING_RADII = [2.22, 1.98, 1.74, 1.5, 1.28, 1.07, 0.87, 0.68];
const RING_HEIGHTS = [0.16, 0.21, 0.26, 0.31, 0.36, 0.41, 0.46, 0.51];
// Full 360-degree prismatic base hues across 8 voices (Coral, Solar Gold, Acid Lime, Emerald, Cyan, Cobalt, Violet, Magenta)
const TRACK_BASE_HUES = [0.02, 0.12, 0.28, 0.44, 0.54, 0.66, 0.78, 0.91];
const MAX_STEPS_POOL = 16;

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
    grad.addColorStop(0.55, 'rgba(5, 10, 24, 0.45)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface NodeSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshPhysicalMaterial;
  flare: number;
}

export function RhythmRing3D({
  tracks,
  timeSignature,
  currentStep,
  globalStep,
  isPlaying,
  editingBank,
  metrics,
}: RhythmRing3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);

  const stateRef = useRef({
    tracks,
    timeSignature,
    currentStep,
    globalStep,
    isPlaying,
  });

  useEffect(() => {
    stateRef.current = {
      tracks,
      timeSignature,
      currentStep,
      globalStep,
      isPlaying,
    };
  }, [tracks, timeSignature, currentStep, globalStep, isPlaying]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050710);
    scene.fog = new THREE.FogExp2(0x050710, 0.042);

    // Studio PMREM reflections on every device so chrome gleams like real mirror metal
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    const defaultCamPos = new THREE.Vector3(0, 4.15, 6.05);
    const defaultTarget = new THREE.Vector3(0, 0.24, 0);
    camera.position.copy(defaultCamPos);
    camera.lookAt(defaultTarget);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enablePan = false;
    controls.minDistance = 4.0;
    controls.maxDistance = 9.2;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2.06;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.update();

    resetViewRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
    };

    // Lighting rig: studio key + rim + 2 orbiting color-shifting neon point lights
    const hemiLight = new THREE.HemisphereLight(0xc7d2fe, 0x070a14, 0.62);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf1f5f9, 1.45);
    keyLight.position.set(4.5, 7.5, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-5.0, 3.2, -4.5);
    scene.add(rimLight);

    const neonLightA = new THREE.PointLight(0x06b6d4, 5.4, 13, 1.5);
    neonLightA.position.set(2.8, 1.9, 2.2);
    scene.add(neonLightA);

    const neonLightB = new THREE.PointLight(0xd946ef, 5.4, 13, 1.5);
    neonLightB.position.set(-2.8, 1.6, -2.2);
    scene.add(neonLightB);

    const neonLightC = new THREE.PointLight(0x10b981, 4.8, 13, 1.5);
    neonLightC.position.set(0.0, 2.1, -3.0);
    scene.add(neonLightC);

    // Track disposable resources cleanly
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // Composite grounded sculpture group
    const sculptureGroup = new THREE.Group();
    scene.add(sculptureGroup);

    // 1. Contact shadow grounding disc
    const shadowTex = createContactShadowTexture();
    textures.push(shadowTex);
    const shadowPlane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(7.2, 7.2)),
      trackMat(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.9,
        })
      )
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.01;
    sculptureGroup.add(shadowPlane);

    // 2. Machined dark-titanium tiered pedestal base (LatheGeometry)
    const lathePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(2.74, 0.0),
      new THREE.Vector2(2.68, 0.08),
      new THREE.Vector2(2.56, 0.11),
      new THREE.Vector2(2.44, 0.11),
      new THREE.Vector2(2.38, 0.05),
      new THREE.Vector2(0.54, 0.05),
      new THREE.Vector2(0.46, 0.16),
      new THREE.Vector2(0.0, 0.16),
    ];
    const baseGeo = trackGeo(new THREE.LatheGeometry(lathePoints, 64));
    const darkTitaniumMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x181f2e,
        metalness: 0.92,
        roughness: 0.28,
      })
    );
    const pedestalMesh = new THREE.Mesh(baseGeo, darkTitaniumMat);
    pedestalMesh.receiveShadow = !isSoftwareGl;
    sculptureGroup.add(pedestalMesh);

    // 3. Mirror-chrome outer bezel ring + 4 radial anchor struts
    const mirrorChromeMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xeaf2ff,
        metalness: 1.0,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        iridescence: 0.72,
        iridescenceIOR: 1.38,
      })
    );
    const outerBezel = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.52, 0.058, 18, 96)),
      mirrorChromeMat
    );
    outerBezel.rotation.x = Math.PI / 2;
    outerBezel.position.y = 0.12;
    sculptureGroup.add(outerBezel);

    // Subtle glowing neon perimeter under-ring
    const perimeterNeonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: new THREE.Color(0x22d3ee),
        emissiveIntensity: 1.4,
        metalness: 0.5,
        roughness: 0.2,
      })
    );
    const perimeterNeonRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.61, 0.016, 12, 96)),
      perimeterNeonMat
    );
    perimeterNeonRing.rotation.x = Math.PI / 2;
    perimeterNeonRing.position.y = 0.085;
    sculptureGroup.add(perimeterNeonRing);

    const strutGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.045, 2.02));
    for (let i = 0; i < 4; i++) {
      const strut = new THREE.Mesh(strutGeo, mirrorChromeMat);
      const angle = (i * Math.PI) / 2;
      strut.position.set(Math.sin(angle) * 1.48, 0.09, Math.cos(angle) * 1.48);
      strut.rotation.y = angle;
      sculptureGroup.add(strut);
    }

    // 4. Central Iridescent Liquid-Chrome Core + Floating Gimbal Ring
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.62;
    sculptureGroup.add(coreGroup);

    const coreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf4f8ff,
        metalness: 1.0,
        roughness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        iridescence: 1.0,
        iridescenceIOR: 1.48,
        emissive: new THREE.Color(0x1e1b4b),
        emissiveIntensity: 0.25,
      })
    );
    const coreCrystal = new THREE.Mesh(
      trackGeo(new THREE.IcosahedronGeometry(0.28, 1)),
      coreMat
    );
    coreGroup.add(coreCrystal);

    const gimbalRingA = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.41, 0.022, 16, 64)),
      mirrorChromeMat
    );
    gimbalRingA.rotation.x = Math.PI * 0.32;
    coreGroup.add(gimbalRingA);

    const gimbalRingB = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.49, 0.014, 14, 64)),
      perimeterNeonMat
    );
    gimbalRingB.rotation.y = Math.PI * 0.4;
    gimbalRingB.rotation.x = -Math.PI * 0.25;
    coreGroup.add(gimbalRingB);

    // 5. Eight concentric tiered chrome voice rings + neon polygon loops + step pillar pools
    const ringMaterials: THREE.MeshPhysicalMaterial[] = [];
    const polygonLines: THREE.LineLoop[] = [];
    const polygonMaterials: THREE.LineBasicMaterial[] = [];
    const nodePool: NodeSlot[][] = [];

    const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.06, 0.24, 8));
    pillarGeo.translate(0, 0.12, 0); // Base grounded on ring

    for (let t = 0; t < RING_RADII.length; t++) {
      const radius = RING_RADII[t];
      const y = RING_HEIGHTS[t];

      const ringMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0xcbd5e1,
          metalness: 0.96,
          roughness: 0.14,
          clearcoat: 0.75,
          iridescence: 0.45,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0.12,
        })
      );
      ringMaterials.push(ringMat);

      const ringMesh = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(radius, 0.014, 12, 84)),
        ringMat
      );
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = y;
      sculptureGroup.add(ringMesh);

      // Polygon connecting active steps on this voice ring
      const polyGeo = trackGeo(new THREE.BufferGeometry());
      const polyPositions = new Float32Array(MAX_STEPS_POOL * 3);
      polyGeo.setAttribute('position', new THREE.BufferAttribute(polyPositions, 3));
      polyGeo.setDrawRange(0, 0);
      const polyMat = trackMat(
        new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.52,
        })
      );
      const polyLine = new THREE.LineLoop(polyGeo, polyMat);
      sculptureGroup.add(polyLine);
      polygonLines.push(polyLine);
      polygonMaterials.push(polyMat);

      const slots: NodeSlot[] = [];
      for (let s = 0; s < MAX_STEPS_POOL; s++) {
        const nodeMat = trackMat(
          new THREE.MeshPhysicalMaterial({
            color: 0x06b6d4,
            emissive: new THREE.Color(0x06b6d4),
            emissiveIntensity: 0.9,
            metalness: 0.42,
            roughness: 0.16,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            transparent: true,
            opacity: 1,
          })
        );
        const mesh = new THREE.Mesh(pillarGeo, nodeMat);
        mesh.visible = false;
        mesh.castShadow = !isSoftwareGl;
        sculptureGroup.add(mesh);
        slots.push({ mesh, material: nodeMat, flare: 0 });
      }
      nodePool.push(slots);
    }

    // 6. 3D Neon Laser Playhead Scanner Arm
    const playheadPivot = new THREE.Group();
    playheadPivot.position.y = 0.58;
    sculptureGroup.add(playheadPivot);

    const laserMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0x22d3ee),
        emissiveIntensity: 2.2,
        metalness: 0.5,
        roughness: 0.1,
        transparent: true,
        opacity: 0.9,
      })
    );
    const beamGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.017, 2.48, 10));
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -1.24); // Points toward -Z (12 o'clock)
    const beamMesh = new THREE.Mesh(beamGeo, laserMat);
    playheadPivot.add(beamMesh);

    const tipOrb = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.055, 14, 14)),
      laserMat
    );
    tipOrb.position.set(0, 0, -2.48);
    playheadPivot.add(tipOrb);

    // Pre-allocated scratch helpers (zero per-frame GC)
    const tmpColorA = new THREE.Color();
    const tmpColorB = new THREE.Color();
    const tmpColorC = new THREE.Color();
    const tmpColorNode = new THREE.Color();

    let currentArmAngle = 0;
    let corePulse = 0;
    let lastObservedGlobalStep = -1;
    let rafId: number | null = null;
    let timerId: number | null = null;
    let disposed = false;

    const startTimeMs = performance.now();
    let lastTimeMs = startTimeMs;
    const gl = renderer.getContext() as WebGL2RenderingContext;

    const afterDraw = (next: () => void) => {
      if (disposed) return;
      if (typeof gl.fenceSync === 'function') {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (fence) gl.deleteSync(fence);
            return;
          }
          if (!fence || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
            if (fence) gl.deleteSync(fence);
            timerId = window.setTimeout(next, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        poll();
      } else {
        timerId = window.setTimeout(next, 90);
      }
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastTimeMs) / 1000, 0.08);
      lastTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;
      const st = stateRef.current;
      const spec = TIME_SIGNATURES[st.timeSignature];
      const totalSteps = spec.steps;
      const anySolo = st.tracks.some((t) => t.solo);

      // Continuous full-wheel prismatic neon color shift (Cyan -> Emerald -> Gold -> Coral -> Magenta -> Violet -> Cyan)
      const hueShift = (elapsed * 0.085) % 1;
      tmpColorA.setHSL((0.52 + hueShift) % 1, 1.0, 0.48);
      tmpColorB.setHSL((0.85 + hueShift) % 1, 1.0, 0.5);
      tmpColorC.setHSL((0.18 + hueShift) % 1, 1.0, 0.5);

      neonLightA.color.copy(tmpColorA);
      neonLightB.color.copy(tmpColorB);
      neonLightC.color.copy(tmpColorC);

      const orbitBase = elapsed * 0.6;
      const third = (Math.PI * 2) / 3;
      neonLightA.position.set(
        Math.cos(orbitBase) * 3.1,
        1.85 + Math.sin(elapsed * 0.9) * 0.35,
        Math.sin(orbitBase) * 3.1
      );
      neonLightB.position.set(
        Math.cos(orbitBase + third) * 3.1,
        1.75 + Math.cos(elapsed * 0.85) * 0.35,
        Math.sin(orbitBase + third) * 3.1
      );
      neonLightC.position.set(
        Math.cos(orbitBase + third * 2) * 3.1,
        1.95 + Math.sin(elapsed * 0.75 + 1.2) * 0.3,
        Math.sin(orbitBase + third * 2) * 3.1
      );

      perimeterNeonMat.color.copy(tmpColorA);
      perimeterNeonMat.emissive.copy(tmpColorC);
      laserMat.emissive.copy(tmpColorB);

      // Smooth playhead sweep
      const targetAngle = st.isPlaying
        ? -((st.currentStep / Math.max(1, totalSteps)) * Math.PI * 2)
        : 0;

      // Shortest angular delta for wrap-around smoothness
      let deltaAngle = targetAngle - currentArmAngle;
      while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
      while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
      currentArmAngle += deltaAngle * Math.min(1, dt * (st.isPlaying ? 18 : 6));
      playheadPivot.rotation.y = currentArmAngle;
      playheadPivot.visible = st.isPlaying;

      const stepAdvanced = st.isPlaying && st.globalStep !== lastObservedGlobalStep;
      if (stepAdvanced) {
        lastObservedGlobalStep = st.globalStep;
      }

      // Sync 8 voice rings, active step pillars, and neon polygons
      for (let t = 0; t < RING_RADII.length; t++) {
        const track = st.tracks[t];
        const slots = nodePool[t];
        const polyLine = polygonLines[t];
        const polyMat = polygonMaterials[t];
        const ringMat = ringMaterials[t];
        const radius = RING_RADII[t];
        const y = RING_HEIGHTS[t];

        if (!track) {
          for (let s = 0; s < MAX_STEPS_POOL; s++) slots[s].mesh.visible = false;
          polyLine.geometry.setDrawRange(0, 0);
          continue;
        }

        const isAudible = anySolo ? track.solo : !track.muted;
        const trackLen = Math.max(2, Math.min(totalSteps, track.length || totalSteps));
        const isPoly = trackLen !== totalSteps;
        const trackPlayStep = st.isPlaying ? st.globalStep % trackLen : -1;

        const voiceHue = (TRACK_BASE_HUES[t] + hueShift) % 1;
        tmpColorNode.setHSL(voiceHue, 0.94, 0.58);

        ringMat.emissive.copy(isPoly ? tmpColorA : tmpColorNode);
        ringMat.emissiveIntensity = isAudible ? (isPoly ? 0.34 : 0.1) : 0.02;

        polyMat.color.copy(tmpColorNode);
        polyMat.opacity = isAudible ? 0.56 : 0.12;

        const posAttr = polyLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        let activeCount = 0;

        for (let s = 0; s < MAX_STEPS_POOL; s++) {
          const slot = slots[s];
          const vel = s < trackLen ? (track.steps[s] ?? 0) : 0;

          if (vel === 0) {
            slot.mesh.visible = false;
            slot.flare = 0;
            continue;
          }

          const angle = (s / trackLen) * Math.PI * 2;
          const x = Math.sin(angle) * radius;
          const z = -Math.cos(angle) * radius;

          if (stepAdvanced && isAudible && trackPlayStep === s) {
            slot.flare = 1.0;
            if (t === 0) {
              corePulse = Math.max(corePulse, vel === 3 ? 1.0 : 0.65);
            }
          } else {
            slot.flare = THREE.MathUtils.damp(slot.flare, 0, 10, dt);
          }

          const ratchet = track.ratchets?.[s] ?? 1;
          const prob = track.probabilities?.[s] ?? 100;

          const baseHeight = vel === 3 ? 1.55 : vel === 2 ? 1.02 : 0.56;
          const scaleY = baseHeight + slot.flare * 0.95 + (ratchet > 1 ? 0.25 : 0);
          const scaleXZ =
            (vel === 3 ? 1.18 : vel === 2 ? 0.96 : 0.72) + slot.flare * 0.36;

          slot.mesh.visible = true;
          slot.mesh.position.set(x, y, z);
          slot.mesh.scale.set(scaleXZ, scaleY, scaleXZ);
          slot.mesh.rotation.y = angle + elapsed * (ratchet > 1 ? 3.0 : 0.6);

          // Prismatic shifting neon: accents shift across hot gold/coral/magenta while each ring cycles the full wheel
          if (vel === 3) {
            tmpColorNode.setHSL((voiceHue + 0.14) % 1, 1.0, 0.54);
          } else if (vel === 1) {
            tmpColorNode.setHSL((voiceHue + 0.06) % 1, 0.92, 0.52);
          } else {
            tmpColorNode.setHSL(voiceHue, 1.0, 0.48);
          }

          slot.material.color.copy(tmpColorNode);
          slot.material.emissive.copy(tmpColorNode);
          slot.material.emissiveIntensity =
            (isAudible ? (vel === 3 ? 1.15 : vel === 2 ? 0.85 : 0.52) : 0.14) +
            slot.flare * 1.15;
          slot.material.opacity = isAudible ? (prob < 100 ? 0.65 : 0.98) : 0.24;

          posArr[activeCount * 3] = x;
          posArr[activeCount * 3 + 1] = y + 0.05;
          posArr[activeCount * 3 + 2] = z;
          activeCount++;
        }

        posAttr.needsUpdate = true;
        polyLine.geometry.setDrawRange(0, activeCount >= 2 ? activeCount : 0);
      }

      // Animate central liquid-chrome core
      corePulse = THREE.MathUtils.damp(corePulse, 0, 8, dt);
      const coreScale = 1 + corePulse * 0.24 + Math.sin(elapsed * 2.0) * 0.03;
      coreCrystal.scale.setScalar(coreScale);
      coreCrystal.rotation.y = elapsed * 0.65;
      coreCrystal.rotation.x = elapsed * 0.38;
      gimbalRingA.rotation.z = elapsed * 0.72;
      gimbalRingB.rotation.y = -elapsed * 0.55;
      coreMat.emissive.copy(tmpColorA);
      coreMat.emissiveIntensity = 0.2 + corePulse * 1.15;

      // Subtle sculptural hover breathing
      sculptureGroup.rotation.y = Math.sin(elapsed * 0.22) * 0.08;

      if (!isSoftwareGl) {
        controls.update();
      }
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    tick();

    return () => {
      disposed = true;
      resetViewRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      ro.disconnect();
      controls.dispose();
      envTarget.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const spec = TIME_SIGNATURES[timeSignature];

  return (
    <section
      aria-label="3D Rhythm geometry visualizer"
      className="h-full chrome-panel rounded-xl p-5 flex flex-col justify-between gap-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold chrome-text">
            Rhythm Geometry 3D
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {metrics.isPolymetric
              ? 'Drag to orbit · Polymetric chrome rings cycling live'
              : 'Drag to orbit · 8-voice liquid-chrome & neon resonator'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums text-[11px] text-cyan-300/90 px-2 py-0.5 rounded chrome-well">
            Bank {editingBank} · {spec.label}
          </span>
          <button
            type="button"
            onClick={() => resetViewRef.current?.()}
            aria-label="Reset 3D camera view"
            title="Reset 3D camera"
            className="w-7 h-7 inline-flex items-center justify-center rounded-md chrome-btn text-slate-300 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Real Three.js PBR WebGL Canvas Container (no backdrop-filter overlays!) */}
      <div
        ref={mountRef}
        data-testid="rhythm-ring-3d"
        role="img"
        aria-label={`Interactive 3D chrome and neon rhythm sculpture showing ${metrics.activeHits} active hits across ${spec.steps} steps`}
        className="relative w-full h-[290px] sm:h-[320px] rounded-lg overflow-hidden chrome-well cursor-grab active:cursor-grabbing"
      />

      {/* Truthful Computed Pattern Metrics (unboxed hairline stat strip) */}
      <dl className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-400/15">
        <div>
          <dt className="text-[11px] text-slate-400">Active Hits</dt>
          <dd
            data-testid="metric-active-hits"
            className="font-mono tabular-nums text-base font-semibold text-slate-50 mt-0.5"
          >
            {metrics.activeHits}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-slate-400">Density</dt>
          <dd className="font-mono tabular-nums text-base font-semibold text-cyan-300 mt-0.5">
            {metrics.densityPercent}%
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-slate-400">Off-Beat</dt>
          <dd className="font-mono tabular-nums text-base font-semibold text-fuchsia-300 mt-0.5">
            {metrics.syncopationPercent}%
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-slate-400">
            {metrics.ratchetSteps > 0 ? 'Rolls / Prob' : 'Bar Length'}
          </dt>
          <dd className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
            {metrics.ratchetSteps > 0
              ? `${metrics.ratchetSteps} / ${metrics.probabilisticSteps}`
              : `${metrics.barDurationSec.toFixed(2)}s`}
          </dd>
        </div>
      </dl>
    </section>
  );
}
