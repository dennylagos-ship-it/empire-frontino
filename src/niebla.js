import * as THREE from 'three';
import { obtenerElevacionSuelo } from './mapa_nature.js';

export const MAPA_TAMANO = 400;
export const MAPA_HALF_EXTENT = MAPA_TAMANO / 2; // 200
export const MAPA_LIMITE_JUGABLE = 188;

const RESOLUCION_NIEBLA = 160;
const INTERVALO_ACTUALIZACION_NIEBLA = 0.1; // 100 ms (10 Hz) para mantener 60 FPS fluidos

/**
 * Sistema de Niebla de Guerra (Fog of War) de 3 estados:
 * - 0: Inexplorado (negro sólido; oculta terreno, recursos y enemigos).
 * - 1: Explorado sin visión actual (gris oscuro; terreno y recursos visibles, enemigos ocultos).
 * - 2: Visible actualmente (transparente; todo visible en tiempo real).
 */
export class SistemaNiebla {
  constructor({ escena, gestorEntidades, plazaEnemigaMesh = null, mapaNature = null }) {
    this.escena = escena;
    this.gestorEntidades = gestorEntidades;
    this.plazaEnemigaMesh = plazaEnemigaMesh;
    this.mapaNature = mapaNature;

    this.resolucion = RESOLUCION_NIEBLA;
    this.celdas = new Uint8Array(this.resolucion * this.resolucion);

    // Canvas oculto de 128x128 píxeles usado tanto para la textura 3D como para el minimapa 2D
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.resolucion;
    this.canvas.height = this.resolucion;
    this.ctx = this.canvas.getContext('2d');
    this.imageData = this.ctx.createImageData(this.resolucion, this.resolucion);

    this.textura = new THREE.CanvasTexture(this.canvas);
    this.textura.minFilter = THREE.LinearFilter;
    this.textura.magFilter = THREE.LinearFilter;
    this.textura.generateMipmaps = false;

    // Malla subdividida que se adapta exactamente al relieve 3D del terreno
    const geometria = new THREE.PlaneGeometry(MAPA_TAMANO, MAPA_TAMANO, 96, 96);
    const pos = geometria.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = -pos.getY(i);
      pos.setZ(i, obtenerElevacionSuelo(vx, vz) + 0.14);
    }
    pos.needsUpdate = true;

    const material = new THREE.MeshBasicMaterial({
      map: this.textura,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.planoNiebla = new THREE.Mesh(geometria, material);
    this.planoNiebla.rotation.x = -Math.PI / 2;
    this.planoNiebla.position.y = 0;
    this.planoNiebla.renderOrder = 4;
    this.escena.add(this.planoNiebla);

    this.acumuladorTiempo = INTERVALO_ACTUALIZACION_NIEBLA;
    this._forzarPrimeraActualizacion = true;
  }

  vincularPlazaEnemiga(mesh) {
    this.plazaEnemigaMesh = mesh;
  }

  /**
   * Convierte una coordenada del mundo (x, z) a índice de celda [0..127].
   */
  mundoACelda(x, z) {
    const u = (x + MAPA_HALF_EXTENT) / MAPA_TAMANO;
    const v = (z + MAPA_HALF_EXTENT) / MAPA_TAMANO;
    const cx = Math.max(0, Math.min(this.resolucion - 1, Math.floor(u * this.resolucion)));
    const cy = Math.max(0, Math.min(this.resolucion - 1, Math.floor(v * this.resolucion)));
    return { cx, cy };
  }

  obtenerEstadoEnMundo(x, z) {
    const { cx, cy } = this.mundoACelda(x, z);
    return this.celdas[cy * this.resolucion + cx];
  }

  estaExplorado(x, z) {
    return this.obtenerEstadoEnMundo(x, z) >= 1;
  }

  esVisible(x, z) {
    return this.obtenerEstadoEnMundo(x, z) === 2;
  }

  /**
   * Marca como visibles (estado = 2) todas las celdas dentro de un radio en unidades del mundo.
   */
  _revelarCirculo(mundoX, mundoZ, radioMundo) {
    const res = this.resolucion;
    const escala = res / MAPA_TAMANO;
    const centroX = (mundoX + MAPA_HALF_EXTENT) * escala;
    const centroY = (mundoZ + MAPA_HALF_EXTENT) * escala;
    const radioCeldas = radioMundo * escala;
    const radioSq = radioCeldas * radioCeldas;

    const minX = Math.max(0, Math.floor(centroX - radioCeldas));
    const maxX = Math.min(res - 1, Math.ceil(centroX + radioCeldas));
    const minY = Math.max(0, Math.floor(centroY - radioCeldas));
    const maxY = Math.min(res - 1, Math.ceil(centroY + radioCeldas));

    for (let y = minY; y <= maxY; y++) {
      const dy = y + 0.5 - centroY;
      const dySq = dy * dy;
      const fila = y * res;

      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - centroX;
        if (dx * dx + dySq <= radioSq) {
          this.celdas[fila + x] = 2;
        }
      }
    }
  }

  /**
   * Actualiza la niebla cada 100 ms (o inmediatamente si se solicita).
   */
  actualizar(dt, combate = null, controles = null) {
    this.acumuladorTiempo += dt;
    if (!this._forzarPrimeraActualizacion && this.acumuladorTiempo < INTERVALO_ACTUALIZACION_NIEBLA) {
      return;
    }

    this._forzarPrimeraActualizacion = false;
    this.acumuladorTiempo = 0;

    // 1. Degradar zonas previamente visibles (2) a exploradas sin visión actual (1)
    const celdas = this.celdas;
    for (let i = 0; i < celdas.length; i++) {
      if (celdas[i] === 2) {
        celdas[i] = 1;
      }
    }

    // 2. Revelar visión alrededor de todas las unidades y edificios vivos del jugador
    const g = this.gestorEntidades;

    for (const tc of g.centrosUrbanosJugador) {
      if (tc.vivo) {
        this._revelarCirculo(tc.posicion.x, tc.posicion.z, tc.radioVisionNiebla ?? 32);
      }
    }

    for (const v of g.viviendas) {
      if (v.vivo && v.bando === 'jugador') {
        this._revelarCirculo(v.posicion.x, v.posicion.z, v.radioVisionNiebla ?? 12);
      }
    }

    for (const dp of g.depositos) {
      if (dp.vivo && dp.bando === 'jugador') {
        this._revelarCirculo(dp.posicion.x, dp.posicion.z, dp.radioVisionNiebla ?? 18);
      }
    }

    for (const cr of g.carretas) {
      if (cr.vivo) {
        this._revelarCirculo(cr.posicion.x, cr.posicion.z, cr.radioVisionNiebla ?? 14);
      }
    }

    for (const c of g.cuarteles) {
      if (c.vivo && c.bando === 'jugador') {
        this._revelarCirculo(c.posicion.x, c.posicion.z, c.radioVisionNiebla ?? 22);
      }
    }

    for (const f of g.fabricas) {
      if (f.vivo && f.bando === 'jugador') {
        this._revelarCirculo(f.posicion.x, f.posicion.z, f.radioVisionNiebla ?? 24);
      }
    }

    for (const h of g.hangares) {
      if (h.vivo && h.bando === 'jugador') {
        this._revelarCirculo(h.posicion.x, h.posicion.z, h.radioVisionNiebla ?? 28);
      }
    }

    for (const u of g.universidades) {
      if (u.vivo && u.bando === 'jugador') {
        this._revelarCirculo(u.posicion.x, u.posicion.z, u.radioVisionNiebla ?? 26);
      }
    }

    for (const t of g.torres) {
      if (t.vivo && t.bando === 'jugador') {
        this._revelarCirculo(t.posicion.x, t.posicion.z, t.radioVisionNiebla ?? 30);
      }
    }

    for (const mr of g.murallas) {
      if (mr.vivo && mr.bando === 'jugador') {
        this._revelarCirculo(mr.posicion.x, mr.posicion.z, mr.radioVisionNiebla ?? 14);
      }
    }

    for (const pt of g.portones) {
      if (pt.vivo && pt.bando === 'jugador') {
        this._revelarCirculo(pt.posicion.x, pt.posicion.z, pt.radioVisionNiebla ?? 18);
      }
    }

    for (const a of g.aldeanos) {
      if (a.vivo) {
        this._revelarCirculo(a.posicion.x, a.posicion.z, a.radioVisionNiebla ?? 22);
      }
    }

    for (const m of g.unidadesMilitares) {
      if (m.vivo && m.bando === 'jugador') {
        this._revelarCirculo(m.posicion.x, m.posicion.z, m.radioVisionNiebla ?? 22);
      }
    }

    // 3. Volcar estados al ImageData del canvas 128x128
    const data = this.imageData.data;
    for (let i = 0; i < celdas.length; i++) {
      const idx = i * 4;
      const estado = celdas[i];
      if (estado === 2) {
        // Visible: transparente
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
      } else if (estado === 1) {
        // Explorado pero sin visión actual: gris oscuro semitransparente
        data[idx] = 10;
        data[idx + 1] = 15;
        data[idx + 2] = 22;
        data[idx + 3] = 152;
      } else {
        // Inexplorado: negro sólido
        data[idx] = 4;
        data[idx + 1] = 6;
        data[idx + 2] = 10;
        data[idx + 3] = 255;
      }
    }

    this.ctx.putImageData(this.imageData, 0, 0);
    this.textura.needsUpdate = true;

    // 4. Sincronizar visibilidad de entidades 3D y decoración según la niebla
    this._sincronizarVisibilidad3D(combate, controles);
  }

  _sincronizarVisibilidad3D(combate, controles) {
    const g = this.gestorEntidades;

    // Recursos: ocultos en inexplorado (0), visibles una vez explorados (>= 1)
    for (const r of g.recursos) {
      const descubierto = this.estaExplorado(r.posicion.x, r.posicion.z);
      r.mesh.visible = descubierto;
    }

    // Edificios y unidades enemigas: SOLO visibles en visión activa (estado === 2)
    if (g.centroUrbanoEnemigo?.vivo) {
      const visible = this.esVisible(
        g.centroUrbanoEnemigo.posicion.x,
        g.centroUrbanoEnemigo.posicion.z
      );
      g.centroUrbanoEnemigo.mesh.visible = visible;
      if (!visible && g.centroUrbanoEnemigo.seleccionado) {
        controles?.deseleccionarSiOculto(g.centroUrbanoEnemigo);
      }
    }

    if (this.plazaEnemigaMesh && g.centroUrbanoEnemigo) {
      this.plazaEnemigaMesh.visible = this.estaExplorado(
        g.centroUrbanoEnemigo.posicion.x,
        g.centroUrbanoEnemigo.posicion.z
      );
    }

    for (const c of g.cuarteles) {
      if (!c.vivo || c.bando !== 'enemigo') continue;
      const visible = this.esVisible(c.posicion.x, c.posicion.z);
      c.mesh.visible = visible;
      if (!visible && c.seleccionado) {
        controles?.deseleccionarSiOculto(c);
      }
    }

    for (const m of g.unidadesMilitares) {
      if (!m.vivo || m.bando !== 'enemigo') continue;
      const visible = this.esVisible(m.posicion.x, m.posicion.z);
      m.mesh.visible = visible;
      if (!visible && m.seleccionado) {
        controles?.deseleccionarSiOculto(m);
      }
    }

    // Proyectiles: ocultar si cruzan zonas fuera de visión actual
    if (combate?.proyectiles) {
      for (const p of combate.proyectiles) {
        p.mesh.visible = this.esVisible(p.posicion.x, p.posicion.z);
      }
    }

    // Decoración ambiental (árboles, rocas, puentes, molinos y ruinas): revelar solo en zonas exploradas
    g.actualizarVisibilidadDecoracion((x, z) => this.estaExplorado(x, z));
    this.mapaNature?.actualizarVisibilidad((x, z) => this.estaExplorado(x, z));
  }

  /**
   * Limpia y libera la textura CanvasTexture y el plano de niebla de la escena.
   */
  destruir() {
    if (this.planoNiebla) {
      this.escena.remove(this.planoNiebla);
      this.planoNiebla.geometry.dispose();
      this.planoNiebla.material.dispose();
      this.planoNiebla = null;
    }
    if (this.textura) {
      this.textura.dispose();
      this.textura = null;
    }
  }
}
