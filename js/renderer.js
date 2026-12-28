// Minimal forward WebGL2 renderer: sun shadows, sky reflections, fog, headlights.
import { mul, ortho, lookAt, invert, normalize } from './math.js';

export const SKIES = {
  day: { sun: normalize([0.45, 0.75, 0.35]), sunColor: [2.3, 2.15, 1.9], zenith: [0.13, 0.3, 0.68], horizon: [0.58, 0.7, 0.83], ambient: [0.42, 0.5, 0.64], fog: 0.0026, night: 0 },
  sunset: { sun: normalize([-0.55, 0.22, -0.75]), sunColor: [2.4, 1.15, 0.5], zenith: [0.09, 0.11, 0.33], horizon: [0.86, 0.4, 0.2], ambient: [0.3, 0.24, 0.32], fog: 0.0029, night: 0.45 },
  night: { sun: normalize([-0.3, 0.7, -0.4]), sunColor: [0.14, 0.18, 0.3], zenith: [0.004, 0.007, 0.02], horizon: [0.028, 0.038, 0.07], ambient: [0.045, 0.06, 0.11], fog: 0.0036, night: 1 },
};

const COMMON = `#version 300 es
precision highp float;
uniform vec3 uSun, uSunColor, uZenith, uHorizon;
uniform float uNight;
vec3 sky(vec3 d){
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
  float s = max(dot(d, uSun), 0.0);
  c += uSunColor * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.12);
  if (d.y < 0.0) c = mix(uHorizon, uHorizon * 0.3, clamp(-d.y * 3.0, 0.0, 1.0));
  return c;
}
vec3 tone(vec3 c){ c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2)); }
`;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor; layout(location=3) in vec3 aMat;
uniform mat4 uViewProj, uModel, uLightVP;
out vec3 vPos, vNormal, vColor, vMat, vLocal; out vec4 vShadow;
void main(){
  vec4 w = uModel * vec4(aPos,1.0);
  vPos = w.xyz; vLocal = aPos; vNormal = mat3(uModel) * aNormal; vColor = aColor; vMat = aMat;
  vShadow = uLightVP * w;
  gl_Position = uViewProj * w;
}`;

const FS = COMMON + `
in vec3 vPos, vNormal, vColor, vMat, vLocal; in vec4 vShadow;
uniform highp sampler2DShadow uShadow;
uniform vec3 uEye, uAmbient, uPaint, uLampPos[2], uLampDir;
uniform float uFog, uHeadGlow, uTailGlow, uBeam, uShadowTexel, uNoiseShift;
out vec4 outColor;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float shadow(float ndl){
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float bias = 0.0006 + 0.0018*(1.0-ndl), s = 0.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) s += texture(uShadow, vec3(p.xy+vec2(x,y)*uShadowTexel, p.z-bias));
  return s/9.0;
}
void main(){
  vec3 V = normalize(uEye - vPos), N = normalize(vNormal);
  if (dot(N,V) < 0.0) N = -N;
  int kind = int(vMat.z + 0.5);
  float rough = vMat.x, metal = vMat.y;
  vec3 base = vColor, emit = vec3(0);
  if (kind==1) base = uPaint;
  if (kind==5 || kind==6) {
    vec2 q = vec2(vLocal.x, vLocal.z + uNoiseShift);
    float fade = 1.0 - smoothstep(20.0, 90.0, length(uEye - vPos));
    if (kind==5) base *= 0.82 + 0.3*noise(q*0.35) + (noise(q*24.0)-0.5)*0.9*fade + 0.12*noise(q*vec2(2.0,0.12));
    else base *= 0.55 + 0.6*noise(q*0.09) + 0.35*noise(q*0.7) + (noise(q*9.0)-0.5)*0.7*fade;
  }
  if (kind==3) emit = vec3(1.0,0.96,0.85) * uHeadGlow;
  if (kind==4) emit = vec3(1.0,0.03,0.02) * uTailGlow;
  if (kind==7) emit = vec3(1.0,0.72,0.36) * uNight * 0.9;
  if (kind==8) emit = vec3(1.0,0.75,0.42) * uNight * 3.0;
  float ndl = max(dot(N,uSun),0.0), sh = ndl > 0.0 ? shadow(ndl) : 0.0;
  vec3 H = normalize(V+uSun);
  float gloss = exp2(10.0*(1.0-rough)+1.0);
  float spec = pow(max(dot(N,H),0.0), gloss) * (gloss+8.0)/25.0;
  float fres = pow(1.0 - max(dot(N,V),0.0), 5.0);
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0-F0)*fres;
  vec3 hemi = mix(uAmbient*0.45, uAmbient, N.y*0.5+0.5);
  vec3 col = base*(1.0-metal*0.65)*(hemi + uSunColor*ndl*sh*0.6);
  col += uSunColor * spec * F * ndl * sh * (1.0-rough);
  col += sky(reflect(-V,N)) * F * pow(1.0-rough, 2.0) * 1.1;
  for(int i=0;i<2;i++){
    vec3 L = uLampPos[i]-vPos; float d = length(L); L /= d;
    float cone = smoothstep(0.86, 0.975, dot(-L, uLampDir));
    col += base * vec3(1.0,0.94,0.82) * uBeam * cone * (max(dot(N,L),0.0)*0.85+0.15) * 420.0/(30.0+d*d*0.55);
  }
  col += emit;
  float f = 1.0 - exp(-pow(length(uEye-vPos)*uFog, 2.0));
  col = mix(col, sky(normalize(vec3(-V.x, 0.015, -V.z))), f);
  outColor = vec4(tone(col),1.0);
}`;

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uViewProj, uModel;
void main(){ gl_Position = uViewProj * uModel * vec4(aPos,1.0); }`;
const SHADOW_FS = `#version 300 es
precision mediump float; void main(){}`;
const SKY_VS = `#version 300 es
out vec2 vNdc;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.0-1.0; vNdc = p; gl_Position = vec4(p,0.9999,1.0); }`;
const SKY_FS = COMMON + `
in vec2 vNdc; uniform mat4 uInvViewProj; uniform vec3 uEye; out vec4 outColor;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec4 w = uInvViewProj * vec4(vNdc,1.0,1.0);
  vec3 d = normalize(w.xyz/w.w - uEye);
  vec3 c = sky(d);
  if (uNight > 0.8 && d.y > 0.05) { vec2 g = floor(vec2(atan(d.z,d.x)*260.0, d.y*260.0)); c += vec3(step(0.9975, hash(g))*0.5); }
  outColor = vec4(tone(c),1.0);
}`;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.main = this.program(VS, FS);
    this.depth = this.program(SHADOW_VS, SHADOW_FS);
    this.skyProg = this.program(SKY_VS, SKY_FS);
    this.emptyVao = gl.createVertexArray();
    this.setQuality('high');
  }
  setQuality(q) {
    const gl = this.gl;
    this.quality = q;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, q === 'high' ? 1.75 : q === 'medium' ? 1.25 : 0.8);
    this.shadowSize = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    if (this.shadowTex) { gl.deleteTexture(this.shadowTex); gl.deleteFramebuffer(this.shadowFbo); }
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const cache = {};
    return { p, u: (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n))) };
  }
  upload(mesh) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.data), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); }
    gl.bindVertexArray(null);
    return { vao, buf, count: mesh.count };
  }
  free(g) { this.gl.deleteVertexArray(g.vao); this.gl.deleteBuffer(g.buf); }

  /** items: {geo, model, paint?, tail?, head?, noise?, noShadow?, decal?} */
  render({ items, viewProj, eye, focus, sky, lamps }) {
    const gl = this.gl, c = this.canvas;
    const w = Math.round(c.clientWidth * this.pixelRatio), h = Math.round(c.clientHeight * this.pixelRatio);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const S = 55, lightEye = [focus[0] + sky.sun[0] * 120, sky.sun[1] * 120, focus[2] + sky.sun[2] * 120];
    const lightVP = mul(ortho(-S, S, -S, S, 1, 300), lookAt(lightEye, [focus[0], 0, focus[2]]));

    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p);
    gl.uniformMatrix4fv(this.depth.u('uViewProj'), false, lightVP);
    for (const it of items) {
      if (it.noShadow) continue;
      gl.uniformMatrix4fv(this.depth.u('uModel'), false, it.model);
      gl.bindVertexArray(it.geo.vao);
      gl.drawArrays(gl.TRIANGLES, 0, it.geo.count);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const common = (P) => {
      gl.useProgram(P.p);
      gl.uniform3fv(P.u('uSun'), sky.sun); gl.uniform3fv(P.u('uSunColor'), sky.sunColor);
      gl.uniform3fv(P.u('uZenith'), sky.zenith); gl.uniform3fv(P.u('uHorizon'), sky.horizon);
      gl.uniform1f(P.u('uNight'), sky.night); gl.uniform3fv(P.u('uEye'), eye);
    };
    const M = this.main;
    common(M);
    gl.uniform3fv(M.u('uAmbient'), sky.ambient);
    gl.uniform1f(M.u('uFog'), sky.fog);
    gl.uniform1f(M.u('uShadowTexel'), 1 / this.shadowSize);
    gl.uniform3fv(M.u('uLampPos'), lamps.pos);
    gl.uniform3fv(M.u('uLampDir'), lamps.dir);
    gl.uniform1f(M.u('uBeam'), lamps.power);
    gl.uniformMatrix4fv(M.u('uViewProj'), false, viewProj);
    gl.uniformMatrix4fv(M.u('uLightVP'), false, lightVP);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(M.u('uShadow'), 0);
    for (const it of items) {
      gl.uniformMatrix4fv(M.u('uModel'), false, it.model);
      gl.uniform3fv(M.u('uPaint'), it.paint || [0.5, 0.5, 0.5]);
      gl.uniform1f(M.u('uHeadGlow'), it.head ?? 0.15);
      gl.uniform1f(M.u('uTailGlow'), it.tail ?? 0.1);
      gl.uniform1f(M.u('uNoiseShift'), it.noise || 0);
      if (it.decal) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); }
      gl.bindVertexArray(it.geo.vao);
      gl.drawArrays(gl.TRIANGLES, 0, it.geo.count);
      if (it.decal) gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    common(this.skyProg);
    gl.uniformMatrix4fv(this.skyProg.u('uInvViewProj'), false, invert(viewProj));
    gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
  }
}
