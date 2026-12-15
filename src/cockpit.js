import * as T from "./three.js";

// v3.7.0 FPV "real view": per-aircraft eye position, head lean into
// turns, heading tape, velocity-vector/flight-path marker, engine and
// AoA instruments, target data, canopy glass with scratches/reflection,
// seat/headrest peripheral framing and night backlighting.
export const EYE_POSITIONS = Object.freeze({
  spectre: Object.freeze({ x: 0, y: 1.8, z: -6 }),
  kestrel: Object.freeze({ x: 0, y: 1.62, z: -5.4 }),
  thunderbolt: Object.freeze({ x: 0, y: 2.05, z: -6.6 }),
  vandal: Object.freeze({ x: 0, y: 1.9, z: -6.3 }),
  xwing: Object.freeze({ x: 0, y: 1.7, z: -5.2 }),
  tie: Object.freeze({ x: 0, y: 1.55, z: -4.6 }),
});
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function headingDegrees(player) {
  const deg = (-(player.yaw || 0) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

// Flight-path/velocity-vector offset in degrees from the nose: where the
// jet is actually going, which lags where it points in a turn or stall.
export function flightPathMarker(state) {
  // Nose-relative: where the jet is going minus where it points, so
  // in a steady climb the marker sits near the boresight (AoA below
  // it), not pinned at the top of the HUD.
  const speed = Math.max(20, state.speed || 90);
  const pitchDeg = ((state.player.pitch || 0) * 180) / Math.PI;
  const yawDeg = ((state.player.yaw || 0) * 180) / Math.PI;
  return {
    xDeg: clamp(
      (Math.atan2(state.player.vx || 0, speed) * 180) / Math.PI + yawDeg,
      -18,
      18,
    ),
    yDeg: clamp(
      (Math.atan2(state.player.vy || 0, speed) * 180) / Math.PI - pitchDeg,
      -18,
      18,
    ),
  };
}

// Head movement: the pilot leans/looks into the turn and slightly
// against pitch, like a real head stabilising in the cockpit. Bounded
// so aiming stays usable; disabled by reduceMotion at the call site.
export function headLookFor(player, { reduceMotion = false, load = 1 } = {}) {
  if (reduceMotion) return { yaw: 0, pitch: 0, lean: 0, sink: 0 };
  const bank = player.bank + (player.roll || 0);
  // v3.9.0: the head also anticipates the roll (rollRate) like a
  // pilot looking into the turn before the horizon moves, and sinks
  // slightly into the seat under G. All bounded so aiming stays put.
  return {
    // Positive camera yaw looks left; bank right (bank<0) must look
    // right, into the turn.
    yaw: clamp(bank * 0.22 + (player.rollRate || 0) * 0.05, -0.38, 0.38),
    pitch: clamp(-(player.pitch || 0) * 0.18, -0.12, 0.12),
    lean: clamp(-bank * 0.16, -0.22, 0.22),
    sink: clamp(-(load - 1) * 0.035, -0.14, 0.05) + 0,
  };
}

export function headingTicks(heading, range) {
  const first = Math.ceil((heading - range) / 10) * 10, ticks = [];
  for (let a = first; a <= heading + range; a += 10)
    ticks.push({ heading: ((a % 360) + 360) % 360, offset: a - heading });
  return ticks;
}
export function instrumentTelemetry(state) {
  return {
    speed: Math.round(state.speed * 3.6),
    altitude: Math.round(state.player.y + 2),
    verticalSpeed: Math.round(state.player.vy),
    roll: Math.atan2(Math.sin(state.player.bank + state.player.roll), Math.cos(state.player.bank + state.player.roll)),
    pitch: state.player.pitch,
    hull: Math.ceil(state.health),
    energy: Math.ceil(state.energy),
    load: state.flight.load,
    missileReady: state.missileCooldown <= 0,
    heading: Math.round(headingDegrees(state.player)),
    flightPath: flightPathMarker(state),
    spool: Math.round((state.flight.spool ?? 0.68) * 100),
    afterburner: state.flight.afterburner || 0,
    aoa: Math.round(((state.flight.aoa || 0) * 180) / Math.PI * 10) / 10,
    stall: state.flight.stall || 0,
    airbrake: state.flight.airbrake || 0,
    buffet: state.flight.buffet || 0,
    clearance: Math.round(state.clearance ?? state.player.y),
    target: (() => {
      const t = state.enemies.find((e) => e.id === state.targetId && !e.dead);
      return t
        ? {
            role: t.roleName || "Hostile",
            range: Math.round(Math.hypot(t.x - state.player.x, t.y - state.player.y, t.z)),
            hp: Math.max(0, Math.ceil(t.hp)),
          }
        : null;
    })(),
    targets: state.enemies
      .filter((e) => !e.dead)
      .map((e) => ({ x: e.x - state.player.x, z: e.z })),
    space: state.mission.mode === "space",
  };
}

// FPV camera pose (v3.5.0): the screen rotates WITH the jet. When enabled
// the eye is rigidly attached to the airframe — position offset rotated by
// the same pitch/yaw/(bank+roll) Euler the jet mesh uses, and the camera
// rotation equals that Euler, so banking, rolling and pitching rotate the
// horizon exactly as the pilot would see it. When disabled, returns the
// legacy level-camera pose byte-for-byte.
export function fpvCameraPose(
  player,
  { enabled = true, shakeX = 0, shakeY = 0, vehicleId = null, head = null } = {},
) {
  const eye = EYE_POSITIONS[vehicleId] || EYE_POSITIONS.spectre;
  const eyeX = eye.x + shakeX + (head?.lean || 0);
  const eyeY = eye.y + shakeY + (head?.sink || 0);
  if (!enabled)
    return {
      position: { x: player.x + eyeX, y: player.y + eyeY, z: eye.z },
      rotation: null, // caller uses legacy lookAt
    };
  const roll = player.bank + (player.roll || 0),
    pitch = player.pitch || 0,
    yaw = player.yaw || 0,
    // Local eye offset rotated Rz(roll) -> Ry(yaw) -> Rx(pitch),
    // matching the simulation's local->world transform.
    cosR = Math.cos(roll),
    sinR = Math.sin(roll),
    h = cosR * eyeX - sinR * eyeY,
    l = sinR * eyeX + cosR * eyeY,
    cosY = Math.cos(yaw),
    sinY = Math.sin(yaw),
    p = -sinY * h + cosY * eye.z;
  return {
    position: {
      x: player.x + cosY * h + sinY * eye.z,
      y: player.y + Math.cos(pitch) * l - Math.sin(pitch) * p,
      z: Math.sin(pitch) * l + Math.cos(pitch) * p,
    },
    rotation: {
      x: pitch + (head?.pitch || 0),
      y: yaw + (head?.yaw || 0),
      z: roll,
    },
  };
}

export class Cockpit {
  constructor(camera) {
    this.camera = camera;
    this.group = new T.Group();
    this.group.name = "working-cockpit";
    camera.add(this.group);
    this.frame = new T.Group();
    this.group.add(this.frame);
    this.dark = new T.MeshStandardMaterial({
      color: 0x10191e,
      metalness: 0.62,
      roughness: 0.48,
      envMapIntensity: 1.15,
    });
    this.trim = new T.MeshStandardMaterial({
      color: 0x4d5f6a,
      metalness: 0.88,
      roughness: 0.3,
      envMapIntensity: 1.35,
    });
    this.canvas = document.createElement("canvas");
    this.canvas.width = 2048;
    this.canvas.height = 768;
    this.context = this.canvas.getContext("2d");
    this.texture = new T.CanvasTexture(this.canvas);
    this.texture.colorSpace = T.SRGBColorSpace;
    this.texture.anisotropy = 16;
    const display = new T.Mesh(
      new T.PlaneGeometry(2.5, 0.65),
      new T.MeshBasicMaterial({ map: this.texture, toneMapped: false }),
    );
    display.position.set(0, -0.78, -2.5);
    display.rotation.x = -0.1;
    this.group.add(display);
    const dash = new T.Mesh(new T.BoxGeometry(3.15, 0.9, 0.62), this.dark);
    dash.position.set(0, -1.02, -2.9);
    this.group.add(dash);
    // Raised glare shield and side consoles remain actual 3D surfaces.
    const lip = new T.Mesh(new T.BoxGeometry(3.25, 0.09, 0.8), this.dark);
    lip.position.set(0, -0.43, -2.9);
    this.group.add(lip);
    // Raised display bezel, fasteners and physical controls catch the cabin light.
    const bezelParts = [];
    const bezel = (g, x, y, z) => {
      g.translate(x, y, z);
      bezelParts.push(g);
    };
    for (const side of [-1, 1]) {
      bezel(new T.BoxGeometry(0.045, 0.72, 0.045), side * 1.28, -0.78, -2.48);
      bezel(
        new T.BoxGeometry(2.6, 0.035, 0.045),
        0,
        -0.78 + side * 0.36,
        -2.48,
      );
      for (let i = 0; i < 5; i++) {
        const knob = new T.CylinderGeometry(0.025, 0.025, 0.035, 12);
        knob.rotateX(Math.PI / 2);
        bezel(knob, side * (0.3 + i * 0.19), -1.17, -2.44);
      }
    }
    const controls = new T.Mesh(T.mergeGeometries(bezelParts), this.trim);
    this.group.add(controls);
    this.bezel = controls;
    bezelParts.forEach((g) => g.dispose());
    for (const side of [-1, 1]) {
      const console = new T.Mesh(new T.BoxGeometry(0.56, 0.4, 2.8), this.dark);
      console.position.set(side * 1.25, -1.15, -0.6);
      this.group.add(console);
      for (let j = 0; j < 10; j++) {
        const toggle = new T.Mesh(
          new T.BoxGeometry(0.045, 0.08, 0.07),
          j % 3 ? this.trim : new T.MeshBasicMaterial({ color: 0xb8dfc7 }),
        );
        toggle.position.set(side * 1.25, -0.91, -1.7 + j * 0.2);
        this.group.add(toggle);
      }
    }
    this.hudCanvas = document.createElement("canvas");
    this.hudCanvas.width = 1024;
    this.hudCanvas.height = 640;
    this.hudTexture = new T.CanvasTexture(this.hudCanvas);
    this.hudTexture.colorSpace = T.SRGBColorSpace;
    this.hudTexture.anisotropy = 16;
    const hud = new T.Mesh(
      new T.PlaneGeometry(1.3, 0.8),
      new T.MeshBasicMaterial({
        map: this.hudTexture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    hud.position.set(0, -0.02, -2.2);
    this.group.add(hud);
    // v3.7.0 real-view framing: padded glareshield, HUD combiner glass,
    // canopy glass with faint scratches, seat/headrest edges in the
    // periphery, control stick and throttle quadrant.
    this.backlight = new T.MeshStandardMaterial({
      color: 0x1a2b26,
      emissive: 0x2affc4,
      emissiveIntensity: 0.12,
      roughness: 0.6,
    });
    const shieldPad = new T.Mesh(new T.BoxGeometry(3.3, 0.16, 0.95), this.dark);
    shieldPad.position.set(0, -0.36, -2.85);
    shieldPad.rotation.x = 0.18;
    this.group.add(shieldPad);
    const combiner = new T.Mesh(
      new T.PlaneGeometry(1.42, 0.92),
      new T.MeshPhysicalMaterial({
        color: 0xbfe8dd,
        transparent: true,
        opacity: 0.1,
        roughness: 0.08,
        metalness: 0,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    combiner.position.set(0, -0.02, -2.24);
    combiner.rotation.x = -0.16;
    this.group.add(combiner);
    this.combiner = combiner;
    // v3.9.0: HUD projector housing under the combiner glass and
    // canopy side rails, so the framing reads as structure, not
    // floating panels.
    const projector = new T.Mesh(new T.BoxGeometry(0.62, 0.16, 0.5), this.dark);
    projector.position.set(0, -0.52, -2.3);
    projector.rotation.x = 0.32;
    this.group.add(projector);
    for (const side of [-1, 1]) {
      const rail = new T.Mesh(new T.BoxGeometry(0.09, 0.12, 3.4), this.trim);
      rail.position.set(side * 1.42, -0.62, -0.7);
      rail.rotation.x = 0.05;
      this.group.add(rail);
    }
    // Canopy glass: procedural scratch/dust texture, very faint so the
    // view stays clear; catches light at morning/night via opacity.
    const scratchCanvas = document.createElement("canvas");
    scratchCanvas.width = scratchCanvas.height = 1024;
    const sc = scratchCanvas.getContext("2d");
    sc.clearRect(0, 0, 1024, 1024);
    let seed = 3707;
    const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    sc.strokeStyle = "rgba(220,240,255,0.5)";
    for (let i = 0; i < 90; i++) {
      sc.lineWidth = rnd() < 0.85 ? 1 : 2;
      sc.globalAlpha = 0.08 + rnd() * 0.3;
      const x = rnd() * 1024, y = rnd() * 1024, a = rnd() * Math.PI, l = 24 + rnd() * 180;
      sc.beginPath();
      sc.moveTo(x, y);
      sc.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      sc.stroke();
    }
    sc.globalAlpha = 0.16;
    sc.fillStyle = "#dfefff";
    for (let i = 0; i < 700; i++) sc.fillRect(rnd() * 1024, rnd() * 1024, 2.2, 2.2);
    const scratchTexture = new T.CanvasTexture(scratchCanvas);
    scratchTexture.colorSpace = T.SRGBColorSpace;
    scratchTexture.anisotropy = 8;
    const canopyGlass = new T.Mesh(
      new T.SphereGeometry(3.4, 32, 16, Math.PI * 0.28, Math.PI * 0.44, Math.PI * 0.18, Math.PI * 0.5),
      new T.MeshPhysicalMaterial({
        map: scratchTexture,
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        metalness: 0,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    canopyGlass.position.set(0, -0.4, 0.7);
    canopyGlass.rotation.y = Math.PI;
    this.group.add(canopyGlass);
    this.canopyGlass = canopyGlass;
    // Seat shell + headrest edges at the edge of vision.
    const seatMaterial = new T.MeshStandardMaterial({
      color: 0x232a24,
      roughness: 0.92,
      metalness: 0.05,
    });
    for (const side of [-1, 1]) {
      const bolster = new T.Mesh(new T.BoxGeometry(0.34, 1.7, 0.5), seatMaterial);
      bolster.position.set(side * 1.32, -0.72, 0.1);
      bolster.rotation.z = side * -0.1;
      this.group.add(bolster);
      const harness = new T.Mesh(new T.BoxGeometry(0.13, 1.25, 0.06), this.backlight);
      harness.position.set(side * 1.12, -0.78, -0.05);
      harness.rotation.z = side * 0.22;
      this.group.add(harness);
    }
    const headrest = new T.Mesh(new T.BoxGeometry(0.72, 0.5, 0.3), seatMaterial);
    headrest.position.set(0, 0.78, 0.55);
    this.group.add(headrest);
    // Control stick and throttle.
    const stickBase = new T.Mesh(new T.CylinderGeometry(0.16, 0.22, 0.18, 14), this.dark);
    stickBase.position.set(0, -1.32, -1.55);
    this.group.add(stickBase);
    const stick = new T.Mesh(new T.CylinderGeometry(0.035, 0.05, 0.62, 10), this.trim);
    stick.position.set(0, -0.88, -1.72);
    stick.rotation.x = 0.22;
    this.group.add(stick);
    this.stick = stick;
    const throttle = new T.Mesh(new T.BoxGeometry(0.12, 0.34, 0.2), this.backlight);
    throttle.position.set(-1.25, -0.82, -1.15);
    throttle.rotation.x = -0.35;
    this.group.add(throttle);
    this.throttle = throttle;
    // Warning-light row along the glareshield.
    this.warningLights = [];
    for (let i = 0; i < 7; i++) {
      const lamp = new T.Mesh(
        new T.BoxGeometry(0.11, 0.045, 0.03),
        new T.MeshBasicMaterial({ color: 0x24352e, toneMapped: false }),
      );
      lamp.position.set(-0.66 + i * 0.22, -0.3, -2.42);
      this.group.add(lamp);
      this.warningLights.push(lamp);
    }
    this.cockpitLight = 0.12;
    this.display = display;
    this.dash = dash;
    this.lip = lip;
    this.hud = hud;
    this.lastUpdate = -1;
    this.setVehicle("spectre");
  }
  setVehicle(id) {
    if (this.id === id) return;
    this.id = id;
    while (this.frame.children.length) {
      const o = this.frame.children[0];
      this.frame.remove(o);
      o.geometry?.dispose();
    }
    const add = (g, x, y, z, rotation = 0) => {
      const o = new T.Mesh(g, this.trim);
      o.position.set(x, y, z);
      o.rotation.z = rotation;
      this.frame.add(o);
      return o;
    };
    if (id === "tie") {
      add(new T.TorusGeometry(1.55, 0.065, 8, 8), 0, 0.06, -2.35);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        add(
          new T.BoxGeometry(0.045, 1.1, 0.06),
          Math.cos(a) * 1.1,
          0.06 + Math.sin(a) * 1.1,
          -2.35,
          a - Math.PI / 2,
        );
      }
    } else {
      for (const side of [-1, 1]) {
        add(
          new T.BoxGeometry(0.055, 2.2, 0.08),
          side * 1.1,
          0.16,
          -1.9,
          side * 0.27,
        );
        add(
          new T.BoxGeometry(0.055, 1.5, 0.06),
          side * 0.65,
          0.25,
          -2.7,
          side * 0.45,
        );
      }
      add(new T.TorusGeometry(1.3, 0.04, 6, 48, Math.PI), 0, 0.14, -1.9);
      add(new T.BoxGeometry(0.7, 0.055, 0.06), 0, 0.925, -2.7);
      if (id === "xwing")
        add(new T.BoxGeometry(0.07, 1.8, 0.05), 0, 0.75, -2.65);
    }
  }
  // Night backlighting: instruments and warning lamps glow, canopy
  // reflections strengthen; by day everything dims to daylight levels.
  setTimeOfDay(preset) {
    this.cockpitLight = preset?.cockpitLight ?? 0.12;
    if (this.backlight)
      this.backlight.emissiveIntensity = 0.08 + this.cockpitLight * 0.85;
    if (this.canopyGlass)
      this.canopyGlass.material.opacity = 0.1 + this.cockpitLight * 0.14;
    if (this.combiner)
      this.combiner.material.opacity = 0.07 + this.cockpitLight * 0.1;
    this.lastUpdate = -1; // redraw instruments with new lighting
  }
  update(state, active) {
    const widthScale = Math.min(1, this.camera.aspect / 1.15);
    const portrait = this.camera.aspect < 0.8;
    this.group.scale.x = widthScale;
    // Preserve the display aspect ratio in portrait and keep it above the sticks.
    this.display.scale.y = widthScale;
    this.display.position.y = portrait ? -0.39 : -0.78;
    this.bezel.scale.y = widthScale;
    this.bezel.position.y = this.display.position.y + 0.78 * widthScale;
    this.dash.scale.y = widthScale;
    this.dash.position.y = portrait ? -0.45 : -1.02;
    this.lip.position.y = portrait ? -0.22 : -0.43;
    this.hud.scale.y = widthScale;
    this.group.visible = active && state.health > 0;
    if (!this.group.visible) return;
    const now = performance.now();
    if (now - this.lastUpdate < 33) return; // v3.9.0: 30 Hz instruments (was 12.5 Hz, ladder visibly stepped)
    this.lastUpdate = now;
    const d = instrumentTelemetry(state);
    this.telemetry = d;
    if (this.stick) {
      const ctl = state.flight.controls || { pitch: 0, roll: 0 };
      this.stick.rotation.x = 0.22 - ctl.pitch * 0.28;
      this.stick.rotation.z = -ctl.roll * 0.3;
    }
    if (this.throttle)
      this.throttle.rotation.x = -0.15 - (d.spool / 100) * 0.55;
    if (this.warningLights) {
      const lit = [
        d.stall > 0.45,
        d.hull < 35,
        d.energy < 20,
        d.missileReady,
        !!d.target,
        d.afterburner > 0.5,
        d.clearance < 18 && !d.space,
      ];
      const colours = [0xff5040, 0xff5040, 0xffb040, 0x51ff9e, 0xff7040, 0xffb040, 0xff5040];
      this.warningLights.forEach((lamp, i) => {
        lamp.material.color.setHex(
          lit[i] ? colours[i] : this.cockpitLight > 0.5 ? 0x2c463c : 0x24352e,
        );
      });
    }
    const c = this.context;
    c.setTransform(2, 0, 0, 2, 0, 0);
    const cyan = d.space ? "#ffba78" : "#a2efdf";
    c.fillStyle = "#080f15";
    c.fillRect(0, 0, 1024, 384);
    c.strokeStyle = "#354850";
    c.lineWidth = 3;
    c.strokeRect(8, 8, 1008, 368);
    c.fillStyle = cyan;
    c.font = "16px monospace";
    c.textAlign = "left";
    c.fillText(this.id.toUpperCase() + " / FLIGHT SYSTEMS", 28, 35);
    const gauge = (label, value, x, y) => {
      c.fillStyle = "#8bafb6";
      c.font = "16px monospace";
      c.fillText(label, x, y);
      c.fillStyle = cyan;
      c.font = "bold 38px monospace";
      c.fillText(String(value), x, y + 43);
    };
    gauge(d.space ? "VELOCITY km/h" : "IAS km/h", d.speed, 30, 90);
    gauge(d.space ? "SECTOR Y m" : "ALTITUDE m", d.altitude, 30, 200);
    gauge("HULL %", d.hull, 780, 90);
    gauge("ENERGY %", d.energy, 780, 200);
    // v3.9.0: hull/energy bars under the numeric gauges.
    for (const [value, y, colour] of [
      [d.hull, 150, d.hull < 35 ? "#ff5040" : cyan],
      [d.energy, 260, d.energy < 20 ? "#ffb040" : cyan],
    ]) {
      c.strokeStyle = "#354850";
      c.strokeRect(780, y, 200, 12);
      c.fillStyle = colour;
      c.fillRect(782, y + 2, 196 * Math.max(0, Math.min(1, value / 100)), 8);
    }
    // Artificial horizon follows the actual pitch and bank, not decorative animation.
    c.save();
    c.beginPath();
    c.arc(402, 195, 124, 0, Math.PI * 2);
    c.clip();
    c.translate(402, 195);
    c.rotate(d.roll);
    const shift = d.pitch * 160;
    c.fillStyle = "#255a7e";
    c.fillRect(-200, -300, 400, 300 + shift);
    c.fillStyle = "#805a37";
    c.fillRect(-200, shift, 400, 300);
    c.strokeStyle = "#f4f6e8";
    c.lineWidth = 2;
    for (let i = -4; i <= 4; i++) {
      const y = shift + i * 27;
      c.beginPath();
      c.moveTo(-40, y);
      c.lineTo(40, y);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = cyan;
    c.beginPath();
    c.arc(402, 195, 124, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#ffd291";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(345, 195);
    c.lineTo(385, 195);
    c.lineTo(402, 210);
    c.lineTo(419, 195);
    c.lineTo(459, 195);
    c.stroke();
    c.strokeStyle = "#2a5a52";
    c.lineWidth = 1;
    for (const r of [32, 65, 98]) {
      c.beginPath();
      c.arc(645, 195, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(547, 195);
    c.lineTo(743, 195);
    c.moveTo(645, 97);
    c.lineTo(645, 293);
    c.stroke();
    c.fillStyle = cyan;
    c.beginPath();
    c.moveTo(645, 190);
    c.lineTo(640, 201);
    c.lineTo(650, 201);
    c.fill();
    c.fillStyle = "#ff795b";
    for (const t of d.targets) {
      c.beginPath();
      c.arc(
        645 + Math.max(-90, Math.min(90, t.x * 0.18)),
        195 + Math.max(-90, Math.min(90, t.z * 0.18)),
        4,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
    c.fillStyle = cyan;
    c.font = "16px monospace";
    c.fillText(
      `V/S ${d.verticalSpeed >= 0 ? "+" : ""}${d.verticalSpeed} m/s`,
      30,
      345,
    );
    c.fillText(`${d.load.toFixed(1)} G`, 300, 345);
    c.fillText(
      d.missileReady ? "MISSILE READY" : "MISSILE RECHARGING",
      540,
      345,
    );
    c.fillText("RADAR", 610, 75);
    // v3.7.0: heading tape across the top of the panel.
    c.save();
    c.beginPath();
    c.rect(300, 14, 424, 34);
    c.clip();
    c.fillStyle = "rgba(10,24,30,0.9)";
    c.fillRect(300, 14, 424, 34);
    c.strokeStyle = cyan;
    c.fillStyle = cyan;
    c.font = "15px monospace";
    c.textAlign = "center";
    for (const { heading, offset } of headingTicks(d.heading, 60)) {
      const x = 512 + offset * 3.4;
      c.beginPath();
      c.moveTo(x, 38);
      c.lineTo(x, heading % 30 === 0 ? 26 : 32);
      c.stroke();
      if (heading % 30 === 0)
        c.fillText(
          heading === 0 ? "N" : heading === 90 ? "E" : heading === 180 ? "S" : heading === 270 ? "W" : String(heading / 10).padStart(2, "0"),
          x,
          24,
        );
    }
    c.fillStyle = "#ffd291";
    c.beginPath();
    c.moveTo(512, 48);
    c.lineTo(504, 38);
    c.lineTo(520, 38);
    c.fill();
    c.restore();
    // Engine spool bar, AoA and target data.
    c.textAlign = "left";
    c.fillStyle = "#8bafb6";
    c.font = "16px monospace";
    c.fillText(`ENG ${d.spool}%${d.afterburner > 0.5 ? " BURNER" : ""}`, 780, 300);
    c.strokeStyle = "#354850";
    c.strokeRect(780, 310, 200, 14);
    c.fillStyle = d.afterburner > 0.5 ? "#ffb040" : cyan;
    c.fillRect(782, 312, 196 * Math.min(1, d.spool / 100), 10);
    c.fillStyle = d.stall > 0.45 ? "#ff795b" : cyan;
    c.fillText(`AOA ${d.aoa.toFixed(1)}°${d.stall > 0.45 ? " STALL" : ""}`, 30, 300);
    c.fillStyle = "#ff9a7a";
    c.font = "15px monospace";
    c.fillText(
      d.target ? `TGT ${d.target.role} ${d.target.range}m HP ${d.target.hp}` : "NO TARGET",
      700,
      35,
    );
    if (this.cockpitLight > 0.4) {
      // Night backlight wash over the panel.
      c.fillStyle = `rgba(60,255,190,${0.05 * this.cockpitLight})`;
      c.fillRect(8, 8, 1008, 368);
    }
    this.texture.needsUpdate = true;
    const h = this.hudContext || (this.hudContext = this.hudCanvas.getContext("2d"));
    h.setTransform(2, 0, 0, 2, 0, 0);
    h.clearRect(0, 0, 512, 320);
    h.strokeStyle = "#b8ffbd";
    h.fillStyle = "#b8ffbd";
    h.lineWidth = 2;
    h.font = "16px monospace";
    h.textAlign = "center";
    h.fillText(d.space ? "ORBITAL FLIGHT" : "FLIGHT VECTOR", 256, 32);
    h.fillText(d.speed, 45, 150);
    h.fillText(d.altitude, 460, 150);
    h.beginPath();
    h.arc(256, 160, 9, 0, Math.PI * 2);
    h.moveTo(227, 160);
    h.lineTo(247, 160);
    h.moveTo(265, 160);
    h.lineTo(285, 160);
    h.stroke();
    h.save();
    h.translate(256, 160);
    h.rotate(d.roll);
    for (let i = -2; i <= 2; i++) {
      let y = -i * 42 + d.pitch * 120;
      h.beginPath();
      h.moveTo(-65, y);
      h.lineTo(-20, y);
      h.moveTo(20, y);
      h.lineTo(65, y);
      if (i !== 0) {
        h.moveTo(-65, y);
        h.lineTo(-65, y + (i > 0 ? -7 : 7));
        h.moveTo(65, y);
        h.lineTo(65, y + (i > 0 ? -7 : 7));
      }
      h.stroke();
      if (i !== 0) h.fillText(String(Math.abs(i * 10)), -82, y + 5);
    }
    h.restore();
    // v3.7.0 HUD symbology: heading tape, velocity vector (flight-path
    // marker), speed/altitude tapes and G/AoA readout. Brightness rises
    // at night so the symbology stays readable against dark terrain.
    const hudAlpha = 0.75 + this.cockpitLight * 0.25;
    h.globalAlpha = hudAlpha;
    h.save();
    h.beginPath();
    h.rect(146, 44, 220, 26);
    h.clip();
    h.font = "14px monospace";
    for (const { heading, offset } of headingTicks(d.heading, 40)) {
      const x = 256 + offset * 2.6;
      h.beginPath();
      h.moveTo(x, 66);
      h.lineTo(x, heading % 30 === 0 ? 54 : 60);
      h.stroke();
      if (heading % 30 === 0)
        h.fillText(heading === 0 ? "N" : String(heading / 10).padStart(2, "0"), x, 52);
    }
    h.restore();
    h.beginPath();
    h.moveTo(256, 74);
    h.lineTo(249, 64);
    h.lineTo(263, 64);
    h.stroke();
    // Velocity vector: circle with wings, offset by flight path.
    const vx = 256 + d.flightPath.xDeg * 4.2;
    const vy = 160 - d.flightPath.yDeg * 4.2;
    h.beginPath();
    h.arc(vx, vy, 8, 0, Math.PI * 2);
    h.moveTo(vx - 22, vy);
    h.lineTo(vx - 8, vy);
    h.moveTo(vx + 8, vy);
    h.lineTo(vx + 22, vy);
    h.moveTo(vx, vy - 14);
    h.lineTo(vx, vy - 8);
    h.stroke();
    // Speed and altitude tapes.
    h.font = "13px monospace";
    for (const [cx, value, step] of [[52, d.speed, 50], [460, d.altitude, 25]]) {
      for (let i = -2; i <= 2; i++) {
        const y = 160 + i * 34;
        h.beginPath();
        h.moveTo(cx - 16, y);
        h.lineTo(cx - 6, y);
        h.stroke();
        if (i !== 0) h.fillText(String(value - i * step), cx + 8, y + 4);
      }
      h.strokeRect(cx - 30, 146, 60, 28);
    }
    h.font = "15px monospace";
    h.fillText(`${d.load.toFixed(1)}G  AOA ${d.aoa.toFixed(0)}°`, 256, 292);
    if (d.target) {
      h.strokeStyle = "#ffb08a";
      h.fillStyle = "#ffb08a";
      h.strokeRect(226, 96, 60, 22);
      h.fillText(`${d.target.range}m`, 256, 112);
    }
    // v3.9.0: bank-angle arc with roll pointer, plus the warnings a
    // real HUD shouts: STALL, PULL UP (low + sinking), BRAKE out.
    h.save();
    h.translate(256, 160);
    h.beginPath();
    h.arc(0, 0, 118, Math.PI * 1.22, Math.PI * 1.78);
    h.stroke();
    for (const deg of [-60, -30, 0, 30, 60]) {
      const a = -Math.PI / 2 + (deg * Math.PI) / 180;
      h.beginPath();
      h.moveTo(Math.cos(a) * 110, Math.sin(a) * 110);
      h.lineTo(Math.cos(a) * (deg === 0 ? 126 : 118), Math.sin(a) * (deg === 0 ? 126 : 118));
      h.stroke();
    }
    const rollA = -Math.PI / 2 - clamp(d.roll, -1.2, 1.2);
    h.beginPath();
    h.moveTo(Math.cos(rollA) * 104, Math.sin(rollA) * 104);
    h.lineTo(Math.cos(rollA - 0.05) * 116, Math.sin(rollA - 0.05) * 116);
    h.lineTo(Math.cos(rollA + 0.05) * 116, Math.sin(rollA + 0.05) * 116);
    h.closePath();
    h.fill();
    h.restore();
    h.font = "bold 17px monospace";
    if (d.stall > 0.45) {
      h.fillStyle = "#ff5040";
      h.fillText("STALL", 256, 248);
    } else if (!d.space && d.clearance < 20 && d.verticalSpeed < -4) {
      h.fillStyle = "#ff5040";
      h.fillText("PULL UP", 256, 248);
    }
    if (d.airbrake > 0.5) {
      h.fillStyle = "#ffb040";
      h.fillText("BRAKE", 256, 270);
    }
    h.globalAlpha = 1;
    this.hudTexture.needsUpdate = true;
  }
}
