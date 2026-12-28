// Minimal forward WebGL2 renderer: sun shadows, sky reflections, fog, headlights.
import { mul, ortho, lookAt, invert, normalize } from './math.js';
import { createMaterials } from './materials.js';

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

const VS = (instanced) => `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor; layout(location=3) in vec3 aMat;
${instanced ? `layout(location=4) in vec3 iX; layout(location=5) in vec3 iY; layout(location=6) in vec3 iZ; layout(location=7) in vec3 iT;
layout(location=8) in vec3 iColor; layout(location=9) in vec3 iGlow; layout(location=10) in vec2 iParam;
uniform vec3 uOffset;` : 'uniform mat4 uModel;'}
uniform mat4 uViewProj, uLightVP;
out vec3 vPos, vNormal, vColor, vMat, vLocal, vGlow, vSize; out vec4 vShadow; flat out vec2 vParam;
void main(){
  ${instanced ? `mat3 M = mat3(iX,iY,iZ);
  vec4 w = vec4(M * aPos + iT + uOffset, 1.0);
  vSize = vec3(length(iX), length(iY), length(iZ));
  vLocal = aPos * vSize;
  vNormal = normalize(M * (aNormal / (vSize*vSize)));
  vColor = iColor; vGlow = iGlow; vParam = iParam; vMat = vec3(aMat.x, aMat.y, iParam.x);
  if (int(iParam.x+0.5)==14) w.y += sin(iParam.y*40.0)*0.5;` : `vec4 w = uModel * vec4(aPos,1.0);
  vLocal = aPos; vNormal = mat3(uModel) * aNormal; vColor = aColor; vGlow = aColor; vMat = aMat; vSize = vec3(1); vParam = vec2(0);`}
  vPos = w.xyz; vShadow = uLightVP * w;
  gl_Position = uViewProj * w;
}`;

const FS = COMMON + `
in vec3 vPos, vNormal, vColor, vMat, vLocal, vGlow, vSize; in vec4 vShadow; flat in vec2 vParam;
uniform highp sampler2DShadow uShadow;
uniform sampler2D uAds, uMirror;
uniform vec3 uEye, uAmbient, uPaint, uLampPos[2], uLampDir;
uniform vec2 uScreen;
uniform float uFog, uHeadGlow, uTailGlow, uBeam, uShadowTexel, uShadowOn, uWet, uTime, uPlane, uMirrorOn, uClip, uRain, uTunnel;
out vec4 outColor;
uniform highp sampler2DArray uBase, uNorm, uORM;
uniform float uScale[9];
uniform mat4 uMirrorVP;
uniform vec3 uShift;
uniform vec2 uOrigin;
// GGX distribution, Smith visibility, Schlick fresnel
vec3 ggx(vec3 N, vec3 V, vec3 L, float r, vec3 F0){
  vec3 H = normalize(V+L); float a = max(r*r, 0.002), a2 = a*a;
  float nh = max(dot(N,H),0.0), nv = max(dot(N,V),1e-3), nl = max(dot(N,L),0.0);
  float d = nh*nh*(a2-1.0)+1.0, k = a*0.5;
  vec3 F = F0 + (1.0-F0)*pow(1.0-max(dot(V,H),0.0), 5.0);
  return min(F * a2/(d*d) * 0.25/((nv*(1.0-k)+k)*(nl*(1.0-k)+k)), vec3(12.0)) * nl;
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float shadow(float ndl){
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float bias = 0.0006 + 0.0018*(1.0-ndl), s = 0.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) s += texture(uShadow, vec3(p.xy+vec2(x,y)*uShadowTexel, p.z-bias));
  return s/9.0;
}
void main(){
  if (uClip > 0.5 && vPos.y < uPlane + 0.06) discard;
  int kind = int(vMat.z + 0.5);
  vec3 V = normalize(uEye - vPos), N = normalize(vNormal);
  if (kind==5) N = vec3(0,1,0);
  if (dot(N,V) < 0.0) N = -N;
  float rough = vMat.x, metal = vMat.y, alpha = 1.0;
  vec3 base = vColor, emit = vec3(0);
  float lit = 0.35 + 0.65*uNight;
  if (kind==1) base = uPaint;
  if (kind==3) emit = vec3(0.85,0.93,1.0) * uHeadGlow;
  if (kind==4) emit = vec3(1.0,0.03,0.06) * uTailGlow;
  if (kind==8) emit = vec3(1.0,0.75,0.42) * uNight * 3.0;
  if (kind==10) { emit = vGlow * (0.45 + 1.5*uNight); base = vGlow*0.1; }
  if (kind==9) { // procedural windows
    vec3 an = abs(vNormal);
    float side = step(an.y, 0.5);
    bool alongX = abs(vLocal.z) > vSize.z*0.5 - 0.02;
    vec2 q = vec2(alongX ? vLocal.x : vLocal.z, vLocal.y);
    float style = floor(vParam.y*4.0);
    vec2 cell = style<1.0 ? vec2(3.0,3.4) : style<2.0 ? vec2(1.6,3.6) : style<3.0 ? vec2(6.0,3.2) : vec2(2.4,4.4);
    vec2 g = q/cell, f = fract(g), id = floor(g) + vParam.y*57.0 + (alongX ? 0.0 : 31.0);
    float win = step(0.14,f.x)*step(f.x,0.86)*step(0.24,f.y)*step(f.y,0.82)*side;
    float on = step(0.62, hash(id));
    float far = smoothstep(90.0, 260.0, length(uEye-vPos));
    vec3 tint = mix(vGlow, vec3(1.0,0.78,0.5), step(0.45, hash(id+9.0)));
    emit = tint * mix(win*on, 0.13*side, far) * (0.25+1.1*hash(id+3.0)) * lit;
    base = mix(base, vec3(0.02,0.035,0.06), win); rough = mix(0.6, 0.07, win); metal = mix(0.2, 0.85, win);
  }
  if (kind==13) { // storefront
    vec2 f = fract(vec2(vLocal.x/3.2 + vParam.y*7.0, vLocal.y/3.4));
    float glass = step(0.08,f.x)*step(f.x,0.92)*step(f.y,0.72);
    float sign = step(0.78,f.y)*step(f.y,0.96);
    emit = (vGlow*sign*1.3 + mix(vGlow,vec3(1.0,0.75,0.5),0.5)*glass*(0.05+0.22*noise(vLocal.xy*2.5+vParam.y*90.0))) * lit;
    base = vec3(0.02);
  }
  if (kind==11 || kind==12) {
    float frame = floor(uTime/7.0 + vParam.y*16.0);
    float tile = mod(floor(vParam.y*16.0) + mod(frame, 3.0)*5.0, 16.0);
    vec2 uv = vec2(vLocal.x/vSize.x + 0.5, 1.0 - vLocal.y/vSize.y);
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x; // readable from both sides
    vec3 t = pow(texture(uAds, (vec2(mod(tile,4.0), floor(tile/4.0)) + clamp(uv, 0.01, 0.99))/4.0).rgb, vec3(2.2)); // canvas colours are sRGB
    float scan = 0.86 + 0.14*sin(vLocal.y*14.0 - uTime*9.0);
    float sweep = 1.0 + 0.35*smoothstep(0.06, 0.0, abs(uv.y - fract(uTime*0.23 + vParam.y)));
    if (kind==11) { emit = t*scan*sweep*(0.55+0.2*uNight); base = vec3(0.004); rough = 0.8; }
    else {
      float flick = 0.85 + 0.15*step(0.06, hash(vec2(floor(uTime*12.0), vParam.y)));
      vec3 c = (t*0.8 + vGlow*0.04) * scan*sweep*flick * (0.35+0.65*uNight);
      float f = 1.0 - exp(-pow(length(uEye-vPos)*uFog, 2.0));
      outColor = vec4(tone(c)*(1.0-f), 0.0); return;
    }
  }
  if (kind==14) { // drifting smoke
    vec2 p = vec2(vLocal.x/vSize.x, vLocal.y/vSize.y - 0.5);
    float n = noise(p*5.0 + vec2(uTime*0.12, -uTime*0.25) + vParam.y*20.0);
    float a = smoothstep(0.5, 0.05, length(p)) * n * 0.6;
    outColor = vec4(tone(uAmbient*0.7 + uHorizon*0.4)*a, a); return;
  }
  // choose a PBR set, project it in object space, apply all five maps
  int layer = -1; float tile = 2.0, ao = 1.0, coat = kind==1 ? 1.0 : 0.0;
  if (kind==5) { layer = 0; tile = 3.0; }
  else if (kind==15) { layer = 1; tile = 2.4; }
  else if (kind==1) { layer = 7; tile = 0.6; }
  else if (kind==2) { layer = 8; tile = 1.5; }
  else if (kind==9) { int s = int(fract(vParam.y*13.7)*5.0); layer = s + 1; tile = 3.0 + fract(vParam.y*31.0)*2.0; }
  else if (kind==0) { layer = metal > 0.4 ? 2 : (rough > 0.85 && max(base.r,max(base.g,base.b)) < 0.08 ? 6 : 1); tile = metal > 0.4 ? 0.8 : 1.5; }
  vec3 gn = abs(cross(dFdx(vLocal), dFdy(vLocal)));
  vec2 st = (gn.y >= max(gn.x,gn.z) ? vLocal.xz : gn.x > gn.z ? vLocal.zy : vLocal.xy) / tile;
  vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos); vec2 du1 = dFdx(st), du2 = dFdy(st);
  if (layer >= 0) {
    vec3 uvl = vec3(st, float(layer));
    vec3 orm = texture(uORM, uvl).rgb, tn = texture(uNorm, uvl).xyz*2.0-1.0;
    vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
    vec3 T = p2*du1.x + p1*du2.x, B = p2*du1.y + p1*du2.y;
    float len = max(dot(T,T), dot(B,B));
    if (len > 0.0) N = normalize(mat3(T*inversesqrt(len), B*inversesqrt(len), N) * tn);
    float glass = kind==9 ? smoothstep(0.5, 0.8, metal) : 0.0; // windows keep their glass values
    base *= mix(texture(uBase, uvl).rgb * uScale[layer], vec3(1), glass);
    rough = mix(orm.g, rough, max(glass, kind==2 ? 1.0 : 0.0));
    metal = kind==2 ? metal : mix(orm.b, metal, glass);
    ao = mix(orm.r, 1.0, glass);
  }
  float pool = 0.0;
  if (kind==5 || kind==15) {
    vec2 q = vPos.xz + vec2(0.0);
    float fade = 1.0 - smoothstep(20.0, 80.0, length(uEye - vPos));
    base *= 0.85 + 0.3*noise(vLocal.xz*0.3) + (noise(vLocal.xz*19.0)-0.5)*0.7*fade;
    if (kind==15) { vec2 t = abs(fract(vLocal.xz/2.4)-0.5); base *= 1.0 - 0.35*step(0.47, max(t.x,t.y))*fade; }
    if (kind==5) { // pools of light under the street lamps
      float a = abs(fract(vNormal.x/32.0 + 0.25) - 0.5)*32.0;
      pool = exp(-(a*a)/45.0 - (vNormal.z*vNormal.z)/40.0);
    }
  }
  float puddle = 0.0;
  if (kind==5 || kind==15) { // irregular puddles fixed to the road, growing with the weather
    vec2 q = vPos.xz + uOrigin;
    float n = noise(q*0.11)*0.6 + noise(q*0.37+7.0)*0.28 + noise(q*1.3)*0.12, t = mix(0.76, 0.45, uWet);
    puddle = smoothstep(t, t+0.05, n) * smoothstep(0.12, 0.45, uWet);
    rough = mix(mix(rough, 0.3, uWet), 0.03, puddle);
    base *= 1.0 - 0.6*uWet - 0.2*puddle;
    vec2 ripple = vec2(noise(q*2.3 + uTime*(0.5+uRain)), noise(q*2.7 - uTime*(0.7+uRain))) - 0.5;
    N = normalize(mix(N, vec3(ripple.x*(0.03+0.12*uRain), 1.0, ripple.y*(0.03+0.12*uRain)), puddle));
  }
  if (kind==1 || kind==2 || (kind==0 && metal > 0.4)) { // city lights seen in paint, glass and chrome
    vec3 d = reflect(-V, N);
    float a = atan(d.z, d.x)*9.0, band = smoothstep(0.75, 1.0, sin(a)*sin(a*2.3+1.7)) * smoothstep(-0.05, 0.1, d.y) * (1.0-smoothstep(0.25, 0.7, d.y));
    emit += mix(vec3(0.05,0.7,1.0), vec3(1.0,0.08,0.5), step(0.0, sin(a*0.5))) * band * uNight * (1.0-rough) * (0.04 + 0.5*pow(1.0-max(dot(N,V),0.0),5.0) + 0.12*metal);
  }
  float ndl = max(dot(N,uSun),0.0), sh = ndl > 0.0 ? shadow(ndl) : 0.0;
  float open = vPos.y < -0.9 ? 0.0 : 1.0; // no sun or sky inside tunnels
  float fres = pow(1.0 - max(dot(N,V),0.0), 5.0);
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0-F0)*fres;
  vec3 hemi = mix(uAmbient*0.5, uAmbient, N.y*0.5+0.5);
  if (open < 0.5) hemi = vec3(0.09,0.1,0.17);
  vec3 col = base*(1.0-metal)*(hemi*ao + uSunColor*ndl*sh*0.6*open);
  col += uSunColor * ggx(N,V,uSun,rough,F0) * sh * open;
  if (kind!=5 && kind!=15) { vec3 env = mix(sky(reflect(-V,N)), hemi + uHorizon*0.3, rough);
    vec3 Fr = F0 + (max(vec3(1.0-rough), F0) - F0)*fres;
    col += env * Fr * (1.0 - 0.6*rough) * ao * (open*0.9+0.1);
    if (coat > 0.0) col += sky(reflect(-V,normalize(vNormal))) * (0.04 + 0.96*fres) + uSunColor * ggx(normalize(vNormal),V,uSun,0.06,vec3(0.04)) * sh * open; }
  col += pool * uNight * vec3(0.16,0.19,0.3) * (0.5 + base*6.0);
  // city glow rising from street level
  if (kind==9) col += vec3(0.05,0.012,0.06) * uNight * exp(-max(vPos.y,0.0)/14.0);
  for(int i=0;i<2;i++){
    vec3 L = uLampPos[i]-vPos; float d = length(L); L /= d;
    float cone = smoothstep(0.86, 0.975, dot(-L, uLampDir));
    col += (base*0.8+0.02) * vec3(0.85,0.92,1.0) * uBeam * cone * (max(dot(N,L),0.0)*0.85+0.15) * 420.0/(30.0+d*d*0.55);
    col += vec3(0.85,0.92,1.0) * ggx(N,V,L,rough,F0) * uBeam * cone * 420.0/(30.0+d*d*0.55);
  }
  // wet road: the real mirrored scene, blurred by roughness and bent by the surface normal
  if ((kind==5 || kind==15) && uWet > 0.05 && abs(vPos.y - uPlane) < 0.4) {
    float dist = length(uEye-vPos);
    float graze = pow(1.0 - max(V.y,0.0), 3.0);
    float film = smoothstep(0.05, 0.9, uWet) * 0.8;
    float amount = mix(film * (0.3+0.7*graze), 0.35+0.55*graze, puddle) * (kind==5 ? 1.0 : 0.6);
    if (uMirrorOn > 0.5) {
      vec4 p = uMirrorVP * vec4(vPos + uShift, 1.0); // valid even when the mirror is a frame old
      vec2 uv = p.xy/p.w*0.5+0.5 + N.xz * mix(0.035, 0.02, puddle);
      float lod = rough*7.0 + smoothstep(30.0, 180.0, dist), stretch = 0.003 + rough*0.06;
      vec3 m = textureLod(uMirror, uv, lod).rgb*0.5 + textureLod(uMirror, uv+vec2(0.0,stretch), lod+0.5).rgb*0.25 + textureLod(uMirror, uv-vec2(0.0,stretch), lod+0.5).rgb*0.25;
      vec3 lit = mix(tone(col + emit), m*0.95, clamp(amount, 0.0, 0.85));
      float f = 1.0 - exp(-pow(dist*uFog, 2.0));
      outColor = vec4(mix(lit, tone(sky(normalize(vec3(-V.x,0.015,-V.z)))), f), 1.0);
      return;
    }
    col += sky(reflect(-V,N)) * amount * 0.6;
  }
  col += emit;
  float f = 1.0 - exp(-pow(length(uEye-vPos)*uFog, 2.0));
  if (open > 0.5) col = mix(col, sky(normalize(vec3(-V.x, 0.015, -V.z))), f);
  else col = mix(col, vec3(0.02,0.015,0.05), f);
  outColor = vec4(tone(col), alpha);
}`;

const RAIN_VS = `#version 300 es
uniform mat4 uViewProj; uniform vec3 uEye; uniform float uTime, uCover;
out float vA;
float h(float n){ return fract(sin(n*91.7)*43758.5453); }
void main(){
  int drop = gl_VertexID/2, end = gl_VertexID%2;
  float n = float(drop);
  vec3 box = vec3(36.0, 18.0, 36.0);
  vec3 p = vec3(h(n), h(n+0.37), h(n+0.71)) * box;
  p.y -= uTime*(17.0+6.0*h(n+0.11));
  p = mod(p - uEye, box) - box*0.5 + uEye;
  p += float(end) * vec3(0.05, 0.55, 0.03);
  vA = (end==0 ? 0.5 : 0.05) * step(uCover, p.y);
  gl_Position = uViewProj * vec4(p,1.0);
}`;
const RAIN_FS = `#version 300 es
precision mediump float; in float vA; out vec4 outColor;
void main(){ outColor = vec4(vec3(0.55,0.65,0.85)*vA, 0.0); }`;

const POST_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.0-1.0,0.0,1.0); }`;
// mode 0: bright pass, 1: blur, 2: composite
const POST_FS = `#version 300 es
precision mediump float; in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex, uBloom; uniform vec2 uStep; uniform int uMode; uniform float uStrength;
void main(){
  if (uMode==0) { vec3 c = texture(uTex,vUv).rgb; float m = max(c.r,max(c.g,c.b)); outColor = vec4(c*smoothstep(0.65,1.0,m)*0.85,1.0); return; }
  if (uMode==1) {
    vec3 c = texture(uTex,vUv).rgb*0.227;
    float w[4] = float[](0.194,0.121,0.054,0.016);
    for(int i=0;i<4;i++){ vec2 o = uStep*float(i+1)*1.4; c += (texture(uTex,vUv+o).rgb + texture(uTex,vUv-o).rgb)*w[i]; }
    outColor = vec4(c,1.0); return;
  }
  vec3 c = texture(uTex,vUv).rgb + texture(uBloom,vUv).rgb*uStrength;
  outColor = vec4(c,1.0);
}`;

const SHADOW_VS = (instanced) => `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uViewProj;
${instanced ? 'layout(location=4) in vec3 iX; layout(location=5) in vec3 iY; layout(location=6) in vec3 iZ; layout(location=7) in vec3 iT; uniform vec3 uOffset;' : 'uniform mat4 uModel;'}
void main(){ gl_Position = uViewProj * ${instanced ? 'vec4(mat3(iX,iY,iZ)*aPos + iT + uOffset, 1.0)' : '(uModel * vec4(aPos,1.0))'}; }`;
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
  constructor(canvas, atlas) {
    const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.main = this.program(VS(false), FS);
    this.inst = this.program(VS(true), FS);
    this.depth = this.program(SHADOW_VS(false), SHADOW_FS);
    this.depthInst = this.program(SHADOW_VS(true), SHADOW_FS);
    this.skyProg = this.program(SKY_VS, SKY_FS);
    this.rain = this.program(RAIN_VS, RAIN_FS);
    this.post = this.program(POST_VS, POST_FS);
    this.emptyVao = gl.createVertexArray();
    this.pool = []; // recycled instance buffers
    this.targets = [];
    this.stats = { draws: 0, instances: 0 };
    this.ads = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.ads);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.setQuality('high');
  }
  setQuality(q) {
    const gl = this.gl;
    this.quality = q;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, q === 'ultra' ? 2 : q === 'high' ? 1.5 : q === 'medium' ? 1 : 0.7);
    const texSize = q === 'ultra' ? 1024 : q === 'low' ? 128 : q === 'medium' ? 256 : 512;
    if (texSize !== this.texSize) { this.materials?.dispose(); this.materials = createMaterials(gl, texSize); this.texSize = texSize; }
    this.shadowSize = q === 'ultra' ? 4096 : q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    if (this.shadowTex) { gl.deleteTexture(this.shadowTex); gl.deleteFramebuffer(this.shadowFbo); }
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.size = null;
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
  vertexLayout() {
    const gl = this.gl;
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); }
  }
  upload(mesh) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.data), gl.STATIC_DRAW);
    this.vertexLayout();
    gl.bindVertexArray(null);
    return { vao, buf, count: mesh.count };
  }
  free(g) { this.gl.deleteVertexArray(g.vao); this.gl.deleteBuffer(g.buf); }

  /** Instance batch of a shared geometry. Buffers are pooled and reused between chunks. */
  batch(geo, data) {
    const gl = this.gl;
    let b = this.pool.pop();
    if (!b) b = { vao: gl.createVertexArray(), buf: gl.createBuffer() };
    b.count = data.length / 20;
    b.geo = geo;
    gl.bindVertexArray(b.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.buf);
    this.vertexLayout();
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [3, 3, 3, 3, 3, 3, 2].reduce((offset, size, i) => {
      gl.enableVertexAttribArray(4 + i);
      gl.vertexAttribPointer(4 + i, size, gl.FLOAT, false, 80, offset);
      gl.vertexAttribDivisor(4 + i, 1);
      return offset + size * 4;
    }, 0);
    gl.bindVertexArray(null);
    return b;
  }
  release(b) { this.pool.push(b); }

  target(w, h, { depth = false, samples = 0, mips = false } = {}) {
    const gl = this.gl, fbo = gl.createFramebuffer(), t = { fbo, w, h, buffers: [] };
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const renderbuffer = (format, attachment) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, r);
      t.buffers.push(r);
    };
    if (samples) renderbuffer(gl.RGBA8, gl.COLOR_ATTACHMENT0);
    else {
      t.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    }
    if (depth) renderbuffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    this.targets.push(t);
    return t;
  }
  resize(w, h) {
    const gl = this.gl;
    if (this.size === `${w}x${h}`) return;
    this.size = `${w}x${h}`;
    for (const t of this.targets) { gl.deleteFramebuffer(t.fbo); if (t.tex) gl.deleteTexture(t.tex); t.buffers.forEach((r) => gl.deleteRenderbuffer(r)); }
    this.targets = [];
    const samples = Math.min(this.quality === 'high' || this.quality === 'ultra' ? 4 : 2, gl.getParameter(gl.MAX_SAMPLES));
    const q = (n) => Math.max(1, Math.round(n));
    this.msaa = this.quality === 'low' ? null : this.target(w, h, { depth: true, samples });
    this.resolve = this.quality === 'low' ? null : this.target(w, h);
    this.blurA = this.quality === 'low' ? null : this.target(q(w / 4), q(h / 4));
    this.blurB = this.quality === 'low' ? null : this.target(q(w / 4), q(h / 4));
    const scale = { medium: 0.35, high: 0.5, ultra: 0.75 }[this.quality];
    this.mirror = this.quality === 'low' ? null : this.target(q(w * scale), q(h * scale), { depth: true, mips: true });
    this.captured = null; // view of the last mirror render
  }

  /**
   * items: single meshes {geo, model, paint?, tail?, head?, noShadow?}
   * batches: instanced {batch, offset, shadow?, transparent?, mirror?}
   */
  render({ items, batches, viewProj, mirrorViewProj, eye, focus, sky, lamps, time, plane, origin }) {
    const gl = this.gl, c = this.canvas;
    const w = Math.max(1, Math.round(c.clientWidth * this.pixelRatio)), h = Math.max(1, Math.round(c.clientHeight * this.pixelRatio));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.resize(w, h);
    this.stats = { draws: 0, instances: 0 };
    const sunny = sky.night < 0.9 && sky.rain < 0.3;
    const S = 70, lightEye = [focus[0] + sky.sun[0] * 200, sky.sun[1] * 200 + focus[1], focus[2] + sky.sun[2] * 200];
    const lightVP = mul(ortho(-S, S, -S, S, 1, 500), lookAt(lightEye, focus));
    const drawItem = (it) => { gl.bindVertexArray(it.geo.vao); gl.drawArrays(gl.TRIANGLES, 0, it.geo.count); this.stats.draws++; };
    const drawBatch = (b) => { gl.bindVertexArray(b.batch.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.batch.geo.count, b.batch.count); this.stats.draws++; this.stats.instances += b.batch.count; };

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (sunny) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth.p);
      gl.uniformMatrix4fv(this.depth.u('uViewProj'), false, lightVP);
      for (const it of items) if (!it.noShadow) { gl.uniformMatrix4fv(this.depth.u('uModel'), false, it.model); drawItem(it); }
      gl.useProgram(this.depthInst.p);
      gl.uniformMatrix4fv(this.depthInst.u('uViewProj'), false, lightVP);
      for (const b of batches) if (b.shadow) { gl.uniform3fv(this.depthInst.u('uOffset'), b.offset); drawBatch(b); }
    }

    this.frame = (this.frame || 0) + 1;
    const common = (P, camera) => {
      gl.useProgram(P.p);
      gl.uniform3fv(P.u('uSun'), sky.sun); gl.uniform3fv(P.u('uSunColor'), sky.sunColor);
      gl.uniform3fv(P.u('uZenith'), sky.zenith); gl.uniform3fv(P.u('uHorizon'), sky.horizon);
      gl.uniform1f(P.u('uNight'), sky.night); gl.uniform3fv(P.u('uEye'), camera);
    };
    const scene = (target, vp, camera, mirrored) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
      gl.viewport(0, 0, target ? target.w : w, target ? target.h : h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const P of [this.main, this.inst]) {
        common(P, camera);
        gl.uniform3fv(P.u('uAmbient'), sky.ambient);
        gl.uniform1f(P.u('uFog'), sky.fog);
        gl.uniform1f(P.u('uShadowTexel'), 1 / this.shadowSize);
        gl.uniform1f(P.u('uShadowOn'), sunny && !mirrored ? 1 : 0);
        gl.uniform3fv(P.u('uLampPos'), lamps.pos);
        gl.uniform3fv(P.u('uLampDir'), lamps.dir);
        gl.uniform1f(P.u('uBeam'), lamps.power);
        gl.uniform1f(P.u('uWet'), mirrored ? 0 : sky.wet);
        gl.uniform1f(P.u('uRain'), sky.rain);
        gl.uniform1f(P.u('uTime'), time);
        gl.uniform1f(P.u('uPlane'), plane);
        gl.uniform1f(P.u('uClip'), mirrored ? 1 : 0);
        gl.uniform1f(P.u('uMirrorOn'), !mirrored && this.captured ? 1 : 0);
        const last = this.captured;
        gl.uniformMatrix4fv(P.u('uMirrorVP'), false, last ? last.vp : vp);
        gl.uniform3f(P.u('uShift'), last ? origin[0] - last.origin[0] : 0, 0, last ? origin[1] - last.origin[1] : 0);
        gl.uniform2f(P.u('uOrigin'), origin[0] % 3200, origin[1] % 3200);
        gl.uniform2f(P.u('uScreen'), w, h);
        gl.uniformMatrix4fv(P.u('uViewProj'), false, vp);
        gl.uniformMatrix4fv(P.u('uLightVP'), false, lightVP);
        gl.uniform1i(P.u('uShadow'), 0);
        gl.uniform1i(P.u('uAds'), 1);
        gl.uniform1i(P.u('uMirror'), 2);
        gl.uniform1i(P.u('uBase'), 3); gl.uniform1i(P.u('uNorm'), 4); gl.uniform1i(P.u('uORM'), 5);
        gl.uniform1fv(P.u('uScale'), this.materials.scale);
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.ads);
      // the mirror texture must not be bound while it is being rendered into
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, !mirrored && this.mirror ? this.mirror.tex : null);

      this.materials.textures.forEach((t, i) => { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); });
      gl.useProgram(this.main.p);
      for (const it of items) {
        if (mirrored && it.noMirror) continue;
        gl.uniformMatrix4fv(this.main.u('uModel'), false, it.model);
        gl.uniform3fv(this.main.u('uPaint'), it.paint || [0.5, 0.5, 0.5]);
        gl.uniform1f(this.main.u('uHeadGlow'), it.head ?? 0.15);
        gl.uniform1f(this.main.u('uTailGlow'), it.tail ?? 0.1);
        drawItem(it);
      }
      gl.useProgram(this.inst.p);
      for (const b of batches) if (!b.transparent && (!mirrored || b.mirror)) { gl.uniform3fv(this.inst.u('uOffset'), b.offset); drawBatch(b); }

      common(this.skyProg, camera);
      gl.uniformMatrix4fv(this.skyProg.u('uInvViewProj'), false, invert(vp));
      gl.depthFunc(gl.LEQUAL);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied: alpha 0 adds light
      gl.depthMask(false);
      gl.useProgram(this.inst.p);
      for (const b of batches) if (b.transparent && (!mirrored || b.mirror)) { gl.uniform3fv(this.inst.u('uOffset'), b.offset); drawBatch(b); }
      if (!mirrored && sky.rain > 0.02) {
        gl.useProgram(this.rain.p);
        gl.uniformMatrix4fv(this.rain.u('uViewProj'), false, vp);
        gl.uniform3fv(this.rain.u('uEye'), camera);
        gl.uniform1f(this.rain.u('uTime'), time);
        gl.uniform1f(this.rain.u('uCover'), plane < -3 ? 0 : -100);
        gl.bindVertexArray(this.emptyVao);
        if (plane > -3) gl.drawArrays(gl.LINES, 0, Math.round(sky.rain * 2600) * 2);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    };

    if (!this.mirror || sky.wet <= 0.05) this.captured = null;
    else if (!this.captured || this.quality === 'ultra' || this.frame % 2 === 0) { // shared mirror, half rate below Ultra
      scene(this.mirror, mirrorViewProj, [eye[0], 2 * plane - eye[1], eye[2]], true);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.mirror.tex); gl.generateMipmap(gl.TEXTURE_2D);
      this.captured = { vp: mirrorViewProj, origin };
    }
    scene(this.msaa, viewProj, eye, false);
    if (!this.msaa) return;

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolve.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.post.p);
    gl.bindVertexArray(this.emptyVao);
    gl.uniform1i(this.post.u('uTex'), 0);
    gl.uniform1i(this.post.u('uBloom'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    const pass = (mode, src, dst, step = [0, 0]) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
      gl.viewport(0, 0, dst ? dst.w : w, dst ? dst.h : h);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mode === 2 ? this.blurA.tex : null);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.post.u('uMode'), mode);
      gl.uniform2f(this.post.u('uStep'), step[0], step[1]);
      gl.uniform1f(this.post.u('uStrength'), 0.35 + 0.65 * sky.night);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(0, this.resolve, this.blurA);
    pass(1, this.blurA, this.blurB, [1 / this.blurA.w, 0]);
    pass(1, this.blurB, this.blurA, [0, 1 / this.blurA.h]);
    pass(2, this.resolve, null);
  }
}
