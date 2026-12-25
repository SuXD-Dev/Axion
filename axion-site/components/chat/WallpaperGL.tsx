"use client";
/**
 * Fundo VIVO (Three.js) — a peça que faz o Liquid Glass "acontecer" de verdade:
 * a refração e o especular do vidro precisam de CONTEÚDO EM MOVIMENTO atrás.
 *
 * v1.1.4 — reescrito em three.js (o usuário pediu three de verdade; antes era
 * WebGL cru "porque a lib não valia" — agora vale, porque o fundo deixou de
 * ser um shader só e ganhou um ÁTOMO 3D):
 *   · quad fullscreen com o shader aurora (as bolhas de cor que o vidro refrata)
 *   · ÁTOMO 3D: núcleo pulsando + 3 anéis de órbita + electrons com RASTRO de
 *     motion blur (cópias atrasadas com opacidade caindo) — a identidade Axion
 *     em 3D, na paleta do tema ativo
 *   · campo de partículas com PARALLAX no ponteiro/dedo (também via
 *     deviceorientation, se houver) — profundidade de verdade
 *   · 30 fps, resolução reduzida no quad, pausa com a aba escondida,
 *     prefers-reduced-motion respeitado (partículas param, átomo respira)
 *   · cores lidas da paleta atual (--c-*) e atualizadas quando o tema muda
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

const AURORA_VERT = /* glsl */ `
varying vec2 v_p;
void main(){
  v_p = position.xy;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const AURORA_FRAG = /* glsl */ `
precision mediump float;
uniform vec2 u_res;
uniform float u_t;
uniform vec3 u_bg, u_c1, u_c2, u_c3;
varying vec2 v_p;
float blob(vec2 p, vec2 c, float r){ return smoothstep(r, 0., length(p - c)); }
void main(){
  vec2 px = gl_FragCoord.xy;
  vec2 p = (px - .5 * u_res) / min(u_res.x, u_res.y);
  float t = u_t * .06;
  vec3 col = u_bg;
  vec2 c1 = vec2(sin(t * 1.1) * .55, cos(t * .9) * .42);
  vec2 c2 = vec2(cos(t * .7 + 2.1) * .62, sin(t * 1.3 + 1.3) * .46);
  vec2 c3 = vec2(sin(t * .5 + 4.2) * .5, cos(t * .6 + 3.4) * .52);
  col = mix(col, u_c1, blob(p, c1, .62) * .8);
  col = mix(col, u_c2, blob(p, c2, .55) * .66);
  col = mix(col, u_c3, blob(p, c3, .5) * .58);
  // grade sutil (herda o estilo COLD do wallpaper CSS)
  vec2 g = fract(px / u_res * vec2(u_res.x / 64., u_res.y / 64.));
  col += step(.965, max(g.x, g.y)) * .05;
  // grão fino esconde o banding do gradiente
  float n = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - .5) * .022;
  gl_FragColor = vec4(col, 1.);
}`;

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

/** electron com rastro: cópias atrasadas no ângulo com opacidade caindo */
function makeElectron(color: THREE.Color, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const mk = (o: number, s: number) => {
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.05 * s, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false }),
    );
    g.add(dot);
  };
  mk(opacity, 1);
  mk(opacity * 0.45, 0.85);
  mk(opacity * 0.2, 0.72);
  return g;
}

export function WallpaperGL() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;

    // ---------------- cena three.js ----------------
    const renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: false,
      alpha: false,
      powerPreference: "low-power",
    });
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);   // pro quad aurora
    const atomCam = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    atomCam.position.set(0, 0, 7);

    // ---- quad aurora (fundo, atrás de tudo) ----
    const uniforms = {
      u_res: { value: new THREE.Vector2(2, 2) },
      u_t: { value: 0 },
      u_bg: { value: new THREE.Color(0.043, 0.051, 0.071) },
      u_c1: { value: new THREE.Color(0.302, 0.639, 1) },
      u_c2: { value: new THREE.Color(0.706, 0.561, 1) },
      u_c3: { value: new THREE.Color(0.31, 0.89, 0.758) },
    };
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: AURORA_VERT, fragmentShader: AURORA_FRAG, uniforms, depthTest: false }),
    );
    quad.frustumCulled = false;
    quad.renderOrder = -2;
    scene.add(quad);

    // ---- átomo 3D: núcleo + 3 órbitas + electrons com rastro ----
    const atom = new THREE.Group();
    const ORBIT_TILT: [number, number, number][] = [
      [Math.PI / 2.3, 0, 0],
      [Math.PI / 2.3, Math.PI / 3, Math.PI / 5],
      [Math.PI / 2.3, -Math.PI / 3, -Math.PI / 4],
    ];
    const orbits: THREE.Group[] = [];
    const electrons: { g: THREE.Group; speed: number; phase: number; r: number; color: THREE.Color }[] = [];
    let cPrimary = new THREE.Color(0.302, 0.639, 1);
    let cAccent = new THREE.Color(0.706, 0.561, 1);
    let cSecondary = new THREE.Color(0.31, 0.89, 0.758);
    ORBIT_TILT.forEach((tilt, i) => {
      const orbit = new THREE.Group();
      orbit.rotation.set(tilt[0], tilt[1], tilt[2]);
      const radius = 1.15 + i * 0.28;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.012, 8, 96),
        new THREE.MeshBasicMaterial({ color: cPrimary, transparent: true, opacity: 0.32, depthWrite: false }),
      );
      orbit.add(ring);
      // electrons: 2 por órbita, em fases opostas
      for (let e = 0; e < 2; e++) {
        const col = i === 1 ? cAccent : i === 2 ? cSecondary : cPrimary;
        const g = makeElectron(col, 0.9);
        orbit.add(g);
        electrons.push({ g, speed: 0.7 + i * 0.22 + e * 0.12, phase: e * Math.PI + i * 1.7, r: radius, color: col });
      }
      orbits.push(orbit);
      atom.add(orbit);
    });
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 20, 16),
      new THREE.MeshBasicMaterial({ color: cPrimary, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    atom.add(core);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: cPrimary, transparent: true, opacity: 0.12, depthWrite: false }),
    );
    atom.add(glow);
    atom.position.set(0, 0.1, 0);
    atom.scale.setScalar(0.9);
    scene.add(atom);

    // ---- partículas com parallax (poeira estelar do fundo) ----
    const N = 220;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 10;
      pos[i * 3 + 2] = -Math.random() * 8 - 0.5;
      seed[i] = Math.random() * Math.PI * 2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.05,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const points = new THREE.Points(pGeo, pMat);
    scene.add(points);

    // ---- paleta: lê as --c-* do tema e aplica em tudo ----
    const paintColors = () => {
      const bg = readColor("--c-bg", [0.043, 0.051, 0.071]);
      cPrimary = new THREE.Color(...(readColor("--c-primary", [0.302, 0.639, 1]) as RGB));
      cAccent = new THREE.Color(...(readColor("--c-accent", [0.706, 0.561, 1]) as RGB));
      cSecondary = new THREE.Color(...(readColor("--c-secondary", [0.31, 0.89, 0.758]) as RGB));
      (uniforms.u_bg.value as THREE.Color).setRGB(bg[0], bg[1], bg[2]);
      (uniforms.u_c1.value as THREE.Color).copy(cPrimary);
      (uniforms.u_c2.value as THREE.Color).copy(cAccent);
      (uniforms.u_c3.value as THREE.Color).copy(cSecondary);
      (core.material as THREE.MeshBasicMaterial).color.copy(cPrimary);
      (glow.material as THREE.MeshBasicMaterial).color.copy(cPrimary);
      pMat.color.copy(cAccent);
      orbits.forEach((o, i) => {
        const ring = o.children[0] as THREE.Mesh;
        (ring.material as THREE.MeshBasicMaterial).color.copy(i === 1 ? cAccent : cPrimary);
      });
      electrons.forEach((e) => {
        e.g.children.forEach((ch) => {
          ((ch as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(e.color);
        });
      });
    };
    paintColors();
    const colorIv = window.setInterval(paintColors, 1500);   // paleta muda → cores acompanham

    // ---- parallax: ponteiro/dedo + deviceorientation ----
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    const onPointer = (ev: PointerEvent) => {
      target.x = (ev.clientX / window.innerWidth - 0.5) * 2;
      target.y = (ev.clientY / window.innerHeight - 0.5) * 2;
    };
    const onOrient = (ev: DeviceOrientationEvent) => {
      if (ev.gamma == null || ev.beta == null) return;
      target.x = Math.max(-1, Math.min(1, (ev.gamma ?? 0) / 45));
      target.y = Math.max(-1, Math.min(1, ((ev.beta ?? 0) - 40) / 45));
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("deviceorientation", onOrient);

    const DPR = Math.min(window.devicePixelRatio || 1, 1.25) * 0.8;   // fundo é suave: resolução reduzida
    const resize = () => {
      const w = Math.max(2, Math.floor(window.innerWidth * DPR));
      const h = Math.max(2, Math.floor(window.innerHeight * DPR));
      if (cv.width !== w || cv.height !== h) {
        renderer.setSize(w, h, false);
        uniforms.u_res.value.set(w, h);
      }
      atomCam.aspect = window.innerWidth / window.innerHeight;
      atomCam.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const t0 = performance.now();
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return;   // 30 fps e pausa fora de foco
      last = now;
      const t = (now - t0) / 1000;

      // aurora
      uniforms.u_t.value = t;

      // parallax suave (lerp)
      cur.x += (target.x - cur.x) * 0.06;
      cur.y += (target.y - cur.y) * 0.06;

      // átomo: precessão das órbitas + electrons orbitando + rastros
      if (!reduced) orbits.forEach((o, i) => { o.rotation.y += 0.0022 * (i % 2 === 0 ? 1 : -1); });
      electrons.forEach((e) => {
        const a = e.phase + (reduced ? 0 : t * e.speed);
        e.g.children.forEach((ch, k) => {
          const aa = a - k * 0.09;   // rastro: fantasmas atrasados no ângulo
          ch.position.set(Math.cos(aa) * e.r, Math.sin(aa) * e.r, 0);
        });
      });
      // núcleo respira
      core.scale.setScalar(1 + Math.sin(t * (reduced ? 0.6 : 1.8)) * 0.06);
      glow.scale.setScalar(1 + Math.sin(t * 1.8) * 0.12);
      // átomo inteiro flutua + parallax
      atom.position.y = 0.1 + Math.sin(t * 0.7) * 0.08;
      atom.rotation.x = cur.y * 0.35;
      atom.rotation.y = cur.x * 0.5;

      // partículas: drift lento + parallax por profundidade
      const p = pGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < N; i++) {
        const s = seed[i];
        const z = p.getZ(i);
        const depth = (z + 9) * 0.06;
        p.setXYZ(
          i,
          p.getX(i) + Math.sin(t * 0.3 + s) * 0.0006 + cur.x * 0.05 * depth - cur.x * 0.05 * depth,
          p.getY(i) + Math.cos(t * 0.27 + s * 1.3) * 0.0008 + (reduced ? 0 : t * 0.002) + 0,
          z,
        );
      }
      p.needsUpdate = true;

      renderer.autoClear = false;
      renderer.clear();
      quad.visible = true;
      // 1) aurora em 2D (câmera ortográfica) — só o quad
      atom.visible = false;
      points.visible = false;
      renderer.render(scene, camera);
      // 2) átomo + partículas no espaço 3D (câmera perspectiva)
      renderer.clearDepth();
      quad.visible = false;
      atom.visible = true;
      points.visible = true;
      renderer.render(scene, atomCam);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(colorIv);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("deviceorientation", onOrient);
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={ref} className="wallpaper-gl" aria-hidden="true" />;
}
