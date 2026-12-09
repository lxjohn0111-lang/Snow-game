// Sky dome, lighting rig, time of day, blizzard weather and GPU snowfall.
import * as THREE from 'three';
import { dotTex } from './textures.js';
import { lerp, clamp, smoothstep } from '../util.js';

const KEYS = [ // t, zenith, horizon, sun colour, sun intensity, hemi intensity, fog
  [0.00, '#7f95c4', '#efc6b4', '#ffd2b0', 1.1, 0.75, '#d3c6cd'],
  [0.12, '#7fa3d6', '#d9e4f1', '#fff1de', 1.75, 0.95, '#c5d2e2'],
  [0.55, '#7aa0d4', '#d4e2f0', '#fff6ea', 1.9, 1.0, '#c3d0e0'],
  [0.78, '#5d6fa6', '#f1b48a', '#ffb070', 1.3, 0.8, '#c3b4b6'],
  [0.90, '#2c3768', '#8a6a8a', '#c58aa0', 0.55, 0.5, '#5a5a7a'],
  [1.00, '#0d1633', '#25365a', '#8fa6d8', 0.32, 0.32, '#22304c'],
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
const _sr = new THREE.Vector3(), _su = new THREE.Vector3(), _sp = new THREE.Vector3();
function sampleKeys(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  const col = (ia) => _c1.set(a[ia]).lerp(_c2.set(b[ia]), f).clone();
  return { zen: col(1), hor: col(2), sun: col(3), sunI: lerp(a[4], b[4], f), hemiI: lerp(a[5], b[5], f), fog: col(6) };
}

export class Atmosphere {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.time01 = 0.08; // dawn
    this.storm = 0;     // 0..1 blizzard intensity
    this.wind = new THREE.Vector3(1, 0, 0.3);
    this.windAccum = new THREE.Vector3();
    this.fallAccum = 0;
    this.indoor = 0;

    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uStorm: { value: 0 }, uFog: { value: new THREE.Color() }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uStorm; uniform vec3 uFog; uniform float uTime; varying vec3 vDir;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 d = normalize(vDir); float y = max(d.y, 0.0);
          vec3 col = mix(uHor, uZen, pow(y, 0.55));
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(s, 64.0)*0.6 + pow(s, 6.0)*0.18) * (1.0-uStorm);
          vec2 cp = d.xz/(d.y+0.25)*2.0 + vec2(uTime*0.01, 0.0);
          float cl = n(cp)*0.6 + n(cp*2.3)*0.3 + n(cp*5.1)*0.1;
          col = mix(col, mix(uHor*1.05, vec3(1.0), 0.25), smoothstep(0.45, 0.85, cl) * 0.55 * smoothstep(0.0, 0.25, d.y));
          col = mix(col, uFog, clamp(uStorm*0.92 + (1.0 - smoothstep(-0.02, 0.18, d.y))*0.85, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0); }`
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), skyMat);
    this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    scene.add(this.sky);

    // lights
    this.hemi = new THREE.HemisphereLight(0xdde9ff, 0x8d9ab3, 1.4);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff3e0, 2.2);
    this.sun.castShadow = quality !== 'low';
    const sm = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    const S = 30;
    Object.assign(this.sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 120 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    scene.add(this.sun); scene.add(this.sun.target);
    this.fog = new THREE.FogExp2(0xcfdbe8, 0.016);
    scene.fog = this.fog;

    // snowfall (GPU-animated, wraps around camera)
    this.flakes = this.makeFlakes(quality === 'low' ? 4000 : 9000, new THREE.Vector3(46, 26, 46), 0.09, 0.95);
    this.bokeh = this.makeFlakes(260, new THREE.Vector3(9, 6, 9), 0.32, 0.32);
    scene.add(this.flakes); scene.add(this.bokeh);
    this.sunDir = new THREE.Vector3();
  }
  makeFlakes(n, box, size, alpha) {
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random(); pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random(); rnd[i] = Math.random(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uMap: { value: dotTex() }, uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uWind: { value: new THREE.Vector3() }, uFall: { value: 0 }, uTime: { value: 0 }, uSize: { value: size }, uDensity: { value: 0.5 }, uAlpha: { value: alpha }, uTint: { value: new THREE.Color(1, 1, 1) }, uPR: { value: 1 } },
      vertexShader: `attribute float rnd; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uWind; uniform float uFall; uniform float uTime; uniform float uSize; uniform float uDensity; uniform float uPR;
        varying float vA;
        void main(){
          vec3 p = position*uBox;
          float sp = 0.6 + rnd*0.8;
          p += uWind*sp;
          p.y -= uFall*sp;
          p.x += sin(uTime*1.3 + rnd*40.0)*0.35; p.z += cos(uTime*1.1 + rnd*30.0)*0.35;
          p = mod(p - uCam + uBox*0.5, uBox) + uCam - uBox*0.5;
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_Position = projectionMatrix*mv;
          float d = -mv.z;
          gl_PointSize = uSize*uPR*(320.0/max(d,0.1))*(0.6+rnd*0.8);
          float edge = 1.0 - smoothstep(uBox.x*0.32, uBox.x*0.5, length(p.xz-uCam.xz));
          vA = step(rnd, uDensity)*edge*smoothstep(0.15, 1.2, d);
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uAlpha; uniform vec3 uTint; varying float vA;
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord); float a = t.a*vA*uAlpha; if(a<0.01) discard; gl_FragColor = vec4(uTint, a); }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }
  // stormy: 0..1, indoor: 0..1 (sheltered), camera position
  update(dt, time, camPos, pixelRatio) {
    const k = sampleKeys(this.time01);
    const st = this.storm;
    const grey = new THREE.Color('#aebccb');
    const fogCol = k.fog.clone().lerp(grey.clone().multiplyScalar(Math.max(0.35, k.hemiI / 1.5)), st * 0.85);
    // sun
    const ang = lerp(-0.15, Math.PI + 0.15, clamp(this.time01 / 0.92, 0, 1));
    this.sunDir.set(Math.cos(ang) * 0.75, Math.max(0.12, Math.sin(ang)) * 0.9 + 0.12, 0.45).normalize();
    // follow the camera, but only in whole shadow-map texels: a shadow map sliding by fractions of a texel
    // makes every shadow edge on the ground crawl and shimmer as you walk
    const sd = this.sunDir, sh = this.sun.shadow;
    const texel = (sh.camera.right - sh.camera.left) / sh.mapSize.x;
    _sr.set(0, 1, 0).cross(sd).normalize(); _su.copy(sd).cross(_sr).normalize();
    const a = Math.round(camPos.dot(_sr) / texel) * texel, b = Math.round(camPos.dot(_su) / texel) * texel, c = camPos.dot(sd);
    _sp.copy(_sr).multiplyScalar(a).addScaledVector(_su, b).addScaledVector(sd, c);
    this.sun.target.position.copy(_sp);
    this.sun.position.copy(_sp).addScaledVector(sd, 70);
    this.sun.color.copy(k.sun);
    this.sun.intensity = k.sunI * (1 - st * 0.75);
    this.hemi.color.copy(k.zen).lerp(new THREE.Color('#ffffff'), 0.45);
    this.hemi.groundColor.set('#6f7f9e').multiplyScalar(Math.min(1, k.hemiI));
    this.hemi.intensity = k.hemiI * (1 + st * 0.1);
    // fog
    const dens = 0.013 + st * 0.075 + (1 - this.indoor) * 0 + Math.max(0, this.time01 - 0.85) * 0.03;
    this.fog.density = lerp(this.fog.density, this.indoor > 0.6 ? Math.min(dens, 0.03) : dens, 1 - Math.exp(-2 * dt));
    this.fog.color.copy(fogCol);
    const u = this.sky.material.uniforms;
    u.uZen.value.copy(k.zen); u.uHor.value.copy(k.hor); u.uSunDir.value.copy(this.sunDir); u.uSunCol.value.copy(k.sun); u.uStorm.value = st; u.uFog.value.copy(fogCol); u.uTime.value = time;
    this.sky.position.copy(camPos);
    // wind
    const gust = 1 + Math.sin(time * 0.7) * 0.3 + Math.sin(time * 2.3) * 0.15;
    const windSpeed = (1.2 + st * 9) * gust;
    const wdir = new THREE.Vector3(Math.cos(time * 0.03), 0, Math.sin(time * 0.03) * 0.5 + 0.35).normalize();
    this.wind.copy(wdir).multiplyScalar(windSpeed);
    this.windAccum.addScaledVector(this.wind, dt);
    this.fallAccum += dt * (1.1 + st * 1.5);
    for (const f of [this.flakes, this.bokeh]) {
      const m = f.material.uniforms;
      m.uCam.value.copy(camPos); m.uWind.value.copy(this.windAccum); m.uFall.value = this.fallAccum; m.uTime.value = time; m.uPR.value = pixelRatio;
      m.uDensity.value = clamp((0.35 + st * 0.65) * (1 - this.indoor * 0.97), 0, 1);
      const night = smoothstep(0.8, 1.0, this.time01);
      m.uTint.value.setRGB(1 - night * 0.5, 1 - night * 0.45, 1 - night * 0.3);
    }
    this.bokeh.material.uniforms.uDensity.value *= 0.7;
    return { fogColor: fogCol, night: smoothstep(0.82, 1.0, this.time01) };
  }
  isNight() { return this.time01 > 0.85; }
}
