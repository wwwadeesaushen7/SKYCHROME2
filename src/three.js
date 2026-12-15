// SKYCHROME Three.js r180 shim.
// The supplied builds contain a tree-shaken Three.js chunk, not the
// original shim. These names were recovered from the v3.10.1 source-map
// name mappings and verified against the chunk exports. Keeping the exact
// supplied chunk avoids duplicate Three.js instances or API drift.
export {
  q as DataTexture, Y as LinearFilter, r as Texture, J as RepeatWrapping,
  $ as LinearMipmapLinearFilter, b as SRGBColorSpace,
  P as MeshStandardMaterial, e as Color, a as Group,
  R as MeshPhysicalMaterial, T as Vector2, B as MeshBasicMaterial,
  j as DoubleSide, o as SphereGeometry, h as TorusGeometry,
  c as CylinderGeometry, D as Float32BufferAttribute, H as mergeGeometries,
  d as Mesh, f as BoxGeometry, g as BufferGeometry, Z as Shape,
  t as ExtrudeGeometry, i as CanvasTexture, n as PlaneGeometry,
  M as Data3DTexture, v as Scene, k as OrthographicCamera,
  S as WebGLRenderTarget, l as HalfFloatType, C as DepthTexture,
  x as Vector3, X as Matrix4, U as ShaderMaterial,
  m as PerspectiveCamera, p as Plane, s as IcosahedronGeometry,
  u as Object3D, A as InstancedMesh, W as CircleGeometry,
  w as ConeGeometry, O as DirectionalLight, y as MeshDepthMaterial,
  z as BackSide, _ as InstancedBufferAttribute, L as Raycaster,
  E as ACESFilmicToneMapping, G as FogExp2, F as HemisphereLight,
  I as PMREMGenerator, K as DynamicDrawUsage, N as MeshPhongMaterial,
  Q as BufferAttribute, V as MeshLambertMaterial, a0 as CubeTexture,
  a1 as ShapeGeometry, a2 as AdditiveBlending, a3 as LineSegments,
  a4 as LineBasicMaterial, a5 as RingGeometry, a6 as ClampToEdgeWrapping,
  a7 as ShaderChunk, a8 as WebGLRenderer,
} from "./vendor/three-bundle.js";

export const LinearSRGBColorSpace = "srgb-linear";

// v3.10.1 bug fix: materials.js used T.Vector4, but the original shim did
// not export it, so the shipped bundle literally contained `new (void 0)`
// in upgradeWater(). The tree-shaken chunk has no Vector4 export to recover,
// so provide the small, Three-compatible value type used by vec4 uniforms.
export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.isVector4 = true; this.x=x; this.y=y; this.z=z; this.w=w; }
  set(x,y,z,w){ this.x=x; this.y=y; this.z=z; this.w=w; return this; }
  copy(v){ return this.set(v.x,v.y,v.z,v.w); }
  clone(){ return new Vector4(this.x,this.y,this.z,this.w); }
  toArray(array=[],offset=0){ array[offset]=this.x; array[offset+1]=this.y; array[offset+2]=this.z; array[offset+3]=this.w; return array; }
  fromArray(array,offset=0){ return this.set(array[offset],array[offset+1],array[offset+2],array[offset+3]); }
  equals(v){ return v.x===this.x&&v.y===this.y&&v.z===this.z&&v.w===this.w; }
  [Symbol.iterator](){ return [this.x,this.y,this.z,this.w][Symbol.iterator](); }
}
