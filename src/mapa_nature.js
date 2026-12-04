import * as THREE from 'three';
import { MAPA_TAMANO, MAPA_HALF_EXTENT } from './niebla.js';
import { clonarModeloGLB, precargarModelosGLB } from './modelos_glb.js';

// ============================================================================
// COORDENADAS BASE Y RELIEVE 3D DEL MAPA AMPLIADO (400x400)
// ============================================================================
export const BASE_JUGADOR = { x: -148, z: 148 };
export const BASE_ENEMIGA = { x: 148, z: -148 };

export const ANCHO_MEDIO_RIO = 6.2; // Cauce amplio para el mapa 400x400
export const ANCHO_ORILLA_RIO = 9.4;

/**
 * Curva central del río diagonal que divide el territorio aliado (SO)
 * del territorio enemigo (NE) a lo largo de los 400x400 metros.
 */
export function zCentroRio(x) {
  return x + Math.sin(x * 0.02) * 12.5;
}

export function derivadaRio(x) {
  return 1.0 + Math.cos(x * 0.02) * 12.5 * 0.02;
}

/**
 * Distancia perpendicular con signo al eje del río:
 *  > 0  -> Orilla Suroeste (lado del Jugador)
 *  < 0  -> Orilla Noreste (lado de la IA Enemiga)
 */
export function distanciaPerpendicularRio(x, z) {
  const zRio = zCentroRio(x);
  const d = derivadaRio(x);
  return (z - zRio) / Math.hypot(1, d);
}

// 6 grandes cordilleras / macizos montañosos escénicos en flancos y esquinas neutrales
export const MACIZOS_MONTANOSOS = [
  { id: 'cordillera-no', x: -138, z: -118, radio: 34, altura: 11.5 },
  { id: 'cordillera-se', x: 138, z: 118, radio: 34, altura: 11.5 },
  { id: 'cumbre-oeste', x: -162, z: 18, radio: 26, altura: 8.8 },
  { id: 'cumbre-este', x: 162, z: -18, radio: 26, altura: 8.8 },
  { id: 'meseta-norte', x: -24, z: -158, radio: 28, altura: 8.2 },
  { id: 'meseta-sur', x: 24, z: 158, radio: 28, altura: 8.2 },
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Devuelve la elevación Y del terreno 3D (heightmap continuo) en cualquier coordenada (x, z):
 * - Mesetas planas (y = 0) en ambas bases y en todo el valle del río/puentes.
 * - Colinas suaves transitables (y = 0.8..4.2) en valles intermedios y pasos.
 * - Cordilleras y cumbres rocosas altas (y = 5..12) en los flancos del mapa.
 */
export function obtenerElevacionSuelo(x, z) {
  // Máscara de aplanamiento en Base Aliada, Base Enemiga y Valle del Río
  const dBaseJug = Math.hypot(x - BASE_JUGADOR.x, z - BASE_JUGADOR.z);
  const dBaseEne = Math.hypot(x - BASE_ENEMIGA.x, z - BASE_ENEMIGA.z);
  const dRio = Math.abs(distanciaPerpendicularRio(x, z));

  // Mesetas iniciales completamente planas (y = 0) en un radio de 45 unidades alrededor de cada Centro Urbano
  const mBaseJug = smoothstep(45, 70, dBaseJug);
  const mBaseEne = smoothstep(45, 70, dBaseEne);
  const mRio = smoothstep(14, 30, dRio);
  const mascaraRelieve = mBaseJug * mBaseEne * mRio;

  if (mascaraRelieve <= 0.0005) return 0;

  // Ondulación natural multi-octava para colinas transitables
  const onda1 = (Math.sin(x * 0.019 + 0.4) * Math.cos(z * 0.019 - 0.35) + 0.52) * 2.55;
  const onda2 = Math.sin((x - z) * 0.014 + 0.8) * 1.15;
  const onda3 = Math.cos((x + z) * 0.028 - 0.5) * 0.65;
  let elevacion = Math.max(0, onda1 + onda2 + onda3);

  // Sumar los 6 macizos montañosos gaussianos
  for (let i = 0; i < MACIZOS_MONTANOSOS.length; i++) {
    const m = MACIZOS_MONTANOSOS[i];
    const dx = x - m.x;
    const dz = z - m.z;
    const d2 = dx * dx + dz * dz;
    const sigma2 = m.radio * m.radio * 0.42;
    if (d2 < m.radio * m.radio * 3.2) {
      elevacion += m.altura * Math.exp(-d2 / (2 * sigma2));
    }
  }

  return elevacion * mascaraRelieve;
}

/**
 * Calcula la pendiente aproximada del terreno (gradiente) para validar colocación de edificios.
 */
export function obtenerPendienteSuelo(x, z) {
  const eps = 2.0;
  const hx = (obtenerElevacionSuelo(x + eps, z) - obtenerElevacionSuelo(x - eps, z)) / (2 * eps);
  const hz = (obtenerElevacionSuelo(x, z + eps) - obtenerElevacionSuelo(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

/**
 * True si el terreno corresponde a una ladera muy empinada o cima montañosa no edificable.
 */
export function esZonaMontanosaBloqueada(x, z, margenExtra = 0) {
  if (obtenerElevacionSuelo(x, z) > 5.0) return true;
  if (obtenerPendienteSuelo(x, z) > 0.24) return true;
  for (const m of MACIZOS_MONTANOSOS) {
    const d = Math.hypot(x - m.x, z - m.z);
    if (d < m.radio * 0.68 + margenExtra) return true;
  }
  return false;
}

// ============================================================================
// LOS 3 PUENTES ESTRATÉGICOS SOBRE EL RÍO (ESPACIADOS PARA 400x400)
// ============================================================================
function crearDescriptorPuente(id, nombre, x, tipo) {
  const z = zCentroRio(x);
  const d = derivadaRio(x);
  const invLen = 1 / Math.hypot(1, d);
  const tx = 1 * invLen;
  const tz = d * invLen;
  const nx = -d * invLen;
  const nz = 1 * invLen;
  const anguloCruce = Math.atan2(nx, nz);

  return {
    id,
    nombre,
    x,
    z,
    tipo, // 'stone' | 'wood'
    tx,
    tz,
    nx,
    nz,
    anguloCruce,
    semiAnchoPaso: 5.0,
    semiLargoPaso: 10.6,
  };
}

export const PUENTES_RIO = [
  crearDescriptorPuente('puente-norte', 'Puente de Piedra Norte', -92, 'stone'),
  crearDescriptorPuente('puente-centro', 'Puente Imperial Central', 0, 'stone'),
  crearDescriptorPuente('puente-sur', 'Puente de Madera Sur', 92, 'wood'),
];

export function obtenerPuenteEnPunto(x, z, margenExtra = 0) {
  for (const p of PUENTES_RIO) {
    const dx = x - p.x;
    const dz = z - p.z;
    const aLoLargoRio = Math.abs(dx * p.tx + dz * p.tz);
    const cruzandoRio = Math.abs(dx * p.nx + dz * p.nz);
    if (
      aLoLargoRio <= p.semiAnchoPaso + margenExtra &&
      cruzandoRio <= p.semiLargoPaso + margenExtra
    ) {
      return p;
    }
  }
  return null;
}

export function estaEnPuente(x, z, margenExtra = 0) {
  return Boolean(obtenerPuenteEnPunto(x, z, margenExtra));
}

/**
 * Devuelve la elevación Y exacta (suelo con relieve o calzada elevada de puente)
 * para que unidades, edificios, recursos y sombras se posen siempre sobre la superficie real.
 */
export function obtenerAlturaTerreno(x, z) {
  const ySuelo = obtenerElevacionSuelo(x, z);
  const p = obtenerPuenteEnPunto(x, z, 1.5);
  if (!p) return ySuelo;

  const dx = x - p.x;
  const dz = z - p.z;
  const distCruce = Math.abs(dx * p.nx + dz * p.nz);

  if (p.tipo === 'stone') {
    const alturaCalzada = 1.38;
    const inicioRampa = 10.2;
    const finRampa = 6.8;
    let yPuente = 0;
    if (distCruce <= finRampa) yPuente = alturaCalzada;
    else if (distCruce < inicioRampa) {
      yPuente = alturaCalzada * ((inicioRampa - distCruce) / (inicioRampa - finRampa));
    }
    return Math.max(ySuelo, yPuente);
  }

  const alturaMadera = 0.2;
  let yMadera = 0;
  if (distCruce <= 6.8) yMadera = alturaMadera;
  else if (distCruce < 9.0) {
    yMadera = alturaMadera * ((9.0 - distCruce) / 2.2);
  }
  return Math.max(ySuelo, yMadera);
}

export function esAguaBloqueada(x, z, margenExtra = 0) {
  const dist = Math.abs(distanciaPerpendicularRio(x, z));
  if (dist >= ANCHO_MEDIO_RIO + margenExtra) return false;
  return !estaEnPuente(x, z, -Math.max(0, margenExtra * 0.4));
}

export function esZonaRioOPuente(x, z, margenEdificio = 2.0) {
  const dist = Math.abs(distanciaPerpendicularRio(x, z));
  if (dist < ANCHO_MEDIO_RIO + margenEdificio) return true;
  if (estaEnPuente(x, z, margenEdificio + 1.4)) return true;
  return false;
}

export function mismoLadoDelRio(x1, z1, x2, z2) {
  const d1 = distanciaPerpendicularRio(x1, z1);
  const d2 = distanciaPerpendicularRio(x2, z2);
  if (Math.abs(d1) < 2.2 || Math.abs(d2) < 2.2) return true;
  return d1 * d2 >= 0;
}

export function obtenerPuenteMasCercano(x1, z1, x2, z2) {
  let mejor = PUENTES_RIO[1];
  let mejorCosto = Infinity;
  for (const p of PUENTES_RIO) {
    const c1 = Math.hypot(p.x - x1, p.z - z1);
    const c2 = Math.hypot(x2 - p.x, z2 - p.z);
    const total = c1 + c2;
    if (total < mejorCosto) {
      mejorCosto = total;
      mejor = p;
    }
  }
  return mejor;
}

/**
 * Calcula el siguiente punto intermedio para que una unidad terrestre cruce el río
 * ordenadamente por el puente más cercano sin pisar agua ni salirse por las barandillas.
 */
export function calcularObjetivoConPuente(pos, destino, outVec) {
  const dPos = distanciaPerpendicularRio(pos.x, pos.z);
  const dDest = distanciaPerpendicularRio(destino.x, destino.z);

  if (Math.abs(dPos) < ANCHO_MEDIO_RIO + 0.7 && Math.abs(dDest) >= ANCHO_MEDIO_RIO) {
    const puenteActual = obtenerPuenteEnPunto(pos.x, pos.z, 1.0);
    if (puenteActual) {
      const signoDest = dDest >= 0 ? 1 : -1;
      if (dPos * signoDest < ANCHO_MEDIO_RIO + 0.3) {
        outVec.set(
          puenteActual.x + puenteActual.nx * signoDest * 9.2,
          0,
          puenteActual.z + puenteActual.nz * signoDest * 9.2
        );
        return true;
      }
    }
  }

  if (dPos * dDest < 0 && Math.abs(dPos) >= 1.2 && Math.abs(dDest) >= 1.2) {
    const puente = obtenerPuenteMasCercano(pos.x, pos.z, destino.x, destino.z);
    const dx = pos.x - puente.x;
    const dz = pos.z - puente.z;
    const aLoLargo = Math.abs(dx * puente.tx + dz * puente.tz);
    const signoPos = dPos >= 0 ? 1 : -1;
    const signoDest = dDest >= 0 ? 1 : -1;

    if (aLoLargo > 3.0) {
      outVec.set(
        puente.x + puente.nx * signoPos * 8.4,
        0,
        puente.z + puente.nz * signoPos * 8.4
      );
    } else {
      outVec.set(
        puente.x + puente.nx * signoDest * 9.2,
        0,
        puente.z + puente.nz * signoDest * 9.2
      );
    }
    return true;
  }

  outVec.copy(destino);
  return false;
}

export function ajustarPuntoFueraDelAgua(pos, margen = 0.65) {
  let ajustado = false;

  // 1. Mantener unidades terrestres fuera del cauce del río (salvo sobre puentes)
  if (esAguaBloqueada(pos.x, pos.z, 0)) {
    const dist = distanciaPerpendicularRio(pos.x, pos.z);
    const signo = dist >= 0 ? 1 : -1;
    const d = derivadaRio(pos.x);
    const invLen = 1 / Math.hypot(1, d);
    const nx = -d * invLen;
    const nz = 1 * invLen;
    const empuje = ANCHO_MEDIO_RIO + margen - Math.abs(dist);
    if (empuje > 0) {
      pos.x += nx * signo * empuje;
      pos.z += nz * signo * empuje;
      ajustado = true;
    }
  }

  // 2. Evitar que unidades terrestres atraviesen los macizos montañosos sólidos
  for (let i = 0; i < MACIZOS_MONTANOSOS.length; i++) {
    const m = MACIZOS_MONTANOSOS[i];
    const radioBloqueo = m.radio * 0.56;
    const dx = pos.x - m.x;
    const dz = pos.z - m.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < radioBloqueo * radioBloqueo) {
      const d = Math.sqrt(dSq) || 0.001;
      pos.x = m.x + (dx / d) * radioBloqueo;
      pos.z = m.z + (dz / d) * radioBloqueo;
      ajustado = true;
    }
  }

  return ajustado;
}

// ============================================================================
// GENERADOR DETERMINISTA Y LISTAS DE ASSETS CURADOS
// ============================================================================
function crearRng(semilla = 202604) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const ARBOLES_NATURE = [
  'nature/tree_oak.glb',
  'nature/tree_detailed.glb',
  'nature/tree_pineTallA.glb',
  'nature/tree_pineDefaultA.glb',
  'nature/tree_oak_fall.glb',
];

const ROCAS_NATURE = [
  'nature/rock_largeA.glb',
  'nature/rock_largeC.glb',
  'nature/rock_tallA.glb',
  'nature/stone_largeB.glb',
];

const ACANTILADOS_NATURE = [
  'nature/cliff_large_rock.glb',
  'nature/cliff_large_stone.glb',
  'nature/cliff_block_rock.glb',
  'nature/cliff_block_stone.glb',
  'nature/cliff_blockCave_rock.glb',
];

const PICOS_MONTANA = [
  'nature/rock_tallB.glb',
  'nature/rock_tallD.glb',
  'nature/rock_tallF.glb',
  'nature/stone_tallA.glb',
  'nature/stone_tallD.glb',
];

const FOLLAJE_NATURE = [
  'nature/plant_bushLarge.glb',
  'nature/flower_yellowA.glb',
  'nature/flower_redA.glb',
  'nature/log_stack.glb',
  'nature/stump_round.glb',
];

const TODOS_MODELOS_MAPA = [
  ...ARBOLES_NATURE,
  ...ROCAS_NATURE,
  ...ACANTILADOS_NATURE,
  ...PICOS_MONTANA,
  ...FOLLAJE_NATURE,
  'nature/cliff_waterfall_rock.glb',
  'nature/cliff_blockSlope_rock.glb',
  'nature/tent_detailedOpen.glb',
  'nature/tent_smallClosed.glb',
  'nature/statue_obelisk.glb',
  'nature/statue_columnDamaged.glb',
  'nature/campfire_stones.glb',
  'nature/crops_wheatStageB.glb',
  'nature/crops_cornStageD.glb',
  'nature/fence_simple.glb',
  'nature/bridge_wood.glb',
  'nature/lily_large.glb',
  'castle/bridge-straight.glb',
  'castle/tower-hexagon-base.glb',
  'castle/tower-hexagon-roof.glb',
  'castle/tower-square-mid-door.glb',
  'castle/tower-square-top-roof.glb',
  'town/windmill.glb',
  'town/watermill.glb',
  'town/watermill-wide.glb',
  'town/cart.glb',
  'town/cart-high.glb',
  'town/fountain-round-detail.glb',
  'town/lantern.glb',
  'town/stall-green.glb',
  'td/detail-crystal-large.glb',
  'td/detail-crystal.glb',
];

function crearTexturaAgua() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#7dd3fc');
  grad.addColorStop(0.11, '#2ca0cf');
  grad.addColorStop(0.5, '#176b96');
  grad.addColorStop(0.89, '#2ca0cf');
  grad.addColorStop(1.0, '#7dd3fc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 46; i++) {
    const y = 24 + Math.random() * 208;
    const x = Math.random() * 256;
    const largo = 22 + Math.random() * 48;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(224, 242, 254, 0.34)' : 'rgba(125, 211, 252, 0.22)';
    ctx.lineWidth = 1.6 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + largo, y + (Math.random() - 0.5) * 4);
    ctx.stroke();
    if (x + largo > 256) {
      ctx.beginPath();
      ctx.moveTo(x - 256, y);
      ctx.lineTo(x + largo - 256, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(24, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function crearGeometriaCintaRio(semiAncho, yAltura, segmentos = 128) {
  const posiciones = [];
  const uvs = [];
  const indices = [];

  const xMin = -MAPA_HALF_EXTENT;
  const xMax = MAPA_HALF_EXTENT;
  let longitudAcumulada = 0;
  let prevX = xMin;
  let prevZ = zCentroRio(xMin);

  for (let i = 0; i <= segmentos; i++) {
    const t = i / segmentos;
    const x = xMin + (xMax - xMin) * t;
    const z = zCentroRio(x);
    if (i > 0) {
      longitudAcumulada += Math.hypot(x - prevX, z - prevZ);
    }
    prevX = x;
    prevZ = z;

    const d = derivadaRio(x);
    const invLen = 1 / Math.hypot(1, d);
    const nx = -d * invLen;
    const nz = 1 * invLen;

    posiciones.push(x - nx * semiAncho, yAltura, z - nz * semiAncho);
    posiciones.push(x + nx * semiAncho, yAltura, z + nz * semiAncho);

    const u = longitudAcumulada / 24;
    uvs.push(u, 0);
    uvs.push(u, 1);

    if (i < segmentos) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Genera una imagen pre-renderizada del relieve topográfico 400x400 para el minimapa 2D.
 */
function crearCanvasRelieveMinimapa(ancho = 160, alto = 160) {
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(ancho, alto);
  const data = img.data;

  for (let py = 0; py < alto; py++) {
    const z = (py / alto) * MAPA_TAMANO - MAPA_HALF_EXTENT;
    for (let px = 0; px < ancho; px++) {
      const x = (px / ancho) * MAPA_TAMANO - MAPA_HALF_EXTENT;
      const h = obtenerElevacionSuelo(x, z);
      const idx = (py * ancho + px) * 4;

      if (h > 6.5) {
        // Cumbres rocosas gris-pizarra claras
        data[idx] = 128;
        data[idx + 1] = 126;
        data[idx + 2] = 122;
      } else if (h > 3.8) {
        // Laderas montañosas marrón-oliva
        data[idx] = 104;
        data[idx + 1] = 108;
        data[idx + 2] = 74;
      } else if (h > 1.5) {
        // Colinas verdes luminosas
        data[idx] = 74;
        data[idx + 1] = 122;
        data[idx + 2] = 62;
      } else {
        // Praderas bajas del valle
        data[idx] = 56;
        data[idx + 1] = 99;
        data[idx + 2] = 54;
      }
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ============================================================================
// CLASE PRINCIPAL MapaNature
// ============================================================================
export class MapaNature {
  constructor({ escena }) {
    this.escena = escena;
    this.destruido = false;
    this.esVistaPreviaMenu = false;

    this.grupoMapa = new THREE.Group();
    this.grupoMapa.name = 'MapaNatureKenney';
    this.escena.add(this.grupoMapa);

    this.propsNiebla = [];
    this.nenufares = [];
    this.rotadoresMapa = [];
    this.geometriasProcedurales = [];
    this.materialesProcedurales = [];
    this.texturaAgua = null;
    this._canvasRelieveMinimapa = crearCanvasRelieveMinimapa(160, 160);

    this._ultimaFuncionExplorado = null;
  }

  construirTodo(recursos = [], esVistaPreviaMenu = false) {
    this.esVistaPreviaMenu = esVistaPreviaMenu;
    this._construirRioProcedural();
    this._construirCalzadasPuentesBase();
    this._cargarTodoAsincrono(recursos);
  }

  _registrarPropNiebla(obj, x, z) {
    obj.visible = this.esVistaPreviaMenu
      ? true
      : this._ultimaFuncionExplorado
      ? this._ultimaFuncionExplorado(x, z)
      : false;
    this.propsNiebla.push({ obj, x, z });
  }

  _construirRioProcedural() {
    const geoOrilla = crearGeometriaCintaRio(ANCHO_ORILLA_RIO, 0.02, 128);
    const matOrilla = new THREE.MeshStandardMaterial({
      color: 0x9c8460,
      roughness: 0.96,
      metalness: 0.02,
    });
    const meshOrilla = new THREE.Mesh(geoOrilla, matOrilla);
    meshOrilla.receiveShadow = true;
    this.grupoMapa.add(meshOrilla);
    this.geometriasProcedurales.push(geoOrilla);
    this.materialesProcedurales.push(matOrilla);

    this.texturaAgua = crearTexturaAgua();
    const geoAgua = crearGeometriaCintaRio(ANCHO_MEDIO_RIO, 0.032, 128);
    const matAgua = new THREE.MeshStandardMaterial({
      map: this.texturaAgua,
      roughness: 0.28,
      metalness: 0.14,
      transparent: true,
      opacity: 0.93,
    });
    const meshAgua = new THREE.Mesh(geoAgua, matAgua);
    meshAgua.receiveShadow = true;
    this.grupoMapa.add(meshAgua);
    this.geometriasProcedurales.push(geoAgua);
    this.materialesProcedurales.push(matAgua);
  }

  _construirCalzadasPuentesBase() {
    const geoAcceso = new THREE.BoxGeometry(7.2, 0.06, 17.6);
    const matPiedra = new THREE.MeshStandardMaterial({ color: 0x7c756c, roughness: 0.9 });
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x7a4b26, roughness: 0.9 });
    this.geometriasProcedurales.push(geoAcceso);
    this.materialesProcedurales.push(matPiedra, matMadera);

    for (const p of PUENTES_RIO) {
      const calzada = new THREE.Mesh(geoAcceso, p.tipo === 'stone' ? matPiedra : matMadera);
      calzada.position.set(p.x, 0.05, p.z);
      calzada.rotation.y = p.anguloCruce;
      calzada.receiveShadow = true;
      calzada.castShadow = false;
      this.grupoMapa.add(calzada);
      this._registrarPropNiebla(calzada, p.x, p.z);
    }
  }

  async _cargarTodoAsincrono(recursos) {
    try {
      await precargarModelosGLB(TODOS_MODELOS_MAPA);
    } catch {
      // Continuar con lo que haya cargado
    }
    if (this.destruido) return;

    await Promise.allSettled([
      this._colocarPuentesYOrillas(),
      this._colocarCordillerasYCascadas(),
      this._colocarNaturalezaYRuinas(recursos),
      this._colocarDetallesPlazaInicial(),
      this._vestirRecursos(recursos),
    ]);

    if (!this.destruido && this._ultimaFuncionExplorado) {
      this.actualizarVisibilidad(this._ultimaFuncionExplorado);
    }
  }

  async _colocarPuentesYOrillas() {
    // 1. Tres Puentes Estratégicos (Norte piedra, Centro piedra, Sur madera)
    for (const p of PUENTES_RIO) {
      if (this.destruido) return;
      const puenteGrupo = new THREE.Group();
      puenteGrupo.position.set(p.x, 0, p.z);
      puenteGrupo.rotation.y = p.anguloCruce;

      if (p.tipo === 'stone') {
        for (const zOff of [-5.0, 0, 5.0]) {
          const tramo = await clonarModeloGLB('castle/bridge-straight.glb', {
            anchoObjetivo: 5.1,
          });
          if (this.destruido) return;
          tramo.rotation.y = Math.PI / 2;
          tramo.position.set(0, -0.1, zOff);
          tramo.scale.set(1.06, 0.25, 1.5);
          puenteGrupo.add(tramo);
        }

        const geoRampa = new THREE.BoxGeometry(7.2, 0.22, 3.8);
        const matRampa = new THREE.MeshStandardMaterial({ color: 0x9b8e7e, roughness: 0.9 });
        this.geometriasProcedurales.push(geoRampa);
        this.materialesProcedurales.push(matRampa);
        for (const signo of [-1, 1]) {
          const rampa = new THREE.Mesh(geoRampa, matRampa);
          rampa.position.set(0, 0.66, signo * 8.4);
          rampa.rotation.x = signo * 0.36;
          rampa.receiveShadow = true;
          puenteGrupo.add(rampa);
        }
      } else {
        for (const zOff of [-5.2, -1.75, 1.75, 5.2]) {
          const tramo = await clonarModeloGLB('nature/bridge_wood.glb', {
            anchoObjetivo: 5.5,
          });
          if (this.destruido) return;
          tramo.rotation.y = Math.PI / 2;
          tramo.position.set(0, -0.04, zOff);
          tramo.scale.set(0.68, 0.22, 1.34);
          puenteGrupo.add(tramo);
        }
      }

      for (const [lx, lz] of [
        [-3.6, -8.8],
        [3.6, -8.8],
        [-3.6, 8.8],
        [3.6, 8.8],
      ]) {
        const farol = await clonarModeloGLB('town/lantern.glb', { alturaObjetivo: 2.3 });
        if (this.destruido) return;
        farol.position.set(lx, 0, lz);
        puenteGrupo.add(farol);
      }

      this.grupoMapa.add(puenteGrupo);
      this._registrarPropNiebla(puenteGrupo, p.x, p.z);
    }

    // 2. Tres Molinos de Agua completos a escala real en la ribera con rueda giratoria en el agua
    const molinosAgua = [
      { x: -46, lado: 1, modelo: 'town/watermill-wide.glb' },
      { x: 46, lado: -1, modelo: 'town/watermill.glb' },
      { x: -136, lado: 1, modelo: 'town/watermill.glb' },
    ];
    for (const m of molinosAgua) {
      if (this.destruido) return;
      const zBase = zCentroRio(m.x);
      const d = derivadaRio(m.x);
      const invLen = 1 / Math.hypot(1, d);
      const nx = -d * invLen;
      const nz = 1 * invLen;
      // Acercar la fachada al borde del agua para que la rueda se sumerja en el cauce azul
      const mx = m.x + nx * m.lado * (ANCHO_MEDIO_RIO + 2.05);
      const mz = zBase + nz * m.lado * (ANCHO_MEDIO_RIO + 2.05);

      const [casaBase, casaTecho, rueda] = await Promise.all([
        clonarModeloGLB('castle/tower-square-mid-door.glb', { anchoObjetivo: 4.5 }),
        clonarModeloGLB('castle/tower-square-top-roof.glb', {
          anchoObjetivo: 4.85,
          tinteHex: 0xb45309,
        }),
        clonarModeloGLB(m.modelo, { alturaObjetivo: 3.4, centrarBase: false }),
      ]);
      if (this.destruido) return;

      const grupoMolino = new THREE.Group();
      grupoMolino.position.set(mx, obtenerElevacionSuelo(mx, mz), mz);
      grupoMolino.rotation.y = Math.atan2(-nx * m.lado, -nz * m.lado);

      const hCasa = casaBase.userData.tamanoFinal?.y || 3.4;
      casaTecho.position.y = hCasa * 0.9;

      // Montar la rueda sobresaliendo sobre el agua azul, con el eje entrando al muro y girando con la corriente
      rueda.position.set(0, 1.35, 2.75);
      rueda.rotation.y = Math.PI / 2;
      this.rotadoresMapa.push({
        mesh: rueda.children[0] || rueda,
        eje: 'x',
        vel: m.lado * 1.45,
      });

      grupoMolino.add(casaBase, casaTecho, rueda);
      this.grupoMapa.add(grupoMolino);
      this._registrarPropNiebla(grupoMolino, mx, mz);
    }

    // 3. Nenúfares flotantes a lo largo del río de 400 metros
    const rng = crearRng(99123);
    for (let i = 0; i < 52; i++) {
      if (this.destruido) return;
      const x = -182 + rng() * 364;
      const z = zCentroRio(x) + (rng() - 0.5) * 7.8;
      if (estaEnPuente(x, z, 3.5)) continue;
      if (Math.abs(distanciaPerpendicularRio(x, z)) > ANCHO_MEDIO_RIO - 1.1) continue;

      const nenufar = await clonarModeloGLB('nature/lily_large.glb', {
        anchoObjetivo: 1.15 + rng() * 0.95,
        castShadow: false,
      });
      if (this.destruido) return;
      nenufar.position.set(x, 0.045, z);
      nenufar.rotation.y = rng() * Math.PI * 2;
      this.grupoMapa.add(nenufar);
      this._registrarPropNiebla(nenufar, x, z);
      this.nenufares.push({
        mesh: nenufar,
        fase: rng() * Math.PI * 2,
        rotBase: nenufar.rotation.y,
      });
    }
  }

  /**
   * Construye las 6 cordilleras montañosas orgánicas con picos escarpados (rock_tall / stone_tall),
   * peñascos en las faldas y pinos alpinos del Kenney Nature Kit, más 2 cascadas alimentando el río.
   */
  async _colocarCordillerasYCascadas() {
    const rng = crearRng(77531);

    // 1. Cordilleras orgánicas escalonadas sobre los 6 macizos del heightmap (sin bloques cuadrados)
    for (const m of MACIZOS_MONTANOSOS) {
      if (this.destruido) return;

      // Cumbre principal: 4 picos escarpados altos formando una cresta alpina natural
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI * 2) / 3 + rng() * 0.45;
        const dist = k === 0 ? 0 : 4.2 + rng() * 4.5;
        const px = m.x + Math.cos(ang) * dist;
        const pz = m.z + Math.sin(ang) * dist;
        const py = obtenerElevacionSuelo(px, pz) - 1.4;

        const rutaPico = PICOS_MONTANA[Math.floor(rng() * PICOS_MONTANA.length)];
        const pico = await clonarModeloGLB(rutaPico, {
          alturaObjetivo: k === 0 ? 13.5 : 9.0 + rng() * 3.2,
          tinteHex: k % 2 === 0 ? 0x64748b : 0x78716c,
          fuerzaTinte: 0.28,
        });
        if (this.destruido) return;
        pico.position.set(px, Math.max(0, py), pz);
        pico.rotation.y = rng() * Math.PI * 2;
        this.grupoMapa.add(pico);
        this._registrarPropNiebla(pico, px, pz);
      }

      // Anillo medio de picos secundarios y peñascos orgánicos en la ladera
      const numPenascos = 11;
      for (let i = 0; i < numPenascos; i++) {
        if (this.destruido) return;
        const ang = (i / numPenascos) * Math.PI * 2 + (rng() - 0.5) * 0.28;
        const dist = m.radio * (0.28 + rng() * 0.26);
        const cx = m.x + Math.cos(ang) * dist;
        const cz = m.z + Math.sin(ang) * dist;
        if (Math.abs(cx) > 192 || Math.abs(cz) > 192) continue;

        const usarPico = i % 2 === 0;
        const ruta = usarPico
          ? PICOS_MONTANA[Math.floor(rng() * PICOS_MONTANA.length)]
          : ROCAS_NATURE[Math.floor(rng() * ROCAS_NATURE.length)];
        const roca = await clonarModeloGLB(
          ruta,
          usarPico
            ? { alturaObjetivo: 5.5 + rng() * 3.4, tinteHex: 0x78716c, fuerzaTinte: 0.25 }
            : { anchoObjetivo: 5.2 + rng() * 3.2, tinteHex: 0x6b7280, fuerzaTinte: 0.25 }
        );
        if (this.destruido) return;
        roca.position.set(cx, Math.max(0, obtenerElevacionSuelo(cx, cz) - 0.8), cz);
        roca.rotation.y = rng() * Math.PI * 2;
        this.grupoMapa.add(roca);
        this._registrarPropNiebla(roca, cx, cz);
      }

      // Pinos alpinos aferrados a las laderas bajas de la montaña
      for (let i = 0; i < 12; i++) {
        if (this.destruido) return;
        const ang = rng() * Math.PI * 2;
        const dist = m.radio * (0.56 + rng() * 0.34);
        const tx = m.x + Math.cos(ang) * dist;
        const tz = m.z + Math.sin(ang) * dist;
        if (Math.abs(tx) > 190 || Math.abs(tz) > 190) continue;
        if (Math.abs(distanciaPerpendicularRio(tx, tz)) < ANCHO_ORILLA_RIO + 4) continue;

        const pino = await clonarModeloGLB(
          i % 2 === 0 ? 'nature/tree_pineTallA.glb' : 'nature/tree_pineDefaultA.glb',
          { alturaObjetivo: 7.4 + rng() * 4.0 }
        );
        if (this.destruido) return;
        pino.position.set(tx, obtenerElevacionSuelo(tx, tz) - 0.15, tz);
        pino.rotation.y = rng() * Math.PI * 2;
        this.grupoMapa.add(pino);
        this._registrarPropNiebla(pino, tx, tz);
      }
    }

    // 2. Dos Cascadas escénicas rodeadas de picos rocosos orgánicos hacia los extremos del río
    const cascadas = [
      { x: -158, lado: -1 },
      { x: 158, lado: 1 },
    ];
    for (const c of cascadas) {
      if (this.destruido) return;
      const zBase = zCentroRio(c.x);
      const d = derivadaRio(c.x);
      const invLen = 1 / Math.hypot(1, d);
      const nx = -d * invLen;
      const nz = 1 * invLen;
      const wx = c.x + nx * c.lado * (ANCHO_MEDIO_RIO + 5.2);
      const wz = zBase + nz * c.lado * (ANCHO_MEDIO_RIO + 5.2);

      const [cascada, flanco1, flanco2] = await Promise.all([
        clonarModeloGLB('nature/cliff_waterfall_rock.glb', { anchoObjetivo: 8.5 }),
        clonarModeloGLB('nature/rock_tallB.glb', { alturaObjetivo: 8.5 }),
        clonarModeloGLB('nature/rock_tallD.glb', { alturaObjetivo: 9.2 }),
      ]);
      if (this.destruido) return;

      const grupoCascada = new THREE.Group();
      grupoCascada.position.set(wx, Math.max(0, obtenerElevacionSuelo(wx, wz) - 0.5), wz);
      grupoCascada.rotation.y = Math.atan2(-nx * c.lado, -nz * c.lado);

      flanco1.position.set(-4.6, 0, -1.2);
      flanco2.position.set(4.6, 0, -1.6);
      grupoCascada.add(cascada, flanco1, flanco2);
      this.grupoMapa.add(grupoCascada);
      this._registrarPropNiebla(grupoCascada, wx, wz);
    }
  }

  async _colocarNaturalezaYRuinas(recursos) {
    const rng = crearRng(40281);

    const esLibre = (x, z, radioExtra = 0) => {
      if (Math.abs(x) > 188 || Math.abs(z) > 188) return false;
      if (Math.hypot(x - BASE_JUGADOR.x, z - BASE_JUGADOR.z) < 25 + radioExtra) return false;
      if (Math.hypot(x - BASE_ENEMIGA.x, z - BASE_ENEMIGA.z) < 25 + radioExtra) return false;
      if (Math.abs(distanciaPerpendicularRio(x, z)) < ANCHO_ORILLA_RIO + 2.0 + radioExtra) {
        return false;
      }
      if (estaEnPuente(x, z, 6.0 + radioExtra)) return false;
      if (esZonaMontanosaBloqueada(x, z, 2.0)) return false;
      for (const r of recursos) {
        if (Math.hypot(x - r.posicion.x, z - r.posicion.z) < r.radio + 5.2 + radioExtra) {
          return false;
        }
      }
      return true;
    };

    // 1. Bosques orgánicos repartidos por todo el mapa 400x400 (~210 árboles)
    const centrosBosques = [
      [-172, 105], [-115, 172], [-72, 152], [-122, 65], [-68, 38],
      [-26, 104], [-96, -24], [-58, -108], [-116, -68], [32, 122],
      [96, 134], [148, 52], [172, -105], [115, -172], [72, -152],
      [122, -65], [68, -38], [26, -104], [96, 24], [58, 108],
      [-152, -48], [152, 48], [-12, 42], [12, -42],
    ];

    let arbolesColocados = 0;
    for (const [cx, cz] of centrosBosques) {
      const cantidad = 7 + Math.floor(rng() * 4);
      for (let i = 0; i < cantidad; i++) {
        if (this.destruido) return;
        const ang = rng() * Math.PI * 2;
        const rad = 2.5 + rng() * 20;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        if (!esLibre(x, z, 0.8)) continue;

        const ruta = ARBOLES_NATURE[Math.floor(rng() * ARBOLES_NATURE.length)];
        const altura = 6.5 + rng() * 4.2;
        const arbol = await clonarModeloGLB(ruta, { alturaObjetivo: altura });
        if (this.destruido) return;
        arbol.position.set(x, obtenerElevacionSuelo(x, z) - 0.12, z);
        arbol.rotation.y = rng() * Math.PI * 2;
        this.grupoMapa.add(arbol);
        this._registrarPropNiebla(arbol, x, z);
        arbolesColocados++;

        if (rng() < 0.3) {
          const rutaFollaje = FOLLAJE_NATURE[Math.floor(rng() * FOLLAJE_NATURE.length)];
          const fx = x + (rng() - 0.5) * 4.0;
          const fz = z + (rng() - 0.5) * 4.0;
          if (esLibre(fx, fz, -0.5)) {
            const follaje = await clonarModeloGLB(rutaFollaje, {
              alturaObjetivo: 1.05 + rng() * 0.9,
              castShadow: false,
            });
            if (this.destruido) return;
            follaje.position.set(fx, obtenerElevacionSuelo(fx, fz) - 0.05, fz);
            follaje.rotation.y = rng() * Math.PI * 2;
            this.grupoMapa.add(follaje);
            this._registrarPropNiebla(follaje, fx, fz);
          }
        }
      }
    }

    let intentos = 0;
    while (arbolesColocados < 210 && intentos < 320) {
      intentos++;
      if (this.destruido) return;
      const x = (rng() - 0.5) * 366;
      const z = (rng() - 0.5) * 366;
      if (!esLibre(x, z, 1.0)) continue;
      const ruta = ARBOLES_NATURE[Math.floor(rng() * ARBOLES_NATURE.length)];
      const arbol = await clonarModeloGLB(ruta, { alturaObjetivo: 6.4 + rng() * 4.0 });
      if (this.destruido) return;
      arbol.position.set(x, obtenerElevacionSuelo(x, z) - 0.12, z);
      arbol.rotation.y = rng() * Math.PI * 2;
      this.grupoMapa.add(arbol);
      this._registrarPropNiebla(arbol, x, z);
      arbolesColocados++;
    }

    // 2. Rocas escénicas (~70) escaladas por ancho y posadas sobre el relieve
    let rocasColocadas = 0;
    intentos = 0;
    while (rocasColocadas < 70 && intentos < 360) {
      intentos++;
      if (this.destruido) return;
      const x = (rng() - 0.5) * 364;
      const z = (rng() - 0.5) * 364;
      if (!esLibre(x, z, 0.5)) continue;
      const ruta = ROCAS_NATURE[Math.floor(rng() * ROCAS_NATURE.length)];
      const roca = await clonarModeloGLB(ruta, { anchoObjetivo: 2.2 + rng() * 2.5 });
      if (this.destruido) return;
      roca.position.set(x, obtenerElevacionSuelo(x, z) - 0.12, z);
      roca.rotation.y = rng() * Math.PI * 2;
      this.grupoMapa.add(roca);
      this._registrarPropNiebla(roca, x, z);
      rocasColocadas++;
    }

    // 3. Ocho Ruinas Antiguas estratégicas (obeliscos, columnas derruidas, hogueras)
    const ruinas = [
      { x: -58, z: 76, rot: 0.4 },
      { x: 58, z: -76, rot: 2.1 },
      { x: -112, z: -26, rot: 1.2 },
      { x: 112, z: 26, rot: 4.0 },
      { x: -24, z: 36, rot: 0.8 },
      { x: 24, z: -36, rot: 3.6 },
      { x: -48, z: -114, rot: 1.9 },
      { x: 48, z: 114, rot: 4.7 },
    ];
    for (const r of ruinas) {
      if (this.destruido) return;
      if (!esLibre(r.x, r.z, 0)) continue;
      const grupoRuina = new THREE.Group();
      grupoRuina.position.set(r.x, obtenerElevacionSuelo(r.x, r.z) - 0.08, r.z);
      grupoRuina.rotation.y = r.rot;

      const [obelisco, col1, col2, hoguera] = await Promise.all([
        clonarModeloGLB('nature/statue_obelisk.glb', { alturaObjetivo: 5.8 }),
        clonarModeloGLB('nature/statue_columnDamaged.glb', { alturaObjetivo: 3.4 }),
        clonarModeloGLB('nature/statue_columnDamaged.glb', { alturaObjetivo: 2.7 }),
        clonarModeloGLB('nature/campfire_stones.glb', { anchoObjetivo: 1.4 }),
      ]);
      if (this.destruido) return;

      col1.position.set(2.3, 0, 1.1);
      col1.rotation.y = 1.1;
      col2.position.set(-2.1, 0, -1.2);
      col2.rotation.y = 2.7;
      hoguera.position.set(0.4, 0, 2.2);
      grupoRuina.add(obelisco, col1, col2, hoguera);

      this.grupoMapa.add(grupoRuina);
      this._registrarPropNiebla(grupoRuina, r.x, r.z);
    }

    // 4. Cuatro Campamentos de Exploradores en pasos intermedios
    const campamentos = [
      { x: -102, z: 46, rot: 0.7 },
      { x: 102, z: -46, rot: 3.8 },
      { x: -34, z: -64, rot: 2.3 },
      { x: 34, z: 64, rot: 5.4 },
    ];
    for (const cmp of campamentos) {
      if (this.destruido) return;
      if (!esLibre(cmp.x, cmp.z, 0)) continue;
      const grupoCamp = new THREE.Group();
      grupoCamp.position.set(cmp.x, obtenerElevacionSuelo(cmp.x, cmp.z) - 0.05, cmp.z);
      grupoCamp.rotation.y = cmp.rot;

      const [tienda1, tienda2, fogata, lena] = await Promise.all([
        clonarModeloGLB('nature/tent_detailedOpen.glb', { anchoObjetivo: 3.7 }),
        clonarModeloGLB('nature/tent_smallClosed.glb', { anchoObjetivo: 2.8 }),
        clonarModeloGLB('nature/campfire_stones.glb', { anchoObjetivo: 1.35 }),
        clonarModeloGLB('nature/log_stack.glb', { anchoObjetivo: 1.25 }),
      ]);
      if (this.destruido) return;

      tienda1.position.set(-2.1, 0, -1.4);
      tienda1.rotation.y = 0.5;
      tienda2.position.set(2.2, 0, -0.9);
      tienda2.rotation.y = -0.8;
      fogata.position.set(0.1, 0, 1.5);
      lena.position.set(-2.2, 0, 1.75);

      grupoCamp.add(tienda1, tienda2, fogata, lena);
      this.grupoMapa.add(grupoCamp);
      this._registrarPropNiebla(grupoCamp, cmp.x, cmp.z);
    }
  }

  /**
   * Detalles de aldea medieval de Fantasy Town alrededor de la plaza inicial del jugador.
   */
  async _colocarDetallesPlazaInicial() {
    const bx = BASE_JUGADOR.x;
    const bz = BASE_JUGADOR.z;
    const detalles = [
      { ruta: 'town/lantern.glb', x: bx + 7.4, z: bz + 6.4, h: 2.1, rot: 0 },
      { ruta: 'town/lantern.glb', x: bx - 7.4, z: bz + 6.4, h: 2.1, rot: 0 },
      { ruta: 'town/lantern.glb', x: bx + 7.4, z: bz - 6.4, h: 2.1, rot: 0 },
      { ruta: 'town/lantern.glb', x: bx - 7.4, z: bz - 6.4, h: 2.1, rot: 0 },
      { ruta: 'town/fountain-round-detail.glb', x: bx, z: bz + 12.2, w: 2.45, rot: 0 },
    ];
    for (const d of detalles) {
      if (this.destruido) return;
      const obj = await clonarModeloGLB(
        d.ruta,
        d.w ? { anchoObjetivo: d.w } : { alturaObjetivo: d.h }
      );
      if (this.destruido) return;
      obj.position.set(d.x, obtenerElevacionSuelo(d.x, d.z), d.z);
      obj.rotation.y = d.rot;
      this.grupoMapa.add(obj);
      this._registrarPropNiebla(obj, d.x, d.z);
    }
  }

  async _vestirRecursos(recursos) {
    for (const r of recursos) {
      if (this.destruido || !r?.mesh) continue;
      if (r.mesh.userData.vestidoKenney) continue;
      r.mesh.userData.vestidoKenney = true;

      if (r.tipoRecurso === 'alimento' && !r.esBayas) {
        await this._vestirGranja(r);
      } else if (r.tipoRecurso === 'hierro') {
        await this._vestirMinaHierro(r);
      } else if (r.tipoRecurso === 'oro') {
        await this._vestirVetaOro(r);
      }
    }
  }

  async _vestirGranja(recurso) {
    recurso.mesh.traverse((child) => {
      if (child.isMesh && child.geometry?.type === 'ConeGeometry') {
        child.visible = false;
      }
    });

    const grupoExtra = new THREE.Group();
    grupoExtra.userData.esModeloGLB = true;

    const [torreMolino, techoMolino, aspasMolino] = await Promise.all([
      clonarModeloGLB('castle/tower-hexagon-base.glb', { anchoObjetivo: 2.85 }),
      clonarModeloGLB('castle/tower-hexagon-roof.glb', {
        anchoObjetivo: 3.1,
        tinteHex: 0xb45309,
      }),
      clonarModeloGLB('town/windmill.glb', { alturaObjetivo: 3.8, centrarBase: false }),
    ]);
    if (this.destruido) return;
    const grupoMolino = new THREE.Group();
    grupoMolino.position.set(-2.5, 0, -2.3);
    grupoMolino.rotation.y = 0.55;
    torreMolino.position.set(0, 0, 0);
    const hTorreM = torreMolino.userData.tamanoFinal?.y || 2.65;
    techoMolino.position.set(0, hTorreM * 0.9, 0);
    aspasMolino.position.set(0, hTorreM * 0.92, 1.42);
    aspasMolino.rotation.y = Math.PI / 2;
    this.rotadoresMapa.push({
      mesh: aspasMolino.children[0] || aspasMolino,
      eje: 'x',
      vel: 1.05,
    });
    grupoMolino.add(torreMolino, techoMolino, aspasMolino);
    grupoExtra.add(grupoMolino);

    const carreta = await clonarModeloGLB('town/cart.glb', { anchoObjetivo: 1.55 });
    if (this.destruido) return;
    carreta.position.set(2.25, 0, -1.75);
    carreta.rotation.y = -0.8;
    grupoExtra.add(carreta);

    // Surcos de cultivo (tierra labrada) entre las hileras y pacas de paja junto a la parcela
    const matSurco = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1, flatShading: true });
    for (const sz of [-0.8, 0.3, 1.4]) {
      const surco = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.05, 0.5), matSurco);
      surco.position.set(0, 0.235, sz);
      surco.userData.ignorarContorno = true;
      grupoExtra.add(surco);
    }
    const matPaja = new THREE.MeshStandardMaterial({ color: 0xd9a93a, roughness: 0.95, flatShading: true });
    const matAtadura = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9, flatShading: true });
    for (const [px, py, pz] of [
      [-3.0, 0.34, -0.7],
      [-3.0, 0.34, 0.15],
      [-3.0, 0.98, -0.28],
    ]) {
      const paca = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.78, 9), matPaja);
      paca.rotation.x = Math.PI / 2;
      paca.position.set(px, py, pz);
      paca.castShadow = true;
      paca.receiveShadow = true;
      grupoExtra.add(paca);
      const banda = new THREE.Mesh(new THREE.CylinderGeometry(0.352, 0.352, 0.06, 9), matAtadura);
      banda.rotation.x = Math.PI / 2;
      banda.position.set(px, py, pz);
      banda.userData.ignorarContorno = true;
      grupoExtra.add(banda);
    }

    const posicionesCultivo = [
      [-1.4, 0.3, 'nature/crops_wheatStageB.glb'],
      [-0.2, 0.3, 'nature/crops_wheatStageB.glb'],
      [1.0, 0.3, 'nature/crops_wheatStageB.glb'],
      [-1.4, 1.4, 'nature/crops_cornStageD.glb'],
      [-0.2, 1.4, 'nature/crops_cornStageD.glb'],
      [1.0, 1.4, 'nature/crops_cornStageD.glb'],
      [-0.4, -0.8, 'nature/crops_wheatStageB.glb'],
      [0.9, -0.8, 'nature/crops_wheatStageB.glb'],
    ];
    for (const [cx, cz, ruta] of posicionesCultivo) {
      const cultivo = await clonarModeloGLB(ruta, {
        alturaObjetivo: ruta.includes('corn') ? 1.55 : 1.05,
      });
      if (this.destruido) return;
      cultivo.position.set(cx, 0.08, cz);
      cultivo.rotation.y = (cx + cz) * 0.4;
      grupoExtra.add(cultivo);
    }

    for (const [fx, fz, rot] of [
      [0, 2.55, 0],
      [2.65, 0.4, Math.PI / 2],
      [-2.65, 0.8, Math.PI / 2],
    ]) {
      const cerca = await clonarModeloGLB('nature/fence_simple.glb', { anchoObjetivo: 2.3 });
      if (this.destruido) return;
      cerca.position.set(fx, 0, fz);
      cerca.rotation.y = rot;
      grupoExtra.add(cerca);
    }

    const lena = await clonarModeloGLB('nature/log_stack.glb', { anchoObjetivo: 1.35 });
    if (!this.destruido) {
      lena.position.set(2.45, 0, 1.55);
      lena.rotation.y = 0.7;
      grupoExtra.add(lena);
    }

    recurso.mesh.add(grupoExtra);
  }

  async _vestirMinaHierro(recurso) {
    const grupoExtra = new THREE.Group();
    grupoExtra.userData.esModeloGLB = true;

    const rocas = [
      { ruta: 'nature/rock_tallA.glb', x: -1.3, z: -1.1, w: 2.3, rot: 0.4 },
      { ruta: 'nature/rock_largeC.glb', x: 1.35, z: -0.9, w: 2.2, rot: 2.1 },
      { ruta: 'nature/stone_largeB.glb', x: -0.5, z: 1.45, w: 1.8, rot: 1.2 },
    ];
    for (const rk of rocas) {
      const meshRoca = await clonarModeloGLB(rk.ruta, {
        anchoObjetivo: rk.w,
        tinteHex: 0x64748b,
        metalness: 0.35,
      });
      if (this.destruido) return;
      meshRoca.position.set(rk.x, 0, rk.z);
      meshRoca.rotation.y = rk.rot;
      grupoExtra.add(meshRoca);
    }

    const carreta = await clonarModeloGLB('town/cart-high.glb', { anchoObjetivo: 1.85 });
    if (this.destruido) return;
    carreta.position.set(2.35, 0, 1.55);
    carreta.rotation.y = -2.2;
    grupoExtra.add(carreta);

    recurso.mesh.add(grupoExtra);
  }

  async _vestirVetaOro(recurso) {
    const grupoExtra = new THREE.Group();
    grupoExtra.userData.esModeloGLB = true;

    const cristalGrande = await clonarModeloGLB('td/detail-crystal-large.glb', {
      alturaObjetivo: 3.1,
      tinteHex: 0xfbbf24,
      emisivoHex: 0xd97706,
      emisivoIntensidad: 0.55,
      metalness: 0.65,
      roughness: 0.22,
    });
    if (this.destruido) return;
    cristalGrande.position.set(0.2, 0, -0.2);
    grupoExtra.add(cristalGrande);

    for (const [cx, cz, h, rot] of [
      [-1.35, 0.85, 1.9, 0.7],
      [1.35, 0.75, 1.75, 2.4],
      [-0.85, -1.25, 1.6, 4.1],
    ]) {
      const c = await clonarModeloGLB('td/detail-crystal.glb', {
        alturaObjetivo: h,
        tinteHex: 0xfde047,
        emisivoHex: 0xf59e0b,
        emisivoIntensidad: 0.5,
        metalness: 0.65,
        roughness: 0.22,
      });
      if (this.destruido) return;
      c.position.set(cx, 0, cz);
      c.rotation.y = rot;
      grupoExtra.add(c);
    }

    const roca = await clonarModeloGLB('nature/rock_largeC.glb', {
      anchoObjetivo: 2.1,
      tinteHex: 0x78716c,
    });
    if (this.destruido) return;
    roca.position.set(-1.55, 0, -0.6);
    grupoExtra.add(roca);

    recurso.mesh.add(grupoExtra);
  }

  actualizar(dt, tiempo) {
    if (this.texturaAgua) {
      this.texturaAgua.offset.x = (this.texturaAgua.offset.x - dt * 0.24) % 1;
    }
    for (let i = 0; i < this.nenufares.length; i++) {
      const n = this.nenufares[i];
      if (!n.mesh.visible) continue;
      n.mesh.rotation.y = n.rotBase + Math.sin(tiempo * 0.8 + n.fase) * 0.08;
      n.mesh.position.y = 0.045 + Math.sin(tiempo * 1.4 + n.fase) * 0.012;
    }
    for (let i = 0; i < this.rotadoresMapa.length; i++) {
      const r = this.rotadoresMapa[i];
      r.mesh.rotation[r.eje] += dt * r.vel;
    }
  }

  actualizarVisibilidad(estaExploradoFn) {
    this._ultimaFuncionExplorado = estaExploradoFn;
    for (let i = 0; i < this.propsNiebla.length; i++) {
      const p = this.propsNiebla[i];
      p.obj.visible = this.esVistaPreviaMenu ? true : Boolean(estaExploradoFn(p.x, p.z));
    }
  }

  /**
   * Dibuja el relieve topográfico, el río diagonal y los 3 puentes en el minimapa 2D.
   */
  dibujarEnMinimapa(ctx, mundoAMinimapaFn) {
    ctx.save();
    if (this._canvasRelieveMinimapa) {
      ctx.drawImage(this._canvasRelieveMinimapa, 0, 0, ctx.canvas.width, ctx.canvas.height);
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    for (let x = -MAPA_HALF_EXTENT; x <= MAPA_HALF_EXTENT; x += 8) {
      const { mx, my } = mundoAMinimapaFn(x, zCentroRio(x));
      if (x === -MAPA_HALF_EXTENT) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.strokeStyle = '#7c6a4d';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    ctx.strokeStyle = '#1e88b5';
    ctx.lineWidth = 5.0;
    ctx.stroke();

    for (const p of PUENTES_RIO) {
      const p1 = mundoAMinimapaFn(p.x - p.nx * 9.0, p.z - p.nz * 9.0);
      const p2 = mundoAMinimapaFn(p.x + p.nx * 9.0, p.z + p.nz * 9.0);
      ctx.beginPath();
      ctx.moveTo(p1.mx, p1.my);
      ctx.lineTo(p2.mx, p2.my);
      ctx.strokeStyle = p.tipo === 'stone' ? '#e2e8f0' : '#d97706';
      ctx.lineWidth = 3.8;
      ctx.stroke();
    }

    ctx.restore();
  }

  destruir() {
    this.destruido = true;

    this.grupoMapa.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m?.userData?.materialClonadoGLB) {
            m.dispose();
          }
        }
      }
    });

    this.escena.remove(this.grupoMapa);
    this.grupoMapa.clear();

    for (const g of this.geometriasProcedurales) g.dispose();
    for (const m of this.materialesProcedurales) m.dispose();
    if (this.texturaAgua) {
      this.texturaAgua.dispose();
      this.texturaAgua = null;
    }

    this.geometriasProcedurales.length = 0;
    this.materialesProcedurales.length = 0;
    this.propsNiebla.length = 0;
    this.nenufares.length = 0;
    this.rotadoresMapa.length = 0;
  }
}
