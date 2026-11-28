"use client";
/**
 * Fundo VIVO (WebGL) — a peça que faz o Liquid Glass "acontecer" de verdade: a
 * refração e o especular do vidro precisam de CONTEÚDO EM MOVIMENTO atrás dele
 * (no iOS 26 o fundo sempre vive). Um quad fullscreen, um fragmento só — sem
 * three.js (a lib inteira não vale aqui: o efeito é um shader). Resolução
 * reduzida, 30 fps, pausa com a aba escondida, cores lidas da paleta atual.
 * (adaptado das skills shader-glsl/particle-system que o usuário enviou)
 */
import { useEffect, useRef } from "react";

const VERT = "attribute vec2 a_p; void main(){ gl_Position = vec4(a_p, 0., 1.); }";

const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_t;
uniform vec3 u_bg, u_c1, u_c2, u_c3;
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

export function WallpaperGL() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", {
      antialias: false,
      depth: false,
      alpha: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;   // sem WebGL útil: fica no CSS
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = {
      res: gl.getUniformLocation(prog, "u_res"),
      t: gl.getUniformLocation(prog, "u_t"),
      bg: gl.getUniformLocation(prog, "u_bg"),
      c1: gl.getUniformLocation(prog, "u_c1"),
      c2: gl.getUniformLocation(prog, "u_c2"),
      c3: gl.getUniformLocation(prog, "u_c3"),
    };

    const DPR = Math.min(window.devicePixelRatio || 1, 1.25) * 0.8;   // fundo é suave: resolução reduzida
    const resize = () => {
      const w = Math.max(2, Math.floor(window.innerWidth * DPR));
      const h = Math.max(2, Math.floor(window.innerHeight * DPR));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const paintColors = () => {
      gl.uniform3fv(U.bg, readColor("--c-bg", [0.043, 0.051, 0.071]));
      gl.uniform3fv(U.c1, readColor("--c-primary", [0.302, 0.639, 1]));
      gl.uniform3fv(U.c2, readColor("--c-accent", [0.706, 0.561, 1]));
      gl.uniform3fv(U.c3, readColor("--c-secondary", [0.31, 0.89, 0.758]));
    };
    paintColors();
    const colorIv = window.setInterval(paintColors, 1500);   // paleta muda → cores acompanham

    const t0 = performance.now();
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return;   // 30 fps e pausa fora de foco
      last = now;
      resize();
      gl.uniform2f(U.res, cv.width, cv.height);
      gl.uniform1f(U.t, (now - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(colorIv);
      window.removeEventListener("resize", resize);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <canvas ref={ref} className="wallpaper-gl" aria-hidden="true" />;
}
