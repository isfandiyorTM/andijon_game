// Every car in the game. f = direction the source model faces; L/wb/r = real length, wheelbase and tyre radius (m).
// credit: [title, author, licence, link]. kg / hp / drive / top feed the driving physics.
const sk = 'https://sketchfab.com/3d-models/';
export const CARS = {
  nexia2: { file: 'daewoo_nexia_2.glb', name: 'Nexia 2', f: '-z', L: 4.516, wb: 2.52, r: 0.289, credit: ['Daewoo Nexia 2', 'Q.SARDOR', 'CC BY 4.0', sk + 'daewoo-nexia-2-d416e61d3df443d8b021c094a54b6839'] },
  nexia2dohc: { file: 'daewoo_nexia_2_1.6l.glb', name: 'Nexia 2 1.6', f: '-z', L: 4.516, wb: 2.52, r: 0.289, credit: ['Daewoo Nexia 2 1.6L', 'blackhack0504', 'CC BY 4.0', sk + 'daewoo-nexia-2-16l-e0cef0d0e07c4004baa390a685843124'] },
  nexia2sx: { file: 'nexia_2.glb', name: 'Nexia 2 SX', f: '+z', L: 4.516, wb: 2.52, r: 0.289, credit: ['nexia 2', 'uzb_rx7', 'CC BY 4.0', sk + 'nexia-2-7356a1413a384f7f8290ddfbdee11a7f'] },
  nexiadrift: { file: 'daewoo_nexia_1_drift_by_asilbek_1222_05.glb', name: 'Nexia 1 Drift', f: '-z', L: 4.482, wb: 2.52, r: 0.289, credit: ['daewoo nexia 1 drift by @Asilbek_1222_05', 'ItsDiyor', 'CC BY 4.0', sk + 'daewoo-nexia-1-drift-by-asilbek-1222-05-6dad6332c58947aaa0e255ab592041a9'] },
  gentra: { file: 'gentra.glb', name: 'Gentra', f: '-z', L: 4.515, wb: 2.6, r: 0.31, credit: ['Gentra', 'uzb_rx7', 'CC BY 4.0', sk + 'gentra-99f158337e2741ac9af2848675f9128a'] },
  lacetti: { file: 'lacetti.glb', name: 'Lacetti', f: '+z', L: 4.5, wb: 2.6, r: 0.31, credit: ['Lacetti', 'uzb_rx7', 'CC BY 4.0', sk + 'lacetti-d3c32dfa9aea435b838a907394e4f0d2'] },
  cobalt: { file: 'chevrolet_cobalt_ltz_2014.glb', name: 'Cobalt', f: '-z', L: 4.479, wb: 2.62, r: 0.31, credit: ['Chevrolet Cobalt LTZ 2014', 'Q.SARDOR', 'CC BY 4.0', sk + 'chevrolet-cobalt-ltz-2014-f91cbef731444f939e263041400216ca'] },
  damas: { file: 'chevrolet_damas.glb', name: 'Damas', f: '-x', L: 3.485, wb: 1.84, r: 0.27, credit: ['Chevrolet Damas', 'own.guest', 'CC BY 4.0', sk + 'chevrolet-damas-70f8556e4b3840e7b975f0e000b54757'] },
  matiz: { file: 'daewoo-matiz.glb', name: 'Matiz', f: '+z', L: 3.495, wb: 2.34, r: 0.265, credit: ['Daewoo-matiz', 'Serial Designation N-0X0010010', 'CC BY 4.0', sk + 'daewoo-matiz-61be0476f0d64a9d8b37e4cdbc430fff'] },
  matizturbo: { file: 'daewoo_matiz_turbo.glb', name: 'Matiz Turbo', f: '+z', L: 3.6, wb: 2.34, r: 0.28, credit: ['Daewoo Matiz turbo', 'dikijivan8', 'CC BY 4.0', sk + 'daewoo-matiz-turbo-b7aafdf572914452a6e4c1858c3f4e9c'] },
  spark: { file: 'chevrolet_spark.glb', name: 'Spark', f: '+z', L: 3.64, wb: 2.375, r: 0.285, credit: ['Chevrolet Spark', 'Q.SARDOR', 'Sketchfab Standard', sk + 'chevrolet-spark-3833436502494906a2ea9c3975f4de94'] },
  onix: { file: 'chevrolet_onix.glb', name: 'Onix', f: '-z', L: 4.474, wb: 2.6, r: 0.315, credit: ['chevrolet onix', 'uzb_rx7', 'CC BY 4.0', sk + 'chevrolet-onix-bfd798c2695847b28ab681d42abc7056'] },
  malibu: { file: 'chevrolet_malibu_2013.glb', name: 'Malibu 1', f: '+x', L: 4.865, wb: 2.737, r: 0.345, credit: ['Chevrolet Malibu 2013', 'Q.SARDOR', 'Sketchfab Standard', sk + 'chevrolet-malibu-2013-54f54a00c222499085c314b6ce22ca4a'] },
  malibu2: { file: '2019_chevrolet_malibu_ls_sedan.glb', name: 'Malibu 2', f: '+z', L: 4.933, wb: 2.829, r: 0.345, credit: ['2019 Chevrolet Malibu LS Sedan', 'Ddiaz Design', 'CC BY-NC-SA 4.0', sk + '2019-chevrolet-malibu-ls-sedan-c689df3e4b6a4df1b0b409309d00a728'] },
  tracker: { file: '2022_chevrolet_tracker_rs_335t.glb', name: 'Tracker', f: '+z', L: 4.27, wb: 2.57, r: 0.335, credit: ['2022 Chevrolet Tracker RS 335T', 'Ddiaz Design', 'CC BY-NC-SA 4.0', sk + '2022-chevrolet-tracker-rs-335t-43e7378889b34e9cabf23e6f386d4b87'] },
  equinox: { file: 'chevrolet_equinox_rs.glb', name: 'Equinox', f: '+z', L: 4.652, wb: 2.725, r: 0.36, credit: ['Chevrolet Equinox RS', 'ItsDiyor', 'CC BY 4.0', sk + 'chevrolet-equinox-rs-5ce0949b13264256a96c912e393a41de'] },
  g63: { file: 'mercedes-benz_g63_amg_w464.glb', name: 'Mercedes G63', f: '+z', L: 4.87, wb: 2.89, r: 0.4, inner: 0.6, credit: ['Mercedes-Benz G63 AMG (W464)', 'ceron_alex', 'CC BY-NC 4.0', sk + 'mercedes-benz-g63-amg-w464-3b25ec59233a4a82a6732b0a1419e553'] },
  equinoxlow: { file: 'chevrolet_equinox_2020_low-poly.glb', name: 'Equinox 2020', f: '+z', L: 4.652, wb: 2.725, r: 0.36, credit: ['Chevrolet Equinox 2020 Low-poly', 'Q.SARDOR', 'CC BY 4.0', sk + 'chevrolet-equinox-2020-low-poly-ce15ce4fb4e8492fba41e148c9c1ddce'] },
};
