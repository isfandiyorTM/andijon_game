/** Facts about every car in the game: size (measured on the models), weight, power, price, and who made the model. */
export interface CarInfo {
  id: string; name: string; L: number; W: number; H: number; r: number; xf: number; xr: number; z: number; eye: [number, number, number];
  /** which way the outside of the wheel model faces: 1 = +z */
  side: number; kg: number; hp: number; drive: 'f' | 'r'; top: number;
  /** million soʻm */
  price: number; /** how common it is in traffic */ often: number; /** body sits lower than the wheels were made for, metres */ low: number; paint: boolean; credit: [title: string, author: string, licence: string, link: string] | null;
}
const sk = 'https://sketchfab.com/3d-models/', BY = 'CC BY 4.0', NC = 'CC BY-NC-SA 4.0';
const car = (id: string, name: string, size: [L: number, W: number, H: number, r: number, xf: number, xr: number, z: number], eye: [number, number, number], kg: number, hp: number, top: number, price: number, often: number, credit: CarInfo['credit'], o: Partial<CarInfo> = {}): CarInfo => ({ id, name, L: size[0], W: size[1], H: size[2], r: size[3], xf: size[4], xr: size[5], z: size[6], eye, side: 1, kg, hp, drive: 'f', top, price, often, low: 0, paint: true, credit, ...o });
export const FLEET: CarInfo[] = [
  car('nexia2', 'Nexia 2', [4.516, 1.77, 1.382, 0.284, 1.351, -1.169, 0.708], [-0.009, 1.092, -0.36], 1040, 89, 175, 62, 9, ['Daewoo Nexia 2', 'Q.SARDOR', BY, sk + 'daewoo-nexia-2-d416e61d3df443d8b021c094a54b6839'], { side: -1 }),
  car('nexia2dohc', 'Nexia 2 1.6', [4.516, 1.647, 1.236, 0.291, 1.329, -1.191, 0.682], [-0.031, 0.976, -0.36], 1050, 109, 185, 70, 5, ['Daewoo Nexia 2 1.6L', 'blackhack0504', BY, sk + 'daewoo-nexia-2-16l-e0cef0d0e07c4004baa390a685843124']),
  car('nexia2sx', 'Nexia 2 SX', [4.516, 1.666, 1.419, 0.299, 1.317, -1.182, 0.716], [-0.033, 1.121, -0.36], 1040, 89, 175, 66, 6, ['nexia 2', 'uzb_rx7', BY, sk + 'nexia-2-7356a1413a384f7f8290ddfbdee11a7f']),
  car('nexiadrift', 'Nexia 1 Drift', [4.482, 1.708, 1.447, 0.301, 1.398, -1.17, 0.731], [0.014, 1.143, -0.36], 1020, 150, 200, 95, 1, ['daewoo nexia 1 drift by @Asilbek_1222_05', 'ItsDiyor', BY, sk + 'daewoo-nexia-1-drift-by-asilbek-1222-05-6dad6332c58947aaa0e255ab592041a9'], { drive: 'r' }),
  car('gentra', 'Gentra', [4.515, 1.708, 1.415, 0.299, 1.398, -1.227, 0.635], [-0.015, 1.118, -0.36], 1245, 107, 180, 128, 9, ['Gentra', 'uzb_rx7', BY, sk + 'gentra-99f158337e2741ac9af2848675f9128a']),
  car('lacetti', 'Lacetti', [4.5, 1.816, 1.383, 0.306, 1.358, -1.228, 0.7], [-0.035, 1.093, -0.36], 1255, 107, 180, 110, 9, ['Lacetti', 'uzb_rx7', BY, sk + 'lacetti-d3c32dfa9aea435b838a907394e4f0d2']),
  car('cobalt', 'Cobalt', [4.479, 1.692, 1.432, 0.322, 1.376, -1.34, 0.728], [-0.082, 1.131, -0.36], 1168, 106, 170, 135, 12, ['Chevrolet Cobalt LTZ 2014', 'Q.SARDOR', BY, sk + 'chevrolet-cobalt-ltz-2014-f91cbef731444f939e263041400216ca']),
  car('damas', 'Damas', [3.485, 1.483, 2.032, 0.297, 0.884, -1.084, 0.643], [-0.2, 1.605, -0.36], 830, 38, 115, 78, 10, ['Chevrolet Damas', 'own.guest', BY, sk + 'chevrolet-damas-70f8556e4b3840e7b975f0e000b54757'], { drive: 'r' }),
  car('matiz', 'Matiz', [3.495, 1.526, 1.417, 0.273, 1.098, -1.248, 0.637], [-0.175, 1.119, -0.36], 800, 51, 144, 48, 8, ['Daewoo-matiz', 'Serial Designation N-0X0010010', BY, sk + 'daewoo-matiz-61be0476f0d64a9d8b37e4cdbc430fff']),
  car('matizturbo', 'Matiz Turbo', [3.6, 1.663, 1.389, 0.259, 1.1, -1.297, 0.715], [-0.199, 1.097, -0.36], 830, 115, 185, 80, 1, ['Daewoo Matiz turbo', 'dikijivan8', BY, sk + 'daewoo-matiz-turbo-b7aafdf572914452a6e4c1858c3f4e9c'], { side: -1 }),
  car('spark', 'Spark', [3.64, 1.579, 1.486, 0.283, 1.072, -1.361, 0.713], [-0.244, 1.174, -0.36], 960, 82, 164, 100, 8, ['Chevrolet Spark', 'Q.SARDOR', 'Sketchfab Standard', sk + 'chevrolet-spark-3833436502494906a2ea9c3975f4de94']),
  car('onix', 'Onix', [4.474, 1.749, 1.484, 0.316, 1.376, -1.217, 0.747], [-0.021, 1.172, -0.36], 1130, 116, 187, 185, 6, ['chevrolet onix', 'uzb_rx7', BY, sk + 'chevrolet-onix-bfd798c2695847b28ab681d42abc7056']),
  car('malibu', 'Malibu 1', [4.865, 1.849, 1.455, 0.332, 1.449, -1.299, 0.809], [-0.025, 1.149, -0.36], 1520, 167, 205, 230, 4, ['Chevrolet Malibu 2013', 'Q.SARDOR', 'Sketchfab Standard', sk + 'chevrolet-malibu-2013-54f54a00c222499085c314b6ce22ca4a']),
  car('malibu2', 'Malibu 2', [4.933, 1.844, 1.471, 0.348, 1.445, -1.415, 0.768], [-0.085, 1.162, -0.36], 1450, 252, 240, 380, 3, ['2019 Chevrolet Malibu LS Sedan', 'Ddiaz Design', NC, sk + '2019-chevrolet-malibu-ls-sedan-c689df3e4b6a4df1b0b409309d00a728']),
  car('tracker', 'Tracker', [4.27, 1.787, 1.631, 0.325, 1.254, -1.344, 0.786], [-0.145, 1.288, -0.36], 1250, 132, 185, 240, 5, ['2022 Chevrolet Tracker RS 335T', 'Ddiaz Design', NC, sk + '2022-chevrolet-tracker-rs-335t-43e7378889b34e9cabf23e6f386d4b87']),
  car('equinox', 'Equinox', [4.652, 1.853, 1.707, 0.375, 1.362, -1.348, 0.732], [-0.093, 1.349, -0.36], 1570, 170, 195, 370, 3, ['Chevrolet Equinox RS', 'ItsDiyor', BY, sk + 'chevrolet-equinox-rs-5ce0949b13264256a96c912e393a41de']),
  car('equinoxlow', 'Equinox 2020', [4.652, 2.028, 1.75, 0.365, 1.36, -1.356, 0.731], [-0.098, 1.383, -0.36], 1570, 170, 195, 340, 1, ['Chevrolet Equinox 2020 Low-poly', 'Q.SARDOR', BY, sk + 'chevrolet-equinox-2020-low-poly-ce15ce4fb4e8492fba41e148c9c1ddce'], { paint: false }),
  car('g63', 'Mercedes G63', [4.87, 1.937, 1.997, 0.432, 1.533, -1.356, 0.802], [-0.012, 1.578, -0.36], 2560, 585, 220, 3400, 1, ['Mercedes-Benz G63 AMG (W464)', 'ceron_alex', 'CC BY-NC 4.0', sk + 'mercedes-benz-g63-amg-w464-3b25ec59233a4a82a6732b0a1419e553'], { drive: 'r' }),
];
/** the owner's Nexia, in two models */
export const NEXIAS: CarInfo[] = [
  car('v3', 'My Nexia', [4.48, 1.66, 1.39, 0.29, 1.26, -1.26, 0.72], [-0.32, 1.16, -0.37], 1070, 75, 163, 0, 0, null, { low: 0.045 }),
  car('sketchfab', 'My Nexia (Sketchfab)', [4.48, 1.66, 1.39, 0.29, 1.26, -1.26, 0.72], [-0.32, 1.16, -0.37], 1070, 75, 163, 0, 0, ['Daewoo - Nexia\\Cielo', 'sMoKi', BY, sk + 'daewoo-nexiacielo-90006f59fd594d2b95f1469f651491f1'], { low: 0.045 }),
];
export const CARS = [...NEXIAS, ...FLEET];
export const carInfo = (id: string) => { const c = CARS.find((q) => q.id === id); if (!c) throw new Error(`no such car: ${id}`); return c; };
/** usual colours on the streets of Andijan: mostly white */
export const PAINTS: [name: string, hex: number, often: number][] = [['White', 0xf4f4f2, 60], ['Milk', 0xe6e0d0, 7], ['Silver', 0xa9adb0, 11], ['Grey', 0x55595d, 7], ['Black', 0x0c0d0f, 9], ['Dark blue', 0x14264a, 3], ['Cherry', 0x5b0d16, 3], ['Green', 0x23423a, 1], ['Sky', 0x5c8fb4, 1], ['Red', 0xa01217, 1], ['Gold', 0xa08a5c, 1], ['Orange', 0xc9540f, 0], ['Yellow', 0xe0b010, 0], ['Purple', 0x3b1d5e, 0]];
