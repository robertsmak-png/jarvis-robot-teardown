// Co pokazuje karta po wyjęciu części Unitree G1. Dane = odcinek WHO BUILDS THE ROBOTS? #01
// (content-planner/src/video/teardownEpisodes.ts, źródła w Obsidian „Humanoidy na części/Unitree.md”).
// src: FILING = prospekt IPO / odpowiedzi do SSE, SUPPLIER = deklaracja dostawcy, TEARDOWN = rozbiórka,
// OWN = Unitree robi samo. Nic spoza tych źródeł.
//
// match: które ciała modelu (nazwy z models/g1.json) otwierają tę kartę. Pierwsze trafienie wygrywa.

export const ROBOT = {
  name: 'UNITREE G1',
  model: 'models/g1.glb',
  meta: 'models/g1.json',
  credit: 'Model: MuJoCo Menagerie unitree_g1, (c) Unitree Robotics, BSD-3-Clause',
  facts: [
    ['14-18%', 'of robot cost bought ready-made'],
    ['5.4%', 'biggest supplier, share of all purchases'],
    ['~20%', 'of raw materials imported'],
  ],
  source: 'Unitree IPO prospectus, SSE, 14.08.2026',
};

export const PARTS = [
  {
    key: 'head', match: (b) => b === 'head_link',
    name: 'HEAD: EYES',
    img: 'lidar',
    sup: [
      { logo: 'livox.svg', dark: true, model: 'MID-360', what: '3D lidar', src: 'TEARDOWN' },
      { logo: 'intel.svg', model: 'REALSENSE D435i', what: 'depth camera', src: 'TEARDOWN' },
    ],
    lines: ['Lidar bought, on 100% of humanoids.', 'Camera: 96% bought via one agent.'],
  },
  {
    key: 'torso', match: (b) => b === 'torso_link',
    name: 'TORSO: BRAIN + POWER',
    img: 'compute',
    sup: [
      { logo: 'nvidia.svg', model: 'JETSON ORIN', what: 'compute (G1 EDU)', src: 'FILING' },
      { logo: 'rockchip.png', model: 'RK3588', what: 'main chip (G1 base)', src: 'TEARDOWN' },
      { logo: 'intel.svg', model: 'CORE i7', what: 'compute (H1, H2)', src: 'FILING' },
      { word: 'TIANPENG', model: 'CELLS', what: 'battery cells', src: 'FILING' },
    ],
    lines: ['Battery pack and BMS built in-house.', 'RAM, storage: BIWIN, LONGSYS (teardown).'],
  },
  {
    key: 'hand', match: (b) => b.includes('_hand_'),
    name: 'HAND',
    img: 'hand_inspire',
    sup: [
      { logo: 'inspire.svg', dark: true, model: '96% OF HANDS', what: 'dexterous hands', src: 'FILING' },
      { logo: 'brainco.png', model: '4% OF HANDS', what: 'dexterous hands', src: 'FILING' },
    ],
    lines: ['73% of robots shipped with no hands.', 'Hand data: Jan-Sep 2025.'],
  },
  {
    key: 'foot', match: (b) => b.includes('ankle_roll'),
    name: 'FOOT + ANKLE',
    img: 'shell',
    sup: [
      { word: 'NINGBO YICHUANG', model: 'HOUSINGS', what: 'housings, gear carriers', src: 'FILING' },
      { word: 'ZHEJIANG TIANDIAO', model: 'HOUSINGS', what: 'housings', src: 'FILING' },
      { word: 'FUTONLIN', model: 'HOUSINGS', what: 'housings', src: 'FILING' },
    ],
    lines: ['Housings across the body: outside shops.', 'CNC tools: CHUANGSHIJI (supplier).'],
  },
  {
    key: 'pelvis', match: (b) => b === 'pelvis',
    name: 'PELVIS',
    img: 'bracket',
    sup: [
      { word: 'KAIDAFENG', model: 'BRACKETS', what: 'brackets, bearing arms', src: 'FILING' },
      { word: 'KAIWANG', model: 'CABLES', what: 'cables', src: 'SUPPLIER' },
    ],
    lines: ['Brackets and cables run through the whole body.'],
  },
  {
    key: 'joint', match: () => true,
    name: 'JOINT ACTUATOR',
    img: 'actuator',
    sup: [
      { logo: 'unitree.svg', model: 'OWN DESIGN', what: 'motor + gearbox', src: 'OWN' },
      { word: 'DONGGUAN JUXIN', model: 'MAGNETS', what: 'motor magnets', src: 'FILING' },
      { word: 'MEIHU', model: 'GEARBOX PARTS', what: 'gears', src: 'SUPPLIER' },
      { word: 'LUOYANG BEARNA', model: 'CRBT355A', what: 'crossed roller bearing', src: 'TEARDOWN' },
      { logo: 'iko.png', model: 'JAPAN', what: 'crossed roller bearing', src: 'TEARDOWN' },
    ],
    lines: ['29 joints, all built by Unitree,', 'from parts made by outside shops.'],
  },
];

export const partFor = (body) => PARTS.find((p) => p.match(body));
// Ładna nazwa ciała: left_knee_link -> LEFT KNEE
export const bodyLabel = (b) => b.replace(/_link$/, '').replace(/_\d+$/, '').replace(/_/g, ' ').toUpperCase();

// Wnętrze (poziom 2-3). Kształty są poglądowe (typowy moduł: silnik + przekładnia planetarna +
// łożysko krzyżowe), dostawcy tylko ze źródeł odcinka #01. Flaga shape: 'ILLUSTRATIVE' idzie na kartę.
export const COMPONENTS = {
  housing: { name: 'ACTUATOR HOUSING', img: 'shell', sup: [
    { word: 'NINGBO YICHUANG', model: 'HOUSINGS', what: 'housings, gear carriers', src: 'FILING' },
    { word: 'ZHEJIANG TIANDIAO', model: 'HOUSINGS', what: 'housings', src: 'FILING' },
    { word: 'CHUANGSHIJI', model: 'CNC TOOLS', what: 'machines that cut them', src: 'SUPPLIER' } ],
    lines: ['Made by outside shops (filing).'] },
  cover: { name: 'REAR COVER', img: 'bracket', sup: [
    { word: 'KAIDAFENG', model: 'BRACKETS', what: 'brackets, bearing arms', src: 'FILING' } ],
    lines: ['Closes the module, holds the encoder.'] },
  encoder: { name: 'ENCODER + DRIVER BOARD', img: 'ic', sup: [
    { word: 'GEEHY (PANTUM)', model: 'MCU', what: 'chips', src: 'SUPPLIER' },
    { word: 'DIOO', model: 'CHIPS', what: 'chips', src: 'SUPPLIER' } ],
    lines: ['Reads the motor angle, drives the coils.'] },
  stator: { name: 'STATOR (COILS)', img: 'actuator', sup: [
    { logo: 'unitree.svg', model: 'OWN DESIGN', what: 'motor built in-house', src: 'OWN' } ],
    lines: ['Copper windings that make the field.'] },
  rotor: { name: 'ROTOR + MAGNETS', img: 'magnet', sup: [
    { word: 'DONGGUAN JUXIN', model: 'NdFeB MAGNETS', what: 'motor magnets', src: 'FILING' } ],
    lines: ['Filing names the magnet maker (2022).'] },
  gearbox: { name: 'PLANETARY GEARBOX', img: 'gear', sup: [
    { word: 'MEIHU', model: 'GEARBOX PARTS', what: 'gears', src: 'SUPPLIER' } ],
    lines: ['Press says LEADERDRIVE, ZHONGDALI DE.', 'Neither is in the 382-page filing.'] },
  bearing: { name: 'CROSSED ROLLER BEARING', img: 'bearing', sup: [
    { word: 'LUOYANG BEARNA', model: 'CRBT355A', what: 'crossed roller bearing', src: 'TEARDOWN' },
    { logo: 'iko.png', model: 'JAPAN', what: 'crossed roller bearing', src: 'TEARDOWN' } ],
    lines: ['Takes the load so the gears do not.'] },
  bushing: { name: 'SELF-LUBRICATING BUSHING', img: 'bushing', sup: [
    { word: 'CHANGSHENG', model: 'BUSHINGS', what: 'self-lubricating bearings', src: 'SUPPLIER' } ],
    lines: ['Self-lubricating: runs without grease.'] },
  flange: { name: 'OUTPUT FLANGE', img: 'bracket', sup: [
    { word: 'KAIDAFENG', model: 'BRACKETS', what: 'brackets, bearing arms', src: 'FILING' } ],
    lines: ['Bolts the joint to the next link.'] },
  cell: { name: 'BATTERY CELL', img: 'battery', sup: [
    { word: 'TIANPENG', model: 'CELLS', what: 'battery cells', src: 'FILING' } ],
    lines: ['Pack and BMS built in-house.', 'Cell format and count: illustrative.'] },
  packcase: { name: 'BATTERY PACK', img: 'battery', sup: [
    { logo: 'unitree.svg', model: 'PACK + BMS', what: 'built in-house', src: 'FILING' },
    { word: 'TIANPENG', model: 'CELLS', what: 'battery cells', src: 'FILING' } ],
    lines: ['Cells bought, pack built by Unitree.'] },
  compute: { name: 'COMPUTE MODULE', img: 'compute', sup: [
    { logo: 'nvidia.svg', model: 'JETSON ORIN', what: 'compute (G1 EDU)', src: 'FILING' } ],
    lines: ['The robot\'s AI brain on the EDU version.'] },
  chip: { name: 'MAIN CHIP', img: 'chip', sup: [
    { logo: 'rockchip.png', model: 'RK3588', what: 'main chip (G1 base)', src: 'TEARDOWN' } ],
    lines: ['Runs the base robot.'] },
  memory: { name: 'RAM + STORAGE', img: 'memory', sup: [
    { word: 'BIWIN', model: 'MEMORY', what: 'RAM, storage', src: 'TEARDOWN' },
    { word: 'LONGSYS', model: 'MEMORY', what: 'RAM, storage', src: 'TEARDOWN' } ],
    lines: ['Found in a teardown.'] },
  cable: { name: 'CABLE HARNESS', img: 'cable', sup: [
    { word: 'KAIWANG', model: 'CABLES', what: 'cables', src: 'SUPPLIER' } ],
    lines: ['Power and data to every joint.'] },
  lidar: { name: '3D LIDAR', img: 'lidar', sup: [
    { logo: 'livox.svg', dark: true, model: 'MID-360', what: '3D lidar', src: 'TEARDOWN' } ],
    lines: ['Bought, on 100% of humanoids.'] },
  camera: { name: 'DEPTH CAMERA', img: 'camera', sup: [
    { logo: 'intel.svg', model: 'REALSENSE D435i', what: 'depth camera', src: 'TEARDOWN' } ],
    lines: ['96% bought via one agent.'] },
};
