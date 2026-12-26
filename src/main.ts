import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import './style.css';
import { City, type CityIndex } from './city';
import { Sky, WEATHERS, type TimeOfDay, type Weather } from './sky';
import { setTextureQuality } from './textures';
import { loadCar } from './carModel';
import { loadMoves } from './figure';
import { DT, Game } from './game';
import { load } from './save';
import { NEXIAS } from './specs';

const $ = (id: string) => document.getElementById(id)!, params = new URLSearchParams(location.search), save = load();
const touch = matchMedia('(pointer: coarse)').matches || params.has('touch'), q = params.get('q') ?? save.settings.quality, hq = q === 'auto' ? !touch : q !== 'low', VIEW = hq ? 1100 : 480; document.body.classList.toggle('touch', touch);
const frame = () => new Promise<void>((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f)); setTimeout(f, 120); });
async function progress(f: number, what: string) { $('bar').style.transform = `scaleX(${f})`; if ($('what').textContent !== what) { $('what').textContent = what; performance.mark(what); await frame(); } }

async function boot() {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.info.autoReset = false; $('view').append(renderer.domElement); setTextureQuality(hq ? 1 : 0.5, Math.min(hq ? 16 : 4, renderer.capabilities.getMaxAnisotropy()));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, 0.12, VIEW + 500), sky = new Sky(scene, renderer, VIEW, hq ? 4096 : 1024, hq); await progress(0.03, 'Loading the map of Andijan');
  const asked = params.get('car'), firstCar = NEXIAS.some((c) => c.id === asked) ? asked! : '', id = firstCar || save.cars[Math.min(save.current, save.cars.length - 1)].id; let carP = 0; const carReady = loadCar(`${id}-${hq ? 'high' : 'low'}`, (f) => (carP = f)); carReady.catch(() => {}); loadMoves().catch(() => {}); // a failure is reported where it is awaited
  const [ix] = await Promise.all([fetch('./city/index.json').then((r) => { if (!r.ok) throw new Error(`city map: ${r.status}`); return r.json() as Promise<CityIndex>; }), RAPIER.init()]); await progress(0.12, 'Building the streets'); const city = new City(ix, hq, VIEW); scene.add(city.group); performance.mark('- city made');
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT; city.usePhysics(RAPIER, world);
  // --- picture: glow at night and a photo-like finish on good computers
  let quality = 1, dtNow = 0.016; const composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.42, 0.55, 1.05); composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  const draw = (dt: number) => { dtNow = dt; renderer.info.reset(); if (hq && (sky.night > 0.12 || sky.now.rain > 0.5)) composer.render(dtNow); else renderer.render(scene, camera); };
  const resize = () => { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, hq ? 1.75 : 1.25) * quality; renderer.setPixelRatio(pr); renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }; addEventListener('resize', resize); resize();
  const g = new Game({ renderer, scene, camera, sky, city, R: RAPIER, world, hq, touch, save, draw, firstCar, reload: () => location.reload() }); if ((params.get('time') as TimeOfDay) in { day: 1, sunset: 1, night: 1 }) g.setTime(params.get('time') as TimeOfDay); if ((params.get('weather') as Weather) in WEATHERS) sky.setWeather(params.get('weather') as Weather, true);
  performance.mark('- game made'); await city.preload(g.me, hq ? 620 : 380, (f) => void progress(0.15 + f * 0.6, 'Building the streets')); await progress(0.78 + carP * 0.08, 'Washing the Nexia'); await carReady; await g.car!.model.loaded; await progress(0.9, 'Waking up the traffic'); await g.fleet.loaded.catch((e) => console.warn(e));

  // --- garage on the title page
  const picks = [...document.querySelectorAll<HTMLButtonElement>('[data-car]')], showCar = (busy = '') => { const own = g.mine?.info.low ? g.mine.state.id : ''; for (const b of picks) { b.setAttribute('aria-pressed', String(b.dataset.car === own)); b.classList.toggle('busy', b.dataset.car === busy); } $('garage').hidden = !own; }; for (const b of picks) b.addEventListener('click', () => { showCar(b.dataset.car); void g.setCar(b.dataset.car!).then((ok) => { $('garageNote').textContent = ok ? '' : 'That car could not be loaded. Check the connection and try again.'; showCar(); }); }); showCar();
  let last = performance.now(), slow = 0, trial = 0, before = 0, fixed = false, frames = 0, fpsT = last; g.simulate(0.016, last); await progress(0.95, 'Starting the engine'); await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 15000))]); performance.mark('shaders'); g.render(0.016, last); performance.mark('first picture'); await progress(1, 'Ready');
  renderer.setAnimationLoop((now) => {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; g.frame(dt, now); if (g.map.open || g.menu.open) { frames = 0; fpsT = now; return; }
    if (++frames && now - fpsT > 1000) { g.fps = (frames * 1000) / (now - fpsT); frames = 0; fpsT = now; slow = g.playing && g.fps < 40 && !document.hidden ? slow + 1 : 0; if (trial > 0 && --trial === 0 && g.fps < before * 1.1) { quality += 0.15; fixed = true; resize(); } if (slow >= 3 && quality > 0.55 && !fixed && !trial) { quality -= 0.15; slow = 0; before = g.fps; trial = 4; resize(); } } // a slower graphics card gets a smaller picture, but only if that really helps
  });
  const start = $('start') as HTMLButtonElement; start.disabled = false; start.textContent = save.stats.minutes > 1 ? 'Go on' : 'Drive'; start.focus(); document.body.classList.add('ready'); start.addEventListener('click', () => { g.start(); start.blur(); if (touch) document.documentElement.requestFullscreen?.().catch(() => {}); }); Object.assign(window, { game: g });
}
boot().catch((e) => { console.error(e); $('what').textContent = `Could not start: ${e.message ?? e}`; document.body.classList.add('failed'); });
