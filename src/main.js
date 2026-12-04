import * as THREE from 'three';
import { GestorEntidades, COLORES_CIVILIZACION } from './entidades.js';
import { SistemaEconomia } from './economia.js';
import { SistemaEpocas, EPOCA_MAXIMA, TECNOLOGIAS } from './epocas.js';
import { SistemaCombate, COSTE_BOMBARDEO_ORO } from './combate.js';
import { SistemaIAEnemiga, DIFICULTADES } from './ia_enemiga.js';
import { SistemaControles } from './controles.js';
import { SistemaNiebla, MAPA_TAMANO, MAPA_HALF_EXTENT } from './niebla.js';
import { SistemaAudio } from './audio.js';
import { SistemaNavegacion } from './navegacion.js';
import { MapaNature, BASE_JUGADOR, BASE_ENEMIGA, obtenerElevacionSuelo } from './mapa_nature.js';

// ============================================================================
// 1. REFERENCIAS DEL DOM (MENÚS, HUD, BARRAS HP, MINIMAPA Y FIN DE PARTIDA)
// ============================================================================
const gameContainer = document.getElementById('game-container');
const hudEl = document.getElementById('hud');
const healthBarsEl = document.getElementById('health-bars');
const selectionBoxEl = document.getElementById('selection-box');
const floatingTextsEl = document.getElementById('floating-texts');
const toastContainerEl = document.getElementById('toast-container');

// Menú Principal
const startMenuOverlay = document.getElementById('start-menu-overlay');
const difficultySelector = document.getElementById('difficulty-selector');
const colorSelector = document.getElementById('color-selector');
const btnStartBattle = document.getElementById('btn-start-battle');

// Menú de Pausa
const pauseMenuOverlay = document.getElementById('pause-menu-overlay');
const pauseMetaEl = document.getElementById('pause-meta');
const btnPauseGame = document.getElementById('btn-pause-game');
const btnResumeGame = document.getElementById('btn-resume-game');
const btnPauseRestart = document.getElementById('btn-pause-restart');
const btnReturnMenu = document.getElementById('btn-return-menu');

// Fin de partida
const gameOverOverlay = document.getElementById('game-over-overlay');
const gameOverCard = gameOverOverlay.querySelector('.game-over-card');
const gameOverIcon = document.getElementById('game-over-icon');
const gameOverTitle = document.getElementById('game-over-title');
const gameOverSubtitle = document.getElementById('game-over-subtitle');
const btnRestartGame = document.getElementById('btn-restart-game');
const btnGameOverMenu = document.getElementById('btn-gameover-menu');

// Barra superior HUD
const resWoodEl = document.getElementById('res-wood');
const resFoodEl = document.getElementById('res-food');
const resIronEl = document.getElementById('res-iron');
const resGoldEl = document.getElementById('res-gold');
const resPopEl = document.getElementById('res-pop');
const epochNameEl = document.getElementById('epoch-name');
const btnAdvanceEpoch = document.getElementById('btn-advance-epoch');
const btnEpochLabel = document.getElementById('btn-epoch-label');
const epochProgressTrack = document.getElementById('epoch-progress-track');
const epochProgressFill = document.getElementById('epoch-progress-fill');
const btnOrbitalStrike = document.getElementById('btn-orbital-strike');
const btnToggleAudio = document.getElementById('btn-toggle-audio');

// Paneles contextuales
const bottomPanelEl = document.getElementById('bottom-panel');
const panelEmpty = document.getElementById('panel-empty');
const panelTC = document.getElementById('panel-tc');
const panelBarracks = document.getElementById('panel-barracks');
const panelFactory = document.getElementById('panel-factory');
const panelHangar = document.getElementById('panel-hangar');
const panelUniversity = document.getElementById('panel-university');
const panelTower = document.getElementById('panel-tower');
const panelUnits = document.getElementById('panel-units');
const panelInfo = document.getElementById('panel-info');

const tcPortrait = document.getElementById('tc-portrait');
const tcEpochBadge = document.getElementById('tc-epoch-badge');
const tcHpBadge = document.getElementById('tc-hp-badge');
const tcQueueBox = document.getElementById('tc-queue-box');
const tcQueueLabel = document.getElementById('tc-queue-label');
const tcQueueCount = document.getElementById('tc-queue-count');
const tcProgressFill = document.getElementById('tc-progress-fill');
const btnTrainVillager = document.getElementById('btn-train-villager');
const btnTrainScout = document.getElementById('btn-train-scout');

const barracksPortrait = document.getElementById('barracks-portrait');
const barracksTitle = document.getElementById('barracks-title');
const barracksStatusBadge = document.getElementById('barracks-status-badge');
const barracksHpBadge = document.getElementById('barracks-hp-badge');
const barracksSubtitle = document.getElementById('barracks-subtitle');
const barracksQueueBox = document.getElementById('barracks-queue-box');
const barracksQueueLabel = document.getElementById('barracks-queue-label');
const barracksQueueCount = document.getElementById('barracks-queue-count');
const barracksProgressFill = document.getElementById('barracks-progress-fill');
const btnTrainMilitary = document.getElementById('btn-train-military');
const btnTrainMilitaryIcon = document.getElementById('btn-train-military-icon');
const btnTrainMilitaryName = document.getElementById('btn-train-military-name');
const btnTrainMilitaryCost = document.getElementById('btn-train-military-cost');

const factoryPortrait = document.getElementById('factory-portrait');
const factoryTitle = document.getElementById('factory-title');
const factoryStatusBadge = document.getElementById('factory-status-badge');
const factoryHpBadge = document.getElementById('factory-hp-badge');
const factorySubtitle = document.getElementById('factory-subtitle');
const factoryQueueBox = document.getElementById('factory-queue-box');
const factoryQueueLabel = document.getElementById('factory-queue-label');
const factoryQueueCount = document.getElementById('factory-queue-count');
const factoryProgressFill = document.getElementById('factory-progress-fill');
const btnTrainHeavy = document.getElementById('btn-train-heavy');
const btnTrainHeavyIcon = document.getElementById('btn-train-heavy-icon');
const btnTrainHeavyName = document.getElementById('btn-train-heavy-name');
const btnTrainHeavyCost = document.getElementById('btn-train-heavy-cost');

const hangarPortrait = document.getElementById('hangar-portrait');
const hangarTitle = document.getElementById('hangar-title');
const hangarStatusBadge = document.getElementById('hangar-status-badge');
const hangarHpBadge = document.getElementById('hangar-hp-badge');
const hangarSubtitle = document.getElementById('hangar-subtitle');
const hangarQueueBox = document.getElementById('hangar-queue-box');
const hangarQueueLabel = document.getElementById('hangar-queue-label');
const hangarQueueCount = document.getElementById('hangar-queue-count');
const hangarProgressFill = document.getElementById('hangar-progress-fill');
const btnTrainAir = document.getElementById('btn-train-air');
const btnTrainAirIcon = document.getElementById('btn-train-air-icon');
const btnTrainAirName = document.getElementById('btn-train-air-name');
const btnTrainAirCost = document.getElementById('btn-train-air-cost');

const universityPortrait = document.getElementById('university-portrait');
const universityTitle = document.getElementById('university-title');
const universityStatusBadge = document.getElementById('university-status-badge');
const universityHpBadge = document.getElementById('university-hp-badge');
const universityTechBadge = document.getElementById('university-tech-badge');
const universitySubtitle = document.getElementById('university-subtitle');
const universityProgressBox = document.getElementById('university-progress-box');
const universityProgressLabel = document.getElementById('university-progress-label');
const universityProgressPct = document.getElementById('university-progress-pct');
const universityProgressFill = document.getElementById('university-progress-fill');
const universityTechActions = document.getElementById('university-tech-actions');
const techButtons = {
  herramientas: {
    btn: document.getElementById('btn-tech-herramientas'),
    costEl: document.getElementById('cost-tech-herramientas'),
  },
  balistica: {
    btn: document.getElementById('btn-tech-balistica'),
    costEl: document.getElementById('cost-tech-balistica'),
  },
  blindaje: {
    btn: document.getElementById('btn-tech-blindaje'),
    costEl: document.getElementById('cost-tech-blindaje'),
  },
};

const towerPortrait = document.getElementById('tower-portrait');
const towerTitle = document.getElementById('tower-title');
const towerStatusBadge = document.getElementById('tower-status-badge');
const towerHpBadge = document.getElementById('tower-hp-badge');
const towerSubtitle = document.getElementById('tower-subtitle');
const towerBuildBox = document.getElementById('tower-build-box');
const towerBuildPct = document.getElementById('tower-build-pct');
const towerBuildFill = document.getElementById('tower-build-fill');
const towerStatsBox = document.getElementById('tower-stats-box');

const unitsPortrait = document.getElementById('units-portrait');
const unitsPanelTitle = document.getElementById('units-panel-title');
const unitsStatBadge = document.getElementById('units-stat-badge');
const unitsHpBadge = document.getElementById('units-hp-badge');
const unitsTechBadge = document.getElementById('units-tech-badge');
const unitsPrimaryStatus = document.getElementById('units-primary-status');
const unitsListEl = document.getElementById('units-list');
const unitsBuildActions = document.getElementById('units-build-actions');
const btnBuildHouse = document.getElementById('btn-build-house');
const btnBuildFarm = document.getElementById('btn-build-farm');
const btnBuildTC = document.getElementById('btn-build-tc');
const btnBuildDepot = document.getElementById('btn-build-depot');
const btnBuildBarracks = document.getElementById('btn-build-barracks');
const btnBuildFactory = document.getElementById('btn-build-factory');
const btnBuildUniversity = document.getElementById('btn-build-university');
const btnBuildHangar = document.getElementById('btn-build-hangar');
const btnBuildTower = document.getElementById('btn-build-tower');
const btnBuildWall = document.getElementById('btn-build-wall');
const btnBuildGate = document.getElementById('btn-build-gate');

const infoPortrait = document.getElementById('info-portrait');
const infoPanelTitle = document.getElementById('info-panel-title');
const infoPanelBadge = document.getElementById('info-panel-badge');
const infoPanelDesc = document.getElementById('info-panel-desc');
const structureExtraActions = document.getElementById('structure-extra-actions');
const btnReseedFarm = document.getElementById('btn-reseed-farm');
const btnConvertGate = document.getElementById('btn-convert-gate');
const btnDemolishStructure = document.getElementById('btn-demolish-structure');

const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');
const waveCountdownEl = document.getElementById('wave-countdown');
const controlGroupsBar = document.getElementById('control-groups-bar');
const groupBadges = {
  1: controlGroupsBar.querySelector('[data-group="1"]'),
  2: controlGroupsBar.querySelector('[data-group="2"]'),
  3: controlGroupsBar.querySelector('[data-group="3"]'),
};

// ============================================================================
// 2. ESCENA, RENDERIZADOR, ILUMINACIÓN Y TERRENO 3D CON RELIEVE (400x400)
// ============================================================================
const escena = new THREE.Scene();
escena.background = new THREE.Color(0x101720);
escena.fog = new THREE.Fog(0x1b2833, 125, 340);

const camara = new THREE.PerspectiveCamera(
  36,
  window.innerWidth / window.innerHeight,
  0.5,
  520
);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
gameContainer.appendChild(renderer.domElement);

// Luz hemisférica: cielo azul pálido / suelo verde oliva
const luzHemisferica = new THREE.HemisphereLight(0xdbeafe, 0x4d7c0f, 0.82);
escena.add(luzHemisferica);

// Luz solar cálida direccional con sombras nítidas de edificios, árboles y unidades
const luzSolar = new THREE.DirectionalLight(0xfff4d6, 1.4);
luzSolar.position.set(BASE_JUGADOR.x + 28, 52, BASE_JUGADOR.z + 24);
luzSolar.castShadow = true;
luzSolar.shadow.mapSize.width = 4096;
luzSolar.shadow.mapSize.height = 4096;
luzSolar.shadow.camera.near = 4;
luzSolar.shadow.camera.far = 190;
luzSolar.shadow.camera.left = -72;
luzSolar.shadow.camera.right = 72;
luzSolar.shadow.camera.top = 72;
luzSolar.shadow.camera.bottom = -72;
luzSolar.shadow.bias = -0.0004;
luzSolar.shadow.normalBias = 0.04;
luzSolar.shadow.radius = 2.2;
escena.add(luzSolar);
escena.add(luzSolar.target);

function crearTexturaPradera() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4e7a3c';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const radio = 1 + Math.random() * 4.5;
    const tono = Math.random();
    if (tono < 0.35) {
      ctx.fillStyle = 'rgba(98, 145, 66, 0.28)';
    } else if (tono < 0.7) {
      ctx.fillStyle = 'rgba(62, 102, 46, 0.25)';
    } else {
      ctx.fillStyle = 'rgba(130, 152, 74, 0.16)';
    }
    ctx.beginPath();
    ctx.arc(x, y, radio, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let p = 0; p <= 512; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const textura = new THREE.CanvasTexture(canvas);
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.RepeatWrapping;
  textura.repeat.set(30, 30);
  textura.colorSpace = THREE.SRGBColorSpace;
  return textura;
}

// Paletas del césped low-poly facetado y de los senderos de tierra ocre
const PALETA_CESPED = [new THREE.Color(0x5da130), new THREE.Color(0x6ab038), new THREE.Color(0x4f8f26)];
const COLOR_TIERRA_OCRE = new THREE.Color(0xb5986b);
const COLOR_TIERRA_OSCURA = new THREE.Color(0x9c8159);
const COLOR_OLIVA_COLINA = new THREE.Color(0x7d9a3c);
const COLOR_LADERA_ROCOSA = new THREE.Color(0x9b9382);
const COLOR_CUMBRE = new THREE.Color(0xa7adb3);

function hashRuido(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Senderos de tierra que parten de cada Centro Urbano hacia granja, mina y centro del mapa
function construirSenderosBase() {
  const senderos = [];
  const agregar = (base, dx, dz) => {
    senderos.push({ x0: base.x, z0: base.z, x1: base.x + dx, z1: base.z + dz });
  };
  agregar(BASE_JUGADOR, -12.5, -9.0);
  agregar(BASE_JUGADOR, 13.0, -10.0);
  agregar(BASE_ENEMIGA, 12.5, 9.0);
  agregar(BASE_ENEMIGA, -13.0, 10.0);
  for (const base of [BASE_JUGADOR, BASE_ENEMIGA]) {
    const hacia = new THREE.Vector2(-base.x, -base.z).normalize().multiplyScalar(34);
    agregar(base, hacia.x, hacia.y);
  }
  return senderos;
}
const SENDEROS_TIERRA = construirSenderosBase();

function intensidadTierra(wx, wz) {
  let mejor = 0;
  for (const base of [BASE_JUGADOR, BASE_ENEMIGA]) {
    const d = Math.hypot(wx - base.x, wz - base.z);
    const borde = 8.2 + hashRuido(Math.floor(wx * 0.8), Math.floor(wz * 0.8)) * 2.2;
    if (d < borde) mejor = Math.max(mejor, 1);
  }
  for (const s of SENDEROS_TIERRA) {
    const vx = s.x1 - s.x0;
    const vz = s.z1 - s.z0;
    const len2 = vx * vx + vz * vz;
    const t = THREE.MathUtils.clamp(((wx - s.x0) * vx + (wz - s.z0) * vz) / len2, 0, 1);
    const meandro = Math.sin(t * Math.sqrt(len2) * 0.3) * 0.9;
    const px = s.x0 + vx * t;
    const pz = s.z0 + vz * t;
    const d = Math.abs(Math.hypot(wx - px, wz - pz) - meandro);
    const ancho = 1.45 * (1 - 0.3 * t) + hashRuido(Math.floor(wx), Math.floor(wz)) * 0.55;
    if (d < ancho) mejor = Math.max(mejor, 1);
  }
  return mejor;
}

/**
 * Terreno 400x400 low-poly facetado: 120x120 segmentos convertidos a no-indexados con un color
 * distinto por triángulo (verdes césped y senderos de tierra ocre). El relieve proviene del
 * heightmap global, que mantiene planas (y = 0) las mesetas de 45 u alrededor de ambas bases.
 */
function crearGeometriaTerrenoConRelieve() {
  const indexada = new THREE.PlaneGeometry(MAPA_TAMANO, MAPA_TAMANO, 120, 120);
  const posIdx = indexada.attributes.position;
  for (let i = 0; i < posIdx.count; i++) {
    const vx = posIdx.getX(i);
    const vz = -posIdx.getY(i);
    posIdx.setZ(i, obtenerElevacionSuelo(vx, vz));
  }

  const geo = indexada.toNonIndexed();
  indexada.dispose();
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const colores = new Float32Array(pos.count * 3);
  const cTmp = new THREE.Color();
  const cBase = new THREE.Color();

  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const cz = -(pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const h = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const azar = hashRuido(t * 0.37, cx * 0.013 + cz * 0.029);
    const azar2 = hashRuido(cz * 0.71 + 3.1, t * 0.11);

    // Tono de césped orgánico por zonas con ligera variación por faceta triangular
    const mezclaVerde = THREE.MathUtils.clamp(
      0.5 +
        Math.sin(cx * 0.042 + 0.5) * Math.cos(cz * 0.042 - 0.3) * 0.32 +
        Math.sin((cx - cz) * 0.025) * 0.18,
      0,
      1
    );
    cBase.copy(PALETA_CESPED[2]).lerp(PALETA_CESPED[1], mezclaVerde);
    cTmp.copy(cBase).offsetHSL(0, 0, (azar2 - 0.5) * 0.024);

    // Colinas: verde oliva y piedra en laderas / cumbres
    if (h > 6.2) {
      cBase.copy(COLOR_LADERA_ROCOSA).lerp(COLOR_CUMBRE, Math.min(1, (h - 6.2) / 4.2));
      cTmp.lerp(cBase, Math.min(1, 0.55 + (h - 6.2) * 0.12));
    } else if (h > 2.4) {
      cTmp.lerp(COLOR_OLIVA_COLINA, Math.min(0.55, (h - 2.4) / 5.5));
    }

    // Senderos y claros de tierra ocre alrededor de los Centros Urbanos
    const tierra = intensidadTierra(cx, cz);
    if (tierra > 0 && h < 5.2) {
      cBase.copy(COLOR_TIERRA_OCRE).lerp(COLOR_TIERRA_OSCURA, azar2 * 0.55);
      cTmp.lerp(cBase, 0.94);
    }

    for (let k = 0; k < 3; k++) {
      const idx = (t + k) * 3;
      colores[idx] = cTmp.r;
      colores[idx + 1] = cTmp.g;
      colores[idx + 2] = cTmp.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  return geo;
}

const sueloMesh = new THREE.Mesh(
  crearGeometriaTerrenoConRelieve(),
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.96,
    metalness: 0,
  })
);
sueloMesh.rotation.x = -Math.PI / 2;
sueloMesh.receiveShadow = true;
escena.add(sueloMesh);

const plazaCentral = new THREE.Mesh(
  new THREE.CircleGeometry(7.8, 16),
  new THREE.MeshStandardMaterial({
    color: 0xb5986b,
    roughness: 0.98,
    flatShading: true,
  })
);
plazaCentral.rotation.x = -Math.PI / 2;
plazaCentral.position.set(BASE_JUGADOR.x, 0.02, BASE_JUGADOR.z);
plazaCentral.receiveShadow = true;
escena.add(plazaCentral);

// ============================================================================
// 3. ESTADO GLOBAL DE APLICACIÓN, AUDIO Y CÁMARA
// ============================================================================
let estadoJuego = 'menu'; // 'menu' | 'jugando' | 'pausa' | 'terminado'
let dificultadSeleccionada = 'normal';
let colorSeleccionado = 'azul';
let anguloOrbitaMenu = 0.6;

const audio = new SistemaAudio();

// Sistemas dinámicos de la sesión actual (se crean y destruyen limpiamente)
let gestorEntidades = null;
let economia = null;
let sistemaEpocas = null;
let combate = null;
let iaEnemiga = null;
let niebla = null;
let mapaNature = null;
let navegacion = null;
let controles = null;
let firmaUnidadesCache = '';

// Cámara isométrica en diagonal 45°: desplazamiento fijo (+42, +46, +42) respecto al objetivo
const OFFSET_CAMARA_ISO = new THREE.Vector3(42, 46, 42);
const DISTANCIA_CAMARA_DEFECTO = OFFSET_CAMARA_ISO.length();
const DIRECCION_CAMARA_ISO = OFFSET_CAMARA_ISO.clone().normalize();

const estadoCamara = {
  objetivo: new THREE.Vector3(BASE_JUGADOR.x, 0, BASE_JUGADOR.z + 1),
  distanciaActual: DISTANCIA_CAMARA_DEFECTO,
  distanciaObjetivo: DISTANCIA_CAMARA_DEFECTO,
  distanciaMin: 36,
  distanciaMax: 150,
  velocidadPan: 34,
  limiteMapa: 184,
};

const teclasPulsadas = new Set();

function centrarCamaraEnBase() {
  const tc = gestorEntidades?.centroUrbano;
  if (tc?.vivo) {
    estadoCamara.objetivo.set(tc.posicion.x, 0, tc.posicion.z + 1);
  } else {
    estadoCamara.objetivo.set(BASE_JUGADOR.x, 0, BASE_JUGADOR.z + 1);
  }
}

function actualizarCamaraJuego(dt) {
  let moverX = 0;
  let moverZ = 0;

  if (teclasPulsadas.has('KeyW') || teclasPulsadas.has('ArrowUp')) moverZ -= 1;
  if (teclasPulsadas.has('KeyS') || teclasPulsadas.has('ArrowDown')) moverZ += 1;
  if (teclasPulsadas.has('KeyA') || teclasPulsadas.has('ArrowLeft')) moverX -= 1;
  if (teclasPulsadas.has('KeyD') || teclasPulsadas.has('ArrowRight')) moverX += 1;

  if (moverX !== 0 || moverZ !== 0) {
    // Ejes alineados con la vista diagonal: Arriba = noroeste (-x,-z), Abajo = sureste (+x,+z),
    // Izquierda = suroeste (-x,+z), Derecha = noreste (+x,-z)
    const mundoX = moverX + moverZ;
    const mundoZ = moverZ - moverX;
    const invLen = 1 / Math.hypot(mundoX, mundoZ);
    const factorZoom = estadoCamara.distanciaActual / 62;
    estadoCamara.objetivo.x = THREE.MathUtils.clamp(
      estadoCamara.objetivo.x + mundoX * invLen * estadoCamara.velocidadPan * factorZoom * dt,
      -estadoCamara.limiteMapa,
      estadoCamara.limiteMapa
    );
    estadoCamara.objetivo.z = THREE.MathUtils.clamp(
      estadoCamara.objetivo.z + mundoZ * invLen * estadoCamara.velocidadPan * factorZoom * dt,
      -estadoCamara.limiteMapa,
      estadoCamara.limiteMapa
    );
  }

  estadoCamara.distanciaActual = THREE.MathUtils.lerp(
    estadoCamara.distanciaActual,
    estadoCamara.distanciaObjetivo,
    Math.min(1, dt * 10)
  );

  camara.position
    .copy(estadoCamara.objetivo)
    .addScaledVector(DIRECCION_CAMARA_ISO, estadoCamara.distanciaActual);
  camara.lookAt(estadoCamara.objetivo);

  luzSolar.position.set(
    estadoCamara.objetivo.x + 28,
    52,
    estadoCamara.objetivo.z + 24
  );
  luzSolar.target.position.set(estadoCamara.objetivo.x, 0, estadoCamara.objetivo.z);
  luzSolar.target.updateMatrixWorld();
}

function actualizarCamaraOrbitalMenu(dt) {
  anguloOrbitaMenu += dt * 0.14;
  const centroX = BASE_JUGADOR.x;
  const centroZ = BASE_JUGADOR.z;
  const radio = 46;
  camara.position.set(
    centroX + Math.cos(anguloOrbitaMenu) * radio,
    30,
    centroZ + Math.sin(anguloOrbitaMenu) * radio
  );
  camara.lookAt(centroX, 1.8, centroZ);

  luzSolar.position.set(centroX + 24, 38, centroZ + 20);
  luzSolar.target.position.set(centroX, 0, centroZ);
  luzSolar.target.updateMatrixWorld();
}

// ============================================================================
// 4. FEEDBACK VISUAL (TOASTS, TEXTOS FLOTANTES Y FIN DE PARTIDA)
// ============================================================================
function mostrarNotificacion(mensaje, tipo = 'info') {
  if (estadoJuego === 'menu') return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  if (tipo === 'error') toast.classList.add('toast-error');
  if (tipo === 'epoch') toast.classList.add('toast-epoch');
  if (tipo === 'alert') toast.classList.add('toast-alert');
  toast.textContent = mensaje;
  toastContainerEl.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 2850);
}

function mostrarTextoFlotante(tipoRecurso, cantidad, posicionMundo) {
  const pos = posicionMundo.clone();
  pos.y += 4.2;
  pos.project(camara);
  if (pos.z > 1) return;

  const x = (pos.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-pos.y * 0.5 + 0.5) * window.innerHeight;

  const el = document.createElement('div');
  const claseRes =
    tipoRecurso === 'oro'
      ? 'gold'
      : tipoRecurso === 'hierro'
      ? 'iron'
      : tipoRecurso === 'madera'
      ? 'gold'
      : 'food';
  el.className = `floating-text ${claseRes}`;
  el.style.left = `${x + (Math.random() * 28 - 14)}px`;
  el.style.top = `${y}px`;
  el.textContent =
    tipoRecurso === 'madera'
      ? `+${cantidad} Madera`
      : tipoRecurso === 'oro'
      ? `+${cantidad} Oro`
      : tipoRecurso === 'hierro'
      ? `+${cantidad} Hierro`
      : `+${cantidad} Alimento`;
  floatingTextsEl.appendChild(el);

  window.setTimeout(() => {
    el.remove();
  }, 1300);
}

function mostrarFinDePartida(resultado) {
  estadoJuego = 'terminado';
  teclasPulsadas.clear();
  pauseMenuOverlay.classList.add('hidden');

  const esVictoria = resultado === 'victoria';
  gameOverCard.classList.toggle('defeat', !esVictoria);
  gameOverIcon.textContent = esVictoria ? '🏆' : '💀';
  gameOverTitle.textContent = esVictoria ? '¡VICTORIA!' : 'DERROTA';
  gameOverSubtitle.textContent = esVictoria
    ? 'Has destruido el Centro Urbano enemigo y asegurado el dominio de Empire Frontino.'
    : 'Tu Centro Urbano ha sido destruido por las fuerzas enemigas.';
  gameOverOverlay.classList.remove('hidden');
}

// ============================================================================
// 5. CICLO DE VIDA DE PARTIDA (LIMPIEZA SIN FUGAS, VISTA PREVIA, INICIO Y PAUSA)
// ============================================================================
function limpiarSesionActual() {
  teclasPulsadas.clear();
  firmaUnidadesCache = '';
  floatingTextsEl.innerHTML = '';
  toastContainerEl.innerHTML = '';
  healthBarsEl.innerHTML = '';
  selectionBoxEl.style.display = 'none';

  controles?.destruir();
  niebla?.destruir();
  mapaNature?.destruir();
  iaEnemiga?.destruir();
  combate?.destruir();
  gestorEntidades?.destruir();

  controles = null;
  niebla = null;
  mapaNature = null;
  navegacion = null;
  iaEnemiga = null;
  combate = null;
  economia = null;
  sistemaEpocas = null;
  gestorEntidades = null;
}

function poblarMapaBase(gestor) {
  const bx = BASE_JUGADOR.x;
  const bz = BASE_JUGADOR.z;

  // Base inicial del jugador en esquina suroeste (-148, 148)
  gestor.crearCentroUrbano(bx, bz, 'jugador');

  // Arranque temprano: 2 arbustos de bayas silvestres (300 Alimento c/u), 1 Mina de Hierro (800) y bosque talable cercano
  gestor.crearArbustoBayas(bx - 11.5, bz - 8.5, 'Arbusto de Bayas Silvestres');
  gestor.crearArbustoBayas(bx - 14.5, bz - 4.0, 'Arbusto de Bayas Silvestres');
  gestor.crearMinaHierro(bx + 13.0, bz - 10.0, 'Mina de Hierro Inicial');

  // Bosques maderables recolectables (150 Madera c/u) alrededor de la base y por el mapa 400x400
  const arbolesBase = [
    [bx - 16, bz + 8],
    [bx - 19, bz + 4],
    [bx - 13, bz + 12],
    [bx - 21, bz + 10],
    [bx + 15, bz + 10],
    [bx + 19, bz + 6],
    [bx + 12, bz + 14],
    [bx + 4, bz - 17],
    [bx - 2, bz - 19],
    [-106, 98],
    [-100, 94],
    [-95, 102],
    [-70, 120],
    [-64, 116],
    [-30, 32],
    [-24, 28],
    [28, -24],
    [34, -20],
    [98, -88],
    [104, -92],
  ];
  for (const [ax, az] of arbolesBase) {
    gestor.crearArbolRecolectable(ax, az, 'Árbol Maderable');
  }

  // Minas de Hierro (800 c/u) y Bayas silvestres distribuidas por el mapa 400x400
  gestor.crearArbustoBayas(-102.0, 90.0, 'Arbusto de Bayas Oeste');
  gestor.crearMinaHierro(-64.0, 128.0, 'Mina de las Colinas Sur');
  gestor.crearMinaHierro(-26.0, 20.0, 'Mina del Puente Imperial');
  gestor.crearArbustoBayas(26.0, -20.0, 'Arbusto de Bayas Central');
  gestor.crearMinaHierro(64.0, -128.0, 'Mina de las Colinas Norte');
  gestor.crearMinaHierro(78.0, -22.0, 'Mina del Paso Este');

  // 6 Vetas de Oro estratégicas en pasos de montaña y valles disputados
  gestor.crearVetaOro(-96.0, 118.0, 'Veta de Oro del Desfiladero SO');
  gestor.crearVetaOro(-34.0, 62.0, 'Veta de Oro de la Colina Central');
  gestor.crearVetaOro(34.0, -62.0, 'Veta de Oro del Alto Norte');
  gestor.crearVetaOro(56.0, 92.0, 'Veta de Oro de la Cordillera Sureste');
  gestor.crearVetaOro(-56.0, -92.0, 'Veta de Oro de la Cordillera Noroeste');
  gestor.crearVetaOro(108.0, -116.0, 'Veta de Oro de la Fortaleza NE');

  // 3 Aldeanos iniciales frente al Centro Urbano aliado
  gestor.crearAldeano(bx - 2.6, bz + 5.2);
  gestor.crearAldeano(bx, bz + 5.8);
  gestor.crearAldeano(bx + 2.6, bz + 5.2);
}

/**
 * Monta un escenario tranquilo de fondo para la pantalla de inicio con cámara orbital.
 */
function prepararVistaPreviaMenu() {
  limpiarSesionActual();

  const paleta = COLORES_CIVILIZACION[colorSeleccionado] || COLORES_CIVILIZACION.azul;
  gestorEntidades = new GestorEntidades(escena, paleta.hex);
  poblarMapaBase(gestorEntidades);

  // Escenario 3D rico (Kenney Nature + Castle + Town + TD) visible en la cámara orbital del menú
  mapaNature = new MapaNature({ escena });
  mapaNature.construirTodo(gestorEntidades.recursos, true);

  estadoJuego = 'menu';
  document.body.classList.remove('tema-epoca-2', 'tema-epoca-3', 'orbital-targeting');
  document.body.classList.add('tema-epoca-1');
  btnOrbitalStrike.classList.add('hidden');
  btnOrbitalStrike.classList.remove('active-mode');
  hudEl.classList.add('hidden');
  pauseMenuOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');
  startMenuOverlay.classList.remove('hidden');
}

/**
 * Inicializa una batalla completa limpia con la dificultad y color elegidos.
 */
function iniciarNuevaPartida() {
  audio.activarDesdeInteraccion();
  limpiarSesionActual();

  const paleta = COLORES_CIVILIZACION[colorSeleccionado] || COLORES_CIVILIZACION.azul;
  const dif = DIFICULTADES[dificultadSeleccionada] || DIFICULTADES.normal;

  gestorEntidades = new GestorEntidades(escena, paleta.hex);
  poblarMapaBase(gestorEntidades);

  economia = new SistemaEconomia({
    gestorEntidades,
    audio,
    alDepositarRecurso: mostrarTextoFlotante,
    notificar: mostrarNotificacion,
  });

  sistemaEpocas = new SistemaEpocas({
    economia,
    gestorEntidades,
    audio,
    alCambiarEpoca: () => {
      actualizarHUD(true);
    },
    notificar: mostrarNotificacion,
  });
  economia.vincularSistemaEpocas(sistemaEpocas);

  combate = new SistemaCombate({
    escena,
    gestorEntidades,
    audio,
    contenedorBarrasHp: healthBarsEl,
    alDestruirEntidad: (entidad) => {
      controles?.limpiarEntidadDestruida(entidad);
    },
    alTerminarPartida: (resultado) => {
      controles?.cancelarModoConstruccion(false);
      controles?.cancelarModoBombardeoOrbital(false);
      mostrarFinDePartida(resultado);
    },
    notificar: mostrarNotificacion,
  });
  economia.vincularCombate(combate);

  iaEnemiga = new SistemaIAEnemiga({
    escena,
    gestorEntidades,
    combate,
    dificultad: dif.id,
    notificar: mostrarNotificacion,
  });
  iaEnemiga.inicializarBaseEnemiga();

  mapaNature = new MapaNature({ escena });
  mapaNature.construirTodo(gestorEntidades.recursos, false);

  navegacion = new SistemaNavegacion({ gestorEntidades });
  gestorEntidades.vincularNavegacion(navegacion);
  economia.vincularNavegacion(navegacion);
  combate.vincularNavegacion(navegacion);
  navegacion.actualizarMapaNavegacion();

  niebla = new SistemaNiebla({
    escena,
    gestorEntidades,
    plazaEnemigaMesh: iaEnemiga.plazaEnemigaMesh,
    mapaNature,
  });

  controles = new SistemaControles({
    domElement: renderer.domElement,
    camara,
    sueloMesh,
    gestorEntidades,
    economia,
    combate,
    niebla,
    cuadroSeleccionEl: selectionBoxEl,
    alCambiarSeleccion: () => {
      actualizarPanelContextual(true);
    },
    alCambiarModoOrbital: (activo) => {
      btnOrbitalStrike.classList.toggle('active-mode', Boolean(activo));
      if (activo) {
        mostrarNotificacion(
          '🛰️ Mira orbital activa: haz clic izquierdo en un punto visible del mapa (ESC o clic derecho cancela).',
          'epoch'
        );
      }
    },
    alCambiarModoConstruccion: (modo) => {
      btnBuildHouse.classList.toggle('active-mode', modo === 'vivienda');
      btnBuildFarm.classList.toggle('active-mode', modo === 'granja');
      btnBuildTC.classList.toggle('active-mode', modo === 'centro_urbano');
      btnBuildDepot.classList.toggle('active-mode', modo === 'deposito');
      btnBuildBarracks.classList.toggle('active-mode', modo === 'cuartel');
      btnBuildFactory.classList.toggle('active-mode', modo === 'fabrica');
      btnBuildUniversity.classList.toggle('active-mode', modo === 'universidad');
      btnBuildHangar.classList.toggle('active-mode', modo === 'hangar');
      btnBuildTower.classList.toggle('active-mode', modo === 'torre');
      btnBuildWall.classList.toggle('active-mode', modo === 'muralla');
      btnBuildGate.classList.toggle('active-mode', modo === 'porton');
      if (modo === 'cuartel') {
        mostrarNotificacion(
          'Haz clic izquierdo en un lugar libre para construir el Cuartel (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'fabrica') {
        mostrarNotificacion(
          'Haz clic izquierdo para colocar la Fábrica Pesada (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'universidad') {
        mostrarNotificacion(
          'Haz clic izquierdo para colocar el Centro de Investigación (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'hangar') {
        mostrarNotificacion(
          'Haz clic izquierdo para colocar el Hangar Aéreo (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'torre') {
        mostrarNotificacion(
          'Haz clic izquierdo para colocar la Torre de Vigilancia (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'muralla') {
        mostrarNotificacion(
          'Arrastra con clic izquierdo para trazar una hilera de murallas en rejilla 4×4 (ESC o clic derecho cancela).',
          'info'
        );
      } else if (modo === 'porton') {
        mostrarNotificacion(
          'Clic izquierdo coloca el Portón · Tecla R gira 45° · Se abre automáticamente para aliados.',
          'info'
        );
      }
    },
    notificar: mostrarNotificacion,
  });

  // Resetear cámara centrada sobre el Centro Urbano aliado
  estadoCamara.distanciaActual = DISTANCIA_CAMARA_DEFECTO;
  estadoCamara.distanciaObjetivo = DISTANCIA_CAMARA_DEFECTO;
  centrarCamaraEnBase();
  actualizarCamaraJuego(0);

  niebla.actualizar(0.2, combate, controles);

  pauseMetaEl.textContent = `Dificultad: ${dif.nombre} · ${paleta.nombre}`;

  startMenuOverlay.classList.add('hidden');
  pauseMenuOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');
  hudEl.classList.remove('hidden');

  estadoJuego = 'jugando';
  reloj.getDelta();
  actualizarHUD(true);
  mostrarNotificacion(
    `¡Batalla iniciada (${dif.nombre})! Tienes ${Math.round(dif.tiempoGracia)}s de tregua inicial.`,
    'info'
  );
}

function pausarPartida() {
  if (estadoJuego !== 'jugando') return;
  estadoJuego = 'pausa';
  teclasPulsadas.clear();
  controles?.cancelarModoConstruccion(false);
  controles?.cancelarModoBombardeoOrbital(false);
  pauseMenuOverlay.classList.remove('hidden');
}

function reanudarPartida() {
  if (estadoJuego !== 'pausa') return;
  estadoJuego = 'jugando';
  pauseMenuOverlay.classList.add('hidden');
  reloj.getDelta(); // Descartar tiempo transcurrido durante la pausa
}

function alternarPausa() {
  if (estadoJuego === 'jugando') {
    pausarPartida();
  } else if (estadoJuego === 'pausa') {
    reanudarPartida();
  }
}

// ============================================================================
// 6. EVENTOS DE MENÚS, TECLADO, RATÓN Y BOTONES DEL HUD
// ============================================================================
difficultySelector.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-difficulty]');
  if (!btn) return;
  dificultadSeleccionada = btn.dataset.difficulty;
  for (const b of difficultySelector.querySelectorAll('.option-btn')) {
    b.classList.toggle('selected', b === btn);
  }
});

colorSelector.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-color]');
  if (!btn) return;
  colorSeleccionado = btn.dataset.color;
  for (const b of colorSelector.querySelectorAll('.option-btn')) {
    b.classList.toggle('selected', b === btn);
  }
  if (estadoJuego === 'menu') {
    prepararVistaPreviaMenu();
  }
});

btnStartBattle.addEventListener('click', () => {
  iniciarNuevaPartida();
});

btnPauseGame.addEventListener('click', () => {
  alternarPausa();
});

btnResumeGame.addEventListener('click', () => {
  reanudarPartida();
});

btnPauseRestart.addEventListener('click', () => {
  iniciarNuevaPartida();
});

btnReturnMenu.addEventListener('click', () => {
  prepararVistaPreviaMenu();
});

btnRestartGame.addEventListener('click', () => {
  iniciarNuevaPartida();
});

btnGameOverMenu.addEventListener('click', () => {
  prepararVistaPreviaMenu();
});

function centrarCamaraEnPunto(x, z) {
  estadoCamara.objetivo.set(
    THREE.MathUtils.clamp(x, -estadoCamara.limiteMapa, estadoCamara.limiteMapa),
    0,
    THREE.MathUtils.clamp(z + 1, -estadoCamara.limiteMapa, estadoCamara.limiteMapa)
  );
}

function activarGrupoControl(numero) {
  if (estadoJuego !== 'jugando' || !controles) return;
  const resultado = controles.seleccionarGrupoControl(numero);
  if (resultado.seleccionado && resultado.dobleToque && resultado.centro) {
    centrarCamaraEnPunto(resultado.centro.x, resultado.centro.z);
  }
  actualizarInsigniasGrupos();
}

function actualizarInsigniasGrupos() {
  if (!controles) return;
  const resumen = controles.obtenerResumenGrupos();
  for (const num of [1, 2, 3]) {
    const btn = groupBadges[num];
    if (!btn) continue;
    const info = resumen[num];
    const countEl = btn.querySelector('.group-count');
    if (countEl) countEl.textContent = String(info.cantidad);
    btn.classList.toggle('empty', info.cantidad === 0);
    btn.classList.toggle('active-group', info.activo);
  }
}

controlGroupsBar.addEventListener('click', (e) => {
  if (estadoJuego !== 'jugando') return;
  const btn = e.target.closest('[data-group]');
  if (!btn) return;
  const num = Number(btn.dataset.group);
  if (num >= 1 && num <= 3) {
    activarGrupoControl(num);
  }
});

window.addEventListener('keydown', (e) => {
  const codigo = e.code;

  // Tecla P: abrir o cerrar el menú de Pausa
  if (codigo === 'KeyP' && !e.repeat) {
    if (estadoJuego === 'jugando' || estadoJuego === 'pausa') {
      e.preventDefault();
      alternarPausa();
    }
    return;
  }

  // Tecla Escape estando en pausa reanuda la partida
  if (codigo === 'Escape' && !e.repeat && estadoJuego === 'pausa') {
    e.preventDefault();
    reanudarPartida();
    return;
  }

  if (estadoJuego !== 'jugando') return;

  // Grupos de control: Ctrl + 1..3 asigna; 1..3 selecciona (doble toque < 400ms centra cámara)
  const mapaGrupo = {
    Digit1: 1,
    Numpad1: 1,
    Digit2: 2,
    Numpad2: 2,
    Digit3: 3,
    Numpad3: 3,
  };
  if (mapaGrupo[codigo] && !e.repeat) {
    const numGrupo = mapaGrupo[codigo];
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      controles?.asignarGrupoControl(numGrupo);
      actualizarInsigniasGrupos();
    } else {
      activarGrupoControl(numGrupo);
    }
    return;
  }

  // Atajo H o Espacio: centrar la cámara inmediatamente sobre tu Centro Urbano
  if (codigo === 'KeyH' || codigo === 'Space') {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    centrarCamaraEnBase();
    return;
  }

  // Atajo S: detiene las unidades seleccionadas; si no había acción activa, mueve cámara abajo
  if (codigo === 'KeyS') {
    if (!e.repeat && controles?.seleccion.tipo === 'unidades') {
      const detuvoAlgo = controles.detenerSeleccionActual();
      if (detuvoAlgo) {
        mostrarNotificacion('Unidades detenidas (S).', 'info');
        return;
      }
    }
    teclasPulsadas.add(codigo);
    return;
  }

  if (
    codigo === 'KeyW' ||
    codigo === 'KeyA' ||
    codigo === 'KeyD' ||
    codigo === 'ArrowUp' ||
    codigo === 'ArrowDown' ||
    codigo === 'ArrowLeft' ||
    codigo === 'ArrowRight'
  ) {
    teclasPulsadas.add(codigo);
  }
});

window.addEventListener('keyup', (e) => {
  teclasPulsadas.delete(e.code);
});

window.addEventListener('blur', () => {
  teclasPulsadas.clear();
});

renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (estadoJuego !== 'jugando') return;
    e.preventDefault();
    estadoCamara.distanciaObjetivo = THREE.MathUtils.clamp(
      estadoCamara.distanciaObjetivo + Math.sign(e.deltaY) * 6,
      estadoCamara.distanciaMin,
      estadoCamara.distanciaMax
    );
  },
  { passive: false }
);

btnTrainVillager.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !economia || !controles) return;
  const tcSel = controles.seleccion.tipo === 'centro_urbano' ? controles.seleccion.entidades[0] : null;
  economia.solicitarAldeano(tcSel);
  actualizarHUD(true);
});

btnTrainScout.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !economia || !controles) return;
  const tcSel = controles.seleccion.tipo === 'centro_urbano' ? controles.seleccion.entidades[0] : null;
  economia.solicitarExplorador(tcSel);
  actualizarHUD(true);
});

btnBuildHouse.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'vivienda') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionVivienda();
  }
});

btnBuildFarm.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'granja') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionGranja();
  }
});

btnReseedFarm.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  const sel = controles.seleccion.entidades[0];
  if (sel?.esGranjaConstruida && sel.agotada) {
    economia.resembrarGranja(sel);
    actualizarHUD(true);
  }
});

btnBuildTC.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'centro_urbano') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionCentroUrbano();
  }
});

btnBuildDepot.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'deposito') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionDeposito();
  }
});

btnBuildBarracks.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'cuartel') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionCuartel();
  }
});

btnBuildFactory.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'fabrica') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionFabrica();
  }
});

btnBuildUniversity.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'universidad') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionUniversidad();
  }
});

btnBuildHangar.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'hangar') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionHangar();
  }
});

btnBuildTower.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'torre') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionTorre();
  }
});

btnBuildWall.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'muralla') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionMuralla();
  }
});

btnBuildGate.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.modoConstruccion === 'porton') {
    controles.cancelarModoConstruccion(true);
  } else {
    controles.activarModoConstruccionPorton();
  }
});

btnConvertGate.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  const sel = controles.seleccion.entidades[0];
  if (sel?.tipo === 'muralla') {
    const porton = economia.convertirMurallaEnPuerta(sel);
    if (porton) {
      controles.establecerSeleccion('fortificacion', [porton]);
      actualizarHUD(true);
    }
  }
});

btnDemolishStructure.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles) return;
  if (controles.demolerSeleccionActual()) {
    actualizarHUD(true);
  }
});

btnTrainMilitary.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  if (controles.seleccion.tipo === 'cuartel' && controles.seleccion.entidades[0]) {
    economia.solicitarUnidadMilitar(controles.seleccion.entidades[0]);
    actualizarHUD(true);
  }
});

btnTrainHeavy.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  if (controles.seleccion.tipo === 'fabrica' && controles.seleccion.entidades[0]) {
    economia.solicitarUnidadPesada(controles.seleccion.entidades[0]);
    actualizarHUD(true);
  }
});

btnTrainAir.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  if (controles.seleccion.tipo === 'hangar' && controles.seleccion.entidades[0]) {
    economia.solicitarUnidadAerea(controles.seleccion.entidades[0]);
    actualizarHUD(true);
  }
});

universityTechActions.addEventListener('click', (e) => {
  if (estadoJuego !== 'jugando' || !controles || !economia) return;
  const btn = e.target.closest('[data-tech]');
  if (!btn) return;
  const idTech = btn.dataset.tech;
  if (controles.seleccion.tipo === 'universidad' && controles.seleccion.entidades[0]) {
    economia.iniciarInvestigacionTecnologia(idTech, controles.seleccion.entidades[0]);
    actualizarHUD(true);
  }
});

btnAdvanceEpoch.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !sistemaEpocas) return;
  sistemaEpocas.iniciarAvanceEpoca();
  actualizarHUD(true);
});

btnOrbitalStrike.addEventListener('click', () => {
  if (estadoJuego !== 'jugando' || !controles || !sistemaEpocas) return;
  if (controles.modoBombardeoOrbital) {
    controles.cancelarModoBombardeoOrbital(true);
  } else {
    controles.activarModoBombardeoOrbital(sistemaEpocas.epocaActual);
  }
});

btnToggleAudio.addEventListener('click', () => {
  const silenciado = audio.alternarSilencio();
  btnToggleAudio.textContent = silenciado ? '🔇' : '🔊';
  btnToggleAudio.classList.toggle('muted', silenciado);
});

// Botones pequeños alrededor del anillo del minimapa circular
document.getElementById('btn-minimap-center')?.addEventListener('click', () => {
  if (estadoJuego !== 'jugando') return;
  centrarCamaraEnBase();
});

document.getElementById('btn-minimap-zoom')?.addEventListener('click', () => {
  if (estadoJuego !== 'jugando') return;
  estadoCamara.distanciaObjetivo =
    Math.abs(estadoCamara.distanciaObjetivo - DISTANCIA_CAMARA_DEFECTO) < 1
      ? estadoCamara.distanciaMax * 0.75
      : DISTANCIA_CAMARA_DEFECTO;
});

document.getElementById('btn-minimap-pause')?.addEventListener('click', () => {
  alternarPausa();
});

// Tooltip con el coste completo de cada botón cuadrado del panel de comandos
document.addEventListener('mouseover', (e) => {
  const btn = e.target.closest?.('.action-btn');
  if (!btn) return;
  const nombre = btn.querySelector('strong')?.textContent?.trim();
  const detalle = btn.querySelector('small')?.textContent?.trim();
  if (nombre) btn.title = detalle ? `${nombre} — ${detalle}` : nombre;
});

// ============================================================================
// 7. MINIMAPA TÁCTICO 2D CIRCULAR (ROMBO ISOMÉTRICO) SINCRONIZADO CON LA NIEBLA DE GUERRA
// ============================================================================
// El mapa cuadrado se dibuja girado 45° y reducido para encajar en el círculo (vista isométrica)
const MINIMAPA_ESCALA = 0.7;
function mundoAMinimapa(x, z) {
  const u = (x + MAPA_HALF_EXTENT) / (MAPA_HALF_EXTENT * 2);
  const v = (z + MAPA_HALF_EXTENT) / (MAPA_HALF_EXTENT * 2);
  return {
    mx: THREE.MathUtils.clamp(u * minimapCanvas.width, 2, minimapCanvas.width - 2),
    my: THREE.MathUtils.clamp(v * minimapCanvas.height, 2, minimapCanvas.height - 2),
  };
}

function moverCamaraDesdeMinimapa(evento) {
  if (estadoJuego !== 'jugando') return;
  const rect = minimapCanvas.getBoundingClientRect();
  const nx = THREE.MathUtils.clamp((evento.clientX - rect.left) / rect.width, 0, 1);
  const ny = THREE.MathUtils.clamp((evento.clientY - rect.top) / rect.height, 0, 1);

  // Deshacer la rotación de 45° y la escala del minimapa en rombo (vista isométrica)
  const px = (nx - 0.5) * minimapCanvas.width;
  const py = (ny - 0.5) * minimapCanvas.height;
  const cos = Math.SQRT1_2;
  const sin = Math.SQRT1_2;
  const mapaPx = (px * cos + py * sin) / MINIMAPA_ESCALA;
  const mapaPy = (-px * sin + py * cos) / MINIMAPA_ESCALA;
  const u = THREE.MathUtils.clamp(0.5 + mapaPx / minimapCanvas.width, 0, 1);
  const v = THREE.MathUtils.clamp(0.5 + mapaPy / minimapCanvas.height, 0, 1);

  const mundoX = (u * 2 - 1) * MAPA_HALF_EXTENT;
  const mundoZ = (v * 2 - 1) * MAPA_HALF_EXTENT;

  estadoCamara.objetivo.x = THREE.MathUtils.clamp(
    mundoX,
    -estadoCamara.limiteMapa,
    estadoCamara.limiteMapa
  );
  estadoCamara.objetivo.z = THREE.MathUtils.clamp(
    mundoZ,
    -estadoCamara.limiteMapa,
    estadoCamara.limiteMapa
  );
}

let arrastrandoMinimapa = false;
minimapCanvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || estadoJuego !== 'jugando') return;
  e.stopPropagation();
  arrastrandoMinimapa = true;
  moverCamaraDesdeMinimapa(e);
});

window.addEventListener('pointermove', (e) => {
  if (!arrastrandoMinimapa) return;
  moverCamaraDesdeMinimapa(e);
});

window.addEventListener('pointerup', () => {
  arrastrandoMinimapa = false;
});

function dibujarMinimapa() {
  if (!gestorEntidades || !niebla) return;
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;

  // Fondo del círculo y transformación isométrica (rombo girado 45°)
  minimapCtx.fillStyle = '#0d1510';
  minimapCtx.fillRect(0, 0, w, h);
  minimapCtx.save();
  minimapCtx.translate(w / 2, h / 2);
  minimapCtx.rotate(Math.PI / 4);
  minimapCtx.scale(MINIMAPA_ESCALA, MINIMAPA_ESCALA);
  minimapCtx.translate(-w / 2, -h / 2);

  minimapCtx.fillStyle = '#386336';
  minimapCtx.fillRect(0, 0, w, h);

  minimapCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  minimapCtx.lineWidth = 1;
  for (let i = 32; i < w; i += 32) {
    minimapCtx.beginPath();
    minimapCtx.moveTo(i, 0);
    minimapCtx.lineTo(i, h);
    minimapCtx.stroke();
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, i);
    minimapCtx.lineTo(w, i);
    minimapCtx.stroke();
  }

  mapaNature?.dibujarEnMinimapa(minimapCtx, mundoAMinimapa);

  for (const r of gestorEntidades.recursos) {
    if (!r.vivo || !niebla.estaExplorado(r.posicion.x, r.posicion.z)) continue;
    const { mx, my } = mundoAMinimapa(r.posicion.x, r.posicion.z);
    minimapCtx.fillStyle =
      r.tipoRecurso === 'madera'
        ? '#15803d'
        : r.tipoRecurso === 'oro'
        ? '#f59e0b'
        : r.tipoRecurso === 'hierro'
        ? '#cbd5e1'
        : '#facc15';
    minimapCtx.beginPath();
    minimapCtx.arc(mx, my, r.tipoRecurso === 'madera' ? 1.9 : r.tipoRecurso === 'oro' ? 3.1 : 2.7, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  minimapCtx.drawImage(niebla.canvas, 0, 0, w, h);

  for (const tc of gestorEntidades.centrosUrbanosJugador) {
    if (!tc.vivo) continue;
    const { mx, my } = mundoAMinimapa(tc.posicion.x, tc.posicion.z);
    minimapCtx.fillStyle = '#22c55e';
    minimapCtx.fillRect(mx - 4, my - 4, 8, 8);
    minimapCtx.strokeStyle = '#dcfce7';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 4, my - 4, 8, 8);
  }

  for (const v of gestorEntidades.viviendas) {
    if (!v.vivo) continue;
    const { mx, my } = mundoAMinimapa(v.posicion.x, v.posicion.z);
    minimapCtx.fillStyle = '#86efac';
    minimapCtx.fillRect(mx - 2.2, my - 2.2, 4.4, 4.4);
  }

  for (const dp of gestorEntidades.depositos) {
    if (!dp.vivo) continue;
    const { mx, my } = mundoAMinimapa(dp.posicion.x, dp.posicion.z);
    minimapCtx.fillStyle = '#f59e0b';
    minimapCtx.fillRect(mx - 3, my - 3, 6, 6);
  }

  for (const cr of gestorEntidades.carretas) {
    if (!cr.vivo) continue;
    const { mx, my } = mundoAMinimapa(cr.posicion.x, cr.posicion.z);
    minimapCtx.fillStyle = '#fde047';
    minimapCtx.fillRect(mx - 1.6, my - 1.6, 3.2, 3.2);
  }

  for (const c of gestorEntidades.cuarteles) {
    if (!c.vivo || c.bando !== 'jugador') continue;
    const { mx, my } = mundoAMinimapa(c.posicion.x, c.posicion.z);
    minimapCtx.fillStyle = '#4ade80';
    minimapCtx.fillRect(mx - 3, my - 3, 6, 6);
  }

  for (const f of gestorEntidades.fabricas) {
    if (!f.vivo || f.bando !== 'jugador') continue;
    const { mx, my } = mundoAMinimapa(f.posicion.x, f.posicion.z);
    minimapCtx.fillStyle = '#10b981';
    minimapCtx.fillRect(mx - 3.5, my - 3.5, 7, 7);
    minimapCtx.strokeStyle = '#fef08a';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 3.5, my - 3.5, 7, 7);
  }

  for (const h of gestorEntidades.hangares) {
    if (!h.vivo || h.bando !== 'jugador') continue;
    const { mx, my } = mundoAMinimapa(h.posicion.x, h.posicion.z);
    minimapCtx.fillStyle = '#0ea5e9';
    minimapCtx.fillRect(mx - 3.5, my - 3.5, 7, 7);
    minimapCtx.strokeStyle = '#e0f2fe';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 3.5, my - 3.5, 7, 7);
  }

  for (const u of gestorEntidades.universidades) {
    if (!u.vivo || u.bando !== 'jugador') continue;
    const { mx, my } = mundoAMinimapa(u.posicion.x, u.posicion.z);
    minimapCtx.fillStyle = '#a855f7';
    minimapCtx.fillRect(mx - 3.5, my - 3.5, 7, 7);
    minimapCtx.strokeStyle = '#f3e8ff';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 3.5, my - 3.5, 7, 7);
  }

  for (const t of gestorEntidades.torres) {
    if (!t.vivo) continue;
    const { mx, my } = mundoAMinimapa(t.posicion.x, t.posicion.z);
    minimapCtx.fillStyle = '#22c55e';
    minimapCtx.fillRect(mx - 2.5, my - 2.5, 5, 5);
    minimapCtx.strokeStyle = '#7dd3fc';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 2.5, my - 2.5, 5, 5);
  }

  for (const mr of gestorEntidades.murallas) {
    if (!mr.vivo) continue;
    const { mx, my } = mundoAMinimapa(mr.posicion.x, mr.posicion.z);
    minimapCtx.fillStyle = '#cbd5e1';
    minimapCtx.fillRect(mx - 1.8, my - 1.8, 3.6, 3.6);
  }

  for (const pt of gestorEntidades.portones) {
    if (!pt.vivo) continue;
    const { mx, my } = mundoAMinimapa(pt.posicion.x, pt.posicion.z);
    minimapCtx.fillStyle = '#38bdf8';
    minimapCtx.fillRect(mx - 2.2, my - 2.2, 4.4, 4.4);
  }

  minimapCtx.fillStyle = '#86efac';
  for (const a of gestorEntidades.aldeanos) {
    if (!a.vivo) continue;
    const { mx, my } = mundoAMinimapa(a.posicion.x, a.posicion.z);
    minimapCtx.fillRect(mx - 1.4, my - 1.4, 2.8, 2.8);
  }

  for (const m of gestorEntidades.unidadesMilitares) {
    if (!m.vivo || m.bando !== 'jugador') continue;
    const { mx, my } = mundoAMinimapa(m.posicion.x, m.posicion.z);
    minimapCtx.fillStyle = m.esAerea
      ? '#38bdf8'
      : m.subtipo === 'explorador'
      ? '#2dd4bf'
      : '#22c55e';
    minimapCtx.beginPath();
    if (m.esAerea) {
      minimapCtx.moveTo(mx, my - 3);
      minimapCtx.lineTo(mx + 2.8, my + 2.2);
      minimapCtx.lineTo(mx - 2.8, my + 2.2);
      minimapCtx.closePath();
    } else {
      minimapCtx.arc(mx, my, 2.1, 0, Math.PI * 2);
    }
    minimapCtx.fill();
  }

  if (
    gestorEntidades.centroUrbanoEnemigo?.vivo &&
    niebla.esVisible(
      gestorEntidades.centroUrbanoEnemigo.posicion.x,
      gestorEntidades.centroUrbanoEnemigo.posicion.z
    )
  ) {
    const { mx, my } = mundoAMinimapa(
      gestorEntidades.centroUrbanoEnemigo.posicion.x,
      gestorEntidades.centroUrbanoEnemigo.posicion.z
    );
    minimapCtx.fillStyle = '#dc2626';
    minimapCtx.fillRect(mx - 4, my - 4, 8, 8);
    minimapCtx.strokeStyle = '#fecaca';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(mx - 4, my - 4, 8, 8);
  }

  for (const c of gestorEntidades.cuarteles) {
    if (!c.vivo || c.bando !== 'enemigo') continue;
    if (!niebla.esVisible(c.posicion.x, c.posicion.z)) continue;
    const { mx, my } = mundoAMinimapa(c.posicion.x, c.posicion.z);
    minimapCtx.fillStyle = '#ef4444';
    minimapCtx.fillRect(mx - 3, my - 3, 6, 6);
  }

  for (const m of gestorEntidades.unidadesMilitares) {
    if (!m.vivo || m.bando !== 'enemigo') continue;
    if (!niebla.esVisible(m.posicion.x, m.posicion.z)) continue;
    const { mx, my } = mundoAMinimapa(m.posicion.x, m.posicion.z);
    minimapCtx.fillStyle = '#f87171';
    minimapCtx.beginPath();
    minimapCtx.arc(mx, my, 2.2, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  const camCenter = mundoAMinimapa(estadoCamara.objetivo.x, estadoCamara.objetivo.z);
  const anchoCaja = Math.max(12, (estadoCamara.distanciaActual / MAPA_TAMANO) * w * 1.45);
  const altoCaja = anchoCaja * 0.72;
  minimapCtx.strokeStyle = 'rgba(255, 250, 220, 0.9)';
  minimapCtx.lineWidth = 1.25;
  minimapCtx.strokeRect(
    camCenter.mx - anchoCaja / 2,
    camCenter.my - altoCaja / 2,
    anchoCaja,
    altoCaja
  );
  minimapCtx.restore();
}

// ============================================================================
// 8. ACTUALIZACIÓN DEL HUD
// ============================================================================
function actualizarHUD(forzarPanel = false) {
  if (!economia || !sistemaEpocas || !iaEnemiga || !controles) return;

  resWoodEl.textContent = String(economia.madera);
  resFoodEl.textContent = String(economia.alimento);
  resIronEl.textContent = String(economia.hierro);
  resGoldEl.textContent = String(economia.oro);
  resPopEl.textContent = `${economia.obtenerPoblacionActual()}/${economia.poblacionMax}`;

  const estadoOleada = iaEnemiga.obtenerEstadoTemporizador();
  if (!estadoOleada.baseActiva) {
    waveCountdownEl.textContent = 'Base caída';
    waveCountdownEl.classList.remove('grace');
  } else if (estadoOleada.enGracia) {
    waveCountdownEl.textContent = `Tregua: ${estadoOleada.segundos}s`;
    waveCountdownEl.classList.add('grace');
  } else {
    waveCountdownEl.textContent = `Oleada ${estadoOleada.proximaOleada}: ${estadoOleada.segundos}s`;
    waveCountdownEl.classList.remove('grace');
  }

  const epoca = sistemaEpocas.obtenerDatosEpocaActual();
  const siguiente = sistemaEpocas.obtenerSiguienteEpoca();
  epochNameEl.textContent = epoca.nombre;
  epochNameEl.classList.toggle('modern', epoca.numero === 2);
  epochNameEl.classList.toggle('future', epoca.numero >= 3);

  if (!siguiente || epoca.numero >= EPOCA_MAXIMA) {
    btnEpochLabel.textContent = '✓ Época III: Era Futura Alcanzada';
    btnAdvanceEpoch.disabled = true;
    btnAdvanceEpoch.classList.add('completed');
    epochProgressTrack.classList.add('hidden');
  } else if (sistemaEpocas.investigando) {
    const pct = Math.round(sistemaEpocas.obtenerPorcentajeInvestigacion() * 100);
    btnEpochLabel.textContent = `Investigando ${siguiente.nombreCorto}... ${pct}%`;
    btnAdvanceEpoch.disabled = true;
    btnAdvanceEpoch.classList.remove('completed');
    epochProgressTrack.classList.remove('hidden');
    epochProgressFill.style.width = `${pct}%`;
  } else {
    const costeTexto =
      siguiente.costeOro > 0
        ? `${siguiente.costeAlimento} Alimento / ${siguiente.costeHierro} Hierro / ${siguiente.costeOro} Oro`
        : `${siguiente.costeAlimento} Alimento / ${siguiente.costeHierro} Hierro`;
    btnEpochLabel.textContent =
      siguiente.numero === 3
        ? `Avanzar a Época III: Era Futura (${costeTexto})`
        : `Avanzar a Época II (${costeTexto})`;
    btnAdvanceEpoch.disabled = !sistemaEpocas.puedeAvanzar();
    btnAdvanceEpoch.classList.remove('completed');
    epochProgressTrack.classList.add('hidden');
  }

  // Botón especial de Época III: Bombardeo Orbital (150 Oro · 45s cooldown)
  const mostrarOrbital = epoca.numero >= 3;
  btnOrbitalStrike.classList.toggle('hidden', !mostrarOrbital);
  if (mostrarOrbital && combate) {
    const cd = combate.enfriamientoBombardeo;
    if (cd > 0) {
      btnOrbitalStrike.textContent = `🛰️ Bombardeo Orbital (${Math.ceil(cd)}s)`;
      btnOrbitalStrike.disabled = true;
    } else {
      btnOrbitalStrike.textContent = `🛰️ Bombardeo Orbital (${COSTE_BOMBARDEO_ORO} Oro)`;
      btnOrbitalStrike.disabled = economia.oro < COSTE_BOMBARDEO_ORO;
    }
    btnOrbitalStrike.classList.toggle('active-mode', Boolean(controles.modoBombardeoOrbital));
  }

  actualizarInsigniasGrupos();
  actualizarPanelContextual(forzarPanel);
}

function actualizarPanelContextual(forzar = false) {
  if (!controles || !economia || !sistemaEpocas) return;
  const { tipo, entidades } = controles.seleccion;

  // Barra de vida verde bajo el retrato (variable CSS --hp-pct)
  const conVida = entidades.filter(
    (e) => typeof e.hp === 'number' && typeof e.maxHp === 'number' && e.maxHp > 0
  );
  let pctHp = 100;
  if (conVida.length > 0) {
    const hpTotal = conVida.reduce((acc, e) => acc + Math.max(0, e.hp), 0);
    const hpMax = conVida.reduce((acc, e) => acc + e.maxHp, 0);
    pctHp = THREE.MathUtils.clamp((hpTotal / hpMax) * 100, 0, 100);
  }
  bottomPanelEl.style.setProperty('--hp-pct', `${pctHp.toFixed(1)}%`);
  bottomPanelEl.style.setProperty(
    '--hp-color',
    pctHp > 60 ? '#22c55e' : pctHp > 30 ? '#f59e0b' : '#ef4444'
  );
  bottomPanelEl.classList.toggle('sin-vida', conVida.length === 0);

  panelEmpty.classList.toggle('hidden', tipo !== 'ninguno');
  panelTC.classList.toggle('hidden', tipo !== 'centro_urbano');
  panelBarracks.classList.toggle('hidden', tipo !== 'cuartel');
  panelFactory.classList.toggle('hidden', tipo !== 'fabrica');
  panelHangar.classList.toggle('hidden', tipo !== 'hangar');
  panelUniversity.classList.toggle('hidden', tipo !== 'universidad');
  panelTower.classList.toggle('hidden', tipo !== 'torre');
  panelUnits.classList.toggle('hidden', tipo !== 'unidades');
  panelInfo.classList.toggle(
    'hidden',
    tipo !== 'recurso' && tipo !== 'enemigo' && tipo !== 'fortificacion'
  );

  // Botones extra de estructura: Resembrar Granja (40 Madera), Convertir en Puerta (10 Hierro) y Demoler (+50%)
  const entidadUnica = entidades.length === 1 ? entidades[0] : null;
  const puedeResembrar = Boolean(
    entidadUnica &&
      entidadUnica.vivo &&
      entidadUnica.esGranjaConstruida &&
      entidadUnica.agotada
  );
  const puedeConvertirPuerta = Boolean(
    entidadUnica &&
      entidadUnica.vivo &&
      entidadUnica.bando === 'jugador' &&
      entidadUnica.tipo === 'muralla' &&
      !entidadUnica.enConstruccion
  );
  const puedeDemoler = Boolean(entidadUnica && economia.puedeDemolerEstructura(entidadUnica));
  structureExtraActions.classList.toggle(
    'hidden',
    !puedeResembrar && !puedeConvertirPuerta && !puedeDemoler
  );
  btnReseedFarm.classList.toggle('hidden', !puedeResembrar);
  if (puedeResembrar) {
    btnReseedFarm.disabled = economia.madera < 40;
  }
  btnConvertGate.classList.toggle('hidden', !puedeConvertirPuerta);
  if (puedeConvertirPuerta) {
    btnConvertGate.disabled = economia.hierro < 10;
  }
  btnDemolishStructure.classList.toggle('hidden', !puedeDemoler);

  if (tipo === 'centro_urbano' && entidades[0]) {
    const tc = entidades[0];
    const epoca = sistemaEpocas.obtenerDatosEpocaActual();
    tcEpochBadge.textContent = epoca.nombreCorto;
    tcEpochBadge.classList.toggle('modern', epoca.numero >= 2);
    tcPortrait.classList.toggle('modern', epoca.numero === 2);
    tcPortrait.classList.toggle('future', epoca.numero >= 3);
    tcPortrait.textContent = epoca.numero >= 3 ? '🛸' : epoca.numero === 2 ? '🏙' : '🏛';
    tcHpBadge.textContent = `${Math.ceil(tc.hp)} / ${tc.maxHp} HP`;

    btnTrainVillager.disabled = !economia.puedeEntrenarAldeano(tc);
    btnTrainScout.disabled = !economia.puedeEntrenarExplorador(tc);

    if (tc.enConstruccion) {
      const pct = Math.round((tc.progresoConstruccion / tc.tiempoConstruccion) * 100);
      tcQueueBox.classList.remove('hidden');
      tcQueueLabel.textContent = 'Fundando Centro Urbano...';
      tcQueueCount.textContent = `${pct}%`;
      tcProgressFill.style.width = `${pct}%`;
    } else if (tc.colaProduccion && tc.colaProduccion.length > 0) {
      const actual = tc.colaProduccion[0];
      tcQueueBox.classList.remove('hidden');
      tcQueueLabel.textContent = `Entrenando ${actual.nombreBase || 'Aldeano'}...`;
      tcQueueCount.textContent = `En cola: ${tc.colaProduccion.length}`;
      tcProgressFill.style.width = `${Math.round(economia.obtenerProgresoEntrenamiento(tc) * 100)}%`;
    } else {
      tcQueueBox.classList.add('hidden');
    }
  } else if (tipo === 'cuartel' && entidades[0]) {
    const cuartel = entidades[0];
    const epoca = sistemaEpocas.obtenerDatosEpocaActual();
    const tropa = sistemaEpocas.obtenerUnidadMilitarActual();

    barracksTitle.textContent = cuartel.nombre;
    barracksHpBadge.textContent = `${Math.ceil(cuartel.hp)} / ${cuartel.maxHp} HP`;
    barracksPortrait.classList.toggle('modern', epoca.numero === 2);
    barracksPortrait.classList.toggle('future', epoca.numero >= 3);
    barracksPortrait.textContent = epoca.numero >= 3 ? '🤖' : epoca.numero === 2 ? '🏢' : '🏰';

    if (cuartel.enConstruccion) {
      const pct = Math.round((cuartel.progresoConstruccion / cuartel.tiempoConstruccion) * 100);
      barracksStatusBadge.textContent = `En construcción (${pct}%)`;
      barracksStatusBadge.classList.remove('modern');
      barracksSubtitle.textContent =
        'Los aldeanos están levantando este Cuartel. Espera a que termine para entrenar tropas.';
      barracksQueueBox.classList.remove('hidden');
      barracksQueueLabel.textContent = 'Progreso de obra';
      barracksQueueCount.textContent = `${pct}%`;
      barracksProgressFill.style.width = `${pct}%`;
      btnTrainMilitary.disabled = true;
    } else {
      barracksStatusBadge.textContent = epoca.nombreCorto;
      barracksStatusBadge.classList.toggle('modern', epoca.numero >= 2);
      barracksSubtitle.textContent = `Produce ${tropa.nombreBase} (${tropa.hp} HP · ${tropa.dano} daño).`;

      btnTrainMilitary.disabled = !economia.puedeEntrenarMilitar(cuartel);

      if (cuartel.colaEntrenamiento.length > 0) {
        const actual = cuartel.colaEntrenamiento[0];
        const pct = Math.round(economia.obtenerProgresoEntrenamientoCuartel(cuartel) * 100);
        barracksQueueBox.classList.remove('hidden');
        barracksQueueLabel.textContent = `Entrenando ${actual.nombreBase}...`;
        barracksQueueCount.textContent = `En cola: ${cuartel.colaEntrenamiento.length}`;
        barracksProgressFill.style.width = `${pct}%`;
      } else {
        barracksQueueBox.classList.add('hidden');
      }
    }

    btnTrainMilitaryIcon.textContent = tropa.icono;
    btnTrainMilitaryName.textContent = tropa.nombreBoton;
    btnTrainMilitaryCost.textContent = `${tropa.costeAlimento} Alimento · ${tropa.costeHierro} Hierro · ${tropa.duracion}s`;
  } else if (tipo === 'fabrica' && entidades[0]) {
    const fabrica = entidades[0];
    const epoca = sistemaEpocas.obtenerDatosEpocaActual();
    const pesada = sistemaEpocas.obtenerUnidadFabricaActual();

    factoryTitle.textContent = fabrica.nombre;
    factoryHpBadge.textContent = `${Math.ceil(fabrica.hp)} / ${fabrica.maxHp} HP`;
    factoryPortrait.classList.toggle('modern', epoca.numero === 2);
    factoryPortrait.classList.toggle('future', epoca.numero >= 3);
    factoryPortrait.textContent = epoca.numero >= 3 ? '🦾' : epoca.numero === 2 ? '🏭' : '⚙';

    if (fabrica.enConstruccion) {
      const pct = Math.round((fabrica.progresoConstruccion / fabrica.tiempoConstruccion) * 100);
      factoryStatusBadge.textContent = `En construcción (${pct}%)`;
      factoryStatusBadge.classList.remove('modern');
      factorySubtitle.textContent = 'Los aldeanos están ensamblando esta Fábrica Pesada.';
      factoryQueueBox.classList.remove('hidden');
      factoryQueueLabel.textContent = 'Progreso de obra';
      factoryQueueCount.textContent = `${pct}%`;
      factoryProgressFill.style.width = `${pct}%`;
      btnTrainHeavy.disabled = true;
    } else {
      factoryStatusBadge.textContent = epoca.nombreCorto;
      factoryStatusBadge.classList.toggle('modern', epoca.numero >= 2);
      factorySubtitle.textContent = `Produce ${pesada.nombreBase} (${pesada.hp} HP · ${pesada.dano} daño · Alcance ${pesada.rangoAtaque}).`;

      btnTrainHeavy.disabled = !economia.puedeEntrenarPesada(fabrica);

      if (fabrica.colaEntrenamiento.length > 0) {
        const actual = fabrica.colaEntrenamiento[0];
        const pct = Math.round(economia.obtenerProgresoEntrenamientoCuartel(fabrica) * 100);
        factoryQueueBox.classList.remove('hidden');
        factoryQueueLabel.textContent = `Ensamblando ${actual.nombreBase}...`;
        factoryQueueCount.textContent = `En cola: ${fabrica.colaEntrenamiento.length}`;
        factoryProgressFill.style.width = `${pct}%`;
      } else {
        factoryQueueBox.classList.add('hidden');
      }
    }

    btnTrainHeavyIcon.textContent = pesada.icono;
    btnTrainHeavyName.textContent = pesada.nombreBoton;
    btnTrainHeavyCost.textContent = `${pesada.costeHierro} Hierro · ${pesada.costeOro} Oro · ${pesada.duracion}s`;
  } else if (tipo === 'hangar' && entidades[0]) {
    const hangar = entidades[0];
    const epoca = sistemaEpocas.obtenerDatosEpocaActual();
    const aerea = sistemaEpocas.obtenerUnidadHangarActual();

    hangarTitle.textContent = hangar.nombre;
    hangarHpBadge.textContent = `${Math.ceil(hangar.hp)} / ${hangar.maxHp} HP`;
    hangarPortrait.classList.toggle('modern', epoca.numero === 2);
    hangarPortrait.classList.toggle('future', epoca.numero >= 3);
    hangarPortrait.textContent = epoca.numero >= 3 ? '🛸' : '🛫';

    if (hangar.enConstruccion) {
      const pct = Math.round((hangar.progresoConstruccion / hangar.tiempoConstruccion) * 100);
      hangarStatusBadge.textContent = `En construcción (${pct}%)`;
      hangarStatusBadge.classList.remove('modern');
      hangarSubtitle.textContent = 'Los aldeanos están construyendo la pista y el Hangar Aéreo.';
      hangarQueueBox.classList.remove('hidden');
      hangarQueueLabel.textContent = 'Progreso de obra';
      hangarQueueCount.textContent = `${pct}%`;
      hangarProgressFill.style.width = `${pct}%`;
      btnTrainAir.disabled = true;
    } else if (aerea) {
      hangarStatusBadge.textContent = epoca.nombreCorto;
      hangarStatusBadge.classList.add('modern');
      hangarSubtitle.textContent = `Produce ${aerea.nombreBase} (${aerea.hp} HP · ${aerea.dano} daño · Visión ${aerea.radioVisionNiebla}).`;

      btnTrainAir.disabled = !economia.puedeEntrenarAerea(hangar);

      if (hangar.colaEntrenamiento.length > 0) {
        const actual = hangar.colaEntrenamiento[0];
        const pct = Math.round(economia.obtenerProgresoEntrenamientoCuartel(hangar) * 100);
        hangarQueueBox.classList.remove('hidden');
        hangarQueueLabel.textContent = `Ensamblando ${actual.nombreBase}...`;
        hangarQueueCount.textContent = `En cola: ${hangar.colaEntrenamiento.length}`;
        hangarProgressFill.style.width = `${pct}%`;
      } else {
        hangarQueueBox.classList.add('hidden');
      }

      btnTrainAirIcon.textContent = aerea.icono;
      btnTrainAirName.textContent = aerea.nombreBoton;
      btnTrainAirCost.textContent = `${aerea.costeHierro} Hierro · ${aerea.costeOro} Oro · ${aerea.duracion}s`;
    }
  } else if (tipo === 'universidad' && entidades[0]) {
    const univ = entidades[0];
    const epoca = sistemaEpocas.obtenerDatosEpocaActual();
    const conteoTech = economia.obtenerConteoTecnologias();

    universityTitle.textContent = univ.nombre;
    universityHpBadge.textContent = `${Math.ceil(univ.hp)} / ${univ.maxHp} HP`;
    universityTechBadge.textContent = `🔬 Tech: ${conteoTech}/3`;
    universityTechBadge.classList.toggle('maxed', conteoTech === 3);
    universityPortrait.classList.toggle('modern', epoca.numero === 2);
    universityPortrait.classList.toggle('future', epoca.numero >= 3);
    universityPortrait.textContent = epoca.numero >= 3 ? '⚛️' : epoca.numero === 2 ? '🔬' : '🏛️';

    if (univ.enConstruccion) {
      const pct = Math.round((univ.progresoConstruccion / univ.tiempoConstruccion) * 100);
      universityStatusBadge.textContent = `En construcción (${pct}%)`;
      universityStatusBadge.classList.remove('modern');
      universitySubtitle.textContent =
        'Los aldeanos están construyendo el Centro de Investigación.';
      universityProgressBox.classList.remove('hidden');
      universityProgressLabel.textContent = 'Progreso de obra';
      universityProgressPct.textContent = `${pct}%`;
      universityProgressFill.style.width = `${pct}%`;
      universityTechActions.classList.add('hidden');
    } else {
      universityStatusBadge.textContent = epoca.nombreCorto;
      universityStatusBadge.classList.toggle('modern', epoca.numero >= 2);
      universitySubtitle.textContent =
        conteoTech === 3
          ? 'Todas las tecnologías permanentes han sido investigadas.'
          : 'Investiga tecnologías permanentes de 6 segundos para potenciar tu imperio.';
      universityTechActions.classList.remove('hidden');

      if (economia.investigacionActiva) {
        const pct = Math.round(economia.obtenerProgresoInvestigacionTech() * 100);
        universityProgressBox.classList.remove('hidden');
        universityProgressLabel.textContent = `Investigando ${economia.investigacionActiva.nombre}...`;
        universityProgressPct.textContent = `${pct}%`;
        universityProgressFill.style.width = `${pct}%`;
      } else {
        universityProgressBox.classList.add('hidden');
      }

      for (const idTech of ['herramientas', 'balistica', 'blindaje']) {
        const ref = techButtons[idTech];
        const info = TECNOLOGIAS[idTech];
        const investigada = Boolean(economia.tecnologias[idTech]);
        const enCurso = economia.investigacionActiva?.id === idTech;

        ref.btn.classList.toggle('researched', investigada);
        if (investigada) {
          ref.btn.disabled = true;
          ref.costEl.textContent = 'Investigada ✅';
        } else if (enCurso) {
          ref.btn.disabled = true;
          ref.costEl.textContent = 'Investigando...';
        } else {
          ref.btn.disabled = !economia.puedeInvestigarTecnologia(idTech, univ);
          ref.costEl.textContent = info.descripcionCorta;
        }
      }
    }
  } else if (tipo === 'torre' && entidades[0]) {
    const torre = entidades[0];
    const epNum = sistemaEpocas.epocaActual;

    towerTitle.textContent = torre.nombre;
    towerHpBadge.textContent = `${Math.ceil(torre.hp)} / ${torre.maxHp} HP`;
    towerPortrait.classList.toggle('modern', epNum === 2);
    towerPortrait.classList.toggle('future', epNum >= 3);
    towerPortrait.textContent = epNum >= 3 ? '⚡' : epNum === 2 ? '📡' : '🗼';

    if (torre.enConstruccion) {
      const pct = Math.round((torre.progresoConstruccion / torre.tiempoConstruccion) * 100);
      towerStatusBadge.textContent = `En construcción (${pct}%)`;
      towerStatusBadge.classList.remove('modern');
      towerSubtitle.textContent =
        'Los aldeanos están construyendo esta Torre de Vigilancia defensiva.';
      towerBuildBox.classList.remove('hidden');
      towerBuildPct.textContent = `${pct}%`;
      towerBuildFill.style.width = `${pct}%`;
    } else {
      towerStatusBadge.textContent =
        epNum >= 3 ? 'Torre Láser Futurista' : epNum === 2 ? 'Torreta Moderna' : 'Edad Antigua';
      towerStatusBadge.classList.toggle('modern', epNum >= 2);
      towerSubtitle.textContent =
        epNum >= 3
          ? 'Obelisco de titanio que dispara rayos láser instantáneos de altísima cadencia.'
          : epNum === 2
          ? 'Torreta metálica automatizada con disparos rápidos de largo alcance.'
          : 'Torre defensiva que dispara flechas automáticamente a enemigos cercanos.';
      towerBuildBox.classList.add('hidden');
    }

    const armaNombre =
      epNum >= 3 ? 'Láser Instantáneo' : epNum === 2 ? 'Ráfagas de Torreta' : 'Flechas';
    towerStatsBox.innerHTML =
      `<strong>Armamento:</strong> ${armaNombre}<br />` +
      `<strong>Alcance:</strong> ${torre.rangoAtaque} · <strong>Daño:</strong> ${torre.dano} (${torre.cadenciaAtaque.toFixed(2)}s)`;
  } else if (tipo === 'unidades') {
    const aldeanos = controles.obtenerAldeanosSeleccionados();
    const militares = controles.obtenerMilitaresSeleccionados();
    const tieneAldeanos = aldeanos.length > 0;

    const puedeMostrarHangar = tieneAldeanos && sistemaEpocas.epocaActual >= 2;
    const conteoTech = economia.obtenerConteoTecnologias();
    unitsTechBadge.textContent = `🔬 Tech: ${conteoTech}/3`;
    unitsTechBadge.classList.toggle('maxed', conteoTech === 3);

    unitsBuildActions.classList.toggle('hidden', !tieneAldeanos);
    btnBuildHouse.classList.toggle('hidden', !tieneAldeanos);
    btnBuildHouse.disabled = !economia.puedeConstruirVivienda();
    btnBuildFarm.classList.toggle('hidden', !tieneAldeanos);
    btnBuildFarm.disabled = !economia.puedeConstruirGranja();
    btnBuildTC.classList.toggle('hidden', !tieneAldeanos);
    btnBuildTC.disabled = !economia.puedeConstruirCentroUrbano();
    btnBuildDepot.classList.toggle('hidden', !tieneAldeanos);
    btnBuildDepot.disabled = !economia.puedeConstruirDeposito();
    btnBuildBarracks.classList.toggle('hidden', !tieneAldeanos);
    btnBuildBarracks.disabled = !economia.puedeConstruirCuartel();
    btnBuildFactory.classList.toggle('hidden', !tieneAldeanos);
    btnBuildFactory.disabled = !economia.puedeConstruirFabrica();
    btnBuildUniversity.classList.toggle('hidden', !tieneAldeanos);
    btnBuildUniversity.disabled = !economia.puedeConstruirUniversidad();
    btnBuildHangar.classList.toggle('hidden', !puedeMostrarHangar);
    btnBuildHangar.disabled = !economia.puedeConstruirHangar();
    btnBuildTower.classList.toggle('hidden', !tieneAldeanos);
    btnBuildTower.disabled = !economia.puedeConstruirTorre();
    btnBuildWall.classList.toggle('hidden', !tieneAldeanos);
    btnBuildWall.disabled = !economia.puedeConstruirMuralla();
    btnBuildGate.classList.toggle('hidden', !tieneAldeanos);
    btnBuildGate.disabled = !economia.puedeConstruirPorton();

    if (entidades.length === 1) {
      const u = entidades[0];
      unitsHpBadge.textContent = `${Math.ceil(u.hp)} / ${u.maxHp} HP`;
      if (u.tipo === 'aldeano') {
        const mult = economia.obtenerMultiplicadorRecoleccionTotal();
        const segs = 2.0 / mult;
        const carga = economia.obtenerCargaPorViaje();
        unitsPortrait.textContent = '🧑‍🌾';
        unitsStatBadge.textContent = `Recolección: ${mult.toFixed(2)}x (${segs.toFixed(1)}s · +${carga})`;
        unitsStatBadge.classList.toggle('modern', sistemaEpocas.epocaActual >= 2 || economia.tecnologias.herramientas);
      } else if (u.subtipo === 'explorador') {
        unitsPortrait.textContent = '🧭';
        unitsStatBadge.textContent = `Visión: ${u.radioVisionNiebla} · Rápido (x1.6) · Ataque: ${u.dano}`;
        unitsStatBadge.classList.add('modern');
      } else {
        const iconos = {
          lancero: '🛡',
          infanteria: '🪖',
          cibernetico: '🤖',
          catapulta: '🪨',
          tanque: '🚜',
          mecha: '🦾',
          caza: '✈️',
          dron: '🛸',
        };
        unitsPortrait.textContent = iconos[u.subtipo] || '⚔';
        unitsStatBadge.textContent = u.esAerea
          ? `Aéreo · Visión: ${u.radioVisionNiebla} · Ataque: ${u.dano}`
          : `Ataque: ${u.dano} · Alcance: ${u.rangoAtaque}`;
        unitsStatBadge.classList.toggle('modern', u.subtipo !== 'lancero');
      }
    } else {
      const hpTotal = entidades.reduce((acc, e) => acc + Math.ceil(e.hp), 0);
      const hpMaxTotal = entidades.reduce((acc, e) => acc + e.maxHp, 0);
      unitsHpBadge.textContent = `${hpTotal} / ${hpMaxTotal} HP`;
      unitsPortrait.textContent = militares.length >= aldeanos.length ? '⚔' : '🧑‍🌾';
      unitsStatBadge.textContent =
        aldeanos.length > 0 && militares.length > 0
          ? `${aldeanos.length} Aldeanos · ${militares.length} Militares`
          : militares.length > 0
          ? `Escuadrón (${militares.length})`
          : `Recolección: ${sistemaEpocas.obtenerMultiplicadorRecoleccion().toFixed(2)}x`;
      unitsStatBadge.classList.toggle('modern', sistemaEpocas.epocaActual >= 2);
    }

    const firma = entidades
      .map((u) => `${u.id}:${Math.ceil(u.hp)}:${economia.obtenerEtiquetaEstado(u)}`)
      .join('|');

    if (forzar || firma !== firmaUnidadesCache) {
      firmaUnidadesCache = firma;

      if (entidades.length === 1) {
        const u = entidades[0];
        unitsPanelTitle.textContent = u.nombre;
        unitsPrimaryStatus.textContent = `Estado actual: ${economia.obtenerEtiquetaEstado(u)}`;
      } else {
        unitsPanelTitle.textContent = `${entidades.length} Unidades seleccionadas`;
        const conteo = {};
        for (const u of entidades) {
          const et = economia.obtenerEtiquetaEstado(u);
          conteo[et] = (conteo[et] || 0) + 1;
        }
        unitsPrimaryStatus.textContent =
          'Resumen: ' +
          Object.entries(conteo)
            .map(([estado, cant]) => `${cant} ${estado}`)
            .join(' · ');
      }

      unitsListEl.classList.toggle('hidden', entidades.length <= 1);
      unitsListEl.innerHTML = '';
      if (entidades.length > 1) {
        for (const u of entidades) {
          const estadoTexto = economia.obtenerEtiquetaEstado(u);
          const chip = document.createElement('span');
          chip.className = 'villager-chip';

          const dot = document.createElement('span');
          dot.className = 'chip-dot';
          if (estadoTexto === 'Moviéndose') dot.classList.add('moving');
          else if (estadoTexto.includes('Alimento')) dot.classList.add('food');
          else if (estadoTexto.includes('Hierro')) dot.classList.add('iron');
          else if (estadoTexto.includes('Oro')) dot.classList.add('gold');
          else if (estadoTexto.includes('Construyendo') || estadoTexto.includes('Reparando')) {
            dot.classList.add('build');
          }
          else if (estadoTexto.includes('Combate') || estadoTexto.includes('Ataque')) {
            dot.classList.add('combat');
          }

          chip.appendChild(dot);
          chip.appendChild(document.createTextNode(`${u.nombre}: ${estadoTexto}`));
          unitsListEl.appendChild(chip);
        }
      }
    }
  } else if (tipo === 'recurso' && entidades[0]) {
    const rec = entidades[0];
    const esMadera = rec.tipoRecurso === 'madera';
    const esOro = rec.tipoRecurso === 'oro';
    const esHierro = rec.tipoRecurso === 'hierro';
    const reservaActual = Math.round(rec.reserva ?? 0);
    const reservaMax = rec.reservaMax ?? 600;
    infoPortrait.classList.remove('enemy-portrait');
    infoPanelBadge.classList.remove('enemy');
    infoPortrait.textContent = esMadera ? '🪵' : esOro ? '🪙' : esHierro ? '⛏' : rec.esBayas ? '🫐' : '🌾';
    infoPanelTitle.textContent = rec.nombre;
    const etiquetaRec = esMadera ? 'Madera' : esOro ? 'Oro' : esHierro ? 'Hierro' : 'Alimento';
    infoPanelBadge.textContent = rec.agotada
      ? 'Agotada — Resembrar (40 Madera)'
      : `${etiquetaRec} restante: ${reservaActual} / ${reservaMax}`;
    infoPanelDesc.textContent = esMadera
      ? 'Árbol maderable: haz clic derecho con aldeanos para talar (+10 Madera por viaje). Al agotarse desaparece y libera el paso.'
      : esOro
      ? 'Veta estratégica de Oro (600 máx.). Al agotarse se derrumba y deja un cráter vacío; construye un Depósito cerca.'
      : esHierro
      ? 'Mina de Hierro (800 máx.). Al agotarse se derrumba; explora el mapa 400×400 para encontrar nuevas minas.'
      : rec.esBayas
      ? 'Arbusto de bayas silvestres (300 Alimento) para tu arranque temprano. Construye Granjas con 60 Madera para sostener tu economía.'
      : rec.agotada
      ? 'Parcela cosechada y seca. Haz clic en "Resembrar Granja (40 Madera)" para recuperar 600 de Alimento o demuélela.'
      : 'Granja cultivada (600 Alimento · máx. 2 aldeanos simultáneos). Al agotarse podrás resembrarla por 40 Madera.';
  } else if (tipo === 'fortificacion' && entidades[0]) {
    const fort = entidades[0];
    const esPorton = fort.tipo === 'porton';
    const esVivienda = fort.tipo === 'vivienda';
    const esDeposito = fort.tipo === 'deposito';
    const esCarreta = fort.tipo === 'carreta';
    infoPortrait.classList.remove('enemy-portrait');
    infoPanelBadge.classList.remove('enemy');
    infoPortrait.textContent = esVivienda
      ? '🏠'
      : esDeposito
      ? '📦'
      : esCarreta
      ? '🚛'
      : esPorton
      ? '🚪'
      : '🧱';
    infoPanelTitle.textContent = fort.nombre;
    if (fort.enConstruccion) {
      const pct = Math.round((fort.progresoConstruccion / fort.tiempoConstruccion) * 100);
      infoPanelBadge.textContent = `En construcción (${pct}%) · ${Math.ceil(fort.hp)} / ${fort.maxHp} HP`;
    } else if (esDeposito) {
      const alm = fort.almacen || { alimento: 0, hierro: 0, oro: 0 };
      const tot = alm.alimento + alm.hierro + alm.oro;
      infoPanelBadge.textContent = `Almacén: ${tot}/30 · ${Math.ceil(fort.hp)} / ${fort.maxHp} HP`;
    } else if (esCarreta) {
      const est =
        fort.estado === 'entregando'
          ? 'Entregando al Centro Urbano'
          : fort.estado === 'regresando'
          ? 'Regresando al Depósito'
          : 'Esperando carga';
      infoPanelBadge.textContent = `${est} · ${Math.ceil(fort.hp)} / ${fort.maxHp} HP`;
    } else if (esVivienda) {
      infoPanelBadge.textContent = `+8 Población · ${Math.ceil(fort.hp)} / ${fort.maxHp} HP`;
    } else {
      const estadoPuerta = esPorton ? (fort.abierto ? ' · Abierto (Aliados)' : ' · Cerrado') : '';
      infoPanelBadge.textContent = `${Math.ceil(fort.hp)} / ${fort.maxHp} HP${estadoPuerta}`;
    }
    infoPanelDesc.textContent = esVivienda
      ? 'Vivienda aliada: aumenta tu límite máximo de población en +8 unidades (tope 100).'
      : esDeposito
      ? 'Depósito de Recursos: los aldeanos entregan aquí y su Carreta automática lleva la carga al Centro Urbano más cercano vía A*.'
      : esCarreta
      ? 'Carreta de Suministro automática: transporta recursos desde su Depósito hasta tu Centro Urbano más cercano.'
      : esPorton
      ? 'Portón fortificado: se abre automáticamente para tus aldeanos y tropas, pero bloquea el avance de enemigos terrestres.'
      : 'Muralla defensiva: bloquea el paso de tropas terrestres y obliga al enemigo a derribarla bajo fuego de tus torres.';
  } else if (tipo === 'enemigo' && entidades[0]) {
    const en = entidades[0];
    infoPortrait.classList.add('enemy-portrait');
    infoPanelBadge.classList.add('enemy');
    infoPortrait.textContent = en.esEdificio ? '🚩' : '⚔';
    infoPanelTitle.textContent = en.nombre;
    infoPanelBadge.textContent = `${Math.ceil(en.hp)} / ${en.maxHp} HP`;
    infoPanelDesc.textContent =
      en.tipo === 'centro_urbano'
        ? 'Fortaleza principal del enemigo. Destrúyela con tus tropas militares para lograr la ¡VICTORIA!'
        : 'Objetivo hostil. Selecciona tus tropas militares y haz clic derecho sobre él para concentrar el ataque.';
  }
}

// ============================================================================
// 9. REDIMENSIONADO Y GAME LOOP CON deltaTime Y ESTADOS (MENÚ / JUEGO / PAUSA)
// ============================================================================
window.addEventListener('resize', () => {
  camara.aspect = window.innerWidth / window.innerHeight;
  camara.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const reloj = new THREE.Clock();
let tiempoVisualMenu = 0;
let tiempoPartida = 0;

// Arrancar en el Menú Principal con el escenario 3D en calma orbitando de fondo
prepararVistaPreviaMenu();

function animar() {
  requestAnimationFrame(animar);

  const dt = Math.min(reloj.getDelta(), 0.1);

  if (estadoJuego === 'menu') {
    tiempoVisualMenu += dt;
    actualizarCamaraOrbitalMenu(dt);
    mapaNature?.actualizar(dt, tiempoVisualMenu);
    gestorEntidades?.actualizarAnimacionesUnidades(dt);
    gestorEntidades?.actualizarVisuales(dt, tiempoVisualMenu);
    renderer.render(escena, camara);
    return;
  }

  if (estadoJuego === 'pausa') {
    // Simulación completamente congelada (dt = 0)
    renderer.render(escena, camara);
    return;
  }

  // Estado 'jugando' o 'terminado'
  tiempoPartida += dt;
  actualizarCamaraJuego(dt);

  if (estadoJuego === 'jugando' && !combate.partidaTerminada) {
    economia.actualizar(dt);
    sistemaEpocas.actualizar(dt);
    iaEnemiga.actualizar(dt);
  }

  combate.actualizar(dt);
  gestorEntidades.aplicarSeparacionAliada(dt);
  gestorEntidades.actualizarAnimacionesUnidades(dt);
  gestorEntidades.actualizarVisuales(dt, tiempoPartida);
  mapaNature?.actualizar(dt, tiempoPartida);
  niebla.actualizar(dt, combate, controles);

  combate.actualizarBarrasVida(camara, window.innerWidth, window.innerHeight);
  dibujarMinimapa();
  actualizarHUD(false);

  renderer.render(escena, camara);
}

animar();
