import { CARS } from './specs';

export interface CarState { id: string; paint: number; tint: number; engine: number; brakes: number; tyres: number; damage: number; fuel: number; x?: number; z?: number; yaw?: number }
export interface Settings { quality: 'auto' | 'high' | 'low'; volume: number; music: number; mouse: number; traffic: number; people: number; shake: boolean; helper: boolean }
export interface Stats { km: number; walk: number; top: number; drift: number; near: number; jump: number; stolen: number; busted: number; wasted: number; taxi: number; delivery: number; races: number; knocked: number; minutes: number; earned: number }
export interface SaveData { v: 1; money: number; clock: number; day: number; x: number; z: number; yaw: number; health: number; outfit: string; cars: CarState[]; current: number; done: string[]; found: number[]; jumps: number[]; sights: string[]; best: Record<string, number>; stats: Stats; settings: Settings }
const KEY = 'andijon-drive-1';
/** how the cars look in the garage at first; the Nexia 1 is white */
const LOOK: Record<string, number> = { nexia2: 0xa9adb0, nexia2dohc: 0x14264a, nexia2sx: 0x5b0d16, nexiadrift: 0xc9540f, gentra: 0x0c0d0f, cobalt: 0x55595d, matiz: 0xa01217, matizturbo: 0xe0b010, spark: 0x5c8fb4, onix: 0xa01217, malibu: 0x14264a, malibu2: 0x0c0d0f, tracker: 0x23423a, equinox: 0xa9adb0, g63: 0x0c0d0f };
export const newCar = (id: string, paint = LOOK[id] ?? 0xf4f4f2): CarState => ({ id, paint, tint: id === 'v3' || id === 'sketchfab' ? 0.8 : 0.45, engine: 0, brakes: 0, tyres: 0, damage: 0, fuel: 0.7 });
/** every car stands in the player's garage from the start; what was changed on a car stays */
const owned = (had: CarState[]) => CARS.map((c) => had.find((q) => q?.id === c.id) ?? newCar(c.id));
export const fresh = (): SaveData => ({ v: 1, money: 400_000, clock: 9, day: 1, x: NaN, z: 0, yaw: 0, health: 1, outfit: 'male08', cars: owned([]), current: 0, done: [], found: [], jumps: [], sights: [], best: {}, stats: { km: 0, walk: 0, top: 0, drift: 0, near: 0, jump: 0, stolen: 0, busted: 0, wasted: 0, taxi: 0, delivery: 0, races: 0, knocked: 0, minutes: 0, earned: 0 }, settings: { quality: 'auto', volume: 0.8, music: 0.5, mouse: 1, traffic: 1, people: 1, shake: true, helper: true } });
export function load(): SaveData { const f = fresh(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SaveData | null; if (s?.v === 1 && Array.isArray(s.cars) && s.cars.length) return { ...f, ...s, cars: owned(s.cars), current: Math.max(0, CARS.findIndex((c) => c.id === s.cars[s.current]?.id)), stats: { ...f.stats, ...s.stats }, settings: { ...f.settings, ...s.settings }, x: s.x ?? NaN }; } catch { /* private window or damaged save */ } return f; }
export function store(s: SaveData) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }
export function wipe(keep: Settings) { store({ ...fresh(), settings: keep }); }
