/**
 * Art direction.
 *
 * The reference look (Little Workshop's "Infinitown") is: untextured low-poly
 * geometry, soft rounded edges, a desaturated pastel palette with warm
 * sunlight and cool shadows, and a hazy horizon. Everything here is generated
 * in code — no third-party models or textures are used, so the whole city is
 * ~200 KB of JavaScript instead of tens of megabytes of glTF.
 */

import {
  Color,
  MeshLambertMaterial,
  type ColorRepresentation,
  DoubleSide,
  MeshBasicMaterial,
} from 'three';

export const SKY = '#cfe2ef';
export const FOG = '#d8e7f2';

export const PALETTE = {
  grass: '#9cbf78',
  grassDark: '#8db26a',
  park: '#7fb265',
  water: '#79b8d4',
  asphalt: '#7d818e',
  asphaltDark: '#71757f',
  sidewalk: '#d5d3cb',
  curb: '#bdbab1',
  laneMark: '#f0e7cf',
  crosswalk: '#f2f0ea',
  trunk: '#8a6a4a',
  leafA: '#5f9c4f',
  leafB: '#6fae59',
  leafC: '#4f8a45',
  window: '#8fb6cc',
  windowLit: '#ffe8ad',
  metal: '#9aa3ad',
  darkMetal: '#4a4f5a',
  signPlate: '#2b2340',
  signInk: '#ffd447',
} as const;

/**
 * Screen-space cut-out.
 *
 * At this camera pitch a five-storey block sits exactly between the camera and
 * the player whenever they walk on the near pavement. Rather than fight the
 * geometry, building materials punch a soft dithered hole around the player's
 * screen position for anything drawn in front of them — the classic isometric
 * "see through the wall" trick, done in one shader patch instead of
 * per-object transparency.
 */
export const cutout = {
  center: [0, 0] as [number, number],
  depth: 1,
  radius: 90,
};

const cutoutUniforms = {
  uCutCenter: { value: cutout.center },
  uCutDepth: { value: cutout.depth },
  uCutRadius: { value: cutout.radius },
};

export function updateCutout(x: number, y: number, depth: number, radius: number): void {
  cutoutUniforms.uCutCenter.value = [x, y];
  cutoutUniforms.uCutDepth.value = depth;
  cutoutUniforms.uCutRadius.value = radius;
}

/** Same colour as `mat`, but transparent where it would hide the player. */
export function cutoutMat(color: ColorRepresentation): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ color });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCutCenter = cutoutUniforms.uCutCenter;
    shader.uniforms.uCutDepth = cutoutUniforms.uCutDepth;
    shader.uniforms.uCutRadius = cutoutUniforms.uCutRadius;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform vec2 uCutCenter;
         uniform float uCutDepth;
         uniform float uCutRadius;
         float cutNoise(vec2 p) {
           return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
         }
         void main() {`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         float cutDist = distance(gl_FragCoord.xy, uCutCenter);
         if (cutDist < uCutRadius && gl_FragCoord.z < uCutDepth - 0.00004) {
           float t = smoothstep(uCutRadius * 0.72, uCutRadius, cutDist);
           if (cutNoise(gl_FragCoord.xy) > t) discard;
         }`,
      );
  };
  // Distinct key so three.js does not share a compiled program with plain mats.
  m.customProgramCacheKey = () => 'cutout';
  return m;
}

const cache = new Map<string, MeshLambertMaterial>();

/** Shared Lambert material per colour — keeps the draw-call count sane. */
export function mat(color: ColorRepresentation, opts: { flat?: boolean } = {}): MeshLambertMaterial {
  const key = new Color(color).getHexString() + (opts.flat ? 'f' : '');
  let m = cache.get(key);
  if (!m) {
    m = new MeshLambertMaterial({ color, flatShading: !!opts.flat });
    cache.set(key, m);
  }
  return m;
}

/** Unlit material, for signs and markings that must stay readable in shadow. */
export function flatMat(color: ColorRepresentation): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, side: DoubleSide });
}

/** Nudge a colour, so a row of identical shops never looks copy-pasted. */
export function vary(hex: string, amount: number, rand: () => number): string {
  const c = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(
    (hsl.h + (rand() - 0.5) * amount * 0.06 + 1) % 1,
    Math.min(1, Math.max(0, hsl.s + (rand() - 0.5) * amount * 0.15)),
    Math.min(1, Math.max(0, hsl.l + (rand() - 0.5) * amount * 0.12)),
  );
  return '#' + c.getHexString();
}
