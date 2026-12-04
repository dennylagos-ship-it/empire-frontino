import * as THREE from 'three';
import { MAPA_TAMANO, MAPA_HALF_EXTENT } from './niebla.js';
import { esAguaBloqueada, esZonaMontanosaBloqueada } from './mapa_nature.js';

export const TAMANO_CELDA_NAV = 4;
export const GRID_NAV_N = Math.round(MAPA_TAMANO / TAMANO_CELDA_NAV); // 100x100 celdas
const TOTAL_CELDAS = GRID_NAV_N * GRID_NAV_N;
const SQRT2 = Math.SQRT2;

const DIRS_8 = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

/**
 * Sistema de Navegación A* (A-Star) sobre una cuadrícula dinámica de 100x100 celdas (4x4 u)
 * para el mapa de 400x400.
 * - Mantiene mapas separados para aliados (puertas transitables) y enemigos (puertas bloqueadas).
 * - Pre-asigna buffers tipados para cero basura en memoria y máximo rendimiento a 60 FPS.
 */
export class SistemaNavegacion {
  constructor({ gestorEntidades }) {
    this.gestorEntidades = gestorEntidades;

    this._gridTerrenoStatic = new Uint8Array(TOTAL_CELDAS);
    this.gridAliado = new Uint8Array(TOTAL_CELDAS);
    this.gridEnemigo = new Uint8Array(TOTAL_CELDAS);
    this.versionMapa = 0;

    // Buffers reutilizables para A* (sin asignaciones por búsqueda)
    this._gScore = new Float32Array(TOTAL_CELDAS);
    this._fScore = new Float32Array(TOTAL_CELDAS);
    this._cameFrom = new Int32Array(TOTAL_CELDAS);
    this._estado = new Uint8Array(TOTAL_CELDAS); // 0 = sin visitar, 1 = abierto, 2 = cerrado
    this._selloVisita = new Uint32Array(TOTAL_CELDAS);
    this._idBusqueda = 0;
    this._heap = new Int32Array(TOTAL_CELDAS);
    this._heapPos = new Int32Array(TOTAL_CELDAS);

    this._construirCapaTerrenoEstatica();
    this.actualizarMapaNavegacion();
  }

  mundoACelda(x, z) {
    const gx = Math.max(
      0,
      Math.min(GRID_NAV_N - 1, Math.floor((x + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV))
    );
    const gz = Math.max(
      0,
      Math.min(GRID_NAV_N - 1, Math.floor((z + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV))
    );
    return { gx, gz };
  }

  celdaAMundo(gx, gz) {
    return {
      x: -MAPA_HALF_EXTENT + gx * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5,
      z: -MAPA_HALF_EXTENT + gz * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5,
    };
  }

  _construirCapaTerrenoEstatica() {
    this._gridTerrenoStatic.fill(0);
    for (let gz = 0; gz < GRID_NAV_N; gz++) {
      for (let gx = 0; gx < GRID_NAV_N; gx++) {
        const { x, z } = this.celdaAMundo(gx, gz);
        if (esAguaBloqueada(x, z, 0.2) || esZonaMontanosaBloqueada(x, z, -0.5)) {
          this._gridTerrenoStatic[gz * GRID_NAV_N + gx] = 1;
        }
      }
    }
  }

  _marcarCirculo(grid, cx, cz, radio) {
    const minGx = Math.max(0, Math.floor((cx - radio + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV));
    const maxGx = Math.min(
      GRID_NAV_N - 1,
      Math.floor((cx + radio + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV)
    );
    const minGz = Math.max(0, Math.floor((cz - radio + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV));
    const maxGz = Math.min(
      GRID_NAV_N - 1,
      Math.floor((cz + radio + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV)
    );
    const r2 = radio * radio;

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = -MAPA_HALF_EXTENT + gz * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = -MAPA_HALF_EXTENT + gx * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5;
        const dx = wx - cx;
        const dz = wz - cz;
        if (dx * dx + dz * dz <= r2) {
          grid[gz * GRID_NAV_N + gx] = 1;
        }
      }
    }
  }

  _marcarFortificacion(grid, fort) {
    const cx = fort.posicion.x;
    const cz = fort.posicion.z;
    const alcance = Math.max(fort.semiLargo || 2.1, fort.semiGrosor || 0.9) + 1.2;
    const cos = Math.cos(-(fort.anguloY || 0));
    const sin = Math.sin(-(fort.anguloY || 0));
    const limX = (fort.semiLargo || 2.1) + 0.65;
    const limZ = (fort.semiGrosor || 0.85) + 0.65;

    const minGx = Math.max(0, Math.floor((cx - alcance + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV));
    const maxGx = Math.min(
      GRID_NAV_N - 1,
      Math.floor((cx + alcance + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV)
    );
    const minGz = Math.max(0, Math.floor((cz - alcance + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV));
    const maxGz = Math.min(
      GRID_NAV_N - 1,
      Math.floor((cz + alcance + MAPA_HALF_EXTENT) / TAMANO_CELDA_NAV)
    );

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = -MAPA_HALF_EXTENT + gz * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = -MAPA_HALF_EXTENT + gx * TAMANO_CELDA_NAV + TAMANO_CELDA_NAV * 0.5;
        const dx = wx - cx;
        const dz = wz - cz;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= limX && Math.abs(lz) <= limZ) {
          grid[gz * GRID_NAV_N + gx] = 1;
        }
      }
    }
  }

  /**
   * Actualiza las celdas bloqueadas (1) y transitables (0) según edificios, murallas,
   * puertas y nodos grandes de recursos. Se llama al iniciar y al cambiar obstáculos.
   */
  actualizarMapaNavegacion() {
    const ge = this.gestorEntidades;
    if (!ge) return;

    this.gridAliado.set(this._gridTerrenoStatic);
    this.gridEnemigo.set(this._gridTerrenoStatic);

    // 1. Edificios aliados y enemigos (radio + margen de seguridad de 1.5u)
    const edificios = [
      ...ge.centrosUrbanosJugador,
      ge.centroUrbanoEnemigo,
      ...ge.cuarteles,
      ...ge.fabricas,
      ...ge.hangares,
      ...ge.universidades,
      ...ge.torres,
      ...ge.viviendas,
      ...ge.depositos,
    ];
    for (const ed of edificios) {
      if (!ed || !ed.vivo) continue;
      const radioBloqueo = (ed.radio || 2.5) + 1.5;
      this._marcarCirculo(this.gridAliado, ed.posicion.x, ed.posicion.z, radioBloqueo);
      this._marcarCirculo(this.gridEnemigo, ed.posicion.x, ed.posicion.z, radioBloqueo);
    }

    // 2. Murallas cerradas: bloqueadas para ambos bandos
    for (const m of ge.murallas) {
      if (!m || !m.vivo) continue;
      this._marcarFortificacion(this.gridAliado, m);
      this._marcarFortificacion(this.gridEnemigo, m);
    }

    // 3. Portones de Muralla: transitables (0) para aliados, bloqueados (1) para enemigos
    for (const p of ge.portones) {
      if (!p || !p.vivo) continue;
      if (p.bando === 'jugador') {
        this._marcarFortificacion(this.gridEnemigo, p);
      } else {
        this._marcarFortificacion(this.gridAliado, p);
      }
    }

    // 4. Minas de Hierro, Vetas de Oro y Árboles Maderables (al talarse liberan la celda)
    for (const r of ge.recursos) {
      if (!r || !r.vivo) continue;
      if (r.tipoRecurso === 'hierro' || r.tipoRecurso === 'oro') {
        const radioNucleo = Math.max(1.4, (r.radio || 2.2) - 0.65);
        this._marcarCirculo(this.gridAliado, r.posicion.x, r.posicion.z, radioNucleo);
        this._marcarCirculo(this.gridEnemigo, r.posicion.x, r.posicion.z, radioNucleo);
      } else if (r.tipoRecurso === 'madera') {
        this._marcarCirculo(this.gridAliado, r.posicion.x, r.posicion.z, 1.25);
        this._marcarCirculo(this.gridEnemigo, r.posicion.x, r.posicion.z, 1.25);
      }
    }

    this.versionMapa++;
  }

  _encontrarCeldaTransitableCercana(grid, gx0, gz0, radioMax = 10) {
    if (grid[gz0 * GRID_NAV_N + gx0] === 0) return { gx: gx0, gz: gz0 };

    let mejor = null;
    let mejorD2 = Infinity;
    for (let r = 1; r <= radioMax; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = gx0 + dx;
          const nz = gz0 + dz;
          if (nx < 0 || nx >= GRID_NAV_N || nz < 0 || nz >= GRID_NAV_N) continue;
          if (grid[nz * GRID_NAV_N + nx] === 0) {
            const d2 = dx * dx + dz * dz;
            if (d2 < mejorD2) {
              mejorD2 = d2;
              mejor = { gx: nx, gz: nz };
            }
          }
        }
      }
      if (mejor) return mejor;
    }
    return null;
  }

  _tieneLineaLibre(grid, x0, z0, x1, z1) {
    let dx = Math.abs(x1 - x0);
    let dz = Math.abs(z1 - z0);
    const sx = x0 < x1 ? 1 : -1;
    const sz = z0 < z1 ? 1 : -1;
    let err = dx - dz;
    let cx = x0;
    let cz = z0;

    while (true) {
      if (grid[cz * GRID_NAV_N + cx] !== 0) return false;
      if (cx === x1 && cz === z1) return true;
      const e2 = err * 2;
      let pasoX = false;
      let pasoZ = false;
      if (e2 > -dz) {
        err -= dz;
        cx += sx;
        pasoX = true;
      }
      if (e2 < dx) {
        err += dx;
        cz += sz;
        pasoZ = true;
      }
      // Evitar cortar esquinas bloqueadas en diagonal
      if (pasoX && pasoZ) {
        if (grid[cz * GRID_NAV_N + (cx - sx)] !== 0 || grid[(cz - sz) * GRID_NAV_N + cx] !== 0) {
          return false;
        }
      }
    }
  }

  /**
   * Calcula la ruta más corta A* en 8 direcciones con suavizado de puntos colineales y línea de vista.
   */
  calcularRuta(origen, destino, esEnemigo = false) {
    const grid = esEnemigo ? this.gridEnemigo : this.gridAliado;
    const iniRaw = this.mundoACelda(origen.x, origen.z);
    const finRaw = this.mundoACelda(destino.x, destino.z);

    const ini = this._encontrarCeldaTransitableCercana(grid, iniRaw.gx, iniRaw.gz, 8);
    const fin = this._encontrarCeldaTransitableCercana(grid, finRaw.gx, finRaw.gz, 12);

    if (!ini || !fin) {
      return [new THREE.Vector3(destino.x, 0, destino.z)];
    }

    if (ini.gx === fin.gx && ini.gz === fin.gz) {
      const p = grid[finRaw.gz * GRID_NAV_N + finRaw.gx] === 0
        ? { x: destino.x, z: destino.z }
        : this.celdaAMundo(fin.gx, fin.gz);
      return [new THREE.Vector3(p.x, 0, p.z)];
    }

    // Atajo ultrarrápido si hay línea recta completamente despejada
    if (this._tieneLineaLibre(grid, ini.gx, ini.gz, fin.gx, fin.gz)) {
      const p = grid[finRaw.gz * GRID_NAV_N + finRaw.gx] === 0
        ? { x: destino.x, z: destino.z }
        : this.celdaAMundo(fin.gx, fin.gz);
      return [new THREE.Vector3(p.x, 0, p.z)];
    }

    // Búsqueda A* con min-heap binario
    this._idBusqueda++;
    if (this._idBusqueda >= 0xfffffffe) {
      this._selloVisita.fill(0);
      this._idBusqueda = 1;
    }
    const sello = this._idBusqueda;

    const idxIni = ini.gz * GRID_NAV_N + ini.gx;
    const idxFin = fin.gz * GRID_NAV_N + fin.gx;

    let heapLen = 0;
    const heapPush = (idx) => {
      let i = heapLen++;
      this._heap[i] = idx;
      this._heapPos[idx] = i;
      const f = this._fScore[idx];
      while (i > 0) {
        const p = (i - 1) >> 1;
        const pIdx = this._heap[p];
        if (this._fScore[pIdx] <= f) break;
        this._heap[i] = pIdx;
        this._heapPos[pIdx] = i;
        i = p;
      }
      this._heap[i] = idx;
      this._heapPos[idx] = i;
    };

    const heapDecrease = (idx) => {
      let i = this._heapPos[idx];
      const f = this._fScore[idx];
      while (i > 0) {
        const p = (i - 1) >> 1;
        const pIdx = this._heap[p];
        if (this._fScore[pIdx] <= f) break;
        this._heap[i] = pIdx;
        this._heapPos[pIdx] = i;
        i = p;
      }
      this._heap[i] = idx;
      this._heapPos[idx] = i;
    };

    const heapPop = () => {
      const top = this._heap[0];
      heapLen--;
      if (heapLen > 0) {
        const ultimo = this._heap[heapLen];
        const fUlt = this._fScore[ultimo];
        let i = 0;
        const mitad = heapLen >> 1;
        while (i < mitad) {
          let izq = (i << 1) + 1;
          const der = izq + 1;
          if (der < heapLen && this._fScore[this._heap[der]] < this._fScore[this._heap[izq]]) {
            izq = der;
          }
          const hijoIdx = this._heap[izq];
          if (fUlt <= this._fScore[hijoIdx]) break;
          this._heap[i] = hijoIdx;
          this._heapPos[hijoIdx] = i;
          i = izq;
        }
        this._heap[i] = ultimo;
        this._heapPos[ultimo] = i;
      }
      return top;
    };

    const heuristica = (gx, gz) => {
      const dx = Math.abs(gx - fin.gx);
      const dz = Math.abs(gz - fin.gz);
      return dx + dz + (SQRT2 - 2) * Math.min(dx, dz);
    };

    this._selloVisita[idxIni] = sello;
    this._estado[idxIni] = 1;
    this._gScore[idxIni] = 0;
    this._fScore[idxIni] = heuristica(ini.gx, ini.gz);
    this._cameFrom[idxIni] = -1;
    heapPush(idxIni);

    let encontrado = false;
    let iteraciones = 0;
    const MAX_ITERACIONES = 4200;

    while (heapLen > 0 && iteraciones < MAX_ITERACIONES) {
      iteraciones++;
      const actual = heapPop();
      if (actual === idxFin) {
        encontrado = true;
        break;
      }
      this._estado[actual] = 2;

      const gx = actual % GRID_NAV_N;
      const gz = (actual - gx) / GRID_NAV_N;
      const gActual = this._gScore[actual];

      for (let d = 0; d < 8; d++) {
        const dx = DIRS_8[d][0];
        const dz = DIRS_8[d][1];
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx < 0 || nx >= GRID_NAV_N || nz < 0 || nz >= GRID_NAV_N) continue;

        const nIdx = nz * GRID_NAV_N + nx;
        if (grid[nIdx] !== 0) continue;

        // No cortar esquinas bloqueadas al moverse en diagonal
        if (dx !== 0 && dz !== 0) {
          if (grid[gz * GRID_NAV_N + nx] !== 0 || grid[nz * GRID_NAV_N + gx] !== 0) {
            continue;
          }
        }

        const visitado = this._selloVisita[nIdx] === sello;
        if (visitado && this._estado[nIdx] === 2) continue;

        const gTentativo = gActual + DIRS_8[d][2];
        if (!visitado || gTentativo < this._gScore[nIdx]) {
          this._selloVisita[nIdx] = sello;
          this._cameFrom[nIdx] = actual;
          this._gScore[nIdx] = gTentativo;
          this._fScore[nIdx] = gTentativo + heuristica(nx, nz);
          if (!visitado || this._estado[nIdx] !== 1) {
            this._estado[nIdx] = 1;
            heapPush(nIdx);
          } else {
            heapDecrease(nIdx);
          }
        }
      }
    }

    if (!encontrado) {
      const p = this.celdaAMundo(fin.gx, fin.gz);
      return [new THREE.Vector3(p.x, 0, p.z)];
    }

    // Reconstruir lista de celdas
    const celdas = [];
    let cur = idxFin;
    while (cur !== -1 && cur !== idxIni) {
      const gx = cur % GRID_NAV_N;
      const gz = (cur - gx) / GRID_NAV_N;
      celdas.push({ gx, gz });
      cur = this._cameFrom[cur];
    }
    celdas.push({ gx: ini.gx, gz: ini.gz });
    celdas.reverse();

    // 1. Simplificar puntos intermedios colineales
    const sinColineales = [celdas[0]];
    for (let i = 1; i < celdas.length - 1; i++) {
      const prev = celdas[i - 1];
      const act = celdas[i];
      const sig = celdas[i + 1];
      if (act.gx - prev.gx !== sig.gx - act.gx || act.gz - prev.gz !== sig.gz - act.gz) {
        sinColineales.push(act);
      }
    }
    sinColineales.push(celdas[celdas.length - 1]);

    // 2. Suavizado por línea de vista (de esquina a esquina en líneas rectas limpias)
    const suavizada = [sinColineales[0]];
    let ancla = 0;
    while (ancla < sinColineales.length - 1) {
      let lejano = sinColineales.length - 1;
      while (lejano > ancla + 1) {
        if (
          this._tieneLineaLibre(
            grid,
            sinColineales[ancla].gx,
            sinColineales[ancla].gz,
            sinColineales[lejano].gx,
            sinColineales[lejano].gz
          )
        ) {
          break;
        }
        lejano--;
      }
      suavizada.push(sinColineales[lejano]);
      ancla = lejano;
    }

    // Convertir a waypoints 3D (omitir el origen actual)
    const waypoints = [];
    for (let i = 1; i < suavizada.length; i++) {
      const p = this.celdaAMundo(suavizada[i].gx, suavizada[i].gz);
      waypoints.push(new THREE.Vector3(p.x, 0, p.z));
    }

    // Ajustar último waypoint a la coordenada exacta del destino si esa celda es transitable
    if (waypoints.length > 0 && grid[finRaw.gz * GRID_NAV_N + finRaw.gx] === 0) {
      waypoints[waypoints.length - 1].set(destino.x, 0, destino.z);
    }
    return waypoints.length > 0 ? waypoints : [new THREE.Vector3(destino.x, 0, destino.z)];
  }

  /**
   * Calcula y asigna `unidad.rutaWaypoints` para una unidad terrestre (las aéreas vuelan directo).
   */
  asignarRutaUnidad(unidad, destino) {
    if (!unidad || !destino) return;
    if (unidad.esAerea) {
      unidad.rutaWaypoints = [];
      unidad.rutaDestinoFinal = null;
      return;
    }
    unidad.rutaWaypoints = this.calcularRuta(
      unidad.posicion,
      destino,
      unidad.bando === 'enemigo'
    );
    unidad.rutaDestinoFinal = new THREE.Vector3(destino.x, 0, destino.z);
    unidad.rutaVersionMapa = this.versionMapa;
    unidad.antiAtascoTiempo = 0;
    if (!unidad.antiAtascoPos) {
      unidad.antiAtascoPos = unidad.posicion.clone();
    } else {
      unidad.antiAtascoPos.copy(unidad.posicion);
    }
  }
}
