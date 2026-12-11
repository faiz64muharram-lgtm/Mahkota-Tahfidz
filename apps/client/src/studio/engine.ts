// Mesin render WebGL2 bersama untuk studio karakter dan cinematic.
import type { Node, Surface } from '../character/buildCharacter.ts';
import { vertexNormals, type Mesh } from './geometry.ts';
import type { Mat4 } from './math.ts';

export const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
uniform mat4 uModel, uViewProj, uLightViewProj;
out vec3 vWorld, vNormal, vLocal; out vec4 vLight;
void main(){ vec4 w = uModel*vec4(aPos,1.0); vWorld=w.xyz; vLocal=aPos; vNormal=mat3(uModel)*aNormal;
  vLight=uLightViewProj*w; gl_Position=uViewProj*w; }`;

export const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vWorld, vNormal, vLocal; in vec4 vLight; out vec4 outColor;
uniform vec3 uColor, uEye, uKey, uRim; uniform float uRough, uSpec, uSheen; uniform int uKind;
uniform sampler2DShadow uShadow; uniform sampler2D uTex; uniform vec4 uRect;
uniform vec3 uFogColor; uniform float uFog, uClipY;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
float shadow(){
  vec3 p = vLight.xyz/vLight.w*0.5+0.5; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.) return 1.0;
  // 9 sampel; filter LINEAR pada sampler pembanding sudah menghaluskan tiap sampel (hemat untuk HP).
  float s=0.0; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) s+=texture(uShadow, vec3(p.xy+vec2(x,y)*1.6/1024.0, p.z-0.004));
  return s/9.0; }
void main(){
  if(vWorld.y < uClipY) discard; // bagian tubuh yang tertutup bodi mobil
  if(uKind==3 && dot(normalize(vWorld.xz+1e-4), normalize(uEye.xz)) > 0.15) discard; // buka dinding di depan kamera
  if(uKind==4){ // cahaya lembut tembus pandang: memudar ke atas; uRough = kekuatan
    float a = uRough*clamp(1.0 - vLocal.y/1.6, 0.0, 1.0); outColor = vec4(uColor*a, a); return; }
  if(uKind==5){ // papan bertekstur (mading, papan juara): gambar dari canvas, ditempel di bidang tegak
    vec2 uv = (vWorld.xy - uRect.xy) / uRect.zw; uv.y = 1.0 - uv.y;
    vec3 t = texture(uTex, uv).rgb; t *= 0.9 + 0.1*shadow();
    outColor = vec4(t, 1.0); return; }
  vec3 albedo = pow(uColor, vec3(2.2));
  if(uKind==1){ // kotak-kotak sarung
    float a = atan(vLocal.x, vLocal.z)*0.17;
    float u = step(0.72, fract(a*17.0)), v = step(0.72, fract(vLocal.y*17.0));
    float thin = max(step(0.94, fract(a*17.0+0.38)), step(0.94, fract(vLocal.y*17.0+0.38)));
    albedo = mix(albedo, albedo*0.35, (u+v)*0.5); albedo = mix(albedo, vec3(0.55,0.42,0.18), thin*0.55); }
  if(uKind==2){ // lantai: bintang delapan
    float r = length(vWorld.xz); vec2 q = vWorld.xz; vec2 q45 = vec2(q.x+q.y, q.y-q.x)*0.7071;
    float star = min(max(abs(q.x),abs(q.y)), max(abs(q45.x),abs(q45.y)));
    float lines = (1.0-smoothstep(0.006,0.012,abs(star-0.86))) + (1.0-smoothstep(0.004,0.009,abs(r-1.28))) + (1.0-smoothstep(0.004,0.009,abs(r-1.36)));
    albedo = mix(albedo, vec3(0.52,0.37,0.12), clamp(lines,0.0,1.0)); }
  vec3 N = normalize(vNormal), V = normalize(uEye - vWorld); if(dot(N,V)<0.0) N=-N;
  if(uSheen>0.0) albedo *= 0.955 + 0.09*hash(floor(vLocal*420.0)); // serat kain halus
  float nl = dot(N,uKey), s = shadow();
  vec3 ambient = mix(vec3(0.17,0.15,0.13), vec3(0.42,0.49,0.55), N.y*0.5+0.5);
  vec3 diffuse = albedo*(ambient + vec3(1.55,1.4,1.2)*clamp((nl+0.18)/1.18,0.0,1.0)*s);
  vec3 H = normalize(uKey+V); float spec = pow(max(dot(N,H),0.0), mix(96.0,6.0,uRough))*uSpec*s;
  float edge = pow(1.0-max(dot(N,V),0.0), 3.0);
  vec3 col = diffuse + vec3(spec) + edge*(max(dot(N,uRim),0.0)*vec3(0.45,0.8,0.65) + uSheen*albedo*0.8);
  col = (col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  col = mix(col, uFogColor, 1.0 - exp(-uFog*max(0.0, distance(uEye, vWorld) - 25.0)));
  float fade = uKind==2 ? 1.0-smoothstep(1.7,2.35,length(vWorld.xz)) : 1.0;
  outColor = vec4(pow(clamp(col,0.0,1.0), vec3(1.0/2.2))*fade, fade); }`;

export const DEPTH_FS = `#version 300 es
precision highp float; void main(){}`;

export const SURFACE: Record<Surface, [rough: number, spec: number, sheen: number]> = {
  cloth: [0.9, 0.03, 0.22], skin: [0.65, 0.07, 0.05], leather: [0.45, 0.22, 0],
  gold: [0.22, 0.9, 0], hair: [0.55, 0.12, 0], gloss: [0.12, 0.55, 0],
};

export interface GpuMesh { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number; color: number[]; mat: number[]; kind: number; node: Node;
  /** Hanya kind 5: tekstur dan petak dunia (x0, y0, lebar, tinggi; lebar negatif = cermin) untuk memetakan gambar. */
  tex?: WebGLTexture; rect?: number[]; }

export const hexToRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export const SHADOW_SIZE = 1024;

export function createEngine(gl: WebGL2RenderingContext) {
  function link(fs: string) {
    const p = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }
  const program = link(FS), depth = link(DEPTH_FS);

  const shadowMap = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const shadowFbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // Tekstur kosong supaya unit 1 selalu valid.
  const blank = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, blank);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 40, 40, 255]));
  gl.bindTexture(gl.TEXTURE_2D, null);
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');

  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const loc = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
    return uniforms.get(name)!;
  };
  const depthModel = gl.getUniformLocation(depth, 'uModel');

  function upload(mesh: Mesh, color: string, surface: Surface, kind: number, node: Node): GpuMesh {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers = [mesh.positions, vertexNormals(mesh)].map((data, i) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
      return b;
    });
    const index = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buffers: [...buffers, index], count: mesh.indices.length, color: hexToRgb(color), mat: SURFACE[surface], kind, node };
  }
  /** Papan bertekstur: gambar dari canvas ditempel pada bidang tegak (rect = x0, y0, lebar, tinggi di dunia). */
  function uploadSign(mesh: Mesh, rect: number[]): GpuMesh {
    const m = upload(mesh, '#ffffff', 'cloth', 5, 'root');
    m.tex = gl.createTexture()!; m.rect = rect;
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([60, 60, 60, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return m;
  }
  function setSignImage(m: GpuMesh, source: TexImageSource) {
    if (!m.tex) return;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }
  const free = (list: GpuMesh[]) => list.forEach((m) => { m.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(m.vao); if (m.tex) gl.deleteTexture(m.tex); });

  function draw(list: GpuMesh[], matrices: (n: Node) => Mat4, colorPass: boolean) {
    const modelLoc = colorPass ? loc('uModel') : depthModel;
    for (const m of list) {
      gl.uniformMatrix4fv(modelLoc, false, matrices(m.node));
      if (colorPass) {
        gl.uniform3fv(loc('uColor'), m.color);
        gl.uniform1f(loc('uRough'), m.mat[0]!); gl.uniform1f(loc('uSpec'), m.mat[1]!); gl.uniform1f(loc('uSheen'), m.mat[2]!);
        gl.uniform1i(loc('uKind'), m.kind);
        if (m.tex && m.rect) {
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.uniform4fv(loc('uRect'), m.rect);
          gl.activeTexture(gl.TEXTURE0);
        }
      }
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    }
  }

  function beginShadow(lightViewProj: Mat4) {
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(depth);
    gl.uniformMatrix4fv(gl.getUniformLocation(depth, 'uViewProj'), false, lightViewProj);
  }

  function beginColor(o: {
    width: number; height: number; viewProj: Mat4; lightViewProj: Mat4;
    eye: number[]; key: number[]; rim: number[]; fog?: number; fogColor?: number[];
  }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, o.width, o.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowMap);
    gl.uniform1i(loc('uShadow'), 0); gl.uniform1i(loc('uTex'), 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blank); gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(loc('uViewProj'), false, o.viewProj);
    gl.uniformMatrix4fv(loc('uLightViewProj'), false, o.lightViewProj);
    gl.uniform3fv(loc('uEye'), o.eye); gl.uniform3fv(loc('uKey'), o.key); gl.uniform3fv(loc('uRim'), o.rim);
    gl.uniform1f(loc('uFog'), o.fog ?? 0); gl.uniform3fv(loc('uFogColor'), o.fogColor ?? [0, 0, 0]);
    setClip(-1000);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  const setClip = (y: number) => gl.uniform1f(loc('uClipY'), y);

  /** Dipakai setelah semua benda padat. Tidak menulis depth agar lapisan cahaya tidak saling menutup. */
  function drawGlow(mesh: GpuMesh, matrix: Mat4, alpha: number) {
    gl.depthMask(false);
    gl.uniformMatrix4fv(loc('uModel'), false, matrix);
    gl.uniform3fv(loc('uColor'), mesh.color);
    gl.uniform1f(loc('uRough'), alpha); gl.uniform1i(loc('uKind'), 4);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
  }

  return { upload, uploadSign, setSignImage, free, draw, drawGlow, beginShadow, beginColor, setClip };
}
