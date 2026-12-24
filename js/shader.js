/* ============================================================
   shader.js — PlayEmulator 3 "silk ribbon" WebGL background
   Volumetric folded ribbon, specular ridge highlights, deep
   atmospheric gradient, dithering, 45+ bokeh dust motes.
   ============================================================ */
(function (global) {
  'use strict';

  const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

  const FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2  u_res;
uniform float u_time;
uniform float u_bright;
uniform float u_sparkles;
uniform float u_parallax;
uniform float u_boost;
uniform vec3  u_bgTop;
uniform vec3  u_bgBottom;
uniform vec3  u_wave1;
uniform vec3  u_wave2;
uniform vec3  u_wave3;
uniform sampler2D u_bgTex;
uniform float u_hasBg;
uniform float u_bgAspect;
uniform float u_festive;
varying vec2 v_uv;

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0,0.0));
  float c = hash(i + vec2(0.0,1.0)), d = hash(i + vec2(1.0,1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.55;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for(int i=0;i<4;i++){ v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}

vec4 ribbonLayer(vec2 uv, float base, float freq, float speed, float amp,
                 float thick, float phase, float tilt, vec3 col, float alphaMul){
  float x = uv.x + uv.y * tilt;
  float warp1 = fbm(vec2(x * 1.7 + u_time * speed * 0.08, phase + uv.y * 0.8));
  float warp2 = sin(uv.y * 4.2 + u_time * speed * 0.35 + phase * 1.7) * 0.35;
  float fold = sin(x * freq + u_time * speed + phase + warp2 + (warp1 - 0.5) * 2.2);
  float fold2 = sin(x * freq * 1.85 - u_time * speed * 0.62 + phase * 0.7) * 0.28;
  float y = base + fold * amp + fold2 * amp * 0.55 + (warp1 - 0.5) * amp * 1.25;
  float d = uv.y - y;
  float ad = abs(d);

  float body = 1.0 - smoothstep(thick * 0.12, thick, ad);
  float edge = smoothstep(thick * 0.85, thick * 0.18, ad) * smoothstep(0.0, thick * 0.22, ad);
  float outer = (1.0 - smoothstep(thick, thick * 2.8, ad)) * 0.35;

  // Analytical fold gradient for specular ridge highlight
  float df = cos(x * freq + u_time * speed + phase + warp2 + (warp1 - 0.5) * 2.2)
           * (freq + 1.2 * (fbm(vec2(x*1.7+0.01,phase+uv.y*0.8))-warp1) * 2.2);
  df += cos(x * freq * 1.85 - u_time * speed * 0.62 + phase * 0.7) * freq * 1.85 * 0.28 * 0.55;
  float slope = clamp(1.0 - abs(df) * 0.18, 0.0, 1.0);
  float ridge = pow(slope, 8.0) * edge;
  float spec = pow(max(slope, 0.0), 22.0) * body;

  // Faux normal lighting
  vec3 N = normalize(vec3(-df * 0.22, 1.0, 0.55));
  vec3 L = normalize(vec3(-0.25, 0.75, 0.65));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float diff = clamp(dot(N, L), 0.0, 1.0);
  float specN = pow(max(dot(N, H), 0.0), 48.0);

  float alpha = (body * 0.22 + edge * 0.18 + outer * 0.10) * alphaMul;
  vec3 c = col * (0.55 + diff * 0.55);
  c += vec3(0.92, 0.96, 1.0) * (ridge * 0.85 + spec * 0.55 + specN * 0.95) * alphaMul;
  c += col * body * 0.12;
  // subtle underside darkening
  c *= mix(0.72, 1.08, smoothstep(-thick, thick, d));
  return vec4(c * alpha, alpha);
}

void main(){
  vec2 uv = v_uv;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float b = clamp(u_bright, 0.0, 1.0);

  // Rich deep atmospheric gradient + radial vignette
  vec3 top = u_bgTop;
  vec3 bot = u_bgBottom;
  float gy = pow(smoothstep(0.0, 1.0, uv.y), 1.15);
  vec3 bg = mix(bot, top, gy);
  // radial bloom behind ribbon area
  float rb = exp(-dot((p - vec2(0.18, -0.02)) * vec2(0.9, 1.3), (p - vec2(0.18, -0.02)) * vec2(0.9, 1.3)) * 1.35);
  bg += top * rb * 0.22 * b;
  bg *= mix(0.10, 1.0, b);
  float vig = 1.0 - smoothstep(0.35, 1.15, length(p * vec2(1.05, 0.88)));
  bg *= mix(0.45, 1.0, vig);
  // atmospheric depth
  bg += vec3(0.01, 0.02, 0.05) * (1.0 - uv.y) * b;

  // Wallpaper layer (New Year artwork or user's custom image) beneath the PS3 effects
  if (u_hasBg > 0.5) {
    float sa = u_res.x / u_res.y;
    vec2 buv = uv;
    if (sa > u_bgAspect) buv.y = (uv.y - 0.5) * (u_bgAspect / sa) + 0.5;
    else buv.x = (uv.x - 0.5) * (sa / u_bgAspect) + 0.5;
    vec3 img = texture2D(u_bgTex, clamp(buv, 0.002, 0.998)).rgb;
    vec3 tinted = img * mix(0.30, 1.0, b) + top * rb * 0.05 * b;
    bg = mix(bg, tinted, 0.94);
    bg *= mix(0.65, 1.0, vig);
  }

  // Film grain dithering to prevent banding
  float grain = (hash(gl_FragCoord.xy + fract(u_time) * 91.7) - 0.5) * (1.0 / 255.0) * 6.0;
  bg += grain;

  vec2 warp = vec2(fbm(uv * 2.8 + vec2(u_time * 0.03, 0.0)), fbm(uv * 2.8 + vec2(7.3, -u_time * 0.025))) - 0.5;
  vec2 wuv = uv + warp * 0.018 + vec2(u_parallax * 0.028, 0.0);
  wuv.y += sin(u_time * 0.13) * 0.004;

  vec3 col = bg;
  float accumA = 0.0;
  // 4 folded silk ribbons
  vec4 r;
  r = ribbonLayer(wuv, 0.36 + sin(u_time*0.12)*0.010, 5.2, 0.58, 0.085, 0.060, 0.0,  0.14, u_wave1, 1.0); col += r.rgb; accumA += r.a;
  r = ribbonLayer(wuv, 0.45 - sin(u_time*0.10)*0.012, 6.4, 0.44, 0.098, 0.072, 1.7, -0.11, u_wave2, 0.95); col += r.rgb; accumA += r.a;
  r = ribbonLayer(wuv, 0.54 + sin(u_time*0.085)*0.009,4.8, 0.34, 0.115, 0.082, 3.3,  0.19, u_wave3, 0.88); col += r.rgb; accumA += r.a;
  r = ribbonLayer(wuv, 0.64 - sin(u_time*0.07)*0.014, 7.2, 0.26, 0.072, 0.048, 5.0, -0.17, mix(u_wave2,u_wave1,0.35), 0.72); col += r.rgb; accumA += r.a;

  // Global silk sheen sweep
  float sheen = pow(max(0.0, 1.0 - abs(sin((wuv.x * 2.4 - u_time * 0.28) * 3.14159))), 18.0);
  col += vec3(0.85, 0.92, 1.0) * sheen * clamp(accumA, 0.0, 1.2) * 0.12 * b;

  // Bokeh dust motes
  if (u_sparkles > 0.5) {
    for(int layer=0; layer<3; layer++){
      float fi = float(layer);
      float scale = 7.0 + fi * 4.5;
      float speedY = 0.018 + fi * 0.012;
      float alpha = 0.28 - fi * 0.06;
      vec2 sp = uv * vec2(u_res.x / u_res.y, 1.0) * scale;
      sp.x += u_parallax * (0.25 + fi * 0.18);
      sp.y -= u_time * speedY;
      vec2 id = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float h = hash(id + fi * 17.3);
      vec2 off = vec2(sin(h * 41.0 + u_time * (0.25 + fi*0.1)), cos(h * 29.0 + u_time * 0.22)) * 0.22;
      float d = length(f - off);
      float sz = 0.05 + h * 0.11;
      float twinkle = 0.45 + 0.55 * sin(u_time * (0.7 + h * 1.6) + h * 33.0);
      float mote = smoothstep(sz, sz * 0.15, d) * step(0.62 - fi*0.04, h) * twinkle;
      float core = smoothstep(sz * 0.35, 0.0, d) * 0.7;
      vec3 mc = mix(vec3(0.78,0.88,1.0), vec3(1.0,0.95,0.88), h * 0.35);
      col += mc * (mote + core * step(0.82, h)) * alpha;
    }
  }

  // Gentle falling snow for New Year themes
  if (u_festive > 0.5) {
    for(int sl=0; sl<2; sl++){
      float fi = float(sl);
      float scale = 5.0 + fi * 3.0;
      vec2 sp = uv * vec2(u_res.x / u_res.y, 1.0) * scale;
      sp.y += u_time * (0.055 + fi * 0.035);
      sp.x += sin(u_time * 0.45 + fi * 2.0) * 0.18 + u_parallax * (0.1 + fi * 0.1);
      vec2 id = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float h = hash(id + fi * 31.7);
      vec2 off = vec2(sin(h * 23.0) * 0.28, cos(h * 19.0) * 0.28);
      float d = length(f - off);
      float flake = smoothstep(0.06 + h * 0.05, 0.0, d) * step(0.55, h);
      col += mix(vec3(1.0, 0.96, 0.85), vec3(0.85, 0.96, 1.0), fi * 0.5) * flake * (0.24 + h * 0.30);
    }
  }

  // Final lift and clamp
  col = max(col, 0.0);
  col = pow(col, vec3(0.98));
  gl_FragColor = vec4(col, 1.0);
}`;

  function hex(h) {
    h = String(h || '#000').replace('#', '');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    const n = parseInt(h, 16);
    if (isNaN(n)) return [0,0,0];
    return [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255];
  }

  function Shader(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.uniforms = {};
    this.start = performance.now();
    this.parallax = 0; this.parallaxTarget = 0;
    this.boost = 1; this.boostTarget = 1;
    this.bright = 1; this.sparkles = 1;
    this.hasBg = false; this.bgImage = null; this.bgTexture = null;
    this.bgAspect = 16 / 9; this.festive = 0; this.bgKey = ''; this.bgToken = 0;
    this.theme = (global.XMB_DATA && global.XMB_DATA.themes && global.XMB_DATA.themes[0]) || {top:'#6f9fd8',bottom:'#070c15',wave1:'#b8ddff',wave2:'#6fa8ee',wave3:'#e4f1ff'};
    this.raf = 0;
    this.init();
  }

  Shader.prototype.init = function () {
    const gl = this.canvas.getContext('webgl', { antialias:false, alpha:false, powerPreference:'high-performance' })
            || this.canvas.getContext('experimental-webgl');
    if (!gl) { this._fallback(); return; }
    gl.getExtension('OES_standard_derivatives');
    this.gl = gl;
    const vs = this._compile(gl.VERTEX_SHADER, VERT);
    const fs = this._compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) { this._fallback(); return; }
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('XMB link', gl.getProgramInfoLog(p)); this._fallback(); return; }
    this.program = p; gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.placeholderTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.placeholderTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,0]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.bgTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.bgTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,0]));
    ['u_res','u_time','u_bright','u_sparkles','u_parallax','u_boost','u_bgTop','u_bgBottom','u_wave1','u_wave2','u_wave3','u_bgTex','u_hasBg','u_bgAspect','u_festive']
      .forEach(n => this.uniforms[n] = gl.getUniformLocation(p, n));
    gl.uniform1i(this.uniforms.u_bgTex, 0);
    this.resize();
    global.addEventListener('resize', () => this.resize());
    this._loop();
  };

  Shader.prototype._compile = function (type, src) {
    const gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('XMB shader', gl.getShaderInfoLog(s)); return null; }
    return s;
  };

  Shader.prototype._fallback = function () {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.ctx2d = ctx; this.resize();
    global.addEventListener('resize', () => this.resize());
    const loop = (now) => { this._drawFallback(now); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  };

  Shader.prototype._drawFallback = function (now) {
    const ctx = this.ctx2d; if (!ctx) return;
    const w = this.canvas.width, h = this.canvas.height, t = (now - this.start)/1000;
    const top = hex(this.theme.top), bot = hex(this.theme.bottom);
    const g = ctx.createLinearGradient(0,0,0,h);
    const m = 0.2 + this.bright * 0.8;
    g.addColorStop(0, `rgb(${top.map(v=>v*255*m|0)})`);
    g.addColorStop(1, `rgb(${bot.map(v=>v*255*m|0)})`);
    ctx.fillStyle = g; ctx.fillRect(0,0,w,h);
    // Wallpaper with cover fit
    if (this.bgImage && this.hasBg) {
      const img = this.bgImage;
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (iw && ih) {
        const sa = w / h, ia = iw / ih;
        let sw = iw, sh = ih, sx = 0, sy = 0;
        if (sa > ia) { sh = ih * (ia / sa); sy = (ih - sh) / 2; }
        else { sw = iw * (sa / ia); sx = (iw - sw) / 2; }
        ctx.save();
        ctx.globalAlpha = 0.2 + this.bright * 0.8;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        ctx.restore();
      }
    }
    // PS3 silk ribbons stay on top of the wallpaper
    ctx.globalCompositeOperation = 'screen';
    [hex(this.theme.wave1),hex(this.theme.wave2),hex(this.theme.wave3),hex(this.theme.wave2)].forEach((c,k)=>{
      ctx.beginPath(); ctx.lineWidth = (26+k*14)*(w/1920+0.35);
      ctx.strokeStyle = `rgba(${c.map(v=>v*255|0)},${0.08+this.bright*0.07})`;
      for(let x=-20;x<=w+20;x+=10){ const y=h*(0.36+k*0.09)+Math.sin(x/(170+k*28)+t*(0.55-k*0.08)+k)*h*0.075; x===-20?ctx.moveTo(x,y):ctx.lineTo(x,y); }
      ctx.stroke();
    });
    if (this.sparkles > 0.5) {
      for (let i=0;i<28;i++) {
        const x = ((i * 197.3 + t * (12 + i % 5 * 4)) % (w + 40)) - 20;
        const y = ((i * 311.7 - t * (16 + i % 7 * 5)) % (h + 40) + h + 40) % (h + 40) - 20;
        ctx.fillStyle = `rgba(255,250,235,${0.12 + (i%5)*0.05})`;
        ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  Shader.prototype.resize = function () {
    const dpr = Math.min(global.devicePixelRatio || 1, global.innerWidth > 2400 ? 1 : 1.5);
    const w = Math.max(1, Math.floor(global.innerWidth * dpr));
    const h = Math.max(1, Math.floor(global.innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    if (this.gl) this.gl.viewport(0,0,w,h);
  };
  Shader.prototype.setTheme = function (theme, bright, sparkles) {
    this.theme = theme || this.theme;
    if (bright != null) this.bright = bright;
    if (sparkles != null) this.sparkles = sparkles ? 1 : 0;
  };
  function fitForTexture(source, maxSide) {
    const iw = source.naturalWidth || source.width;
    const ih = source.naturalHeight || source.height;
    if (!iw || !ih) return null;
    if (iw <= maxSide && ih <= maxSide) return source;
    const scale = maxSide / Math.max(iw, ih);
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return source;
    ctx.drawImage(source, 0, 0, w, h);
    return c;
  }

  Shader.prototype.setBackground = function (src, opts) {
    const festive = !!(opts && opts.festive);
    this.festive = festive ? 1 : 0;
    const key = (src || '') + '|' + (festive ? '1' : '0');
    if (key === this.bgKey) return;
    this.bgKey = key;
    const token = ++this.bgToken;
    if (!src) {
      // Keep the WebGL texture object alive so later backgrounds can reuse it.
      this.hasBg = false; this.bgImage = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (token !== this.bgToken) return;
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      this.bgImage = img;
      this.bgAspect = iw / ih;
      this.hasBg = true;
      if (this.gl && this.bgTexture) {
        const gl = this.gl;
        const maxTex = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
        const upload = fitForTexture(img, maxTex);
        if (!upload) return;
        gl.bindTexture(gl.TEXTURE_2D, this.bgTexture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, upload);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (gl.getError && gl.getError() !== gl.NO_ERROR) this.hasBg = false;
        } catch (e) {
          console.warn('XMB background texture', e);
          this.hasBg = false;
        }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      }
    };
    img.onerror = () => { if (token === this.bgToken) { this.hasBg = false; this.bgImage = null; } };
    img.src = src;
  };
  Shader.prototype.setParallax = function (v) { this.parallaxTarget = v; };
  Shader.prototype.setBoost = function (v) { this.boostTarget = v; };
  Shader.prototype._loop = function () { const f=(now)=>{ this.render(now); this.raf=requestAnimationFrame(f); }; this.raf=requestAnimationFrame(f); };
  Shader.prototype.render = function (now) {
    const gl = this.gl; if (!gl || !this.program) return;
    const t = (now - this.start) / 1000;
    this.parallax += (this.parallaxTarget - this.parallax) * 0.07;
    this.boost += (this.boostTarget - this.boost) * 0.045;
    const u = this.uniforms;
    gl.useProgram(this.program);
    gl.uniform2f(u.u_res, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.u_time, t);
    gl.uniform1f(u.u_bright, this.bright);
    gl.uniform1f(u.u_sparkles, this.sparkles);
    gl.uniform1f(u.u_parallax, this.parallax);
    gl.uniform1f(u.u_boost, this.boost);
    gl.uniform3fv(u.u_bgTop, hex(this.theme.top));
    gl.uniform3fv(u.u_bgBottom, hex(this.theme.bottom));
    gl.uniform3fv(u.u_wave1, hex(this.theme.wave1));
    gl.uniform3fv(u.u_wave2, hex(this.theme.wave2));
    gl.uniform3fv(u.u_wave3, hex(this.theme.wave3));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, (this.hasBg && this.bgTexture) ? this.bgTexture : this.placeholderTex);
    gl.uniform1i(u.u_bgTex, 0);
    gl.uniform1f(u.u_hasBg, (this.hasBg && this.bgTexture) ? 1 : 0);
    gl.uniform1f(u.u_bgAspect, this.bgAspect || (16 / 9));
    gl.uniform1f(u.u_festive, this.festive);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  Shader.dayFactor = function (date) {
    const h = date.getHours() + date.getMinutes() / 60;
    if (h >= 7 && h <= 17) return 1;
    if (h >= 5 && h < 7) return 0.38 + (h - 5) / 2 * 0.62;
    if (h > 17 && h <= 21) return 1 - (h - 17) / 4 * 0.66;
    return 0.24;
  };

  global.XMBShader = Shader;
})(window);
