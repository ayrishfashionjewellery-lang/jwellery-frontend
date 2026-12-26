import { LOGO_SIZE } from './lotusGeometry.js';
import { buildIndices, FLOATS, VERTEX_COUNT, writeFlower } from './lotusPose.js';

const VERTEX = `#version 300 es
in vec2 a_position; in vec2 a_colourAt; in vec3 a_surface;
uniform vec2 u_logo;
out vec2 v_uv; out vec3 v_surface;
void main() {
  vec2 p = a_position / u_logo;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  v_uv = a_colourAt / u_logo; v_surface = a_surface;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv; in vec3 v_surface;
uniform sampler2D u_art; uniform vec3 u_paper; uniform vec3 u_body;
out vec4 colour;
void main() {
  float edge = clamp(v_surface.x / max(fwidth(v_surface.x), 1e-4) + 0.5, 0.0, 1.0);
  vec4 art = texture(u_art, v_uv);
  vec3 gold = art.a > 0.02 ? art.rgb / art.a : u_body;
  vec3 rgb = v_surface.y >= 1.0 ? gold * v_surface.z : mix(u_paper, u_body, v_surface.y);
  colour = vec4(rgb * edge, edge);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/**
 * Draws the flower into `canvas` with WebGL2 (one buffer, one draw call). Colour is sampled from
 * the official artwork, so the gold gradient is the logo's own. Returns null where WebGL2 is
 * unavailable: the caller then reveals the artwork itself instead.
 */
export function createLotusRenderer(canvas, { paper, body, bud }) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const program = gl.createProgram();
  const shaders = [
    compile(gl, gl.VERTEX_SHADER, VERTEX),
    compile(gl, gl.FRAGMENT_SHADER, FRAGMENT),
  ];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const vertices = new Float32Array(VERTEX_COUNT * FLOATS);
  const indices = buildIndices();
  const vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  [
    ['a_position', 2, 0],
    ['a_colourAt', 2, 2],
    ['a_surface', 3, 4],
  ].forEach(([name, size, offset]) => {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
  });
  const uniform = (name) => gl.getUniformLocation(program, name);
  gl.uniform2f(uniform('u_logo'), LOGO_SIZE.width, LOGO_SIZE.height);
  gl.uniform3fv(uniform('u_paper'), paper);
  gl.uniform3fv(uniform('u_body'), body);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // Until the artwork arrives: transparent, which the shader reads as the plain body gold.
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  return {
    setArtwork(image) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    },
    /** Matches the drawing buffer to the canvas's CSS size (at most `maxRatio` device pixels). */
    resize(maxRatio = 3) {
      const ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    draw(open) {
      if (gl.isContextLost()) return;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, writeFlower(vertices, open, bud));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(vertexBuffer);
      gl.deleteBuffer(indexBuffer);
      shaders.forEach((shader) => gl.deleteShader(shader));
      gl.deleteProgram(program);
    },
  };
}
