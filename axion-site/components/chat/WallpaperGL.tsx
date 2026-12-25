"use client";
/**
 * Fundo VIVO (Three.js) v2 — PARTÍCULAS + RAIO INTERATIVO.
 *
 * v1.2 (o usuário pediu: "átomo não ta bom, quero partículas, e um raio
 * INTERATIVO com o mouse — quando clica solta um raio e as partículas se
 * espalham — e que seja efetivo no modo Work"):
 *   · nada de torus/sphere meshes: TUDO é partícula — núcleo denso pulsando,
 *     3 anéis orbitais elípticos e poeira estelar de fundo com parallax;
 *   · CLIQUE/tap = RAIO: relâmpago procedural (polilinha com jitter,
 *     additive, cor da paleta) do fundo da tela até o ponto do clique +
 *     ONDA DE CHOQUE que empurra as partículas pra fora (força radial
 *     decaindo com a distância e o tempo);
 *   · modo Work (code): o átomo fica maior/denso, gira mais rápido e o raio
 *     ganha força — o fundo "acorda" junto com o modo;
 *   · 30fps, pausa fora de foco, prefers-reduced-motion: drift para,
 *     raio vira linha limpa (sem jitter);
 *   · cores da paleta do tema (--c-*), trocam quando o tema muda.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

type RGB = [number, number, number];

function readColor(name: string, fallback: RGB): RGB {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (v.startsWith("#")) {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join("") : v.slice(1);
    const n = parseInt(h, 16);
    if (!Number.isNaN(n)) return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return fallback;
}

export function WallpaperGL() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;

    const renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: false,
      alpha: true,
      powerPreference: "low-power",
    });
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
    camera.position.set(0, 0, 8.5);

    // fundo: cor sólida do tema (o vidro por cima faz o resto)
    const bgColor = new THREE.Color(0.043, 0.051, 0.071);
    scene.background = bgColor;

    // ---------------- partículas ----------------
    // núcleo denso + 3 anéis orbitais + poeira de fundo — TUDO points
    const N_CORE = 480;
    const N_RING = 90;
    const N_DUST = 300;
    const N = N_CORE + 3 * N_RING + N_DUST;
    const pos = new Float32Array(N * 3);
    const home = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    const ORBITS = [
      { tx: Math.PI / 2.15, ty: 0, tz: 0, r: 1.5 },
      { tx: Math.PI / 2.15, ty: Math.PI / 3, tz: Math.PI / 5, r: 1.95 },
      { tx: Math.PI / 2.15, ty: -Math.PI / 3, tz: -Math.PI / 4, r: 2.4 },
    ];
    let k = 0;
    const put = (x: number, y: number, z: number) => {
      pos[k * 3] = home[k * 3] = x;
      pos[k * 3 + 1] = home[k * 3 + 1] = y;
      pos[k * 3 + 2] = home[k * 3 + 2] = z;
      seed[k] = Math.random() * Math.PI * 2;
      k++;
    };
    for (let i = 0; i < N_CORE; i++) {
      const r = Math.pow(Math.random(), 1.7) * 0.55;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      put(r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph));
    }
    ORBITS.forEach((o, oi) => {
      for (let i = 0; i < N_RING; i++) {
        const a = (i / N_RING) * Math.PI * 2 + oi * 1.7;
        // anel elíptico com leve espessura
        const ex = Math.cos(a) * o.r;
        const ey = (Math.random() - 0.5) * 0.06;
        const ez = Math.sin(a) * o.r;
        // rotação: primeiro tilt X, depois Y, depois Z
        const y1 = ey * Math.cos(o.tx) - ez * Math.sin(o.tx);
        const z1 = ey * Math.sin(o.tx) + ez * Math.cos(o.tx);
        const x2 = ex * Math.cos(o.ty) + z1 * Math.sin(o.ty);
        const z2 = -ex * Math.sin(o.ty) + z1 * Math.cos(o.ty);
        const x3 = x2 * Math.cos(o.tz) - y1 * Math.sin(o.tz);
        const y3 = x2 * Math.sin(o.tz) + y1 * Math.cos(o.tz);
        put(x3, y3, z2 * 0.55);
      }
    });
    for (let i = 0; i < N_DUST; i++) {
      put((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 11, -Math.random() * 10 - 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.05,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atomGroup = new THREE.Group();
    atomGroup.add(new THREE.Points(geo, mat));
    scene.add(atomGroup);

    // ---------------- raio procedural ----------------
    const BOLT_SEGS = 8;
    const boltPos = new Float32Array((BOLT_SEGS + 1) * 3);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute("position", new THREE.BufferAttribute(boltPos, 3));
    const boltMat = new THREE.LineBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Line(boltGeo, boltMat));

    let shock = { x: 0, y: 0, t0: -10, active: false };
    let workMode = 0;

    const paintColors = () => {
      const bg = readColor("--c-bg", [0.043, 0.051, 0.071]);
      bgColor.setRGB(bg[0], bg[1], bg[2]);
      mat.color.setRGB(...(readColor("--c-primary", [0.302, 0.639, 1]) as RGB));
      boltMat.color.setRGB(...(readColor("--c-accent", [0.706, 0.561, 1]) as RGB));
    };
    paintColors();
    const colorIv = window.setInterval(paintColors, 1500);

    // o app informa o modo (chat/code/lol) por evento — desacoplado do hook
    const onWorkEvt = (ev: Event) => {
      const mode = (ev as CustomEvent).detail;
      const want = mode === "code" ? 1 : 0;
      // lerp suave do workMode no loop
      workTarget = want;
    };
    let workTarget = 0;
    window.addEventListener("axion-workmode", onWorkEvt as EventListener);

    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    const onMove = (ev: PointerEvent) => {
      target.x = (ev.clientX / window.innerWidth - 0.5) * 2;
      target.y = -(ev.clientY / window.innerHeight - 0.5) * 2;
    };
    const onDown = (ev: PointerEvent) => {
      const nx = (ev.clientX / window.innerWidth) * 2 - 1;
      const ny = -(ev.clientY / window.innerHeight) * 2 + 1;
      const v = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
      const dir = v.sub(camera.position).normalize();
      const t = -camera.position.z / dir.z;
      const hit = camera.position.clone().add(dir.multiplyScalar(t));
      shock = { x: hit.x, y: hit.y, t0: performance.now() / 1000, active: true };
      // monta a polilinha do raio: base da tela → ponto do clique
      for (let i = 0; i <= BOLT_SEGS; i++) {
        const f = i / BOLT_SEGS;
        const jitter = i === 0 || i === BOLT_SEGS ? 0 : (1 - Math.abs(f - 0.45)) * 0.6;
        boltPos[i * 3] = hit.x * f * 0.6 + (Math.random() - 0.5) * jitter * 2.0;
        boltPos[i * 3 + 1] = -5.2 + f * (hit.y + 5.2) + (Math.random() - 0.5) * jitter * 1.2;
        boltPos[i * 3 + 2] = (Math.random() - 0.5) * jitter * 0.9;
      }
      boltGeo.attributes.position.needsUpdate = true;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });

    const DPR = Math.min(window.devicePixelRatio || 1, 1.25) * 0.8;
    const resize = () => {
      const w = Math.max(2, Math.floor(window.innerWidth * DPR));
      const h = Math.max(2, Math.floor(window.innerHeight * DPR));
      if (cv.width !== w || cv.height !== h) renderer.setSize(w, h, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const t0 = performance.now();
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return;
      last = now;
      const t = (now - t0) / 1000;

      cur.x += (target.x - cur.x) * 0.05;
      cur.y += (target.y - cur.y) * 0.05;
      workMode += (workTarget - workMode) * 0.06;

      // raio: fade rápido (~400ms) + eco no Work
      const age = t - shock.t0;
      if (shock.active) {
        const k = Math.max(0, 1 - age / 0.4);
        boltMat.opacity = k * (0.9 + workMode * 0.4);
        if (k <= 0) { shock.active = false; boltMat.opacity = 0; }
      }

      // partículas: respiração + onda de choque + parallax
      const amp = 1 + workMode * 0.7;
      const SHOCK_R = 3.4 * (1 + workMode * 0.4);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < N; i++) {
        const i3 = i * 3;
        const s = seed[i];
        let px = home[i3] * (1 + Math.sin(t * (0.6 + workMode * 0.6) + s) * 0.04 * amp);
        let py = home[i3 + 1] * (1 + Math.cos(t * (0.5 + workMode * 0.4) + s * 1.3) * 0.04 * amp);
        const pz = home[i3 + 2];
        if (age < 1.1) {
          const dx = px - shock.x, dy = py - shock.y;
          const d = Math.sqrt(dx * dx + dy * dy) + 1e-4;
          const wave = Math.max(0, 1 - age / 0.85) * (1 - Math.min(1, d / SHOCK_R));
          const f = wave * wave * 2.6 * (1 + workMode * 0.5);
          px += (dx / d) * f;
          py += (dy / d) * f;
        }
        px += cur.x * 0.4 * (1 + (2.2 - pz) * 0.1);
        py += cur.y * 0.32 * (1 + (2.2 - pz) * 0.1);
        if (!reduced) {
          px += Math.sin(t * 0.25 + s) * 0.006;
          py += Math.cos(t * 0.22 + s * 1.4) * 0.006;
        }
        p.setXYZ(i, px, py, pz);
      }
      p.needsUpdate = true;

      const scale = 0.92 + workMode * 0.22 + Math.sin(t * 0.8) * 0.02;
      atomGroup.scale.setScalar(scale);
      atomGroup.rotation.y = t * (0.05 + workMode * 0.06);
      atomGroup.rotation.x = cur.y * 0.22;
      atomGroup.rotation.z = -cur.x * 0.08;
      mat.size = 0.05 * (1 + workMode * 0.3);

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(colorIv);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("axion-workmode", onWorkEvt as EventListener);
      geo.dispose(); mat.dispose(); boltGeo.dispose(); boltMat.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={ref} className="wallpaper-gl" aria-hidden="true" />;
}
