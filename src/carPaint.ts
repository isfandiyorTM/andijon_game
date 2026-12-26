import * as T from 'three';

/** Dents made by crashes: up to 8 points on the body that are pushed in. Shared by every material of the player's car. */
export class Dents {
  readonly uniform = { value: Array.from({ length: 8 }, () => new T.Vector4(0, -9, 0, 0)) }; private n = 0;
  /** p = place on the car (car space), depth in metres */
  hit(p: T.Vector3, depth: number) {
    const same = this.uniform.value.find((d) => d.w > 0 && Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) < 0.3); if (same) { same.w = Math.min(0.24, same.w + depth * 0.5); return; }
    this.uniform.value[this.n++ % 8].set(p.x, p.y, p.z, Math.min(0.24, depth));
  }
  repair() { for (const d of this.uniform.value) d.set(0, -9, 0, 0); this.n = 0; }
}
const DENT_VERT = `
  { vec3 w = transformed; for (int i = 0; i < 8; i++) { vec4 q = uDents[i]; if (q.w <= 0.) continue; float d = distance(w, q.xyz); float k = 1. - smoothstep(0., .62, d); if (k <= 0.) continue;
      vec3 c = vec3(q.x * .35, .62, 0.); float n = sin(w.x * 31. + w.y * 23.) * sin(w.z * 27. + w.y * 19.); transformed += normalize(c - q.xyz) * q.w * k * (1. + .35 * n); } }`;
/** makes any material show the dents */
export function addDents(m: T.Material, dents: Dents) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { old?.call(m, sh, r); sh.uniforms.uDents = dents.uniform; sh.vertexShader = 'uniform vec4 uDents[8];\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + DENT_VERT); };
  const key = m.customProgramCacheKey?.bind(m); m.customProgramCacheKey = () => (key ? key() : '') + 'dents'; m.needsUpdate = true; return m;
}

export interface PaintUniforms { uPaint: { value: T.Color }; uState: { value: T.Vector4 } }
/** One material draws a whole car: colour, gloss, metal, lamps and paint come from the mesh.
 *  Instanced cars take aPaint (colour) and aState (headlights, tail/brake, left and right indicator) per car. */
export function carMaterial(glossy: boolean, instanced: boolean) {
  const uniforms: PaintUniforms = { uPaint: { value: new T.Color(0xffffff) }, uState: { value: new T.Vector4() } };
  const m = glossy ? new T.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.04, side: T.DoubleSide }) : new T.MeshStandardMaterial({ side: T.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); const src = instanced ? 'attribute vec3 aPaint; attribute vec4 aState;' : 'uniform vec3 uPaint; uniform vec4 uState;', [p, s] = instanced ? ['aPaint', 'aState'] : ['uPaint', 'uState'];
    sh.vertexShader = `attribute vec4 _tint; attribute vec4 _pbr; ${src} varying vec3 vTint; varying vec4 vPbr; varying vec3 vPaint; varying vec4 vState; varying float vSide; varying float vUp;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vTint = _tint.rgb * _tint.rgb; vPbr = _pbr; vPaint = ${p}; vState = ${s}; vSide = position.z; vUp = position.y;`);
    sh.fragmentShader = 'varying vec3 vTint; varying vec4 vPbr; varying vec3 vPaint; varying vec4 vState; varying float vSide; varying float vUp;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `vec3 paintC = vPaint; if (paintC.x < 0.) paintC = vUp > .52 && vUp < .7 ? vec3(.012, .07, .34) : vUp > .72 && vUp < .745 ? vec3(.012, .07, .34) : vec3(.9); // police: white with blue bands
 diffuseColor.rgb = vTint * mix(vec3(1.), paintC, vPbr.w);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;')
      .replace('#include <emissivemap_fragment>', `{ float c = floor(vPbr.z * 3. + .5); if (c == 1.) totalEmissiveRadiance += vec3(1., .92, .76) * vState.x; else if (c == 2.) totalEmissiveRadiance += vec3(1., .035, .02) * vState.y; else if (c == 3.) totalEmissiveRadiance += vec3(1., .33, .02) * (vSide < 0. ? vState.z : vState.w); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (glossy ? ' material.clearcoat *= vPbr.w;' : ''));
  };
  m.customProgramCacheKey = () => `car${+glossy}${+instanced}`; return Object.assign(m, { uniforms2: uniforms });
}
