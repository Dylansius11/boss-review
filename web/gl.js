// The graphics core. One HDR picture per moment, several moments per frame (real motion blur), then glow and film grade.
// What it can draw: a backdrop, water, animals and blocks (instanced meshes), data dots, spray, liquid chrome letters, the card face.
export const lin = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

const V = '#version 300 es\nprecision highp float;\n';
const NOISE = `
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
vec3 h3(float n){ return fract(sin(vec3(n*12.9898+1.0, n*78.233+2.0, n*37.719+3.0))*vec3(43758.5453, 22578.1459, 19642.3490)); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x), mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ return ns(p)*0.55 + ns(p*2.1+7.0)*0.3 + ns(p*4.3+3.0)*0.15; }`;
// the world the chrome sees: a white horizon over a dark sea with pink light in it
const ENV = `
vec3 env(vec3 r){
  float y = r.y + 0.05*sin(r.x*5.0 + r.z*3.0) + 0.03*sin(r.x*11.0);
  vec3 up = mix(vec3(2.0,2.05,2.2), vec3(0.30,0.55,1.15), smoothstep(0.0,0.30,y)); up = mix(up, vec3(0.012,0.016,0.075), smoothstep(0.28,0.62,y)); up = mix(up, vec3(0.75,0.85,1.1), smoothstep(0.72,1.0,y));
  vec3 dn = mix(vec3(0.004,0.002,0.012), vec3(0.62,0.03,0.34), smoothstep(-0.10,-0.42,y)); dn = mix(dn, vec3(2.0,1.25,1.7), smoothstep(-0.42,-0.80,y));
  vec3 c = mix(dn, up, smoothstep(-0.012,0.012,y));
  return c + vec3(2.6)*smoothstep(0.07,0.0,abs(r.x*0.75 + r.y - 0.62)) + vec3(1.5,1.9,2.3)*smoothstep(0.035,0.0,abs(r.x*0.75 + r.y + 0.72));
}`;
const LIGHT = `
uniform vec3 eye, keyDir, keyCol, fillCol, rimCol, skyCol, fogCol; uniform float fog, gain;
vec3 haze(vec3 wp, vec3 c){ float d = length(eye - wp); return mix(fogCol, c*gain, exp(-d*d*fog*fog)); }
vec3 lit(vec3 wp, vec3 N, vec3 col, float gloss){
  vec3 E = normalize(eye - wp); if (dot(N,E) < 0.0) N = -N;
  float k = max(dot(N, keyDir), 0.0), up = N.y*0.5 + 0.5, r = pow(1.0 - max(dot(N,E),0.0), 3.0);
  vec3 H = normalize(E + keyDir); float s = pow(max(dot(N,H),0.0), 60.0);
  return col*(keyCol*k + mix(fillCol, skyCol, up)) + rimCol*r*(0.25 + 0.75*k + 0.3*up) + keyCol*s*gloss;
}`;
const MESH_V = `${V}
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c;
layout(location=3) in vec3 iP; layout(location=4) in vec4 iQ; layout(location=5) in vec4 iC; layout(location=6) in vec2 iS;
uniform mat4 vp; uniform float bend, arch, side;
out vec3 wp, wn, col, lp;
vec3 turn(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){
  vec3 q = p; float tail = smoothstep(2.0, -5.0, p.x), ph = iS.y + p.x*0.55;
  q.y += bend*tail*sin(ph) - arch*p.x*p.x*0.04; q.z += side*p.x*p.x*0.04;
  vec3 m = n; m.x -= (bend*tail*0.55*cos(ph) - arch*0.08*p.x)*n.y + side*0.08*p.x*n.z; m = normalize(m);
  wp = turn(iQ, q*iS.x) + iP; wn = turn(iQ, m); lp = p; col = c.x < -0.5 ? c : mix(c, iC.rgb, iC.a);
  gl_Position = vp*vec4(wp, 1.0);
}`;
// `skin` paints an orca from its shape: c = (-1, height angle, place along the body). `metal` mirrors the chrome world.
const MESH_F = `${V}in vec3 wp, wn, col, lp; out vec4 o; uniform float gloss, metal, wet, time; ${LIGHT} ${NOISE} ${ENV}
vec3 skin(float a, float x, out float shine){
  float e = length(vec2((x-3.18)/0.74, (a-0.3+(x-3.18)*0.16)/0.21)), eye1 = length(vec2((x-3.98)/0.085, (a-0.02)/0.075));
  float chin = smoothstep(2.2,4.0,x)*0.62, lobe = exp(-pow((x+1.75)/0.72,2.0))*0.92, tail = smoothstep(-2.7,-3.6,x)*0.35, chest = exp(-pow((x-1.7)/0.7,2.0))*-0.16, edge = -0.86 + chin + lobe + chest - tail;
  float w = 1.0 - smoothstep(-0.03,0.03,a-edge), s = (x+1.35)/0.95, sad = smoothstep(1.0,0.8,abs(s))*smoothstep(0.0,0.08,a-1.02-s*0.12)*smoothstep(1.5,1.42,a);
  w = max(w, 1.0 - smoothstep(0.93,1.05,e)); vec3 c = mix(vec3(0.010,0.012,0.018), vec3(0.20,0.22,0.27), sad*0.8);
  c = mix(c, vec3(0.86,0.9,0.95), w); c = mix(c, vec3(0.002), 1.0 - smoothstep(0.8,1.0,eye1));
  float mouth = abs(a + 0.33 - (x-4.2)*0.12); c *= 1.0 - 0.7*smoothstep(0.03,0.0,mouth)*smoothstep(3.7,4.0,x); shine = 1.0 - 0.6*w; return c;
}
void main(){
  vec3 N = normalize(wn), c = col; float g = gloss; if (col.x < -0.5) { float s; c = skin(col.y, col.z, s); g *= 0.4 + s; }
  if (wet > 0.0) N = normalize(N + wet*(vec3(ns(lp.xz*5.0+time*vec2(1.6,0.0)), ns(lp.xy*4.0+time*vec2(1.2,0.5)), ns(lp.yz*5.0))-0.5));
  vec3 r = lit(wp, N, c, g); vec3 E = normalize(eye - wp); if (dot(N,E) < 0.0) N = -N;
  if (metal > 0.0) r = mix(r, env(reflect(-E,N))*c*1.25 + keyCol*pow(max(dot(N,normalize(E+keyDir)),0.0),90.0)*0.6, metal);
  else if (wet > 0.0) r += env(reflect(-E,N))*pow(1.0-max(dot(N,E),0.0),4.0)*0.35*wet;
  o = vec4(haze(wp, r), 1.0);
}`;
const DOT_V = `${V}
layout(location=0) in vec3 p; layout(location=1) in vec4 c; layout(location=2) in float s;
uniform mat4 vp; uniform float px, fog, soft, most; uniform vec3 eye, fogCol; out vec4 col;
void main(){ gl_Position = vp*vec4(p,1.0); float z = min(s*px/gl_Position.w, most); float k = clamp(z/soft, 0.0, 1.0); gl_PointSize = max(z, soft);
  float d = length(eye-p); float f = exp(-d*d*fog*fog); col = vec4(mix(fogCol, c.rgb, f)*c.a*k*k, 1.0); if (c.a <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`;
const DOT_F = `${V}in vec4 col; out vec4 o; void main(){ o = vec4(col.rgb, 1.0); }`;
// Spray: every drop is worked out from its number and the time, so half a million cost nothing.
// burst > 0: all leave together at age `age`. Else they stream along `trail`, the places the source has been.
const MIST_V = `${V}${NOISE}
uniform mat4 vp; uniform vec4 turnBy; uniform vec3 trail[24], body, dir, pull, drift, eye, c0, c1; uniform float px, count, age, life, burst, speed, spread, drag, size, power, seed, fuzz, big; out vec4 col;
vec3 turn(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){
  float n = float(gl_VertexID) + seed*977.0; vec3 a = h3(n*0.6180339), b = h3(n*0.7548776+17.0), d = h3(n*0.5698402+41.0);
  float L = life*mix(0.45,1.0,a.x), t = burst > 0.5 ? age - b.x*0.16*burst : fract(a.y + age/L)*L, k = clamp(t/L, 0.0, 1.0);
  float f = burst > 0.5 ? 0.0 : clamp(t/life, 0.0, 1.0)*23.0; int i = int(floor(f)); vec3 from = mix(trail[min(i,23)], trail[min(i+1,23)], fract(f));
  vec3 ball = normalize(b - 0.5 + 0.0001)*pow(d.x, 0.34); from += turn(turnBy, ball*body);
  float sp = speed*(0.12 + pow(d.y, 2.2)*1.25); vec3 v = dir*sp + normalize(vec3(a.z, b.y, d.z) - 0.5)*spread*(0.25 + d.x)*mix(0.35, 1.0, sp/max(speed,0.001));
  float e = drag > 0.0 ? (1.0 - exp(-drag*t))/drag : t; vec3 p = from + v*e + pull*(drag > 0.0 ? (t - e)/drag : 0.5*t*t) + drift*t;
  p += fuzz*t*vec3(sin(p.y*1.9+d.x*6.0+t*2.0), sin(p.z*1.7+d.y*6.0), sin(p.x*1.8+d.z*6.0+t*1.4));
  gl_Position = vp*vec4(p, 1.0); float w = gl_Position.w, s = size*(0.35 + 2.4*pow(b.z, 7.0))*mix(1.0, big, k)*px/w, far = length(eye - p);
  float on = t < 0.0 || t >= L || w < 0.2 ? 0.0 : power*(1.0-k)*(1.0-k)*smoothstep(0.0,0.03,k)*smoothstep(0.35,1.4,far); float c = clamp(s/1.6, 0.0, 1.0);
  gl_PointSize = clamp(s, 1.6, 64.0); col = vec4(mix(c0, c1, a.z*0.6 + k*0.4)*on*c*c, 1.0); if (on <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0);
}`;
const MIST_F = `${V}in vec4 col; out vec4 o; void main(){ vec2 q = gl_PointCoord*2.0-1.0; float d = dot(q,q); if (d > 1.0) discard; float k = 1.0-d; o = vec4(col.rgb*(k*k*0.75 + smoothstep(0.35,0.0,length(q-vec2(-0.25,-0.3)))*0.5), 1.0); }`;
const SHEET_V = `${V}layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 a; uniform mat4 vp; out vec3 wp, wn; out vec2 uv; void main(){ wp=p; wn=n; uv=a; gl_Position = vp*vec4(p,1.0); }`;
const SHEET_F = `${V}in vec3 wp, wn; in vec2 uv; out vec4 o; uniform float time, sea; uniform vec3 deep, mid, edge, ring; ${LIGHT} ${NOISE}
void main(){
  vec3 N = normalize(wn), E = normalize(eye - wp); if (dot(N,E) < 0.0) N = -N; vec3 c;
  if (sea > 0.5) {
    vec2 q = wp.xz; float fall = 1.0/(1.0+length(eye-wp)*0.05); N = normalize(N + vec3(fb(q*1.7+time*0.35)-0.5 + 0.7*(ns(q*6.0-time*0.8)-0.5), 0.0, fb(q*1.7-time*0.3+9.0)-0.5 + 0.7*(ns(q*6.0+time*0.7+5.0)-0.5))*0.9*fall); float f = pow(1.0-max(dot(N,E),0.0), 5.0); vec3 R = reflect(-E,N);
    c = mix(deep, mid, smoothstep(0.25,0.8,fb(q*0.35+time*0.1))) + edge*f + keyCol*pow(max(dot(R,keyDir),0.0), 90.0)*0.8;
    float d = length(q - ring.xy), foam = smoothstep(0.62,0.9,fb(q*2.9+time*0.6)+0.30*exp(-pow((d-ring.z)*0.9,2.0))) * exp(-pow((d-ring.z*0.75)*0.32,2.0))*step(0.01,ring.z)*exp(-ring.z*0.1); c += vec3(1.0,0.62,0.92)*foam*0.7;
  } else {
    float fl = ns(vec2(uv.y*5.0, uv.x*26.0 - time*2.6))*0.6 + ns(vec2(uv.y*17.0, uv.x*60.0 - time*5.0))*0.4;
    float streak = smoothstep(0.52,0.92,fl), lip = smoothstep(0.72,1.0,uv.x), r = pow(1.0-max(dot(N,E),0.0), 2.5);
    c = mix(deep, mid, smoothstep(0.1,0.85,uv.x))*(0.35 + 0.8*max(dot(N,keyDir),0.0) + 0.55*streak) + edge*(lip*lip*0.55 + r*0.35) + mid*streak*0.25;
    float foam = smoothstep(0.6,0.95,fb(vec2(uv.y*9.0, uv.x*34.0 - time*3.4)))*smoothstep(0.55,1.0,uv.x); c += vec3(0.9,0.75,1.0)*foam*0.35;
  }
  o = vec4(haze(wp, c), 1.0);
}`;
const PLANE_V = `${V}uniform mat4 vp; uniform vec3 at, right, up; out vec2 uv; out vec3 wp; void main(){ vec2 q = vec2(gl_VertexID&1, (gl_VertexID>>1)&1); uv = vec2(q.x, 1.0-q.y); wp = at + right*(q.x-0.5) + up*(q.y-0.5); gl_Position = vp*vec4(wp, 1.0); }`;
const CHROME_F = `${V}in vec2 uv; in vec3 wp; out vec4 o; uniform sampler2D a; uniform vec3 right, up, tint; uniform float show, time, sweep, ripple, power; ${LIGHT} ${NOISE} ${ENV}
void main(){
  vec4 t = texture(a, uv); float al = smoothstep(0.3,0.6,t.a)*show; if (al <= 0.003) discard;
  vec3 X = normalize(right), Y = normalize(up), Z = cross(X,Y); vec2 q = uv*vec2(length(right)/length(up),1.0);
  vec2 w = vec2(fb(q*3.2+vec2(time*0.35,0.0)) - fb(q*3.2+vec2(time*0.35,0.12)), fb(q*2.6-vec2(0.0,time*0.4)) - fb(q*2.6+vec2(0.14,-time*0.4)))*ripple;
  vec3 n = normalize(vec3(t.xy + w, 0.62)), N = X*n.x + Y*n.y + Z*n.z, E = normalize(eye - wp), R = reflect(-E,N); R.y += (0.5-uv.y)*0.85; R = normalize(R);
  vec3 c = env(R)*tint; float f = pow(1.0-max(dot(N,E),0.0), 3.0); c += f*vec3(1.2,0.35,0.95); float s = uv.x*0.9 + uv.y*0.35 - sweep; c += vec3(3.4,3.2,3.6)*exp(-s*s*260.0); c *= mix(0.55,1.0,smoothstep(0.0,0.35,t.z));
  o = vec4(haze(wp, c*power)*al, al);
}`;
// the front of the card: print, foil that changes with the angle, and a light that runs across
const CARD_F = `${V}in vec2 uv; in vec3 wp; out vec4 o; uniform sampler2D a; uniform vec3 right, up; uniform float show, time, sweep, flash; uniform vec4 window; ${LIGHT} ${NOISE} ${ENV}
vec3 bow(float x){ return 0.5 + 0.5*cos(6.2831*(x + vec3(0.0,0.33,0.67))); }
void main(){
  vec4 t = texture(a, uv); if (t.a < 0.02) discard; vec3 ink = pow(t.rgb/max(t.a,0.001), vec3(2.2)), N = normalize(cross(right,up)), E = normalize(eye - wp);
  vec2 q = uv*vec2(length(right),length(up)); float in1 = step(window.x,uv.x)*step(uv.x,window.z)*step(window.y,uv.y)*step(uv.y,window.w);
  float lean = dot(E, normalize(right))*2.2 + dot(E, normalize(up))*1.6, grain = h1(floor(q*22.0)), v = lean + q.x*0.10 + q.y*0.16 + ns(q*0.9)*0.35;
  vec3 foil = bow(v)*(0.35 + 0.9*pow(0.5+0.5*sin(v*17.0),3.0)); float edge = max(smoothstep(0.018,0.010,min(uv.x,1.0-uv.x)), smoothstep(0.0145,0.008,min(uv.y,1.0-uv.y)));
  vec3 c = ink; if (in1 > 0.5) { c += foil*0.09*(0.6+0.4*grain) + bow(v*2.0+grain)*step(0.972,grain)*pow(0.5+0.5*sin(v*9.0+grain*40.0),6.0)*0.8; } else c += vec3(0.05,0.03,0.09)*pow(0.5+0.5*sin(v*5.0),4.0)*0.25;
  c = mix(c, env(reflect(-E, normalize(N + 0.10*vec3(sin(q.y*0.9+q.x*0.7), cos(q.x*0.8+q.y*0.5), 0.0))))*mix(vec3(1.0),bow(v*0.7),0.4)*0.75, edge*0.92);
  float s = uv.x + uv.y*0.4 - sweep; c += (vec3(0.5,0.45,0.6) + foil*0.5)*exp(-s*s*90.0)*0.42; c += flash*vec3(0.35,0.3,0.4);
  o = vec4(haze(wp, c)*t.a*show, t.a*show);
}`;
const QUAD_V = `${V}out vec2 uv; void main(){ uv = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(uv*2.0-1.0, 0.0, 1.0); }`;
const BACK_F = `${V}in vec2 uv; out vec4 o; uniform vec3 top, low, sun, at, rayCol; uniform float asp, rays, time, roll; ${NOISE}
void main(){ vec2 q = (uv-at.xy)*vec2(asp,1.0); float d = length(q), a = atan(q.x,-q.y)+roll; vec3 c = mix(low, top, smoothstep(0.0,1.0,uv.y)) + sun*exp(-d*d*at.z);
  if (rays > 0.0) { float r = ns(vec2(a*9.0+time*0.25, time*0.18))*0.6 + ns(vec2(a*23.0-time*0.35, 4.0+time*0.2))*0.4; c += rayCol*pow(smoothstep(0.35,0.95,r),1.6)*exp(-d*1.7)*rays; c += rayCol*pow(fb(q*vec2(9.0,26.0)/(0.35+d)+time*0.5),5.0)*exp(-d*d*9.0)*rays*4.0; } o = vec4(c, 1.0); }`;
const COPY_F = `${V}in vec2 uv; out vec4 o; uniform sampler2D a; uniform float k; void main(){ o = vec4(min(texture(a, uv).rgb, vec3(24.0))*k, 1.0); }`;
const DOWN_F = `${V}in vec2 uv; out vec4 o; uniform sampler2D a; uniform vec2 px; uniform float first;
void main(){ vec3 s = vec3(0); float w = 0.0; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec3 v = texture(a, uv+vec2(x,y)*px).rgb; float k = (x==0?2.0:1.0)*(y==0?2.0:1.0); if (first>0.5){ v = max(v-0.8, 0.0); v = v/(1.0+max(v.r,max(v.g,v.b))*0.12); } s += v*k; w += k; } o = vec4(s/w,1.0); }`;
const UP_F = `${V}in vec2 uv; out vec4 o; uniform sampler2D a; uniform vec2 px; uniform float k; void main(){ vec3 s = vec3(0); for (int i=0;i<8;i++){ float r = float(i)*0.785398; s += texture(a, uv+vec2(cos(r),sin(r))*px*1.6).rgb; } o = vec4((s/8.0*0.7 + texture(a,uv).rgb*0.3)*k, 1.0); }`;
const LAST_F = `${V}in vec2 uv; out vec4 o; uniform sampler2D a, b; uniform float glow, time, fade, split; uniform vec3 tone;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time*7.13)*43758.5453); }
vec3 film(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  float r = dot(uv-0.5, uv-0.5)*split; vec3 c = vec3(texture(a, uv+(uv-0.5)*r).r, texture(a, uv).g, texture(a, uv-(uv-0.5)*r).b) + texture(b, uv).rgb*glow;
  c *= tone*(1.0 - 0.5*smoothstep(0.25, 0.95, length((uv-0.5)*vec2(0.9,1.05))*1.35)); c = film(c*0.9)*fade;
  c = mix(c*12.92, 1.055*pow(max(c,vec3(0)), vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); c += (h(gl_FragCoord.xy+3.1)-0.5)*0.02; o = vec4(c,1.0);
}`;

export function core(canvas, w, h) {
  canvas.width = w; canvas.height = h;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL2.');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This graphics card cannot draw HDR pictures.');
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
  const build = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + src.split('\n').slice(0, 12).join('\n')); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i), name = u.name.replace('[0]', ''); at[name] = { loc: gl.getUniformLocation(p, u.name), type: u.type }; }
    return { p, at };
  };
  const P = { mesh: build(MESH_V, MESH_F), dot: build(DOT_V, DOT_F), mist: build(MIST_V, MIST_F), sheet: build(SHEET_V, SHEET_F), chrome: build(PLANE_V, CHROME_F), card: build(PLANE_V, CARD_F), back: build(QUAD_V, BACK_F), copy: build(QUAD_V, COPY_F), down: build(QUAD_V, DOWN_F), up: build(QUAD_V, UP_F), last: build(QUAD_V, LAST_F) };
  const set = { [gl.FLOAT]: (l, v) => gl.uniform1f(l, v), [gl.FLOAT_VEC2]: (l, v) => gl.uniform2fv(l, v), [gl.FLOAT_VEC3]: (l, v) => gl.uniform3fv(l, v), [gl.FLOAT_VEC4]: (l, v) => gl.uniform4fv(l, v), [gl.FLOAT_MAT4]: (l, v) => gl.uniformMatrix4fv(l, false, v) };
  const use = (prog, values) => { gl.useProgram(prog.p); for (const k in prog.at) { const v = values[k]; if (v === undefined) { if (prog.at[k].type === gl.FLOAT) gl.uniform1f(prog.at[k].loc, 0); continue; } (set[prog.at[k].type] ?? ((l, x) => gl.uniform1i(l, x)))(prog.at[k].loc, v); } };
  const buffer = (data, usage = gl.STATIC_DRAW, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, usage); return b; };
  const attr = (loc, buf, size, stride = 0, offset = 0, div = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(loc, div); };

  const target = (tw, th) => { const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, tw, th); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb, w: tw, h: th }; };
  const ms = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
  for (const [fmt, at] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); }
  const one = target(w, h), sum = target(w, h), chain = Array.from({ length: 6 }, (_, i) => target(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))), empty = gl.createVertexArray();
  const quad = (prog, values, to) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null); gl.viewport(0, 0, to?.w ?? w, to?.h ?? h); use(prog, values); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
  const over = (on, a = gl.ONE, b = gl.ONE) => { if (on) { gl.enable(gl.BLEND); gl.blendFunc(a, b); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); } };
  const smooth = () => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };

  return {
    gl, w, h,
    // a mesh drawn many times; per copy: place(3) turn(4) paint(4) size and swim(2) = 13 numbers
    mesh({ p, n, c, i }, most) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); attr(0, buffer(p), 3); attr(1, buffer(n), 3); attr(2, buffer(c), 3); buffer(i, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      const ib = buffer(most * 52, gl.DYNAMIC_DRAW); [[3, 3, 0], [4, 4, 12], [5, 4, 28], [6, 2, 44]].forEach(([l, s, o]) => attr(l, ib, s, 52, o, 1)); gl.bindVertexArray(null);
      return (copies, count, values) => { if (!count) return; use(P.mesh, { gloss: 0.2, ...values }); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, copies, 0, count * 13); gl.drawElementsInstanced(gl.TRIANGLES, i.length, gl.UNSIGNED_INT, 0, count); };
    },
    // data dots: place(3) paint(4) size(1). Where they overlap the brighter one wins.
    dots(most) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = buffer(most * 32, gl.DYNAMIC_DRAW); attr(0, b, 3, 32, 0); attr(1, b, 4, 32, 12); attr(2, b, 1, 32, 28); gl.bindVertexArray(null);
      return (data, count, values) => { use(P.dot, { soft: 1.5, most: 13, ...values }); over(true); gl.blendEquation(gl.MAX); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 8); gl.drawArrays(gl.POINTS, 0, count); gl.blendEquation(gl.FUNC_ADD); over(false); };
    },
    spray(values) { use(P.mist, { turnBy: [0, 0, 0, 1], body: [0, 0, 0], dir: [0, 1, 0], pull: [0, 0, 0], drift: [0, 0, 0], big: 1, ...values, trail: values.trail.length === 72 ? values.trail : new Float32Array(Array.from({ length: 24 }, () => values.trail).flat()) }); over(true); gl.bindVertexArray(empty); gl.drawArrays(gl.POINTS, 0, values.count); over(false); },
    sheet(cols, rows) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = buffer(cols * rows * 32, gl.DYNAMIC_DRAW), idx = new Uint32Array((cols - 1) * (rows - 1) * 6); let k = 0;
      for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) { const a = y * cols + x; idx.set([a, a + 1, a + cols, a + 1, a + cols + 1, a + cols], k); k += 6; }
      attr(0, b, 3, 32, 0); attr(1, b, 3, 32, 12); attr(2, b, 2, 32, 24); buffer(idx, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
      return (data, values) => { use(P.sheet, values); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0); };
    },
    // letters as liquid metal: slope(2), depth, cover, made by relief() below
    chrome({ data, w: tw, h: th }) {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.FLOAT, data); gl.generateMipmap(gl.TEXTURE_2D); smooth();
      return (values) => { over(true, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(0, tex); use(P.chrome, { a: 0, show: 1, tint: [1, 1, 1], ripple: 1, sweep: -9, power: 1, ...values }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); over(false); };
    },
    card() {
      const tex = gl.createTexture();
      return { print(picture) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); smooth(); },
        draw(values) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(0, tex); use(P.card, { a: 0, show: 1, sweep: -9, ...values }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND); } };
    },
    open() { gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); },
    begin(back) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      use(P.back, { asp: w / h, rayCol: [0, 0, 0], ...back }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    },
    keep(k) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, one.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); bind(0, one.tex); quad(P.copy, { a: 0, k }, sum); gl.disable(gl.BLEND);
    },
    close(values) {
      gl.disable(gl.DEPTH_TEST); let from = sum; for (const [i, to] of chain.entries()) { bind(0, from.tex); quad(P.down, { a: 0, px: [1 / from.w, 1 / from.h], first: i ? 0 : 1 }, to); from = to; }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = chain.length - 1; i > 0; i--) { bind(0, chain[i].tex); quad(P.up, { a: 0, px: [1 / chain[i].w, 1 / chain[i].h], k: 0.85 }, chain[i - 1]); } gl.disable(gl.BLEND);
      bind(0, sum.tex); bind(1, chain[0].tex); quad(P.last, { a: 0, b: 1, glow: 0.16, fade: 1, split: 0.0035, tone: [1, 1, 1], ...values }, null);
    },
  };
}

// Letters on a 2D canvas -> a rounded, liquid shape: how far every point is from the edge, blown up like a balloon.
export function relief(canvas, round) {
  const w = canvas.width, h = canvas.height, px = canvas.getContext('2d').getImageData(0, 0, w, h).data, far = 1e12, d = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < d.length; i++) { const a = px[i * 4 + 3] / 255; d[i] = a >= 1 ? far : a > 0 ? Math.max(0, a - 0.5) ** 2 : 0; }
  const pass = (len, at) => { let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20; for (let q = 0; q < len; q++) f[q] = d[at(q)]; for (let q = 1; q < len; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; } k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[at(q)] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let x = 0; x < w; x++) pass(h, (q) => q * w + x); for (let y = 0; y < h; y++) pass(w, (q) => y * w + q);
  let a = new Float32Array(w * h), b = new Float32Array(w * h); for (let i = 0; i < a.length; i++) { const k = Math.min(1, Math.sqrt(d[i]) / round); a[i] = Math.sqrt(1 - (1 - k) ** 2) * round; }
  for (let turn = 0; turn < 3; turn++) for (const [sx, sy] of [[1, w], [w, 1]]) { const r = Math.max(1, Math.round(round * 0.09)), len = sx === 1 ? w : h, lines = sx === 1 ? h : w; for (let l = 0; l < lines; l++) { let s = 0; const o = l * sy; for (let q = -r; q < len; q++) { if (q + r < len) s += a[o + (q + r) * sx]; if (q - r - 1 >= 0) s -= a[o + (q - r - 1) * sx]; if (q >= 0) b[o + q * sx] = s / (2 * r + 1); } } [a, b] = [b, a]; }
  const data = new Float32Array(w * h * 4); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; data[i * 4] = (a[i - 1] - a[i + 1]) / 2; data[i * 4 + 1] = (a[i + w] - a[i - w]) / 2; data[i * 4 + 2] = a[i] / round; data[i * 4 + 3] = px[i * 4 + 3] / 255; }
  return { data, w, h };
}

// ---- small maths ----
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, step = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// a turn that sends +x to `f` and +y as close to `u` as it can
export function face(f, u) {
  const x = unit(f), z = unit(cross(x, u)), y = cross(z, x), t = x[0] + y[1] + z[2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return q;
}
export const spin = (q, v) => { const [x, y, z, w] = q, a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };
export const both = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const about = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
export const blend = (a, b, k) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -k : k, q = [0, 1, 2, 3].map((i) => a[i] * (1 - k) + b[i] * s), l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
export function look(eye, at, angle, w, h, roll = 0, shift = [0, 0]) {
  const f = unit(sub(at, eye)); let r = unit(cross(f, [0, 1, 0])), u = cross(r, f); const c = Math.cos(roll), s = Math.sin(roll), r2 = add(mul(r, c), mul(u, s)); u = add(mul(u, c), mul(r, -s)); r = r2;
  const k = 1 / Math.tan((angle * Math.PI) / 360), n = 0.05, z = 200, a = (z + n) / (n - z), b = (2 * z * n) / (n - z), kx = (k * h) / w, t = [-dot(r, eye), -dot(u, eye), dot(f, eye)];
  const col = (i) => [kx * r[i] + shift[0] * f[i], k * u[i] + shift[1] * f[i], -a * f[i], f[i]];
  return { vp: new Float32Array([...col(0), ...col(1), ...col(2), kx * t[0] - shift[0] * t[2], k * t[1] - shift[1] * t[2], a * t[2] + b, -t[2]]), eye, px: (k * h) / 2, shift, right: r, up: u, f,
    // the place `far` in front of the camera that shows up at a point of the picture, and how big one picture point is there
    at(x, y, far) { const m = far / ((k * h) / 2); return { p: add(add(eye, mul(f, far)), add(mul(r, (x - w / 2 - (shift[0] * w) / 2) * m), mul(u, (h / 2 - y - (shift[1] * h) / 2) * m))), m }; } };
}
// Something that wants to follow `aim(t)` but has weight: a spring, worked out once for the whole film.
export function spring(aim, seconds, hz, damp, kicks = []) {
  const rate = 480, n = Math.ceil(seconds * rate) + 2, k = (2 * Math.PI * hz) ** 2, c = 2 * damp * 2 * Math.PI * hz, out = new Float32Array(n), dt = 1 / rate; let x = aim(0), v = 0;
  for (let i = 0; i < n; i++) { const t = i * dt; for (const [at, push] of kicks) if (t >= at && t - dt < at) v += push; v += ((aim(t) - x) * k - v * c) * dt; x += v * dt; out[i] = x; }
  return (t) => { const p = clamp(t * rate, 0, n - 1.001), i = p | 0; return mix(out[i], out[i + 1], p - i); };
}
// a smooth line through [time, value] points
export const curve = (keys) => { // never swings past a point it was given
  const run = (i) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0] || 1), m = keys.map((_, i) => { if (keys.length < 2) return 0; if (i === 0) return run(0); if (i === keys.length - 1) return run(i - 1); const a = run(i - 1), b = run(i); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  return (u) => { if (u <= keys[0][0]) return keys[0][1]; if (u >= keys.at(-1)[0]) return keys.at(-1)[1]; let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], h = b[0] - a[0] || 1, k = clamp((u - a[0]) / h), k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a[1] + (k3 - 2 * k2 + k) * m[i] * h + (3 * k2 - 2 * k3) * b[1] + (k3 - k2) * m[i + 1] * h; };
};
