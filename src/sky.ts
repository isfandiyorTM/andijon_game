import * as T from 'three';

export type TimeOfDay = 'day' | 'sunset' | 'night';
export const HOURS: Record<TimeOfDay, number> = { day: 11, sunset: 18.55, night: 22.5 };
type C3 = [number, number, number];
interface Look { h: number; sunColor: C3; sunPower: number; top: C3; mid: C3; horizon: C3; ground: C3; env: number; fog: C3; near: number; exposure: number; hemi: number; stars: number; disc: number; night: number }
const c = (hex: number): C3 => { const q = new T.Color(hex); return [q.r, q.g, q.b]; };
const NIGHT = { sunColor: c(0x9db8ff), sunPower: 0.24, top: c(0x04060e), mid: c(0x0a1020), horizon: c(0x2a2632), ground: c(0x0a0a0c), env: 0.55, fog: c(0x14141d), near: 60, exposure: 1.15, hemi: 0.16, stars: 1, disc: 0, night: 1 };
const DAY = { sunColor: c(0xfff1dc), sunPower: 3.4, top: c(0x2f6fb8), mid: c(0x7fb0dc), horizon: c(0xcfdde6), ground: c(0x8c8474), env: 0.75, fog: c(0xc7d5de), near: 160, exposure: 0.95, hemi: 0.35, stars: 0, disc: 1, night: 0 };
const GOLD = { sunColor: c(0xffa35c), sunPower: 3.0, top: c(0x35507f), mid: c(0xb98a86), horizon: c(0xffb877), ground: c(0x6d5a4c), env: 0.62, fog: c(0xe0a988), near: 90, exposure: 0.95, hemi: 0.25, stars: 0, disc: 1.3, night: 0.45 };
const DUSK = { sunColor: c(0xff8a5a), sunPower: 0, top: c(0x141d3a), mid: c(0x4a4560), horizon: c(0xb8705a), ground: c(0x2a2628), env: 0.55, fog: c(0x6b5560), near: 70, exposure: 1.05, hemi: 0.2, stars: 0.25, disc: 0.4, night: 0.8 };
const WARM = { ...DAY, sunColor: c(0xffd9ac), sunPower: 3.3, mid: c(0x90b2d0), horizon: c(0xe6dccb), fog: c(0xd8d3c6), near: 120 };
/** how the light looks through the day; the hours between are blended */
const LOOKS: Look[] = [{ h: 0, ...NIGHT }, { h: 5, ...NIGHT }, { h: 5.75, ...DUSK }, { h: 6.5, ...GOLD, night: 0.3 }, { h: 7.8, ...WARM }, { h: 9.5, ...DAY }, { h: 16, ...DAY }, { h: 17.5, ...WARM }, { h: 18.55, ...GOLD }, { h: 19.35, ...DUSK }, { h: 20.3, ...NIGHT }, { h: 24, ...NIGHT }];
export const WEATHERS = { clear: { cloud: 0.12, rain: 0, fog: 0, wind: 0.45 }, clouds: { cloud: 0.62, rain: 0, fog: 0.05, wind: 0.8 }, grey: { cloud: 0.95, rain: 0, fog: 0.25, wind: 0.6 }, rain: { cloud: 1, rain: 0.6, fog: 0.4, wind: 1.1 }, storm: { cloud: 1, rain: 1, fog: 0.55, wind: 2 }, fog: { cloud: 0.7, rain: 0, fog: 1, wind: 0.2 } };
export type Weather = keyof typeof WEATHERS;
export const WEATHER_NAME: Record<Weather, string> = { clear: 'Clear', clouds: 'Clouds', grey: 'Grey sky', rain: 'Rain', storm: 'Storm', fog: 'Fog' };

/** Sun, moon, clouds, mountains, fog, rain and the light they give. */
export class Sky {
  readonly sun = new T.DirectionalLight(0xffffff, 1); readonly hemi = new T.HemisphereLight(0xffffff, 0x8a7f6c, 0.3); readonly dir = new T.Vector3();
  /** hours, 0 to 24 */ clock = 9; /** game hours that pass in one real second (48 minutes a day) */ speed = 1 / 120;
  night = 0; weather: Weather = 'clear'; /** current amounts, moving slowly towards the chosen weather */ now = { ...WEATHERS.clear }; wet = 0; onThunder: (distance: number) => void = () => {};
  private dome: T.Mesh<T.SphereGeometry, T.ShaderMaterial>; private pmrem: T.PMREMGenerator; private env?: T.WebGLRenderTarget; private envKey = [-99, -99, -99]; private sunDir = new T.Vector3(); private flash = 0; private nextBolt = 5; private left = 240; private fog: T.Fog; private rain: T.LineSegments<T.BufferGeometry, T.ShaderMaterial>; private t = 0;

  constructor(private scene: T.Scene, private renderer: T.WebGLRenderer, private view: number, shadowSize: number, hq = true) {
    this.pmrem = new T.PMREMGenerator(renderer); this.fog = scene.fog = new T.Fog(0, 100, view);
    this.dome = new T.Mesh(new T.SphereGeometry(1, 32, 24), new T.ShaderMaterial({
      side: T.BackSide, depthTest: false, depthWrite: false, fog: false, defines: { OCT: hq ? 5 : 3 },
      uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, horizon: { value: new T.Color() }, ground: { value: new T.Color() }, sunDir: { value: this.sunDir }, sunColor: { value: new T.Color() }, stars: { value: 0 }, disc: { value: 1 }, cloud: { value: 0 }, haze: { value: 0 }, move: { value: new T.Vector2() }, light: { value: 1 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, horizon, ground, sunDir, sunColor; uniform float stars, disc, cloud, haze, light; uniform vec2 move;
        float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        float h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < OCT; i++) { s += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
        float ridge(vec2 q, float k){ float s = 0., a = .55; vec2 p = q * k; for (int i = 0; i < 5; i++) { s += a * (1. - abs(ns(p) * 2. - 1.)); p = p * 2.13 + 7.3; a *= .5; } return s; }
        void main(){ vec3 n = normalize(d); float y = n.y;
          vec3 c = mix(horizon, mid, smoothstep(0., .22, y)); c = mix(c, top, smoothstep(.15, .8, y)); c = mix(c, ground, smoothstep(-.06, -.4, y));
          float s = max(dot(n, sunDir), 0.); float clear = 1. - cloud * .85;
          vec3 q = floor(n * 190.); float r = h3(q); vec3 f = fract(n * 190.) - .5;
          c += stars * clear * step(.9965, r) * smoothstep(.35, .0, length(f)) * (.3 + h3(q + 3.)) * smoothstep(.02, .3, y);
          vec3 md = normalize(vec3(.4, .55, -.5)); float mn = max(dot(n, md), 0.); c += stars * clear * vec3(.85, .9, 1.) * (smoothstep(.99945, .9996, mn) * (1.1 + .5 * ns(n.xy * 160.)) + pow(mn, 220.) * .1);
          vec3 glow = sunColor * (pow(s, 1800.) * 14. + pow(s, 60.) * .28 + pow(s, 7.) * .13) * disc * step(-.02, y); c += glow * clear;
          if (y > .015) { vec2 p = n.xz / (y + .09) * 1.15 + move; float cover = mix(.78, .22, cloud); float a = fbm(p * 1.3), k = smoothstep(cover, cover + .32, a + .12 * fbm(p * 5.)); float shade = fbm(p * 1.3 + sunDir.xz * .16);
            vec3 lit = mix(horizon * 1.15 + sunColor * disc * (.25 + .5 * pow(s, 5.)), vec3(dot(horizon, vec3(.33))) * .72, clamp(cloud * .75 + (shade - .35) * .8, 0., 1.)); c = mix(c, lit, k * smoothstep(.015, .16, y) * .94); }
          { vec2 q2 = normalize(n.xz); float big = .35 + .65 * smoothstep(-.55, .8, dot(q2, normalize(vec2(.55, .83)))); float h1 = (.016 + .062 * ridge(q2, 2.7)) * big, h0 = (.006 + .03 * ridge(q2 + 3., 5.)) * big; vec3 far = mix(horizon, mid * .62 + vec3(.02, .03, .05) * light, .42 * (1. - haze)), near2 = mix(horizon, vec3(.24, .25, .24) * light, .4 * (1. - haze));
            float snow = smoothstep(.62, .8, y / max(h1, .001)) * smoothstep(.034, .05, h1) * (.6 + .4 * ns(q2 * 260. + y * 900.)); far = mix(far, mix(horizon, vec3(1.) * light, .55), snow * .75 * (1. - haze)); if (y > -.02) { c = mix(c, far, smoothstep(h1 + .0012, h1 - .0012, y) * (1. - haze * .9)); c = mix(c, near2, smoothstep(h0 + .001, h0 - .001, y) * (1. - haze)); } }
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -100; this.sun.castShadow = true; this.sun.shadow.mapSize.set(shadowSize, shadowSize); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    const r = hq ? 68 : 46; Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 460 }); this.shadowR = r;
    // rain: lines that fall through a box around the camera, moved entirely by the graphics card
    const n = hq ? 5200 : 1500, pos = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); pos.set([x, y, z, x, y + 10, z], i * 6); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    this.rain = new T.LineSegments(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cam: { value: new T.Vector3() }, k: { value: 0 }, tint: { value: new T.Color() }, lean: { value: 0 } }, vertexShader: 'uniform float t, lean; uniform vec3 cam; varying float a; void main(){ float up = step(5., position.y); vec3 s = vec3(position.x, position.y - up * 10., position.z) * vec3(34., 16., 34.); s.y -= t * 19. * (.9 + .2 * fract(position.x * 91.)); s.x += lean * s.y; vec3 p = mod(s - cam + vec3(17., 6., 17.), vec3(34., 16., 34.)) - vec3(17., 6., 17.) + cam; p.y += up * .5; p.x += up * .5 * lean; a = 1. - up * .7; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: 'uniform float k; uniform vec3 tint; varying float a; void main(){ gl_FragColor = vec4(tint, k * a); }' }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 5; scene.add(this.dome, this.sun, this.sun.target, this.hemi, this.rain);
  }
  private shadowR: number;
  /** jump to a time of day */
  set(time: TimeOfDay) { this.setClock(HOURS[time]); }
  setClock(h: number) { this.clock = ((h % 24) + 24) % 24; this.apply(true); }
  setWeather(w: Weather, atOnce = false) { this.weather = w; this.left = 200 + Math.random() * 260; if (atOnce) { this.now = { ...WEATHERS[w] }; this.wet = this.now.rain > 0 ? 1 : 0; this.apply(true); } }
  update(dt: number, cam: T.Vector3) {
    this.t += dt; this.clock = (this.clock + dt * this.speed) % 24; const want = WEATHERS[this.weather], k = 1 - Math.exp(-dt / 9); for (const q of ['cloud', 'rain', 'fog', 'wind'] as const) this.now[q] += (want[q] - this.now[q]) * k; this.wet += ((this.now.rain > 0.08 ? 1 : 0) - this.wet) * (1 - Math.exp(-dt / (this.now.rain > 0.08 ? 25 : 90)));
    if ((this.left -= dt) < 0) { const next: Record<Weather, Weather[]> = { clear: ['clear', 'clear', 'clouds', 'fog'], clouds: ['clear', 'clear', 'grey', 'clouds'], grey: ['rain', 'clouds', 'clear'], rain: ['grey', 'storm', 'clouds'], storm: ['rain', 'rain', 'grey'], fog: ['clear', 'clouds'] }; const l = next[this.weather]; this.setWeather(l[Math.floor(Math.random() * l.length)]); }
    if (this.now.rain > 0.8 && (this.nextBolt -= dt) < 0) { this.nextBolt = 5 + Math.random() * 16; this.flash = 1; const far = 0.4 + Math.random() * 3; setTimeout(() => this.onThunder(far), far * 900); } this.flash = this.flash > 0.01 ? this.flash * Math.exp(-dt * 7) : 0;
    const u = this.rain.material.uniforms; this.rain.visible = this.now.rain > 0.04; u.t.value = this.t % 1000; u.cam.value.copy(cam); u.k.value = this.now.rain * (0.12 + 0.2 * (1 - this.night)); u.lean.value = this.now.wind * 0.09; u.tint.value.setRGB(0.62, 0.68, 0.74).multiplyScalar(0.25 + 0.75 * (1 - this.night)); this.dome.material.uniforms.move.value.set(this.t * 0.0035 * this.now.wind, this.t * 0.0016 * this.now.wind); this.apply(false);
  }
  private apply(force: boolean) {
    let i = 1; while (LOOKS[i].h < this.clock && i < LOOKS.length - 1) i++; const A = LOOKS[i - 1], B = LOOKS[i], t = Math.min(1, (this.clock - A.h) / (B.h - A.h)), n = (k: 'sunPower' | 'env' | 'near' | 'exposure' | 'hemi' | 'stars' | 'disc' | 'night') => A[k] + (B[k] - A[k]) * t, w = this.now, u = this.dome.material.uniforms, night = (this.night = n('night'));
    const grey = Math.max(0, w.cloud - 0.35) / 0.65, dark = 1 - 0.42 * grey - 0.2 * w.rain, col = (o: T.Color, k: 'top' | 'mid' | 'horizon' | 'ground' | 'fog' | 'sunColor', g = 0.8) => { const a = A[k], b = B[k]; o.setRGB(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); const l = o.r * 0.3 + o.g * 0.59 + o.b * 0.11; o.lerp(new T.Color(l, l * 1.02, l * 1.05), grey * g); if (k !== 'sunColor') o.multiplyScalar(dark + this.flash * 1.5); return o; };
    for (const k of ['top', 'mid', 'horizon', 'ground'] as const) col(u[k].value, k); u.top.value.lerp(u.horizon.value, grey * 0.55); u.mid.value.lerp(u.horizon.value, grey * 0.5); col(u.sunColor.value, 'sunColor', 0.4); u.stars.value = n('stars'); u.disc.value = n('disc') * (1 - 0.9 * grey); u.cloud.value = w.cloud; u.haze.value = Math.min(1, w.fog * 1.1); u.light.value = 1 - 0.93 * night;
    const a = ((this.clock - 5.9) / 13.3) * Math.PI, up = Math.sin(a), day = this.clock > 5.6 && this.clock < 19.35; this.sunDir.set(Math.cos(a), up * 0.95, 0.5 * Math.max(0.35, up)).normalize(); if (!day) this.sunDir.y = Math.min(this.sunDir.y, -0.2);
    const d = day ? this.tmp.set(Math.cos(a), Math.max(0.13, up * 0.95), 0.5 * Math.max(0.35, up)).normalize() : this.tmp.set(0.4, 0.6, -0.5).normalize(); if (force || d.distanceToSquared(this.dir) > 1.2e-5) this.dir.copy(d); // small steps, so shadows do not crawl
    col(this.sun.color, 'sunColor', 0.4); const moon = this.clock > 19.35 ? Math.min(1, (this.clock - 19.35) / 0.8) : this.clock < 5.6 ? Math.min(1, (5.6 - this.clock) / 0.5) : 1; this.sun.intensity = (day ? n('sunPower') : NIGHT.sunPower * moon) * (1 - 0.86 * grey) + this.flash * 3; this.hemi.intensity = n('hemi') * (1 + 0.8 * grey * (1 - night)); this.renderer.toneMappingExposure = n('exposure');
    col(this.fog.color, 'fog'); const f = w.fog; this.fog.near = n('near') * (1 - 0.8 * f); this.fog.far = this.view * (1 - 0.62 * f ** 1.5); this.scene.environmentIntensity = n('env') * (1 + this.flash);
    const key = [this.clock, w.cloud, w.fog + w.rain]; if (force || Math.abs(key[0] - this.envKey[0]) > 0.14 || Math.abs(key[1] - this.envKey[1]) > 0.08 || Math.abs(key[2] - this.envKey[2]) > 0.12) { this.envKey = key; this.bake(); }
  }
  private tmp = new T.Vector3(); private box = new T.Scene();
  /** light the world (and the car paint) with this sky */
  private bake() { const u = this.dome.material.uniforms, disc = u.disc.value; u.disc.value = disc * 0.25; this.box.add(this.dome); const old = this.env; this.env = this.pmrem.fromScene(this.box, 0, 0.1, 10); this.scene.add(this.dome); u.disc.value = disc; this.scene.environment = this.env.texture; old?.dispose(); }

  /** keep the shadow area centred just ahead of the car, snapped to texels so shadows do not shimmer */
  follow(p: T.Vector3) {
    const step = ((this.shadowR * 2) / this.sun.shadow.mapSize.x) * 8; this.sun.target.position.set(Math.round(p.x / step) * step, 0, Math.round(p.z / step) * step); this.sun.position.copy(this.sun.target.position).addScaledVector(this.dir, 220);
  }
}
