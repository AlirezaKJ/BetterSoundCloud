/**
 * MilkDrop's picture as light alone (CLAUDE.md §22, "Behind the page"): its black taken out, so
 * what is drawn behind SoundCloud's page is only the light, over the glass and the desktop.
 *
 * MilkDrop draws on black, opaque. Read as light added to black, each pixel's colour is already
 * premultiplied by an alpha equal to its brightest channel: shown with that alpha, black is fully
 * clear, a white line fully there, and over any background the result is that background plus the
 * light, as if the black had never been. Dim haze near black, which MilkDrop leaves all over its
 * frames and which would dull the glass to a grey veil, fades out over the first few steps of
 * brightness (`HAZE`).
 *
 * One pass on the graphics card, at the size MilkDrop renders: its canvas is uploaded as a texture
 * after each frame it draws (GPU to GPU in Chromium) and drawn once over a triangle covering the
 * canvas shown. The shown canvas has an alpha channel, premultiplied, so the view, which is
 * transparent, lets the glass through where it is clear.
 */

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  // One triangle covering the canvas; uv runs 0 to 1 across it.
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

/** The brightness (of the brightest channel) below which a pixel is clear, and above which whole. */
const HAZE = { from: 0.03, to: 0.28 }

const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D picture;
in vec2 uv;
out vec4 colour;
void main() {
  vec3 light = texture(picture, uv).rgb;
  float bright = max(light.r, max(light.g, light.b));
  // Premultiplied: colour (light * keep) never exceeds its alpha (bright * keep).
  float keep = smoothstep(${HAZE.from.toFixed(2)}, ${HAZE.to.toFixed(2)}, bright);
  colour = vec4(light * keep, bright * keep);
}`

export type Glow = {
  /** Draw `picture` (MilkDrop's canvas, just rendered) as light alone. */
  draw(picture: HTMLCanvasElement): void
  /** The shown canvas changed size. */
  resize(width: number, height: number): void
  /** Free its WebGL context now. */
  dispose(): void
}

/** The pass, on the canvas shown; null where WebGL 2 or the shaders are not to be had. */
export function createGlow(canvas: HTMLCanvasElement): Glow | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false
  })
  if (!gl) return null

  const shader = (type: number, source: string): WebGLShader | null => {
    const made = gl.createShader(type)
    if (!made) return null
    gl.shaderSource(made, source)
    gl.compileShader(made)
    if (gl.getShaderParameter(made, gl.COMPILE_STATUS)) return made
    console.warn('[milkdrop] the glow shader did not compile:', gl.getShaderInfoLog(made))
    return null
  }
  const vertex = shader(gl.VERTEX_SHADER, VERTEX)
  const fragment = shader(gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[milkdrop] the glow program did not link:', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  // A triangle twice the canvas's size, which the canvas clips: one draw, no seam down a diagonal.
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  // A canvas's first row is its top; a texture's is its bottom.
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.uniform1i(gl.getUniformLocation(program, 'picture'), 0)

  return {
    draw(picture) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    resize(width, height) {
      gl.viewport(0, 0, width, height)
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
