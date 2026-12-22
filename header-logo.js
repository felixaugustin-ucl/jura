const vertexShader = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;
  varying vec2 v_uv;
  uniform sampler2D u_texture;
  uniform vec2 u_resolution;
  uniform vec2 u_imageResolution;
  uniform float u_time;

  float hash(float x) {
    return fract(sin(x * 127.1) * 43758.5453);
  }

  vec4 glyph(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
    return texture2D(u_texture, uv);
  }

  void main() {
    float screenAspect = u_resolution.x / u_resolution.y;
    float imageAspect = u_imageResolution.x / u_imageResolution.y;
    vec2 uv = v_uv;
    if (screenAspect > imageAspect) {
      uv.x = (uv.x - 0.5) / (imageAspect / screenAspect) + 0.5;
    } else {
      uv.y = (uv.y - 0.5) / (screenAspect / imageAspect) + 0.5;
    }

    vec2 p = uv * 2.0 - 1.0;
    float r2 = dot(p, p);
    p *= 1.0 + 0.018 * r2 + 0.004 * r2 * r2;
    uv = p * 0.5 + 0.5;
    uv.y += 0.00045 * sin(u_time * 9.0) + 0.00018 * sin(u_time * 31.0);

    float line = floor(gl_FragCoord.y / 7.0);
    float frame = floor(u_time * 18.0);
    float jitter = (hash(line + frame * 2.7) - 0.5) * 0.045
      * step(0.82, hash(line * 3.17 + frame * 9.31));
    uv.x += jitter;

    float ca = 0.00068;
    vec4 red = glyph(uv + vec2(ca, 0.0));
    vec4 green = glyph(uv);
    vec4 blue = glyph(uv - vec2(ca, 0.0));
    vec3 color = vec3(red.r * red.a, green.g * green.a, blue.b * blue.a);
    vec2 pixel = 1.0 / u_imageResolution;
    float glow = 0.0;
    glow += glyph(uv + vec2(pixel.x * 5.0, 0.0)).a;
    glow += glyph(uv - vec2(pixel.x * 5.0, 0.0)).a;
    glow += glyph(uv + vec2(0.0, pixel.y * 5.0)).a;
    glow += glyph(uv - vec2(0.0, pixel.y * 5.0)).a;
    glow *= 0.25;
    color += vec3(0.94, 0.97, 1.0) * glow * 0.95;

    float tick = floor(u_time * 120.0);
    float flicker = 1.0
      + (hash(tick + 3.1) - 0.5) * 0.10
      + sin(u_time * 191.0 + sin(u_time * 13.0) * 2.1) * 0.018;
    float sweepY = fract(u_time * 3.1);
    float sweep = exp(-pow(abs(uv.y - sweepY) * 240.0, 2.0));
    color *= flicker * (1.0 + sweep * 0.28);

    float noise = hash(
      floor(u_time * 240.0) * 19.31
      + floor(gl_FragCoord.x) * 0.91
      + floor(gl_FragCoord.y) * 1.37
    );
    float scanline = sin(gl_FragCoord.y * 3.14159) * 0.016;
    float alpha = clamp(red.a + glow * 0.55, 0.0, 1.0);
    color += vec3(0.94, 0.98, 1.0) * max((noise - 0.5) * 0.025 - scanline, 0.0) * alpha;
    color *= 1.0 - 0.12 * smoothstep(0.55, 1.65, r2);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), alpha);
  }
`;

const compile = (gl, type, source) => {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

function mountHeaderLogo(canvas, image) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false
  });
  if (!gl) return;

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

  const time = gl.getUniformLocation(program, "u_time");
  const resolution = gl.getUniformLocation(program, "u_resolution");
  const imageResolution = gl.getUniformLocation(program, "u_imageResolution");
  gl.uniform1i(gl.getUniformLocation(program, "u_texture"), 0);
  gl.uniform2f(imageResolution, image.naturalWidth, image.naturalHeight);

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(resolution, canvas.width, canvas.height);
  };
  resize();
  window.addEventListener("resize", resize, { passive: true });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  const render = (now) => {
    gl.uniform1f(time, now * 0.001);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    window.requestAnimationFrame(render);
  };
  window.requestAnimationFrame(render);
}

const image = new Image();
image.src = "/wild-logo.png";
image.onload = () => {
  document.querySelectorAll(".header-crt-logo").forEach((canvas) => {
    mountHeaderLogo(canvas, image);
  });
};
