import * as T from "./three.js";
import { qualityPreset } from "./graphics-quality.js";
import { fitDimensions } from "./texture-limits.js";

// v3.9.0 planar water reflection: Balanced 1280x720, High 1920x1080,
// Ultra 2560x1440, refreshed every frame on every tier that has it
// (v3.8 refreshed High on alternate frames, which made reflections
// judder against the waves). Distortion taps are tighter and the
// blend stronger so sky/island/jet reflections read sharp, and the
// sampled colour is lifted to compensate the double display
// transform (reflection target is tone-mapped, then the water
// shader applies displayColor again).

export const reflectionSamples = (quality, scale = 1) =>
  (quality === "high" || quality === "ultra") && scale >= 1 ? 4 : 0;

export class WaterReflection {
  constructor(owner) {
    this.owner = owner;
    this.camera = new T.PerspectiveCamera();
    this.quality = "high";
    // v3.10.1: start at 1x1 and let configure() size targets to the
    // selected tier before first use — no wrong-size GPU allocation
    // (and reallocation) during startup on memory-tight GPUs. Final
    // sizes are exactly the tier presets, unchanged.
    this.target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
    this.target.depthTexture = new T.DepthTexture(1, 1);
    this.output = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
    this.clouds = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
    this.unclippedProjection = new T.Matrix4();
    this.blend = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        source: { value: this.target.texture },
        clouds: { value: this.clouds.texture },
      },
      vertexShader:
        "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader:
        "varying vec2 vUv;uniform sampler2D source,clouds;void main(){vec3 base=texture2D(source,vUv).rgb;vec4 c=texture2D(clouds,vUv);gl_FragColor=vec4(mix(base,c.rgb,c.a),1.);}",
    });
    this.matrix = new T.Matrix4();
    this.direction = new T.Vector3();
    this.look = new T.Vector3();
    this.plane = new T.Plane(new T.Vector3(0, 1, 0), 2);
    const m = owner.ocean.material;
    Object.assign(m.uniforms, {
      reflectionMap: { value: this.output.texture },
      reflectionMatrix: { value: this.matrix },
      reflectionStrength: { value: 0 },
      reflectionDetail: { value: 0 },
    });
    // Uniforms above always rebind; patch shader text only once.
    if (!m.fragmentShader.includes("uniform sampler2D reflectionMap;")) {
      m.vertexShader =
        "uniform mat4 reflectionMatrix;varying vec4 reflectedPosition;\n" +
        m.vertexShader;
      m.vertexShader = m.vertexShader.replace(
        "vWorld=world.xyz;",
        "vWorld=world.xyz;reflectedPosition=reflectionMatrix*world;",
      );
      m.fragmentShader =
        "uniform sampler2D reflectionMap;uniform float reflectionStrength,reflectionDetail;varying vec4 reflectedPosition;\n" +
        m.fragmentShader;
      m.fragmentShader = m.fragmentShader.replace(
        "vec3 color=mix(waterColor",
        `if(reflectionStrength>.5&&reflectedPosition.w>0.){
        vec2 ruv=reflectedPosition.xy/reflectedPosition.w+slope*.035*(.35+nearDetail*.65);
        float border=smoothstep(0.,.035,ruv.x)*smoothstep(0.,.035,ruv.y)*(1.-smoothstep(.965,1.,ruv.x))*(1.-smoothstep(.965,1.,ruv.y));
        vec2 spread=vec2(.0012,.0005)*(1.+nearDetail*.6);
        vec3 reflected=texture2D(reflectionMap,clamp(ruv,vec2(.001),vec2(.999))).rgb*2.;
        reflected+=texture2D(reflectionMap,clamp(ruv+spread,vec2(.001),vec2(.999))).rgb;
        reflected+=texture2D(reflectionMap,clamp(ruv-spread,vec2(.001),vec2(.999))).rgb;
        reflected+=texture2D(reflectionMap,clamp(ruv+spread*vec2(-1.,1.),vec2(.001),vec2(.999))).rgb;
        reflected+=texture2D(reflectionMap,clamp(ruv+spread*vec2(1.,-1.),vec2(.001),vec2(.999))).rgb;
        float reflWeight=6.;
        if(reflectionDetail>.5){vec2 farSpread=spread*(2.+(1.-nearDetail)*2.);
         reflected+=texture2D(reflectionMap,clamp(ruv+vec2(farSpread.x,0.),vec2(.001),vec2(.999))).rgb;
         reflected+=texture2D(reflectionMap,clamp(ruv-vec2(farSpread.x,0.),vec2(.001),vec2(.999))).rgb;
         reflected+=texture2D(reflectionMap,clamp(ruv+vec2(0.,farSpread.y),vec2(.001),vec2(.999))).rgb;
         reflected+=texture2D(reflectionMap,clamp(ruv-vec2(0.,farSpread.y),vec2(.001),vec2(.999))).rgb;
         reflected+=texture2D(reflectionMap,clamp(ruv+farSpread,vec2(.001),vec2(.999))).rgb;
         reflected+=texture2D(reflectionMap,clamp(ruv-farSpread,vec2(.001),vec2(.999))).rgb;
         reflWeight=12.;}
        // Reflection target is linear HDR (not tone-mapped); no gamma lift.
        reflected=max(reflected/reflWeight,vec3(0.))*1.08;
        reflection=mix(reflection,reflected,border*.92);
      }vec3 color=mix(waterColor`,
      );
    }
    m.needsUpdate = true;
    this.frame = 0;
  }
  configure(quality, scale = 1) {
    this.quality = quality;
    this.owner.ocean.material.uniforms.reflectionDetail.value =
      quality === "high" || quality === "ultra" ? 1 : 0;
    const preset = qualityPreset(quality);
    // Scale is 1 unless the player opted into Auto quality.
    const fitted = fitDimensions(
        Math.max(320, Math.round((preset.reflectionWidth || 1280) * scale)),
        Math.max(180, Math.round((preset.reflectionHeight || 720) * scale)),
      ),
      w = fitted.width,
      h = fitted.height;
    const samples = reflectionSamples(quality, scale);
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose();
    }
    if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
      this.output.setSize(w, h);
      this.clouds.setSize(Math.ceil(w * 0.75), Math.ceil(h * 0.75));
    }
  }
  render(enabled, state = {}) {
    const o = this.owner;
    o.ocean.material.uniforms.reflectionStrength.value = enabled ? 1 : 0;
    this.cloudsActive = enabled;
    if (!enabled) return;
    this.frame++;
    const src = o.camera,
      c = this.camera;
    c.copy(src, false); // non-recursive: do not clone the cockpit every frame
    this.unclippedProjection.copy(c.projectionMatrixInverse);
    c.position.copy(src.position);
    c.position.y = -4 - src.position.y;
    src.getWorldDirection(this.direction);
    this.look.copy(src.position).add(this.direction);
    this.look.y = -4 - this.look.y;
    // Mirror the source camera's world up across the water plane so the
    // reflection stays aligned when the FPV camera rolls with the jet
    // (v3.5.0). For a level camera this is exactly the old (0,-1,0).
    this.up = this.up || new T.Vector3();
    this.up.set(0, 1, 0).applyQuaternion(src.quaternion);
    c.up.set(this.up.x, -this.up.y, this.up.z);
    if (c.up.lengthSq() < 1e-6) c.up.set(0, -1, 0);
    c.lookAt(this.look);
    c.updateMatrixWorld();
    // Oblique near-plane clipping removes underwater geometry from the reflection.
    this.clipPlane = this.clipPlane || new T.Plane();
    const clip = this.clipPlane.copy(this.plane).applyMatrix4(c.matrixWorldInverse),
      n = clip.normal,
      p = c.projectionMatrix.elements;
    const qx = (Math.sign(n.x) + p[8]) / p[0],
      qy = (Math.sign(n.y) + p[9]) / p[5],
      qw = (1 + p[10]) / p[14];
    const scale = 2 / (n.x * qx + n.y * qy - n.z + clip.constant * qw);
    p[2] = n.x * scale;
    p[6] = n.y * scale;
    p[10] = n.z * scale + 1 - 0.0003;
    p[14] = clip.constant * scale;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.matrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    const hidden = [o.ocean, o.shoreline, o.upgrades.cockpit.group];
    const visibility = hidden.map((x) => x.visible);
    hidden.forEach((x) => (x.visible = false));
    const prior = o.renderer.getRenderTarget();
    try {
      o.renderer.setRenderTarget(this.target);
      o.renderer.render(o.scene, c);
      // Shadow map: rendered once per frame via needsUpdate in
      // CinematicRenderer.draw (autoUpdate is off globally).
      const cinematic = o.upgrades.cinematic;
      cinematic.renderClouds(
        c,
        this.target.depthTexture,
        this.clouds,
        state.time || 0,
        state.distance || 0,
        this.unclippedProjection,
      );
      cinematic.pass(this.blend, this.output);
    } finally {
      hidden.forEach((x, i) => (x.visible = visibility[i]));
      o.renderer.setRenderTarget(prior);
    }
  }
  dispose() {
    this.target.dispose();
    this.output.dispose();
    this.clouds.dispose();
    this.blend.dispose();
  }
}
