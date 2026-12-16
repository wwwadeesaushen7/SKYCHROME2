import * as T from "./three.js";
import { cloudVolume } from "./cloud-volume.js";
import { qualityPreset } from "./graphics-quality.js";
import { fitDimensions } from "./texture-limits.js";

const fullscreenVertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const common = `varying vec2 vUv;uniform sampler2D source;uniform vec2 texel;`;
const extract =
  common +
  `
void main(){vec3 c=texture2D(source,vUv).rgb;float l=max(max(c.r,c.g),c.b);float knee=clamp((l-.85)/1.15,0.,1.);gl_FragColor=vec4(c*knee*knee*.3,1.);}`;
const blur =
  common +
  `uniform vec2 direction;
void main(){vec3 c=texture2D(source,vUv).rgb*.227027;
 c+=(texture2D(source,vUv+direction*texel*1.384615).rgb+texture2D(source,vUv-direction*texel*1.384615).rgb)*.316216;
 c+=(texture2D(source,vUv+direction*texel*3.230769).rgb+texture2D(source,vUv-direction*texel*3.230769).rgb)*.070270;gl_FragColor=vec4(c,1.);}`;
const composite =
  common +
  `
uniform sampler2D bloom,bloomWide,depthMap,clouds;uniform float nearPlane,farPlane,exposure,bloomStrength,bloomWideStrength,cloudEnabled,aoStrength,aoSamples,detail;
float viewDepth(vec2 uv){float z=texture2D(depthMap,uv).r;return nearPlane*farPlane/(farPlane-z*(farPlane-nearPlane));}
vec3 aces(vec3 x){x=max(x,vec3(0.));return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
 // Subtle radial chromatic edge, gated by detail (0 on low quality).
 float caEdge=dot(vUv-.5,vUv-.5);
 vec2 caOff=(vUv-.5)*caEdge*.002*detail;
 vec3 c=vec3(texture2D(source,vUv+caOff).r,texture2D(source,vUv).g,texture2D(source,vUv-caOff).b);
 vec3 sourceCentre=c;
 float d=viewDepth(vUv);float occlusion=0.;
 vec2 depthGradient=vec2(dFdx(d),dFdy(d));
 // Contact shading is local: far depth quantization must not stripe cliffs.
 // Compare with the receiver plane so an ordinary slope does not occlude itself.
 if(d<100.){for(int i=0;i<12;i++){if(float(i)>=aoSamples)break;float a=float(i)*6.2831853/aoSamples;vec2 off=vec2(cos(a),sin(a))*texel*clamp(240./max(d,1.),2.,10.);
 float nd=viewDepth(clamp(vUv+off,vec2(0.),vec2(1.)));float expected=d+dot(depthGradient,off/texel);float delta=expected-nd;
 occlusion+=smoothstep(.06,.35,delta)*(1.-smoothstep(.8,max(1.5,d*.04),delta));}}
 c*=1.-occlusion*(8./aoSamples)*.055*aoStrength*(1.-smoothstep(35.,100.,d));
 vec4 cloud=texture2D(clouds,vUv)*cloudEnabled;c=mix(c,cloud.rgb,cloud.a);
 c+=texture2D(bloom,vUv).rgb*bloomStrength*(1.-cloud.a*.8);
 if(bloomWideStrength>0.)c+=texture2D(bloomWide,vUv).rgb*bloomStrength*bloomWideStrength*(1.-cloud.a*.8);
 // Unsharp mask from the HDR source cross, detail-gated and clamped so
 // it crisps panel lines/terrain detail without haloing bright edges.
 if(detail>.01){
  vec3 blurCross=(texture2D(source,vUv+vec2(texel.x,0.)).rgb+texture2D(source,vUv-vec2(texel.x,0.)).rgb
   +texture2D(source,vUv+vec2(0.,texel.y)).rgb+texture2D(source,vUv-vec2(0.,texel.y)).rgb)*.25;
  vec3 sharpDelta=clamp(sourceCentre-blurCross,vec3(-.25),vec3(.25));
  c+=sharpDelta*(.22*detail)*(1.-cloud.a);
 }
 c=aces(c*exposure);
 // Gentle local-contrast S-curve, detail-gated.
 float scurveAmt=.14*detail;
 c=mix(c,c*c*(3.-2.*c),scurveAmt);
 // Subtle photographic contrast and warm highlights/cool shadows, no blur over HUD.
 float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.06+detail*.02);
 c+=vec3(-.004,.001,.006)*(1.-l)+vec3(.006,.003,-.002)*l*l;
 float edge=dot(vUv-.5,vUv-.5);c*=1.-edge*(.12-detail*.045);
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #include <colorspace_fragment>
 // Hash dither in output space (linear dither was ~10 LSB near black
 // and almost none at white), breaking 8-bit gradient banding evenly.
 float dither=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
 gl_FragColor.rgb+=dither*(1./255.)*(.6+detail);
}`;
const cloudShader = `precision highp sampler3D;varying vec2 vUv;uniform sampler3D noiseVolume;uniform sampler2D depthMap;
uniform mat4 invProjection,cameraWorld;uniform vec3 eye,sunDirection,sunColor,ambientTop,ambientBottom,fogTint;
uniform float time,distance,nearPlane,farPlane,steps,coverage,skyOnly,cloudDetail;
float density(vec3 p){float h=(p.y-330.)/370.;float shape=smoothstep(0.,.12,h)*(1.-smoothstep(.45,1.,h));
 vec3 q=vec3(p.x,p.y*1.2,p.z-distance)*.0007+vec3(time*.00022,0.,time*.00008);
 vec3 cells=texture(noiseVolume,q).rgb;
 float weather=texture(noiseVolume,q*.28+vec3(.3,.1,.2)).r;
 float base=cells.r*.72+cells.g*.28+weather*.16;
 float body=smoothstep(.64-coverage*.18,.79-coverage*.18,base);
 return max(0.,body-cells.b*.13*(1.-body))*shape;}
void main(){vec4 ray4=invProjection*vec4(vUv*2.-1.,1.,1.);vec3 camRay=normalize(ray4.xyz/ray4.w);vec3 ray=normalize(mat3(cameraWorld)*camRay);
 if(ray.y<=.015){gl_FragColor=vec4(0.);return;}
 float start=max(0.,(330.-eye.y)/ray.y),end=min(13000.,(700.-eye.y)/ray.y);
 float z=texture2D(depthMap,vUv).r;
 if(skyOnly>.5 && z<.999999){gl_FragColor=vec4(0.);return;}
 if(skyOnly<.5){float vd=nearPlane*farPlane/(farPlane-z*(farPlane-nearPlane));end=min(end,vd/max(.001,-camRay.z));}
 if(end<=start){gl_FragColor=vec4(0.);return;}
 float dt=(end-start)/steps;float trans=1.;vec3 accum=vec3(0.);
 float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54);
 float mu=dot(ray,sunDirection);float silver=.5775/pow(max(.08,1.4225-1.3*mu),1.5);
 for(int i=0;i<96;i++){if(float(i)>=steps||trans<.02)break;
  vec3 p=eye+ray*(start+(float(i)+jitter)*dt);float den=density(p);
  if(cloudDetail>0.&&den>.002){vec3 dq=vec3(p.x,p.y*1.2,p.z-distance)*.0028+vec3(time*.0006,0.,time*.0002);
   float fine=texture(noiseVolume,dq).b;den*=1.-cloudDetail*.38*smoothstep(.45,.9,fine)*(1.-smoothstep(.35,.85,den));}
  if(den>.002){float light=exp(-density(p+sunDirection*30.)*1.3-density(p+sunDirection*75.)*1.6-density(p+sunDirection*160.)*.9);
   float powder=1.-exp(-den*2.4);
   vec3 ambient=mix(ambientBottom,ambientTop,clamp((p.y-330.)/370.,0.,1.));
   vec3 color=mix(ambient,sunColor*(.95+silver*.22),light*powder);
   color+=ambient*(.18*cloudDetail)*(1.-light)*powder;
   float fog=1.-exp(-length(p-eye)*.000055);color=mix(color,fogTint,fog*.5);
   float alpha=1.-exp(-den*dt*.022);accum+=trans*alpha*color;trans*=1.-alpha;}}
 float alpha=1.-trans;gl_FragColor=vec4(accum/max(alpha,.001),alpha);}`;

export class CinematicRenderer {
  constructor(owner) {
    this.owner = owner;
    this.renderer = owner.renderer;
    this.supported =
      this.renderer.extensions.has("EXT_color_buffer_float") ||
      this.renderer.extensions.has("EXT_color_buffer_half_float");
    this.hdr = { value: 0 };
    this.seen = new WeakSet();
    this.size = new T.Vector2();
    this.scene = new T.Scene();
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const options = {
      type: T.HalfFloatType,
      depthBuffer: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    };
    this.target = new T.WebGLRenderTarget(1, 1, {
      ...options,
      depthBuffer: true,
    });
    this.target.depthTexture = new T.DepthTexture(1, 1);
    this.target.samples = 4;
    this.bloomA = new T.WebGLRenderTarget(1, 1, options);
    this.bloomB = new T.WebGLRenderTarget(1, 1, options);
    this.cloudTarget = new T.WebGLRenderTarget(1, 1, options);
    this.bloomWideA = new T.WebGLRenderTarget(1, 1, options);
    this.bloomWideB = new T.WebGLRenderTarget(1, 1, options);
    const make = (fragmentShader, uniforms) =>
      new T.ShaderMaterial({
        vertexShader: fullscreenVertex,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
    this.extract = make(extract, {
      source: { value: null },
      texel: { value: new T.Vector2() },
    });
    this.blur = make(blur, {
      source: { value: null },
      texel: { value: new T.Vector2() },
      direction: { value: new T.Vector2() },
    });
    this.cloud = make(cloudShader, {
      noiseVolume: { value: null }, // lazy: 128^3 volume builds on first cloud pass
      coverage: { value: 0.6 },
      skyOnly: { value: 0 },
      depthMap: { value: this.target.depthTexture },
      invProjection: { value: new T.Matrix4() },
      cameraWorld: { value: new T.Matrix4() },
      eye: { value: new T.Vector3() },
      sunDirection: { value: owner.sunLight.position },
      sunColor: { value: owner.sunLight.color },
      ambientTop: { value: new T.Vector3(0.34, 0.42, 0.52) },
      ambientBottom: { value: new T.Vector3(0.13, 0.18, 0.25) },
      fogTint: { value: new T.Color(0x64859f) },
      time: { value: 0 },
      distance: { value: 0 },
      nearPlane: { value: 0.05 },
      farPlane: { value: 6000 },
      steps: { value: 28 },
      cloudDetail: { value: 0 },
    });
    this.composite = make(composite, {
      source: { value: this.target.texture },
      bloom: { value: this.bloomA.texture },
      bloomWide: { value: this.bloomA.texture },
      depthMap: { value: this.target.depthTexture },
      clouds: { value: this.cloudTarget.texture },
      texel: { value: new T.Vector2() },
      nearPlane: { value: 0.05 },
      farPlane: { value: 6000 },
      exposure: { value: 0.92 },
      bloomStrength: { value: 0.2 },
      cloudEnabled: { value: 0 },
      aoStrength: { value: 1 },
      aoSamples: { value: 8 },
      bloomWideStrength: { value: 0 },
      detail: { value: 0 },
    });
    this.configure(owner.settings);
  }
  // v3.7.0: cloud lighting follows time of day (Space never calls this
  // with a preset; clouds are disabled there anyway).
  setTimeOfDay(preset) {
    if (!preset) return;
    const u = this.cloud.uniforms;
    u.ambientTop.value.set(...preset.cloudAmbientTop);
    u.ambientBottom.value.set(...preset.cloudAmbientBottom);
    u.fogTint.value.setHex(preset.fogColor);
  }
  configure(settings) {
    this.quality = settings.quality;
    this.enabled = this.supported && settings.quality !== "low";
    // Ultra: 8x MSAA HDR target. Changing sample count needs the target
    // reallocated, which dispose() + next render handles.
    const samples =
      settings.quality === "ultra" ? 8 : settings.quality === "low" ? 0 : 4;
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose();
    }
  }
  prepareMaterials(scene) {
    // v3.10.0: traversing the whole scene every frame to find new
    // shader materials was pure CPU waste. Scan only when the scene
    // identity changes or the owner flags new content (vehicle/city/
    // map changes call invalidateMaterials()).
    if (this.materialScene === scene && !this.materialsDirty) return;
    this.materialScene = scene;
    this.materialsDirty = false;
    scene.traverse((o) => {
      for (const m of o.material
        ? Array.isArray(o.material)
          ? o.material
          : [o.material]
        : []) {
        if (this.seen.has(m)) continue;
        this.seen.add(m);
        if (m.isShaderMaterial && m.fragmentShader.includes("cinematicHdr")) {
          m.uniforms.cinematicHdr = this.hdr; // rebind, never stale
        } else if (
          m.isShaderMaterial &&
          m.fragmentShader.includes("vec3 displayColor(vec3 c)")
        ) {
          m.uniforms.cinematicHdr = this.hdr;
          m.fragmentShader =
            "uniform float cinematicHdr;\n" +
            m.fragmentShader.replace(
              "vec3 displayColor(vec3 c){",
              "vec3 displayColor(vec3 c){if(cinematicHdr>.5)return c;",
            );
          m.needsUpdate = true;
        }
      }
    });
  }
  invalidateMaterials() {
    this.materialsDirty = true;
  }
  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }
  renderClouds(camera, depth, target, time, distance, inverse = null) {
    const u = this.cloud.uniforms;
    if (!u.noiseVolume.value) u.noiseVolume.value = cloudVolume();
    u.depthMap.value = depth;
    u.invProjection.value.copy(inverse || camera.projectionMatrixInverse);
    u.cameraWorld.value.copy(camera.matrixWorld);
    u.eye.value.copy(camera.position);
    u.time.value = time;
    // Common period of .0007/.28/.0028 cloud frequencies; CPU double.
    u.distance.value = ((distance % (250000 / 7)) + 250000 / 7) % (250000 / 7);
    u.nearPlane.value = camera.near;
    u.farPlane.value = camera.far;
    u.skyOnly.value = inverse ? 1 : 0;
    u.coverage.value =
      { azure: 0.18, glacier: 0.52, canyon: 0.06, caldera: 0.48 }[
        this.owner.mapId
      ] ?? 0.18;
    const presetSteps = qualityPreset(this.quality).cloudSteps || 28;
    const stepScale = this.owner.perf?.cloudSteps ?? 1;
    u.steps.value = Math.max(
      6,
      Math.round(
        (inverse ? Math.min(48, Math.ceil(presetSteps / 2)) : presetSteps) *
          stepScale,
      ),
    );
    u.cloudDetail.value = this.quality === "ultra" ? 1 : this.quality === "high" ? 0.7 : 0;
    this.pass(this.cloud, target);
  }
  draw(
    scene,
    camera,
    { space = false, hangar = false, time = 0, distance = 0, beforeScene } = {},
  ) {
    this.prepareMaterials(scene);
    this.hdr.value = this.enabled ? 1 : 0;
    this.active = this.enabled;
    this.cloudsActive = this.enabled && !space && !hangar;
    if (!this.enabled) {
      if (this.renderer.shadowMap.enabled)
        this.renderer.shadowMap.needsUpdate = true;
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }
    this.renderer.getDrawingBufferSize(this.size);
    // Targets cannot exceed texture/renderbuffer limits; composite
    // upscales only where full-buffer allocation was impossible.
    const limits = [
        this.renderer.capabilities.maxTextureSize,
        this.owner.glDiagnostics?.maxRenderbufferSize,
      ].filter((v) => Number.isFinite(v) && v > 0),
      fitted = fitDimensions(
        this.size.x,
        this.size.y,
        limits.length ? Math.min(...limits) : 0,
      ),
      w = fitted.width,
      h = fitted.height;
    // v3.8.0 sky-clarity fix: cloud layer resolution follows the tier
    // (balanced .75, high/ultra full) and is re-checked every frame, so
    // switching quality in-session can no longer leave a stale half-res
    // cloud target upscaled over the sky.
    const cloudScale = qualityPreset(this.quality).cloudScale ?? 0.5;
    const cloudW = Math.max(1, Math.ceil(w * cloudScale));
    const cloudH = Math.max(1, Math.ceil(h * cloudScale));
    if (this.cloudTarget.width !== cloudW || this.cloudTarget.height !== cloudH)
      this.cloudTarget.setSize(cloudW, cloudH);
    if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
      this.bloomA.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
      this.bloomB.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
      this.bloomWideA.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3));
      this.bloomWideB.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3));
    }
    const previousAuto = this.renderer.info.autoReset;
    const previousShadowAuto = this.renderer.shadowMap.autoUpdate;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    try {
      // v3.10.0: shadow map renders exactly once per frame (the
      // reflection pass used to trigger it implicitly, and any other
      // render in the frame could re-trigger it). Same map, same
      // size, every frame — just never twice.
      if (this.renderer.shadowMap.enabled)
        this.renderer.shadowMap.needsUpdate = true;
      beforeScene?.();
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(scene, camera);
      if (this.cloudsActive) {
        this.renderClouds(
          camera,
          this.target.depthTexture,
          this.cloudTarget,
          time,
          distance,
        );
      }
      this.extract.uniforms.source.value = this.target.texture;
      this.pass(this.extract, this.bloomA);
      this.blur.uniforms.texel.value.set(
        1 / this.bloomA.width,
        1 / this.bloomA.height,
      );
      this.blur.uniforms.direction.value.set(1, 0);
      this.blur.uniforms.source.value = this.bloomA.texture;
      this.pass(this.blur, this.bloomB);
      this.blur.uniforms.direction.value.set(0, 1);
      this.blur.uniforms.source.value = this.bloomB.texture;
      this.pass(this.blur, this.bloomA);
      if (this.quality === "high" || this.quality === "ultra") {
        this.blur.uniforms.direction.value.set(1.4, 0);
        this.blur.uniforms.source.value = this.bloomA.texture;
        this.pass(this.blur, this.bloomB);
        this.blur.uniforms.direction.value.set(0, 1.4);
        this.blur.uniforms.source.value = this.bloomB.texture;
        this.pass(this.blur, this.bloomA);
      }
      if (this.quality === "high" || this.quality === "ultra") {
        // v3.11.0 dual-scale bloom: tight core + broad atmospheric halo.
        this.blur.uniforms.texel.value.set(1 / this.bloomA.width, 1 / this.bloomA.height);
        this.blur.uniforms.direction.value.set(2, 0);
        this.blur.uniforms.source.value = this.bloomA.texture;
        this.pass(this.blur, this.bloomWideB);
        this.blur.uniforms.texel.value.set(1 / this.bloomWideA.width, 1 / this.bloomWideA.height);
        this.blur.uniforms.direction.value.set(0, 2);
        this.blur.uniforms.source.value = this.bloomWideB.texture;
        this.pass(this.blur, this.bloomWideA);
        this.composite.uniforms.bloomWide.value = this.bloomWideA.texture;
      }
      const u = this.composite.uniforms;
      u.nearPlane.value = camera.near;
      u.farPlane.value = camera.far;
      u.texel.value.set(1 / w, 1 / h);
      u.cloudEnabled.value = this.cloudsActive ? 1 : 0;
      u.bloomStrength.value = (space ? 0.24 : hangar ? 0.1 : 0.15) * (this.quality === "ultra" ? 1.1 : 1);
      u.aoStrength.value = (hangar ? 1.45 : 1.2) * (this.quality === "ultra" ? 1.3 : 1);
      u.detail.value = qualityPreset(this.quality).detail ?? 0.5;
      u.aoSamples.value = this.quality === "high" || this.quality === "ultra" ? 12 : 8;
      u.bloomWideStrength.value = this.quality === "ultra" ? 0.45 : this.quality === "high" ? 0.35 : 0;
      u.exposure.value = this.renderer.toneMappingExposure;
      this.pass(this.composite, null);
    } finally {
      this.renderer.setRenderTarget(null);
      this.renderer.info.autoReset = previousAuto;
      this.renderer.shadowMap.autoUpdate = previousShadowAuto;
      this.hdr.value = 0;
    }
  }
  dispose() {
    for (const x of [
      this.target,
      this.bloomA,
      this.bloomB,
      this.cloudTarget,
      this.bloomWideA,
      this.bloomWideB,
      this.extract,
      this.blur,
      this.cloud,
      this.composite,
    ])
      x.dispose();
    this.cloud.uniforms.noiseVolume.value?.dispose();
    this.quad.geometry.dispose();
  }
}
