// Robust WebGL initialization (v3.10.1 hotfix).
//
// Adeesa's machine showed the generic "couldn't initialize 3D graphics"
// screen on startup. That message previously covered ANY exception during
// renderer construction or first render, with the real error only in the
// console. This module:
//   1. probes WebGL2 support on a throwaway canvas (context released
//      immediately) and records GPU diagnostics,
//   2. creates the real context through a retry ladder that only engages
//      when the preferred context attributes fail — quality tier
//      parameters are never touched; these are context-creation
//      attributes only, and any fallback is disclosed,
//   3. classifies init errors (context vs shader vs other) so the error
//      screen can show the actual error and specific guidance,
//   4. wires webglcontextlost/restored handling (GPU resets on
//      integrated graphics are a common cause after heavy load).
//
// Everything here is injectable so the ladder/classification logic is
// unit-testable without a GPU.

export const RENDERER_ATTEMPTS = [
  {
    id: "preferred",
    label: "Preferred (high-performance GPU)",
    attributes: {
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: true,
    },
  },
  {
    id: "default-power",
    label: "Default GPU selection",
    attributes: {
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: true,
    },
  },
  {
    // The cinematic post chain renders into MSAA render targets
    // (4x Balanced/High, 8x Ultra), so the default framebuffer's own
    // antialias flag does not govern image quality when the post chain
    // is active; dropping it only changes context creation.
    id: "no-default-antialias",
    label: "No default-framebuffer antialias",
    attributes: {
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: true,
    },
  },
  {
    // Last resort: explicitly allow a major-performance-caveat context
    // (e.g. software rendering) so the game at least starts instead of
    // showing an error screen. Only reached if every hardware attempt
    // above failed to create a context.
    id: "software-allowed",
    label: "Software rendering allowed (last resort)",
    attributes: {
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
      desynchronized: false,
    },
  },
];

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|basic render/i;

export function readContextDiagnostics(gl) {
  const info = {
    webglVersion: "",
    renderer: "",
    vendor: "",
    maxTextureSize: 0,
    maxRenderbufferSize: 0,
    softwareRenderer: false,
  };
  if (!gl) return info;
  try {
    info.webglVersion = String(gl.getParameter(gl.VERSION) || "");
  } catch {}
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      info.renderer = String(
        gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "",
      );
      info.vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "");
    }
  } catch {}
  try {
    info.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
    info.maxRenderbufferSize =
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 0;
  } catch {}
  info.softwareRenderer = SOFTWARE_RENDERER_RE.test(info.renderer);
  return info;
}

export function releaseContext(gl) {
  try {
    gl?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
  } catch {}
}

// Probe WebGL2 on a throwaway canvas. The probe context is released
// immediately so it never counts against the browser's live-context
// limit alongside the real renderer.
export function probeWebGL(createCanvas) {
  let canvas = null;
  let gl = null;
  try {
    canvas = createCanvas();
    gl = canvas.getContext("webgl2", {
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
    });
    if (!gl) {
      return {
        supported: false,
        diagnostics: readContextDiagnostics(null),
      };
    }
    return { supported: true, diagnostics: readContextDiagnostics(gl) };
  } catch (error) {
    return {
      supported: false,
      diagnostics: readContextDiagnostics(null),
      error,
    };
  } finally {
    releaseContext(gl);
    gl = null;
    canvas = null;
  }
}

// Create a renderer through the retry ladder.
//   createCanvas: () => canvas-like with getContext
//   createRenderer: (canvas, context, attempt) => renderer (may throw)
// Returns { renderer, canvas, context, attempt, fallbackUsed,
//           diagnostics, failures }.
// Throws an error with .failures attached if every attempt fails.
export function createRendererWithFallback({ createCanvas, createRenderer }) {
  const failures = [];
  for (const attempt of RENDERER_ATTEMPTS) {
    let canvas = null;
    let context = null;
    try {
      canvas = createCanvas();
      context = canvas.getContext("webgl2", { ...attempt.attributes });
      if (!context) {
        failures.push({
          attempt: attempt.id,
          phase: "context",
          message: "WebGL2 context creation returned null",
        });
        continue;
      }
      const renderer = createRenderer(canvas, context, attempt);
      return {
        renderer,
        canvas,
        context,
        attempt,
        fallbackUsed: attempt.id !== RENDERER_ATTEMPTS[0].id,
        diagnostics: readContextDiagnostics(context),
        failures,
      };
    } catch (error) {
      failures.push({
        attempt: attempt.id,
        phase: "renderer",
        message: String(error?.message || error),
        error,
      });
      // Dispose the failed attempt's context before trying the next so
      // retries never pile up live contexts.
      releaseContext(context);
    }
  }
  const error = new Error(
    "WebGL2 context creation failed for every attempt: " +
      failures.map((f) => `${f.attempt} (${f.message})`).join("; "),
  );
  error.name = "WebGLContextError";
  error.failures = failures;
  throw error;
}

export function classifyInitError(error) {
  const name = String(error?.name || "");
  const message = String(error?.message || error || "");
  const text = `${name}: ${message}`;
  if (
    name === "WebGLContextError" ||
    /webgl|context creation|major performance caveat|hardware acceleration/i.test(
      text,
    )
  ) {
    return "context";
  }
  if (/shader|program|compile|link|glsl|uniform/i.test(text)) {
    return "shader";
  }
  return "other";
}

export function initErrorGuidance(kind) {
  switch (kind) {
    case "context":
      return "Your browser could not create a WebGL2 graphics context. In Chrome: open Settings → System and turn ON “Use graphics acceleration when available”, then restart Chrome. Also close other tabs/windows using 3D graphics, update your graphics driver, and try again.";
    case "shader":
      return "A graphics shader failed to compile on your GPU/driver. Updating your graphics driver usually fixes this. Please screenshot this message — the error detail below identifies the shader.";
    default:
      return "Something failed while starting the 3D scene. Please screenshot this message — the error detail below tells us exactly what broke — then reload.";
  }
}

export function formatDiagnostics(diagnostics, extra = {}) {
  const d = diagnostics || {};
  const lines = [
    `GPU: ${d.renderer || "unknown"}`,
    d.vendor ? `Vendor: ${d.vendor}` : null,
    `WebGL: ${d.webglVersion || "unknown"}`,
    d.maxTextureSize ? `Max texture: ${d.maxTextureSize}px` : null,
    extra.quality ? `Quality tier: ${extra.quality}` : null,
    extra.fallback
      ? `Context fallback used: ${extra.fallback} (quality unchanged)`
      : "Context: preferred",
    d.softwareRenderer ? "Software rendering detected" : null,
  ].filter(Boolean);
  return lines.join(" · ");
}

// webglcontextlost must be preventDefault()-ed or the browser will not
// fire webglcontextrestored. Returns a detach function.
export function attachContextLossHandlers(canvas, { onLost, onRestored }) {
  const lost = (event) => {
    event?.preventDefault?.();
    onLost?.(event);
  };
  const restored = (event) => {
    onRestored?.(event);
  };
  canvas.addEventListener("webglcontextlost", lost, false);
  canvas.addEventListener("webglcontextrestored", restored, false);
  return () => {
    canvas.removeEventListener?.("webglcontextlost", lost, false);
    canvas.removeEventListener?.("webglcontextrestored", restored, false);
  };
}
