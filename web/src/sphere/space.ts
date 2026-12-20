// ONE SPACE FOR THE WHOLE GAME (owner, 2026-11-04, the 0.75 polish pass: "Reuse the planet's own
// SPACE pass ... WITHOUT the planet and its halo. Do not copy the shader; share it.").
//
// The planet's first pass (renderer.ts) and the space backdrop behind the Play submenu and the board
// (web/src/player/space-backdrop.ts) draw with THIS one shader. Without a planet the shader is given a
// vanishing radius: the halo and the warmer glow toward the planet fall away by their own maths, and
// what is left is the same deep sky, the same two sliding star layers and the same still grain.
//
// The star field's OFFSET is shared too (`spaceDrift`): whoever draws space last leaves it here, and
// whoever draws next starts from it, so the stars carry on without a cut from the menu's planet into a
// game and back (owner: "Seamless menu → game: the stars carry on without a cut").

/** How fast the stars slide, CSS px per ms (the planet's own pace behind the menu). */
export const DRIFT_PX_PER_MS = .006;
/** The far layer slides this much slower than the near one (parallax). */
export const DRIFT_Y_SHARE = .38;

export const SPACE_VERTEX = `
attribute vec2 aCorner;
void main(){ gl_Position = vec4(aCorner, 0.0, 1.0); }`;

export const SPACE_FRAGMENT = `
precision highp float;
uniform vec2 uSize; uniform vec2 uCentre; uniform float uRadius; uniform vec2 uDrift; uniform float uScale;
// x: the sky (and its grain), y: the far stars, z: the near stars. The planet draws all three; the
// backdrop draws one star layer at a time on a clear background, to slide each on the compositor.
uniform vec3 uLayers;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float stars(vec2 p, float cell, float density){
  vec2 c = floor(p / cell), f = fract(p / cell);
  float h = hash(c);
  if (h < density) return 0.0;
  vec2 at = vec2(hash(c + 7.1), hash(c + 3.7)) * .7 + .15;
  float d = length((f - at) * cell);
  float size = mix(.55, 1.35, hash(c + 1.9)) * uScale;
  // A small in-focus core and a very faint soft skirt, varied by depth. No post-process blur.
  float core = 1.0 - smoothstep(0.0, size, d);
  float soft = exp(-d*d / (size*size*1.4)) * .11;
  return (core * .74 + soft) * mix(.22, .92, (h - density) / (1.0 - density));
}
void main(){
  vec2 p = gl_FragCoord.xy;
  // Deep space, a touch warmer toward the planet so it never floats on flat black.
  float d = length(p - uCentre) / uRadius;
  // Beta 0.8 charcoal (owner, 2026-11-06): the deepest sky is #0e0f10, never pure black.
  vec3 sky = mix(vec3(.068, .072, .070), vec3(.055, .059, .063), smoothstep(.9, 3.2, d));
  float s = (stars(p + uDrift * .35, 9.0 * uScale, .965) * .55 * uLayers.y + stars(p + uDrift, 17.0 * uScale, .955) * uLayers.z) * smoothstep(1.0, 1.25, d);
  if (uLayers.x < .5) { gl_FragColor = vec4(vec3(.86, .84, .78) * s, s); return; }
  sky += vec3(.86, .84, .78) * s;
  // The halo: the atmosphere's light scattered past the limb, falling off into space.
  float out_ = max(0.0, d - 1.0);
  sky += vec3(.44, .58, .52) * (exp(-out_ * 11.0) * .30 + exp(-out_ * 3.2) * .07) * step(1.0, d);
  // Still grain, the same film the flat map wears.
  sky += (hash(p) - .5) * .022;
  gl_FragColor = vec4(sky, 1.0);
}`;

/**
 * The star field's offset (CSS px) as last drawn, shared by every space on the page. `owner` is the
 * drawer that currently has the screen: while the planet is drawing space, the backdrop rests.
 */
export const spaceDrift: { x: number; y: number; owner: 'planet' | 'backdrop' | null; sync?: () => void } = { x: 0, y: 0, owner: null };

const freeListeners = new Set<() => void>();
const claimListeners = new Set<() => void>();
/** The planet starts drawing space: the backdrop writes where its stars are now, then rests. */
export const claimSpace = () => {
  spaceDrift.sync?.();
  spaceDrift.owner = 'planet';
  for (const f of claimListeners) f();
};
export const onSpaceClaim = (f: () => void) => { claimListeners.add(f); return () => claimListeners.delete(f); };
/** The planet stopped drawing space: whoever waits for the sky gets it back (from the same stars). */
export const freeSpace = () => { if (spaceDrift.owner === 'planet') spaceDrift.owner = null; for (const f of freeListeners) f(); };
export const onSpaceFree = (f: () => void) => { freeListeners.add(f); return () => freeListeners.delete(f); };

/** Advance an offset by `dt` ms of sliding (near layer; the shader slows the far one). */
export const slide = (at: { x: number; y: number }, dt: number, rush = 1) => {
  at.x += dt * DRIFT_PX_PER_MS * rush;
  at.y += dt * DRIFT_PX_PER_MS * DRIFT_Y_SHARE * rush;
};

/** A radius so small that nothing of a planet (glow, halo, cut-out) reaches a single pixel. */
export const NO_PLANET = 1e-4;

type SpaceUniforms = { layers: WebGLUniformLocation | null; size: WebGLUniformLocation | null; centre: WebGLUniformLocation | null; radius: WebGLUniformLocation | null; drift: WebGLUniformLocation | null; scale: WebGLUniformLocation | null };

/** Compile the shared space program on `gl` and return a function that draws it full-screen. */
export const spacePass = (gl: WebGLRenderingContext, compile: (vertex: string, fragment: string) => WebGLProgram, triangle: WebGLBuffer) => {
  const program = compile(SPACE_VERTEX, SPACE_FRAGMENT);
  const u: SpaceUniforms = {
    layers: gl.getUniformLocation(program, 'uLayers'),
    size: gl.getUniformLocation(program, 'uSize'), centre: gl.getUniformLocation(program, 'uCentre'),
    radius: gl.getUniformLocation(program, 'uRadius'), drift: gl.getUniformLocation(program, 'uDrift'),
    scale: gl.getUniformLocation(program, 'uScale'),
  };
  const corner = gl.getAttribLocation(program, 'aCorner');
  return {
    program,
    /** Draw space into the current viewport (device px): a planet at `centre` with `radius`, or none. */
    draw(width: number, height: number, centre: readonly [number, number], radius: number, drift: readonly [number, number], pixel: number, layers: readonly [number, number, number] = [1, 1, 1]) {
      gl.useProgram(program);
      gl.uniform3f(u.layers, layers[0], layers[1], layers[2]);
      gl.uniform2f(u.size, width, height);
      gl.uniform2f(u.centre, centre[0], centre[1]);
      gl.uniform1f(u.radius, radius);
      gl.uniform2f(u.drift, drift[0] * pixel, drift[1] * pixel);
      gl.uniform1f(u.scale, pixel);
      gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(corner);
    },
  };
};

/** A program sent off to be built, with nothing yet asked about how it went. */
export interface StartedProgram { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader }
/**
 * START a program: both shaders are sent to be compiled and the program to be linked, and NOTHING is
 * asked. Asking how it went (finishProgram) is what makes a page wait for the graphics system, so a
 * program can be started in a quiet moment and only asked about when it is first used (the globe's
 * third program: renderer.ts warmOverhang, web/tests/planet-art-warm.test.ts).
 */
export const startProgram = (gl: WebGLRenderingContext, vertex: string, fragment: string): StartedProgram => {
  const shader = (kind: number, source: string) => {
    const s = gl.createShader(kind);
    if (!s) throw Error('Graphics context unavailable');
    gl.shaderSource(s, source); gl.compileShader(s);
    return s;
  };
  const vs = shader(gl.VERTEX_SHADER, vertex), fs = shader(gl.FRAGMENT_SHADER, fragment), program = gl.createProgram();
  if (!program) throw Error('Graphics context unavailable');
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  return { program, vs, fs };
};
/** FINISH a started program: ask how it went, in the same words as ever when it did not, and let its shaders go. */
export const finishProgram = (gl: WebGLRenderingContext, started: StartedProgram): WebGLProgram => {
  const { program, vs, fs } = started;
  const drop = () => { gl.deleteShader(vs); gl.deleteShader(fs); };
  for (const s of [vs, fs]) {
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); drop(); gl.deleteProgram(program); throw Error(`Graphics shader unavailable: ${log}`); }
  }
  drop();
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); throw Error('Graphics program unavailable'); }
  return program;
};
/** Compile helper shared by both drawers: start and finish in one step. */
export const compileProgram = (gl: WebGLRenderingContext, vertex: string, fragment: string): WebGLProgram =>
  finishProgram(gl, startProgram(gl, vertex, fragment));

/**
 * SPACE ALONE: the shared pass on its own canvas, with no planet. Used behind the Play submenu, the
 * board in game and the menu until the planet is ready (space-backdrop.ts: one renderer per star layer,
 * drawing on the canvas that is on screen), and by the share card. One full-screen triangle per frame.
 *
 * `keep`: the canvas is ON SCREEN and drawn rarely (once per slide), so its picture must survive being
 * hidden and shown again with no new drawing: the drawing buffer is preserved. A lost graphics context
 * is then restored, and `onRestored` draws again.
 */
export class SpaceRenderer {
  private gl: WebGLRenderingContext;
  private pass!: ReturnType<typeof spacePass>;
  private triangle!: WebGLBuffer;
  private pixel = 1;
  frames = 0;
  onRestored: (() => void) | null = null;
  constructor(readonly canvas: HTMLCanvasElement, options: { keep?: boolean } = {}) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power', preserveDrawingBuffer: !!options.keep });
    if (!gl) throw Error('WebGL unavailable');
    this.gl = gl;
    this.build();
    if (options.keep) {
      // Without preventDefault a lost context is never given back (the stars would stay blank).
      canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => { this.build(); this.onRestored?.(); });
    }
  }
  private build() {
    const gl = this.gl;
    const triangle = gl.createBuffer();
    if (!triangle) throw Error('Graphics buffer unavailable');
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.triangle = triangle;
    this.pass = spacePass(gl, (v, f) => compileProgram(gl, v, f), triangle);
    gl.disable(gl.DEPTH_TEST);
  }
  /** Device px per CSS px for the layers (the planet's own cap). */
  get scale() { return this.pixel; }
  /**
   * Draw ONE star layer ('far' or 'near') at `drift` on a clear background, `width` x `height` CSS px,
   * onto this renderer's canvas (sized to fit) and return it. Without `keep`, copy it in the same
   * task: the buffer is not preserved.
   */
  layer(which: 'far' | 'near', width: number, height: number, drift: readonly [number, number]) {
    const gl = this.gl;
    this.pixel = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const w = Math.max(1, Math.round(width * this.pixel)), h = Math.max(1, Math.round(height * this.pixel));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.frames++;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.pass.draw(w, h, [w / 2, h / 2], NO_PLANET, drift, this.pixel, which === 'far' ? [0, 1, 0] : [0, 0, 1]);
    return this.canvas;
  }
  /**
   * THE WHOLE SKY at `drift`: deep space, both parallax star layers and the still grain — the
   * shader's own three layers, with no planet. The share card uses this so its sky IS the game's
   * sky (one shader, one set of values), never a second star field invented somewhere else.
   * `pixel` defaults to the device's (capped at 2); pass 1 for a 1:1 image with no resampling.
   */
  sky(width: number, height: number, drift: readonly [number, number], pixel = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2)) {
    const gl = this.gl;
    this.pixel = pixel;
    const w = Math.max(1, Math.round(width * this.pixel)), h = Math.max(1, Math.round(height * this.pixel));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.frames++;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.pass.draw(w, h, [w / 2, h / 2], NO_PLANET, drift, this.pixel, [1, 1, 1]);
    return this.canvas;
  }
  get lost() { return this.gl.isContextLost(); }
  dispose() {
    this.gl.deleteBuffer(this.triangle);
    this.gl.deleteProgram(this.pass.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
