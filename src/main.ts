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
import { loadMoves } from './figure';
import { DT, Game } from './game';
import { load } from './save';
import { CARS, carInfo } from './specs';
import { Garage } from './garage';
import { downloadButton, fullOnFirstTouch, goFull, worker } from './app';

/** graphics inside the processor (most office laptops) get the lighter picture by themselves; Settings can change it */
function strong() { try { const g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), e = g?.getExtension('WEBGL_debug_renderer_info'), n = g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; g?.getExtension('WEBGL_lose_context')?.loseContext(); return !/Intel(?!.*Arc)|Radeon\(TM\) Graphics|Radeon Graphics|SwiftShader|llvmpipe|Basic Render/i.test(n); } catch { return true; } }
const $ = (id: string) => document.getElementById(id)!, params = new URLSearchParams(location.search), save = load();
const touch = matchMedia('(pointer: coarse)').matches || params.has('touch'), q = params.get('q') ?? save.settings.quality, hq = q === 'auto' ? !touch && strong() : q !== 'low', VIEW = hq ? 1100 : 480; document.body.classList.toggle('touch', touch);
const frame = () => new Promise<void>((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f)); setTimeout(f, 120); });
async function progress(f: number, what: string) { $('bar').style.transform = `scaleX(${f})`; if ($('what').textContent !== what) { $('what').textContent = what; performance.mark(what); await frame(); } }

fullOnFirstTouch(); downloadButton(); addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); }); // laptops with a touch screen get the buttons when a finger is used

async function boot() {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.info.autoReset = false; $('view').append(renderer.domElement); setTextureQuality(hq ? 1 : 0.5, Math.min(hq ? 16 : 4, renderer.capabilities.getMaxAnisotropy()));
  let quality = 1, stale = false, resizeCity = () => {}; const ratio = () => Math.min(devicePixelRatio, hq ? 1.75 : 1.25) * quality, resize = () => { renderer.setPixelRatio(ratio()); renderer.setSize(innerWidth, innerHeight); resizeCity(); }; addEventListener('resize', resize); resize(); await progress(0.02, 'Opening the garage');

  // --- the garage comes first: it is there while the city still loads
  const asked = params.get('car'), garage = new Garage(renderer, hq, (id) => save.cars.find((c) => c.id === id)!); let place: 'garage' | 'city' = 'garage', g: Game | null = null, going = false; await garage.load(CARS.some((c) => c.id === asked) ? asked! : save.cars[save.current].id);
  const strip = $('garage'), start = $('start') as HTMLButtonElement, picks = CARS.map((c, i) => { const b = document.createElement('button'); b.dataset.car = c.id; b.textContent = c.name; b.addEventListener('click', () => choose(i)); strip.append(b); return b; });
  const sheet = () => { const c = garage.car; $('gName').textContent = c.name; $('gFacts').textContent = `${c.hp} hp · ${c.top} km/h · ${c.drive === 'r' ? 'rear' : 'front'}-wheel drive`; $('garageNote').textContent = ''; picks.forEach((b, i) => b.setAttribute('aria-pressed', String(i === garage.at))); const b = picks[garage.at]; strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }, choose = (i: number) => { if (going || place !== 'garage') return; garage.select(i); sheet(); }; sheet();
  $('gPrev').addEventListener('click', () => choose(garage.at - 1)); $('gNext').addEventListener('click', () => choose(garage.at + 1)); start.addEventListener('click', () => { goFull(); void drive(); });
  addEventListener('keydown', (e) => { if (place !== 'garage' || going || !$('getBox').hidden || e.ctrlKey || e.metaKey || e.altKey) return; const d = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code]; if (d) choose(garage.at + d); else if (e.code === 'Enter' && !(e.target as HTMLElement).closest?.('button, a')) start.click(); });
  { const v = renderer.domElement; let id = -1, x = 0, y = 0, far = 0; v.addEventListener('pointerdown', (e) => { if (place !== 'garage' || id >= 0) return; id = e.pointerId; x = e.clientX; y = e.clientY; far = 0; v.setPointerCapture(id); }); v.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dx = e.clientX - x, dy = e.clientY - y; far += Math.abs(dx) + Math.abs(dy); x = e.clientX; y = e.clientY; if (place === 'garage' && !going) garage.turn(dx, dy); }); for (const t of ['pointerup', 'pointercancel']) v.addEventListener(t, (e) => { if ((e as PointerEvent).pointerId !== id) return; id = -1; if (t === 'pointerup' && far < 8 && place === 'garage') { const i = garage.pick(x, y); if (i >= 0 && i !== garage.at) choose(i); } }); }
  /** starter, door up, out into the street; quick = without the drive through the garage (for tests) */
  const drive = async (quick = false) => {
    if (going || !g || place !== 'garage') return false; going = true; document.body.classList.add('leaving'); g.sound.start(); g.sound.pause(false); g.sound.door(); setTimeout(() => g?.sound.starter(), 250); setTimeout(() => g?.sound.roller(), 500); const dark = $('fade').classList, out = quick ? Promise.resolve() : Promise.race([garage.leave(), new Promise((r) => setTimeout(r, 6000))]).then(async () => { dark.add('go'); await new Promise((r) => setTimeout(r, 420)); });
    const [ok] = await Promise.all([g.fromGarage(garage.car.id), out]); if (ok) { place = 'city'; slow = trial = 0; fixed = false; g.start(); g.frame(0.016, performance.now()); } else { garage.enter(garage.car.id); $('garageNote').textContent = 'That car could not be loaded. Check the internet connection and try again.'; } document.body.classList.remove('leaving'); dark.remove('go'); start.blur(); going = false; return ok;
  };
  const back = (id: string) => { garage.enter(id); place = 'garage'; sheet(); };
  let last = performance.now(), slow = 0, trial = 0, before = 0, fixed = false, frames = 0, fpsT = last, pad: boolean[] = [];
  /** a slower graphics card gets a smaller picture, but only if that really helps */
  const measure = (now: number, on: boolean) => {
    if (++frames && now - fpsT > 1000) { const fps = (frames * 1000) / (now - fpsT); if (g) g.fps = fps; frames = 0; fpsT = now; slow = on && fps < 40 && !document.hidden ? slow + 1 : 0; if (trial > 0 && --trial === 0 && fps < before * 1.1) { quality += 0.15; fixed = true; stale = true; } if (slow >= 3 && quality > 0.55 && !fixed && !trial) { quality -= 0.15; slow = 0; before = fps; trial = 4; stale = true; } }
  };
  renderer.setAnimationLoop((now) => {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; if (stale) { stale = false; resize(); } /* right before drawing: a new size empties the picture */ if (place === 'garage' || !g) { garage.render(dt, now); if (g && !going) measure(now, true); else { frames = 0; fpsT = now; } const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard'); if (p) { const hit = (i: number) => p.buttons[i].pressed && !pad[i]; if (hit(14)) choose(garage.at - 1); if (hit(15)) choose(garage.at + 1); if (hit(0)) start.click(); pad = p.buttons.map((b) => b.pressed); } return; }
    g.frame(dt, now); if (g.map.open || g.menu.open) { frames = 0; fpsT = now; return; }
    measure(now, g.playing);
  });
  document.body.classList.add('shown'); performance.mark('garage');

  // --- the city
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, 0.12, VIEW + 500), sky = new Sky(scene, renderer, VIEW, hq ? 4096 : 1024, hq); await progress(0.05, 'Loading the map of Andijan'); loadMoves().catch(() => {}); // a failure is reported where it is awaited
  const [ix] = await Promise.all([fetch('./city/index.json').then((r) => { if (!r.ok) throw new Error(`city map: ${r.status}`); return r.json() as Promise<CityIndex>; }), RAPIER.init()]); await progress(0.12, 'Building the streets'); const city = new City(ix, hq, VIEW); scene.add(city.group); performance.mark('- city made');
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT; city.usePhysics(RAPIER, world);
  // --- picture: glow at night and a photo-like finish on good computers
  let dtNow = 0.016; const composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.42, 0.55, 1.05); composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  const draw = (dt: number) => { dtNow = dt; renderer.info.reset(); if (hq && (sky.night > 0.12 || sky.now.rain > 0.5)) composer.render(dtNow); else renderer.render(scene, camera); };
  resizeCity = () => { composer.setPixelRatio(ratio()); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; resizeCity();
  const game = new Game({ renderer, scene, camera, sky, city, R: RAPIER, world, hq, touch, save, draw, garage: back, reload: () => location.reload() }); if ((params.get('time') as TimeOfDay) in { day: 1, sunset: 1, night: 1 }) game.setTime(params.get('time') as TimeOfDay); if ((params.get('weather') as Weather) in WEATHERS) sky.setWeather(params.get('weather') as Weather, true);
  performance.mark('- game made'); await city.preload(game.me, hq ? 620 : 380, (f) => void progress(0.15 + f * 0.65, 'Building the streets')); await progress(0.82, `Washing: ${carInfo(game.save.cars[game.save.current].id).name}`); await game.car!.model.loaded.catch((e) => console.warn(e)); await progress(0.88, 'Waking up the traffic'); await game.fleet.loaded.catch((e) => console.warn(e));
  game.simulate(0.016, performance.now()); await progress(0.94, 'Starting the engine'); await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 15000))]); performance.mark('shaders'); game.render(0.016, performance.now()); garage.render(0, performance.now()); performance.mark('first picture'); await progress(1, 'Ready');
  g = game; start.disabled = false; document.body.classList.add('ready'); worker(); Object.assign(window, { game, garage, drive });
}
boot().catch((e) => { console.error(e); $('what').textContent = `Could not start: ${e.message ?? e}`; document.body.classList.add('failed'); });
