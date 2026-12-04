import * as THREE from 'three';
import { MAPA_LIMITE_JUGABLE } from './niebla.js';
import { UNIDAD_EXPLORADOR, TECNOLOGIAS } from './epocas.js';
import { calcularObjetivoConPuente, ajustarPuntoFueraDelAgua } from './mapa_nature.js';

export const COSTE_ALDEANO_ALIMENTO = 50;
export const TIEMPO_ENTRENAMIENTO_ALDEANO = 3.0;
export const COSTE_EXPLORADOR_ALIMENTO = UNIDAD_EXPLORADOR.costeAlimento;
export const CARGA_POR_VIAJE = 10;
export const TIEMPO_RECOLECCION_BASE = 2.0;

export const COSTE_CUARTEL_MADERA = 100;
export const COSTE_CUARTEL_HIERRO = 40;
export const TIEMPO_CONSTRUCCION_CUARTEL = 4.0;
export const COSTE_FABRICA_HIERRO = 150;
export const COSTE_FABRICA_ORO = 50;
export const TIEMPO_CONSTRUCCION_FABRICA = 5.0;
export const COSTE_HANGAR_HIERRO = 180;
export const COSTE_HANGAR_ORO = 100;
export const TIEMPO_CONSTRUCCION_HANGAR = 5.0;
export const COSTE_UNIVERSIDAD_HIERRO = 140;
export const COSTE_UNIVERSIDAD_ORO = 80;
export const TIEMPO_CONSTRUCCION_UNIVERSIDAD = 5.0;
export const COSTE_TORRE_MADERA = 60;
export const COSTE_TORRE_HIERRO = 40;
export const TIEMPO_CONSTRUCCION_TORRE = 3.5;
export const COSTE_VIVIENDA_MADERA = 50;
export const COSTE_GRANJA_MADERA = 60;
export const COSTE_RESEMBRAR_GRANJA_MADERA = 40;
export const COSTE_CENTRO_MADERA = 200;
export const COSTE_CENTRO_HIERRO = 150;
export const COSTE_CENTRO_ORO = 100;
export const COSTE_DEPOSITO_MADERA = 80;
export const COSTE_DEPOSITO_HIERRO = 20;
export const COSTE_REEMPLAZO_CARRETA_ALIMENTO = 25;
export const POBLACION_TOPE_ABSOLUTO = 100;
export const POBLACION_POR_CENTRO = 10;
export const POBLACION_POR_VIVIENDA = 8;
export const COSTE_MURALLA_MADERA_EP1 = 15;
export const COSTE_MURALLA_HIERRO = 20;
export const TIEMPO_CONSTRUCCION_MURALLA = 2.0;
export const COSTE_CONVERSION_PUERTA_HIERRO = 10;
export const COSTE_PORTON_HIERRO = 60;
export const TIEMPO_CONSTRUCCION_PORTON = 3.0;
export const COSTE_MILITAR_ALIMENTO = 60;
export const COSTE_MILITAR_HIERRO = 40;
export const TIEMPO_ENTRENAMIENTO_MILITAR = 3.0;
export const VELOCIDAD_REPARACION_HP = 15; // +15 HP por segundo por aldeano
export const HP_POR_HIERRO_REPARACION = 20; // 1 de Hierro cada 20 HP reparados

/**
 * Gestiona recursos (Alimento, Hierro, Oro), recolección automática,
 * construcción de edificios y producción de unidades y vehículos pesados.
 */
export class SistemaEconomia {
  constructor({ gestorEntidades, audio, alDepositarRecurso, notificar }) {
    this.gestorEntidades = gestorEntidades;
    this.audio = audio;
    this.alDepositarRecurso = alDepositarRecurso;
    this.notificar = notificar;
    this.sistemaEpocas = null;
    this.combate = null;
    this.navegacion = null;
    this._ultimoAvisoSinHierro = 0;

    this.madera = 200;
    this.alimento = 200;
    this.hierro = 100;
    this.oro = 50;

    // Cola de producción legacy (sincronizada con el Centro Urbano principal)
    this.colaProduccion = [];

    // Árbol de tecnologías permanentes del Centro de Investigación
    this.tecnologias = {
      herramientas: false,
      balistica: false,
      blindaje: false,
    };
    this.investigacionActiva = null; // { id, nombre, progreso, duracion, edificio }

    // Vectores reutilizables
    this._dir = new THREE.Vector3();
    this._sep = new THREE.Vector3();
    this._pasoPuente = new THREE.Vector3();
  }

  vincularSistemaEpocas(sistemaEpocas) {
    this.sistemaEpocas = sistemaEpocas;
  }

  vincularCombate(combate) {
    this.combate = combate;
  }

  vincularNavegacion(navegacion) {
    this.navegacion = navegacion;
  }

  get poblacionMax() {
    const centros = this.gestorEntidades.centrosUrbanosJugador.filter(
      (tc) => tc.vivo && !tc.enConstruccion
    ).length;
    const viviendas = this.gestorEntidades.viviendas.filter(
      (v) => v.vivo && v.bando === 'jugador' && !v.enConstruccion
    ).length;
    return Math.min(
      POBLACION_TOPE_ABSOLUTO,
      centros * POBLACION_POR_CENTRO + viviendas * POBLACION_POR_VIVIENDA
    );
  }

  obtenerPoblacionActual() {
    const militaresJugador = this.gestorEntidades.unidadesMilitares.filter(
      (u) => u.vivo && u.bando === 'jugador'
    ).length;
    return this.gestorEntidades.aldeanos.filter((a) => a.vivo).length + militaresJugador;
  }

  obtenerPoblacionReservada() {
    let enColaEdificios = 0;
    for (const tc of this.gestorEntidades.centrosUrbanosJugador) {
      if (tc.vivo && !tc.enConstruccion) {
        enColaEdificios += tc.colaProduccion.length;
      }
    }
    for (const c of this.gestorEntidades.cuarteles) {
      if (c.vivo && c.bando === 'jugador') {
        enColaEdificios += c.colaEntrenamiento.length;
      }
    }
    for (const f of this.gestorEntidades.fabricas) {
      if (f.vivo && f.bando === 'jugador') {
        enColaEdificios += f.colaEntrenamiento.length;
      }
    }
    for (const h of this.gestorEntidades.hangares) {
      if (h.vivo && h.bando === 'jugador') {
        enColaEdificios += h.colaEntrenamiento.length;
      }
    }
    return this.obtenerPoblacionActual() + enColaEdificios;
  }

  puedeEntrenarAldeano(centro = null) {
    const tc = centro || this.gestorEntidades.centroUrbano;
    return (
      Boolean(tc?.vivo && !tc.enConstruccion) &&
      this.alimento >= COSTE_ALDEANO_ALIMENTO &&
      this.obtenerPoblacionReservada() < this.poblacionMax
    );
  }

  solicitarAldeano(centro = null) {
    const tc = centro || this.gestorEntidades.centroUrbano;
    if (!tc?.vivo || tc.enConstruccion) return false;

    if (this.obtenerPoblacionReservada() >= this.poblacionMax) {
      this.notificar?.(
        `¡Construye más Viviendas para aumentar la población! (${this.obtenerPoblacionActual()}/${this.poblacionMax})`,
        'error'
      );
      return false;
    }

    if (this.alimento < COSTE_ALDEANO_ALIMENTO) {
      this.notificar?.(
        `Alimento insuficiente: necesitas ${COSTE_ALDEANO_ALIMENTO} de Alimento.`,
        'error'
      );
      return false;
    }

    this.alimento -= COSTE_ALDEANO_ALIMENTO;
    tc.colaProduccion.push({
      tipo: 'aldeano',
      nombreBase: 'Aldeano',
      progreso: 0,
      duracion: TIEMPO_ENTRENAMIENTO_ALDEANO,
    });
    return true;
  }

  puedeEntrenarExplorador(centro = null) {
    const tc = centro || this.gestorEntidades.centroUrbano;
    return (
      Boolean(tc?.vivo && !tc.enConstruccion) &&
      this.alimento >= COSTE_EXPLORADOR_ALIMENTO &&
      this.obtenerPoblacionReservada() < this.poblacionMax
    );
  }

  solicitarExplorador(centro = null) {
    const tc = centro || this.gestorEntidades.centroUrbano;
    if (!tc?.vivo || tc.enConstruccion) return false;

    if (this.obtenerPoblacionReservada() >= this.poblacionMax) {
      this.notificar?.(
        `¡Construye más Viviendas para aumentar la población! (${this.obtenerPoblacionActual()}/${this.poblacionMax})`,
        'error'
      );
      return false;
    }

    if (this.alimento < COSTE_EXPLORADOR_ALIMENTO) {
      this.notificar?.(
        `Alimento insuficiente: necesitas ${COSTE_EXPLORADOR_ALIMENTO} de Alimento para un Explorador.`,
        'error'
      );
      return false;
    }

    this.alimento -= COSTE_EXPLORADOR_ALIMENTO;
    tc.colaProduccion.push({
      tipo: 'explorador',
      nombreBase: UNIDAD_EXPLORADOR.nombreBase,
      progreso: 0,
      duracion: UNIDAD_EXPLORADOR.duracion,
    });
    return true;
  }

  obtenerProgresoEntrenamiento(centro = null) {
    const tc = centro || this.gestorEntidades.centroUrbano;
    if (!tc || tc.colaProduccion.length === 0) return 0;
    const actual = tc.colaProduccion[0];
    return Math.min(1, actual.progreso / actual.duracion);
  }

  // --- Construcción de Cuarteles y Torres de Vigilancia ---

  puedeConstruirCuartel() {
    return this.madera >= COSTE_CUARTEL_MADERA && this.hierro >= COSTE_CUARTEL_HIERRO;
  }

  puedeConstruirTorre() {
    return this.madera >= COSTE_TORRE_MADERA && this.hierro >= COSTE_TORRE_HIERRO;
  }

  obtenerCostoMuralla() {
    const ep = this.sistemaEpocas?.epocaActual ?? 1;
    return ep === 1
      ? { recurso: 'madera', etiqueta: 'Madera', cantidad: COSTE_MURALLA_MADERA_EP1 }
      : { recurso: 'hierro', etiqueta: 'Hierro', cantidad: COSTE_MURALLA_HIERRO };
  }

  puedeConstruirMuralla() {
    const c = this.obtenerCostoMuralla();
    return this[c.recurso] >= c.cantidad;
  }

  puedeConstruirGranja() {
    return this.madera >= COSTE_GRANJA_MADERA;
  }

  colocarYConstruirGranja(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;
    if (!this.puedeConstruirGranja()) {
      this.notificar?.(`Madera insuficiente: necesitas ${COSTE_GRANJA_MADERA} de Madera para una Granja.`, 'error');
      return null;
    }
    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.55)) {
      this.notificar?.('No se puede construir la Granja aquí: terreno ocupado o empinado.', 'error');
      return null;
    }
    this.madera -= COSTE_GRANJA_MADERA;
    const granja = this.gestorEntidades.crearGranjaAlimento(
      punto.x,
      punto.z,
      'Granja de Alimento',
      'jugador',
      true
    );
    this.ordenarConstruir(aldeanos, granja);
    this.notificar?.('🌾 Construcción de Granja iniciada (600 Alimento · máx. 2 aldeanos).', 'info');
    return granja;
  }

  resembrarGranja(granja) {
    if (!granja || !granja.vivo || !granja.esGranjaConstruida || !granja.agotada) return false;
    if (this.madera < COSTE_RESEMBRAR_GRANJA_MADERA) {
      this.notificar?.(
        `Madera insuficiente: necesitas ${COSTE_RESEMBRAR_GRANJA_MADERA} de Madera para resembrar la Granja.`,
        'error'
      );
      return false;
    }
    this.madera -= COSTE_RESEMBRAR_GRANJA_MADERA;
    granja.reserva = granja.reservaMax || 600;
    granja.agotada = false;
    granja.mesh.traverse((h) => {
      if (h.isMesh && h.userData.esCultivoGranja && h.material) {
        h.material.color.setHex(h.geometry?.type === 'ConeGeometry' ? 0xdca523 : 0x65a30d);
      }
    });
    this.audio?.reproducirConstruccion();
    this.notificar?.('🌾 Granja resembrada (+600 Alimento · -40 Madera).', 'info');
    return true;
  }

  puedeConstruirPorton() {
    return this.hierro >= COSTE_PORTON_HIERRO;
  }

  colocarYConstruirMuralla(aldeanos, punto, anguloY = 0) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (this.hierro < COSTE_MURALLA_HIERRO) {
      this.notificar?.(
        `Hierro insuficiente: necesitas ${COSTE_MURALLA_HIERRO} de Hierro para una Muralla.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.25, true)) {
      this.notificar?.('No se puede construir la Muralla aquí: terreno ocupado o empinado.', 'error');
      return null;
    }

    this.hierro -= COSTE_MURALLA_HIERRO;
    const muralla = this.gestorEntidades.crearMuralla(punto.x, punto.z, anguloY, 'jugador', true);
    this.ordenarConstruir(aldeanos, muralla);
    return muralla;
  }

  /**
   * Construye una hilera completa de murallas trazadas por arrastre en la rejilla 4x4.
   */
  colocarHileraMurallas(aldeanos, segmentos) {
    if (!aldeanos || aldeanos.length === 0 || !segmentos || segmentos.length === 0) return [];

    const validos = segmentos.filter((s) =>
      this.gestorEntidades.posicionValidaParaEdificio(s.x, s.z, 1.9, true)
    );
    if (validos.length === 0) {
      this.notificar?.('No se puede construir la hilera aquí: terreno ocupado o empinado.', 'error');
      return [];
    }

    const cMuro = this.obtenerCostoMuralla();
    const costeTotal = validos.length * cMuro.cantidad;
    if (this[cMuro.recurso] < costeTotal) {
      this.notificar?.(
        `${cMuro.etiqueta} insuficiente: necesitas ${costeTotal} de ${cMuro.etiqueta} para ${validos.length} tramos.`,
        'error'
      );
      return [];
    }

    this[cMuro.recurso] -= costeTotal;
    const creadas = [];
    for (const s of validos) {
      const m = this.gestorEntidades.crearMuralla(s.x, s.z, s.anguloY, 'jugador', true);
      creadas.push(m);
    }
    this.gestorEntidades.actualizarConexionesMurallas();
    this.ordenarConstruir(aldeanos, creadas[0]);
    this.notificar?.(
      `🧱 Hilera de ${creadas.length} ${creadas.length === 1 ? 'muralla' : 'murallas'} iniciada (-${costeTotal} ${cMuro.etiqueta}).`,
      'info'
    );
    return creadas;
  }

  /**
   * Convierte un tramo recto de muralla ya construido en un Portón aliado por 10 de Hierro.
   */
  convertirMurallaEnPuerta(muralla) {
    if (
      !muralla ||
      !muralla.vivo ||
      muralla.bando !== 'jugador' ||
      muralla.tipo !== 'muralla' ||
      muralla.enConstruccion
    ) {
      return null;
    }

    if (this.hierro < COSTE_CONVERSION_PUERTA_HIERRO) {
      this.notificar?.(
        `Hierro insuficiente: necesitas ${COSTE_CONVERSION_PUERTA_HIERRO} de Hierro para convertir en Puerta.`,
        'error'
      );
      return null;
    }

    this.hierro -= COSTE_CONVERSION_PUERTA_HIERRO;
    const { x, z } = muralla.posicion;
    const anguloY = muralla.anguloY || 0;
    this.gestorEntidades.eliminarEntidad(muralla);

    const porton = this.gestorEntidades.crearPorton(x, z, anguloY, 'jugador', false);
    this.gestorEntidades.actualizarConexionesMurallas();
    this.audio?.reproducirConstruccion();
    this.notificar?.('🚪 Muralla convertida en Puerta de Castillo (-10 Hierro).', 'info');
    return porton;
  }

  puedeConstruirVivienda() {
    return this.madera >= COSTE_VIVIENDA_MADERA;
  }

  colocarYConstruirVivienda(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;
    if (!this.puedeConstruirVivienda()) {
      this.notificar?.(
        `Madera insuficiente: necesitas ${COSTE_VIVIENDA_MADERA} de Madera para una Vivienda.`,
        'error'
      );
      return null;
    }
    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.1)) {
      this.notificar?.('No se puede construir la Vivienda aquí: terreno ocupado o empinado.', 'error');
      return null;
    }
    this.madera -= COSTE_VIVIENDA_MADERA;
    const vivienda = this.gestorEntidades.crearVivienda(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, vivienda);
    this.notificar?.('🏠 Construcción de Vivienda iniciada (+8 población).', 'info');
    return vivienda;
  }

  puedeConstruirCentroUrbano() {
    return (
      this.madera >= COSTE_CENTRO_MADERA &&
      this.hierro >= COSTE_CENTRO_HIERRO &&
      this.oro >= COSTE_CENTRO_ORO
    );
  }

  colocarYConstruirCentroUrbano(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;
    if (!this.puedeConstruirCentroUrbano()) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_CENTRO_MADERA} Madera, ${COSTE_CENTRO_HIERRO} Hierro y ${COSTE_CENTRO_ORO} Oro para un Centro Urbano.`,
        'error'
      );
      return null;
    }
    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 3.9)) {
      this.notificar?.('No se puede fundar el Centro Urbano aquí: terreno ocupado o empinado.', 'error');
      return null;
    }
    this.madera -= COSTE_CENTRO_MADERA;
    this.hierro -= COSTE_CENTRO_HIERRO;
    this.oro -= COSTE_CENTRO_ORO;
    const centro = this.gestorEntidades.crearCentroUrbano(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, centro);
    this.notificar?.('🏛️ Fundación de nuevo Centro Urbano iniciada (+10 población).', 'info');
    return centro;
  }

  puedeConstruirDeposito() {
    return this.madera >= COSTE_DEPOSITO_MADERA && this.hierro >= COSTE_DEPOSITO_HIERRO;
  }

  colocarYConstruirDeposito(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;
    if (!this.puedeConstruirDeposito()) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_DEPOSITO_MADERA} Madera y ${COSTE_DEPOSITO_HIERRO} Hierro para un Depósito de Recursos.`,
        'error'
      );
      return null;
    }
    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.6)) {
      this.notificar?.('No se puede construir el Depósito aquí: terreno ocupado o empinado.', 'error');
      return null;
    }
    this.madera -= COSTE_DEPOSITO_MADERA;
    this.hierro -= COSTE_DEPOSITO_HIERRO;
    const deposito = this.gestorEntidades.crearDepositoRecursos(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, deposito);
    this.notificar?.('📦 Construcción de Depósito de Recursos iniciada (incluye Carreta automática).', 'info');
    return deposito;
  }

  obtenerCentroUrbanoMasCercano(pos) {
    let mejor = null;
    let mejorD2 = Infinity;
    for (const tc of this.gestorEntidades.centrosUrbanosJugador) {
      if (!tc.vivo || tc.enConstruccion) continue;
      const dx = tc.posicion.x - pos.x;
      const dz = tc.posicion.z - pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < mejorD2) {
        mejorD2 = d2;
        mejor = tc;
      }
    }
    return mejor;
  }

  obtenerPuntoEntregaMasCercano(pos) {
    let mejor = this.obtenerCentroUrbanoMasCercano(pos);
    let mejorD2 = mejor
      ? (mejor.posicion.x - pos.x) ** 2 + (mejor.posicion.z - pos.z) ** 2
      : Infinity;
    for (const dp of this.gestorEntidades.depositos) {
      if (!dp.vivo || dp.bando !== 'jugador' || dp.enConstruccion) continue;
      const dx = dp.posicion.x - pos.x;
      const dz = dp.posicion.z - pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < mejorD2) {
        mejorD2 = d2;
        mejor = dp;
      }
    }
    return mejor;
  }

  puedeDemolerEstructura(entidad) {
    if (!entidad || !entidad.vivo || entidad.bando !== 'jugador' || !entidad.esEdificio) {
      return false;
    }
    if (entidad.tipo === 'centro_urbano') {
      const vivos = this.gestorEntidades.centrosUrbanosJugador.filter((tc) => tc.vivo).length;
      return vivos > 1;
    }
    return true;
  }

  obtenerReembolsoDemolicion(entidad) {
    const tabla = {
      centro_urbano: { madera: COSTE_CENTRO_MADERA, hierro: COSTE_CENTRO_HIERRO, oro: COSTE_CENTRO_ORO, alimento: 0 },
      vivienda: { madera: COSTE_VIVIENDA_MADERA, hierro: 0, oro: 0, alimento: 0 },
      deposito: { madera: COSTE_DEPOSITO_MADERA, hierro: COSTE_DEPOSITO_HIERRO, oro: 0, alimento: 0 },
      recurso: { madera: COSTE_GRANJA_MADERA, hierro: 0, oro: 0, alimento: 0 },
      cuartel: { madera: COSTE_CUARTEL_MADERA, hierro: COSTE_CUARTEL_HIERRO, oro: 0, alimento: 0 },
      fabrica: { madera: 0, hierro: COSTE_FABRICA_HIERRO, oro: COSTE_FABRICA_ORO, alimento: 0 },
      hangar: { madera: 0, hierro: COSTE_HANGAR_HIERRO, oro: COSTE_HANGAR_ORO, alimento: 0 },
      universidad: { madera: 0, hierro: COSTE_UNIVERSIDAD_HIERRO, oro: COSTE_UNIVERSIDAD_ORO, alimento: 0 },
      torre: { madera: COSTE_TORRE_MADERA, hierro: COSTE_TORRE_HIERRO, oro: 0, alimento: 0 },
      muralla: { madera: COSTE_MURALLA_MADERA_EP1, hierro: 0, oro: 0, alimento: 0 },
      porton: { madera: 0, hierro: COSTE_PORTON_HIERRO, oro: 0, alimento: 0 },
    };
    const base = tabla[entidad?.tipo] || { madera: 0, hierro: 0, oro: 0, alimento: 0 };
    return {
      madera: Math.round((base.madera || 0) * 0.5),
      hierro: Math.round((base.hierro || 0) * 0.5),
      oro: Math.round((base.oro || 0) * 0.5),
      alimento: Math.round((base.alimento || 0) * 0.5),
    };
  }

  demolerEstructura(entidad) {
    if (!this.puedeDemolerEstructura(entidad)) return false;

    const reembolso = this.obtenerReembolsoDemolicion(entidad);
    this.madera += reembolso.madera;
    this.hierro += reembolso.hierro;
    this.oro += reembolso.oro;
    this.alimento += reembolso.alimento;

    const pos = entidad.posicion.clone();
    const nombre = entidad.nombre;
    this.combate?.crearExplosionParticulas(pos, true, pos.y + 0.9);
    this.audio?.reproducirExplosion(true);
    this.gestorEntidades.eliminarEntidad(entidad);

    const partes = [];
    if (reembolso.madera > 0) partes.push(`+${reembolso.madera} Madera`);
    if (reembolso.hierro > 0) partes.push(`+${reembolso.hierro} Hierro`);
    if (reembolso.oro > 0) partes.push(`+${reembolso.oro} Oro`);
    if (reembolso.alimento > 0) partes.push(`+${reembolso.alimento} Alimento`);
    this.notificar?.(
      `💥 ${nombre} demolida (${partes.join(' · ') || 'sin reembolso'}).`,
      'info'
    );
    return true;
  }

  colocarYConstruirPorton(aldeanos, punto, anguloY = 0) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (this.hierro < COSTE_PORTON_HIERRO) {
      this.notificar?.(
        `Hierro insuficiente: necesitas ${COSTE_PORTON_HIERRO} de Hierro para un Portón de Castillo.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.55, true)) {
      this.notificar?.('No se puede construir el Portón aquí: terreno ocupado o empinado.', 'error');
      return null;
    }

    this.hierro -= COSTE_PORTON_HIERRO;
    const porton = this.gestorEntidades.crearPorton(punto.x, punto.z, anguloY, 'jugador', true);
    this.ordenarConstruir(aldeanos, porton);
    this.notificar?.('Construcción de Portón de Castillo iniciada (3 segundos).', 'info');
    return porton;
  }

  puedeConstruirUniversidad() {
    return this.hierro >= COSTE_UNIVERSIDAD_HIERRO && this.oro >= COSTE_UNIVERSIDAD_ORO;
  }

  colocarYConstruirUniversidad(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (this.hierro < COSTE_UNIVERSIDAD_HIERRO || this.oro < COSTE_UNIVERSIDAD_ORO) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_UNIVERSIDAD_HIERRO} Hierro y ${COSTE_UNIVERSIDAD_ORO} Oro para el Centro de Investigación.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 3.25)) {
      this.notificar?.('No se puede construir aquí: el terreno está ocupado o fuera de límites.', 'error');
      return null;
    }

    this.hierro -= COSTE_UNIVERSIDAD_HIERRO;
    this.oro -= COSTE_UNIVERSIDAD_ORO;
    const univ = this.gestorEntidades.crearCentroInvestigacion(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, univ);
    this.notificar?.('Construcción de Centro de Investigación iniciada (5 segundos).', 'info');
    return univ;
  }

  // --- Árbol de Tecnologías Permanentes ---

  obtenerConteoTecnologias() {
    return Object.values(this.tecnologias).filter(Boolean).length;
  }

  obtenerMultiplicadorRecoleccionTotal() {
    const multEpoca = this.sistemaEpocas
      ? this.sistemaEpocas.obtenerMultiplicadorRecoleccion()
      : 1.0;
    const multTech = this.tecnologias.herramientas ? 1.3 : 1.0;
    return multEpoca * multTech;
  }

  obtenerCargaPorViaje() {
    return this.tecnologias.herramientas ? 15 : CARGA_POR_VIAJE;
  }

  puedeInvestigarTecnologia(idTech, universidad) {
    const tech = TECNOLOGIAS[idTech];
    if (!tech || !universidad || !universidad.vivo || universidad.enConstruccion) return false;
    if (this.tecnologias[idTech]) return false;
    if (this.investigacionActiva) return false;
    return (
      this.alimento >= tech.costeAlimento &&
      this.hierro >= tech.costeHierro &&
      this.oro >= tech.costeOro
    );
  }

  iniciarInvestigacionTecnologia(idTech, universidad) {
    const tech = TECNOLOGIAS[idTech];
    if (!tech || !universidad || !universidad.vivo) return false;
    if (universidad.enConstruccion) {
      this.notificar?.('El Centro de Investigación todavía está en construcción.', 'error');
      return false;
    }
    if (this.tecnologias[idTech]) return false;
    if (this.investigacionActiva) {
      this.notificar?.(
        `Ya estás investigando ${this.investigacionActiva.nombre}.`,
        'error'
      );
      return false;
    }

    if (
      this.alimento < tech.costeAlimento ||
      this.hierro < tech.costeHierro ||
      this.oro < tech.costeOro
    ) {
      this.notificar?.(
        `Recursos insuficientes para investigar ${tech.nombre}.`,
        'error'
      );
      return false;
    }

    this.alimento -= tech.costeAlimento;
    this.hierro -= tech.costeHierro;
    this.oro -= tech.costeOro;

    this.investigacionActiva = {
      id: tech.id,
      nombre: tech.nombre,
      progreso: 0,
      duracion: tech.duracion,
      edificio: universidad,
    };
    this.notificar?.(`Investigando ${tech.nombre} (6 segundos)...`, 'info');
    return true;
  }

  obtenerProgresoInvestigacionTech() {
    if (!this.investigacionActiva) return 0;
    return Math.min(1, this.investigacionActiva.progreso / this.investigacionActiva.duracion);
  }

  puedeConstruirFabrica() {
    return this.hierro >= COSTE_FABRICA_HIERRO && this.oro >= COSTE_FABRICA_ORO;
  }

  puedeConstruirHangar() {
    return (
      (this.sistemaEpocas?.epocaActual ?? 1) >= 2 &&
      this.hierro >= COSTE_HANGAR_HIERRO &&
      this.oro >= COSTE_HANGAR_ORO
    );
  }

  colocarYConstruirHangar(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if ((this.sistemaEpocas?.epocaActual ?? 1) < 2) {
      this.notificar?.('Debes avanzar a Época II (Edad Moderna) para construir un Hangar Aéreo.', 'error');
      return null;
    }

    if (this.hierro < COSTE_HANGAR_HIERRO || this.oro < COSTE_HANGAR_ORO) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_HANGAR_HIERRO} Hierro y ${COSTE_HANGAR_ORO} Oro para el Hangar Aéreo.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 3.45)) {
      this.notificar?.('No se puede construir aquí: el terreno está ocupado o fuera de límites.', 'error');
      return null;
    }

    this.hierro -= COSTE_HANGAR_HIERRO;
    this.oro -= COSTE_HANGAR_ORO;
    const hangar = this.gestorEntidades.crearHangarAereo(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, hangar);
    this.notificar?.('Construcción de Hangar Aéreo iniciada (5 segundos).', 'info');
    return hangar;
  }

  colocarYConstruirFabrica(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (this.hierro < COSTE_FABRICA_HIERRO || this.oro < COSTE_FABRICA_ORO) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_FABRICA_HIERRO} Hierro y ${COSTE_FABRICA_ORO} Oro para la Fábrica Pesada.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 3.2)) {
      this.notificar?.('No se puede construir aquí: el terreno está ocupado o fuera de límites.', 'error');
      return null;
    }

    this.hierro -= COSTE_FABRICA_HIERRO;
    this.oro -= COSTE_FABRICA_ORO;
    const fabrica = this.gestorEntidades.crearFabricaPesada(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, fabrica);
    this.notificar?.('Construcción de Fábrica Pesada iniciada (5 segundos).', 'info');
    return fabrica;
  }

  colocarYConstruirCuartel(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (!this.puedeConstruirCuartel()) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_CUARTEL_MADERA} Madera y ${COSTE_CUARTEL_HIERRO} Hierro para un Cuartel.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 2.7)) {
      this.notificar?.('No se puede construir aquí: el terreno está ocupado o fuera de límites.', 'error');
      return null;
    }

    this.madera -= COSTE_CUARTEL_MADERA;
    this.hierro -= COSTE_CUARTEL_HIERRO;
    const cuartel = this.gestorEntidades.crearCuartel(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, cuartel);
    this.notificar?.('Construcción de Cuartel iniciada (4 segundos).', 'info');
    return cuartel;
  }

  colocarYConstruirTorre(aldeanos, punto) {
    if (!aldeanos || aldeanos.length === 0) return null;

    if (!this.puedeConstruirTorre()) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${COSTE_TORRE_MADERA} Madera y ${COSTE_TORRE_HIERRO} Hierro para una Torre de Vigilancia.`,
        'error'
      );
      return null;
    }

    if (!this.gestorEntidades.posicionValidaParaEdificio(punto.x, punto.z, 1.9)) {
      this.notificar?.('No se puede construir aquí: el terreno está ocupado o fuera de límites.', 'error');
      return null;
    }

    this.madera -= COSTE_TORRE_MADERA;
    this.hierro -= COSTE_TORRE_HIERRO;
    const torre = this.gestorEntidades.crearTorreVigilancia(punto.x, punto.z, 'jugador', true);
    this.ordenarConstruir(aldeanos, torre);
    this.notificar?.('Construcción de Torre de Vigilancia iniciada (3.5 segundos).', 'info');
    return torre;
  }

  ordenarConstruir(aldeanos, edificio) {
    if (!aldeanos || aldeanos.length === 0 || !edificio || !edificio.vivo || !edificio.enConstruccion) {
      return;
    }

    aldeanos.forEach((aldeano, idx) => {
      if (!aldeano.vivo) return;
      aldeano.recursoObjetivo = null;
      aldeano.obraObjetivo = edificio;
      aldeano.objetivoReparacion = null;
      aldeano.progresoRecoleccion = 0;
      aldeano.estado = 'yendo_a_construir';
      aldeano.destino = this._calcularPuntoEnPerimetro(edificio, aldeano.posicion, idx);
    });
  }

  esObjetivoReparable(entidad) {
    if (!entidad || !entidad.vivo || entidad.bando !== 'jugador') return false;
    if (entidad.enConstruccion) return false;
    if (entidad.hp >= entidad.maxHp) return false;
    if (entidad.esEdificio) return true;
    return (
      entidad.tipo === 'militar' &&
      (Boolean(entidad.esPesada) ||
        Boolean(entidad.esAerea) ||
        entidad.subtipo === 'catapulta' ||
        entidad.subtipo === 'tanque' ||
        entidad.subtipo === 'mecha' ||
        entidad.subtipo === 'caza' ||
        entidad.subtipo === 'dron')
    );
  }

  ordenarReparar(aldeanos, objetivo) {
    if (!aldeanos || aldeanos.length === 0 || !this.esObjetivoReparable(objetivo)) {
      return false;
    }

    if (this.hierro < 1) {
      this.notificar?.(
        'Hierro insuficiente para reparar (consume 1 de Hierro cada 20 HP).',
        'error'
      );
      return false;
    }

    aldeanos.forEach((aldeano, idx) => {
      if (!aldeano.vivo) return;
      aldeano.recursoObjetivo = null;
      aldeano.obraObjetivo = null;
      aldeano.objetivoReparacion = objetivo;
      aldeano.progresoRecoleccion = 0;
      aldeano.temporizadorChispas = 0;
      aldeano.estado = 'yendo_a_reparar';
      aldeano.destino = this._calcularPuntoEnPerimetro(objetivo, aldeano.posicion, idx);
    });
    return true;
  }

  /**
   * Detiene inmediatamente cualquier acción actual de los aldeanos (atajo tecla S).
   */
  detenerAldeanos(aldeanos) {
    if (!aldeanos) return;
    for (const a of aldeanos) {
      if (!a.vivo) continue;
      a.estado = 'inactivo';
      a.destino = null;
      a.recursoObjetivo = null;
      a.obraObjetivo = null;
      a.objetivoReparacion = null;
      a.progresoRecoleccion = 0;
      a.modelo.position.y = 0;
      a.modelo.rotation.x = 0;
    }
  }

  // --- Producción Militar en Cuarteles ---

  puedeEntrenarMilitar(cuartel) {
    if (!cuartel || !cuartel.vivo || cuartel.bando !== 'jugador' || cuartel.enConstruccion) {
      return false;
    }
    const unidad = this.sistemaEpocas?.obtenerUnidadMilitarActual();
    const costeAlimento = unidad?.costeAlimento ?? COSTE_MILITAR_ALIMENTO;
    const costeHierro = unidad?.costeHierro ?? COSTE_MILITAR_HIERRO;

    return (
      this.alimento >= costeAlimento &&
      this.hierro >= costeHierro &&
      this.obtenerPoblacionReservada() < this.poblacionMax
    );
  }

  solicitarUnidadMilitar(cuartel) {
    if (!cuartel || !cuartel.vivo || cuartel.bando !== 'jugador') return false;
    if (cuartel.enConstruccion) {
      this.notificar?.('El Cuartel todavía está en construcción.', 'error');
      return false;
    }

    if (this.obtenerPoblacionReservada() >= this.poblacionMax) {
      this.notificar?.(
        `¡Construye más Viviendas para aumentar la población! (${this.obtenerPoblacionActual()}/${this.poblacionMax})`,
        'error'
      );
      return false;
    }

    const datos = this.sistemaEpocas.obtenerUnidadMilitarActual();
    if (this.alimento < datos.costeAlimento || this.hierro < datos.costeHierro) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${datos.costeAlimento} Alimento y ${datos.costeHierro} Hierro.`,
        'error'
      );
      return false;
    }

    this.alimento -= datos.costeAlimento;
    this.hierro -= datos.costeHierro;
    cuartel.colaEntrenamiento.push({
      ...datos,
      progreso: 0,
    });
    return true;
  }

  obtenerProgresoEntrenamientoCuartel(cuartel) {
    if (!cuartel || cuartel.colaEntrenamiento.length === 0) return 0;
    const actual = cuartel.colaEntrenamiento[0];
    return Math.min(1, actual.progreso / actual.duracion);
  }

  // --- Producción Pesada en Fábricas ---

  puedeEntrenarPesada(fabrica) {
    if (!fabrica || !fabrica.vivo || fabrica.bando !== 'jugador' || fabrica.enConstruccion) {
      return false;
    }
    const unidad = this.sistemaEpocas?.obtenerUnidadFabricaActual();
    if (!unidad) return false;
    return (
      this.hierro >= unidad.costeHierro &&
      this.oro >= unidad.costeOro &&
      this.obtenerPoblacionReservada() < this.poblacionMax
    );
  }

  solicitarUnidadPesada(fabrica) {
    if (!fabrica || !fabrica.vivo || fabrica.bando !== 'jugador') return false;
    if (fabrica.enConstruccion) {
      this.notificar?.('La Fábrica Pesada todavía está en construcción.', 'error');
      return false;
    }

    if (this.obtenerPoblacionReservada() >= this.poblacionMax) {
      this.notificar?.(
        `¡Construye más Viviendas para aumentar la población! (${this.obtenerPoblacionActual()}/${this.poblacionMax})`,
        'error'
      );
      return false;
    }

    const datos = this.sistemaEpocas.obtenerUnidadFabricaActual();
    if (this.hierro < datos.costeHierro || this.oro < datos.costeOro) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${datos.costeHierro} Hierro y ${datos.costeOro} Oro.`,
        'error'
      );
      return false;
    }

    this.hierro -= datos.costeHierro;
    this.oro -= datos.costeOro;
    fabrica.colaEntrenamiento.push({
      ...datos,
      progreso: 0,
    });
    return true;
  }

  // --- Producción Aérea en Hangares ---

  puedeEntrenarAerea(hangar) {
    if (!hangar || !hangar.vivo || hangar.bando !== 'jugador' || hangar.enConstruccion) {
      return false;
    }
    const unidad = this.sistemaEpocas?.obtenerUnidadHangarActual();
    if (!unidad) return false;
    return (
      this.hierro >= unidad.costeHierro &&
      this.oro >= unidad.costeOro &&
      this.obtenerPoblacionReservada() < this.poblacionMax
    );
  }

  solicitarUnidadAerea(hangar) {
    if (!hangar || !hangar.vivo || hangar.bando !== 'jugador') return false;
    if (hangar.enConstruccion) {
      this.notificar?.('El Hangar Aéreo todavía está en construcción.', 'error');
      return false;
    }

    if (this.obtenerPoblacionReservada() >= this.poblacionMax) {
      this.notificar?.(
        `¡Construye más Viviendas para aumentar la población! (${this.obtenerPoblacionActual()}/${this.poblacionMax})`,
        'error'
      );
      return false;
    }

    const datos = this.sistemaEpocas?.obtenerUnidadHangarActual();
    if (!datos) {
      this.notificar?.('Necesitas Época II o superior para entrenar unidades aéreas.', 'error');
      return false;
    }

    if (this.hierro < datos.costeHierro || this.oro < datos.costeOro) {
      this.notificar?.(
        `Recursos insuficientes: necesitas ${datos.costeHierro} Hierro y ${datos.costeOro} Oro.`,
        'error'
      );
      return false;
    }

    this.hierro -= datos.costeHierro;
    this.oro -= datos.costeOro;
    hangar.colaEntrenamiento.push({
      ...datos,
      progreso: 0,
    });
    return true;
  }

  // --- Órdenes de Aldeanos ---

  ordenarMoverIndividual(aldeano, puntoDestino) {
    if (!aldeano || !aldeano.vivo) return;
    aldeano.recursoObjetivo = null;
    aldeano.obraObjetivo = null;
    aldeano.objetivoReparacion = null;
    aldeano.progresoRecoleccion = 0;
    aldeano.estado = 'moviendose';
    aldeano.destino = new THREE.Vector3(
      THREE.MathUtils.clamp(puntoDestino.x, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE),
      0,
      THREE.MathUtils.clamp(puntoDestino.z, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE)
    );
  }

  ordenarMover(aldeanos, puntoDestino) {
    if (!aldeanos || aldeanos.length === 0) return;

    const total = aldeanos.length;
    const columnas = Math.ceil(Math.sqrt(total));
    const espaciado = 1.45;

    aldeanos.forEach((aldeano, idx) => {
      let offsetX = 0;
      let offsetZ = 0;
      if (total > 1) {
        const fila = Math.floor(idx / columnas);
        const col = idx % columnas;
        offsetX = (col - (columnas - 1) / 2) * espaciado;
        offsetZ = (fila - (Math.ceil(total / columnas) - 1) / 2) * espaciado;
      }

      aldeano.recursoObjetivo = null;
      aldeano.obraObjetivo = null;
      aldeano.objetivoReparacion = null;
      aldeano.progresoRecoleccion = 0;
      aldeano.estado = 'moviendose';
      aldeano.destino = new THREE.Vector3(
        THREE.MathUtils.clamp(puntoDestino.x + offsetX, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE),
        0,
        THREE.MathUtils.clamp(puntoDestino.z + offsetZ, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE)
      );
    });
  }

  ordenarRecolectar(aldeanos, nodoRecurso) {
    if (!aldeanos || aldeanos.length === 0 || !nodoRecurso || !nodoRecurso.vivo) return;
    if (nodoRecurso.agotada || (typeof nodoRecurso.reserva === 'number' && nodoRecurso.reserva <= 0)) {
      this.notificar?.(
        nodoRecurso.esGranjaConstruida
          ? 'Esta Granja está agotada. Selecciónala y haz clic en Resembrar (40 Madera).'
          : 'Este recurso se ha agotado.',
        'error'
      );
      return;
    }

    let listaAsignar = aldeanos;
    if (nodoRecurso.esGranjaConstruida) {
      const yaTrabajando = this.gestorEntidades.aldeanos.filter(
        (al) =>
          al.vivo &&
          al.recursoObjetivo === nodoRecurso &&
          !aldeanos.includes(al)
      ).length;
      const cupo = Math.max(0, (nodoRecurso.maxAldeanos || 2) - yaTrabajando);
      if (cupo === 0) {
        this.notificar?.('Esta Granja ya tiene el máximo de 2 aldeanos trabajando.', 'error');
        return;
      }
      listaAsignar = aldeanos.slice(0, cupo);
    }

    listaAsignar.forEach((aldeano, idx) => {
      aldeano.recursoObjetivo = nodoRecurso;
      aldeano.obraObjetivo = null;
      aldeano.objetivoReparacion = null;
      aldeano.progresoRecoleccion = 0;

      if (
        aldeano.cantidadCarga > 0 &&
        aldeano.tipoCarga === nodoRecurso.tipoRecurso &&
        this.gestorEntidades.centroUrbano?.vivo
      ) {
        aldeano.estado = 'regresando';
        aldeano.destino = this._calcularPuntoEnPerimetro(
          this.gestorEntidades.centroUrbano,
          aldeano.posicion,
          idx
        );
      } else {
        if (aldeano.tipoCarga !== nodoRecurso.tipoRecurso) {
          aldeano.cantidadCarga = 0;
          aldeano.tipoCarga = null;
          aldeano.paqueteCarga.visible = false;
        }
        aldeano.estado = 'yendo_a_recurso';
        aldeano.destino = this._calcularPuntoEnPerimetro(nodoRecurso, aldeano.posicion, idx);
      }
    });
  }

  _calcularPuntoEnPerimetro(objetivo, desdePosicion, desfaseIndice = 0) {
    const dx = desdePosicion.x - objetivo.posicion.x;
    const dz = desdePosicion.z - objetivo.posicion.z;
    let angulo = Math.atan2(dz, dx);
    if (dx * dx + dz * dz < 0.01) {
      angulo = desfaseIndice * 0.9;
    } else if (desfaseIndice > 0) {
      angulo += ((desfaseIndice % 5) - 2) * 0.22;
    }

    const distancia = objetivo.radio + 0.65;
    return new THREE.Vector3(
      objetivo.posicion.x + Math.cos(angulo) * distancia,
      0,
      objetivo.posicion.z + Math.sin(angulo) * distancia
    );
  }

  obtenerEtiquetaEstado(unidad) {
    if (unidad.tipo === 'militar') {
      switch (unidad.estado) {
        case 'atacando':
          return 'En Combate';
        case 'ataque_movimiento':
          return 'Avanzando al Ataque';
        case 'moviendose':
          return 'Moviéndose';
        default:
          return 'En Guardia';
      }
    }

    switch (unidad.estado) {
      case 'moviendose':
        return 'Moviéndose';
      case 'yendo_a_reparar':
      case 'reparando':
        return 'Reparando';
      case 'yendo_a_construir':
      case 'construyendo':
        if (unidad.obraObjetivo?.tipo === 'torre') return 'Construyendo Torre';
        if (unidad.obraObjetivo?.tipo === 'muralla') return 'Construyendo Muralla';
        if (unidad.obraObjetivo?.tipo === 'porton') return 'Construyendo Portón';
        if (unidad.obraObjetivo?.tipo === 'fabrica') return 'Construyendo Fábrica';
        if (unidad.obraObjetivo?.tipo === 'hangar') return 'Construyendo Hangar';
        if (unidad.obraObjetivo?.tipo === 'universidad') return 'Construyendo Universidad';
        return 'Construyendo Cuartel';
      case 'yendo_a_recurso':
      case 'recolectando':
        if (unidad.recursoObjetivo?.tipoRecurso === 'madera') return 'Talando Madera';
        if (unidad.recursoObjetivo?.tipoRecurso === 'oro') return 'Recolectando Oro';
        return unidad.recursoObjetivo?.tipoRecurso === 'hierro'
          ? 'Recolectando Hierro'
          : 'Recolectando Alimento';
      case 'regresando':
        if (unidad.tipoCarga === 'madera') return 'Talando Madera';
        if (unidad.tipoCarga === 'oro') return 'Recolectando Oro';
        return unidad.tipoCarga === 'hierro'
          ? 'Recolectando Hierro'
          : 'Recolectando Alimento';
      case 'inactivo':
      default:
        return 'Inactivo';
    }
  }

  actualizar(dt) {
    this._actualizarProduccionAldeanos(dt);
    this._actualizarProduccionCuarteles(dt);
    this._actualizarProduccionFabricas(dt);
    this._actualizarProduccionHangares(dt);
    this._actualizarInvestigacionTecnologica(dt);
    this._actualizarAldeanos(dt);
    this._actualizarDepositosYCarretas(dt);
  }

  _actualizarDepositosYCarretas(dt) {
    // 1. Gestión de almacenes de Depósitos y reemplazo de Carretas destruidas (15s · 25 Alimento)
    for (const dp of this.gestorEntidades.depositos) {
      if (!dp.vivo || dp.bando !== 'jugador' || dp.enConstruccion) continue;

      if (!dp.carreta || !dp.carreta.vivo) {
        dp.carreta = null;
        if (dp.temporizadorReemplazoCarreta > 0) {
          dp.temporizadorReemplazoCarreta = Math.max(0, dp.temporizadorReemplazoCarreta - dt);
        } else if (this.alimento >= COSTE_REEMPLAZO_CARRETA_ALIMENTO) {
          this.alimento -= COSTE_REEMPLAZO_CARRETA_ALIMENTO;
          this.gestorEntidades.crearCarretaSuministro(dp);
          this.notificar?.(`🚛 Nueva Carreta de Suministro despachada en ${dp.nombre} (-25 Alimento).`, 'info');
        }
        continue;
      }

      const totalAlmacen =
        (dp.almacen.madera || 0) + dp.almacen.alimento + dp.almacen.hierro + dp.almacen.oro;
      if (totalAlmacen > 0) {
        dp.temporizadorEnvio = (dp.temporizadorEnvio || 0) + dt;
      } else {
        dp.temporizadorEnvio = 0;
      }

      const carreta = dp.carreta;
      if (
        carreta.estado === 'esperando' &&
        (totalAlmacen >= 30 || (totalAlmacen > 0 && dp.temporizadorEnvio >= 12.0))
      ) {
        const centro = this.obtenerCentroUrbanoMasCercano(dp.posicion);
        if (centro) {
          carreta.carga.madera = dp.almacen.madera || 0;
          carreta.carga.alimento = dp.almacen.alimento;
          carreta.carga.hierro = dp.almacen.hierro;
          carreta.carga.oro = dp.almacen.oro;
          dp.almacen.madera = 0;
          dp.almacen.alimento = 0;
          dp.almacen.hierro = 0;
          dp.almacen.oro = 0;
          dp.temporizadorEnvio = 0;

          carreta.centroObjetivo = centro;
          carreta.estado = 'entregando';
          const cargaVis = carreta.modeloEpoca1?.getObjectByName('cargaVisual');
          if (cargaVis) cargaVis.visible = true;
          this.navegacion?.asignarRutaUnidad(carreta, centro.posicion);
        }
      }
    }

    // 2. Movimiento A* de las Carretas de Suministro
    for (const c of this.gestorEntidades.carretas) {
      if (!c.vivo || c.estado === 'esperando') continue;

      if (c.estado === 'entregando') {
        if (!c.centroObjetivo || !c.centroObjetivo.vivo) {
          c.centroObjetivo = this.obtenerCentroUrbanoMasCercano(c.posicion);
          if (!c.centroObjetivo) {
            c.estado = 'esperando';
            continue;
          }
        }
        const llego = this._moverHacia(c, c.centroObjetivo.posicion, dt);
        const dist = c.posicion.distanceTo(c.centroObjetivo.posicion);
        if (llego || dist <= (c.centroObjetivo.radio || 3.9) + 1.4) {
          // Descargar recursos al marcador global del jugador
          for (const tipo of ['madera', 'oro', 'hierro', 'alimento']) {
            const cant = c.carga[tipo] || 0;
            if (cant > 0) {
              this[tipo] += cant;
              this.audio?.reproducirDeposito(tipo);
              this.alDepositarRecurso?.(tipo, cant, c.centroObjetivo.posicion);
              c.carga[tipo] = 0;
            }
          }
          const cargaVis = c.modeloEpoca1?.getObjectByName('cargaVisual');
          if (cargaVis) cargaVis.visible = false;

          if (c.deposito?.vivo) {
            c.estado = 'regresando';
            this.navegacion?.asignarRutaUnidad(c, c.deposito.posicion);
          } else {
            c.estado = 'esperando';
          }
        }
      } else if (c.estado === 'regresando') {
        if (!c.deposito || !c.deposito.vivo) {
          c.estado = 'esperando';
          continue;
        }
        const llego = this._moverHacia(c, c.deposito.posicion, dt);
        const dist = c.posicion.distanceTo(c.deposito.posicion);
        if (llego || dist <= (c.deposito.radio || 2.55) + 1.4) {
          c.estado = 'esperando';
          c.rutaWaypoints = [];
        }
      }
    }
  }

  _actualizarInvestigacionTecnologica(dt) {
    if (!this.investigacionActiva) return;
    if (!this.investigacionActiva.edificio?.vivo) {
      // Si destruyen el Centro de Investigación durante la investigación, se cancela
      this.investigacionActiva = null;
      return;
    }

    this.investigacionActiva.progreso += dt;
    if (this.investigacionActiva.progreso >= this.investigacionActiva.duracion) {
      const { id, nombre } = this.investigacionActiva;
      this.investigacionActiva = null;
      this.tecnologias[id] = true;

      this.gestorEntidades.aplicarMejoraTecnologica(id);
      this.audio?.reproducirLogroTecnologia();

      const detalle =
        id === 'herramientas'
          ? 'Aldeanos +30% más rápidos y +15 por viaje.'
          : id === 'balistica'
          ? 'Todas las unidades militares y Torres +25% de daño.'
          : 'Todas las unidades militares y edificios +25% de HP.';
      this.notificar?.(`✅ Tecnología completada: ${nombre}. ${detalle}`, 'epoch');
    }
  }

  /**
   * Regenera suavemente las reservas abundantes de granjas y minas para partidas largas.
   */
  _regenerarNodosRecursos(dt) {
    for (const r of this.gestorEntidades.recursos) {
      if (typeof r.reserva === 'number' && r.reserva < r.reservaMax) {
        r.reserva = Math.min(r.reservaMax, r.reserva + (r.tasaRegeneracion || 1.5) * dt);
      }
    }
  }

  _actualizarProduccionAldeanos(dt) {
    for (const tc of this.gestorEntidades.centrosUrbanosJugador) {
      if (!tc.vivo || tc.enConstruccion || !tc.colaProduccion || tc.colaProduccion.length === 0) {
        continue;
      }

      const item = tc.colaProduccion[0];
      item.progreso += dt;

      if (item.progreso >= item.duracion) {
        tc.colaProduccion.shift();
        const puntoSpawn = this.gestorEntidades.obtenerPuntoSpawnEdificio(
          tc,
          this.gestorEntidades.aldeanos.length + this.gestorEntidades.unidadesMilitares.length
        );
        if (item.tipo === 'explorador') {
          const explorador = this.gestorEntidades.crearUnidadMilitar(puntoSpawn.x, puntoSpawn.z, {
            bando: 'jugador',
            ...UNIDAD_EXPLORADOR,
          });
          this.notificar?.(`${explorador.nombre} listo en ${tc.nombre}.`, 'info');
        } else {
          const nuevoAldeano = this.gestorEntidades.crearAldeano(puntoSpawn.x, puntoSpawn.z);
          this.notificar?.(`${nuevoAldeano.nombre} listo en ${tc.nombre}.`, 'info');
        }
      }
    }
  }

  _actualizarProduccionCuarteles(dt) {
    for (const cuartel of this.gestorEntidades.cuarteles) {
      if (!cuartel.vivo || cuartel.bando !== 'jugador' || cuartel.enConstruccion) continue;
      if (cuartel.colaEntrenamiento.length === 0) continue;

      const item = cuartel.colaEntrenamiento[0];
      item.progreso += dt;

      if (item.progreso >= item.duracion) {
        cuartel.colaEntrenamiento.shift();
        const puntoSpawn = this.gestorEntidades.obtenerPuntoSpawnEdificio(
          cuartel,
          this.gestorEntidades.unidadesMilitares.length
        );
        const tropa = this.gestorEntidades.crearUnidadMilitar(puntoSpawn.x, puntoSpawn.z, {
          bando: 'jugador',
          subtipo: item.subtipo,
          nombreBase: item.nombreBase,
          hp: item.hp,
          dano: item.dano,
          rangoAtaque: item.rangoAtaque,
          rangoVision: item.rangoVision,
          radioVisionNiebla: item.radioVisionNiebla,
          velocidadMovimiento: item.velocidadMovimiento,
          cadenciaAtaque: item.cadenciaAtaque,
        });
        this.notificar?.(`${tropa.nombre} desplegado desde ${cuartel.nombre}.`, 'info');
      }
    }
  }

  _actualizarProduccionFabricas(dt) {
    for (const fabrica of this.gestorEntidades.fabricas) {
      if (!fabrica.vivo || fabrica.bando !== 'jugador' || fabrica.enConstruccion) continue;
      if (fabrica.colaEntrenamiento.length === 0) continue;

      const item = fabrica.colaEntrenamiento[0];
      item.progreso += dt;

      if (item.progreso >= item.duracion) {
        fabrica.colaEntrenamiento.shift();
        const puntoSpawn = this.gestorEntidades.obtenerPuntoSpawnEdificio(
          fabrica,
          this.gestorEntidades.unidadesMilitares.length
        );
        const unidadPesada = this.gestorEntidades.crearUnidadMilitar(puntoSpawn.x, puntoSpawn.z, {
          bando: 'jugador',
          subtipo: item.subtipo,
          nombreBase: item.nombreBase,
          hp: item.hp,
          dano: item.dano,
          rangoAtaque: item.rangoAtaque,
          rangoVision: item.rangoVision,
          radioVisionNiebla: item.radioVisionNiebla,
          velocidadMovimiento: item.velocidadMovimiento,
          cadenciaAtaque: item.cadenciaAtaque,
          esPesada: true,
        });
        this.audio?.reproducirConstruccion();
        this.notificar?.(`${unidadPesada.nombre} desplegado desde ${fabrica.nombre}.`, 'info');
      }
    }
  }

  _actualizarProduccionHangares(dt) {
    for (const hangar of this.gestorEntidades.hangares) {
      if (!hangar.vivo || hangar.bando !== 'jugador' || hangar.enConstruccion) continue;
      if (hangar.colaEntrenamiento.length === 0) continue;

      const item = hangar.colaEntrenamiento[0];
      item.progreso += dt;

      if (item.progreso >= item.duracion) {
        hangar.colaEntrenamiento.shift();
        const puntoSpawn = this.gestorEntidades.obtenerPuntoSpawnEdificio(
          hangar,
          this.gestorEntidades.unidadesMilitares.length
        );
        const aeronave = this.gestorEntidades.crearUnidadMilitar(puntoSpawn.x, puntoSpawn.z, {
          bando: 'jugador',
          subtipo: item.subtipo,
          nombreBase: item.nombreBase,
          hp: item.hp,
          dano: item.dano,
          rangoAtaque: item.rangoAtaque,
          rangoVision: item.rangoVision,
          radioVisionNiebla: item.radioVisionNiebla,
          velocidadMovimiento: item.velocidadMovimiento,
          cadenciaAtaque: item.cadenciaAtaque,
          esAerea: true,
        });
        this.audio?.reproducirConstruccion();
        this.notificar?.(`${aeronave.nombre} ha despegado desde ${hangar.nombre}.`, 'info');
      }
    }
  }

  _actualizarAldeanos(dt) {
    const aldeanos = this.gestorEntidades.aldeanos;
    const centroUrbano = this.gestorEntidades.centroUrbano;
    const multiplicadorRecoleccion = this.obtenerMultiplicadorRecoleccionTotal();
    const cargaViaje = this.obtenerCargaPorViaje();

    // Agrupar aldeanos que están construyendo cada obra para calcular bonificación colaborativa
    const constructoresPorObra = new Map();

    for (let i = 0; i < aldeanos.length; i++) {
      const a = aldeanos[i];
      if (!a.vivo) continue;

      a.enMovimiento = false;

      if (a.estado === 'inactivo') {
        continue;
      }

      if (
        a.estado === 'moviendose' ||
        a.estado === 'yendo_a_recurso' ||
        a.estado === 'regresando' ||
        a.estado === 'yendo_a_construir' ||
        a.estado === 'yendo_a_reparar'
      ) {
        if (!a.destino) {
          a.estado = 'inactivo';
          continue;
        }

        if (a.estado === 'yendo_a_construir') {
          if (!a.obraObjetivo || !a.obraObjetivo.vivo || !a.obraObjetivo.enConstruccion) {
            a.obraObjetivo = null;
            a.estado = 'inactivo';
            a.destino = null;
            continue;
          }
        } else if (a.estado === 'yendo_a_reparar') {
          const objRep = a.objetivoReparacion;
          if (!objRep || !objRep.vivo || objRep.hp >= objRep.maxHp) {
            a.objetivoReparacion = null;
            a.estado = 'inactivo';
            a.destino = null;
            continue;
          }
          // Si es una unidad mecánica en movimiento, seguir su perímetro
          if (!objRep.esEdificio) {
            a.destino = this._calcularPuntoEnPerimetro(objRep, a.posicion, i);
          }
        }

        const llego = this._moverHacia(a, a.destino, dt);
        a.enMovimiento = !llego;

        if (a.estado === 'moviendose' && llego) {
          a.estado = 'inactivo';
          a.destino = null;
        } else if (a.estado === 'yendo_a_reparar' && a.objetivoReparacion) {
          const objRep = a.objetivoReparacion;
          const distRep = Math.hypot(
            a.posicion.x - objRep.posicion.x,
            a.posicion.z - objRep.posicion.z
          );
          if (llego || distRep <= (objRep.radio || 1.2) + 1.35) {
            a.estado = 'reparando';
            a.enMovimiento = false;
            a.destino = null;
            this._mirarHacia(a, objRep.posicion);
          }
        } else if (a.estado === 'yendo_a_construir' && a.obraObjetivo) {
          const distObra = a.posicion.distanceTo(a.obraObjetivo.posicion);
          if (llego || distObra <= a.obraObjetivo.radio + 0.95) {
            a.estado = 'construyendo';
            a.enMovimiento = false;
            a.destino = null;
            this._mirarHacia(a, a.obraObjetivo.posicion);
          }
        } else if (a.estado === 'yendo_a_recurso' && a.recursoObjetivo) {
          const distCentro = a.posicion.distanceTo(a.recursoObjetivo.posicion);
          if (llego || distCentro <= a.recursoObjetivo.radio + 0.9) {
            a.estado = 'recolectando';
            a.enMovimiento = false;
            a.progresoRecoleccion = 0;
            a.destino = null;
            this._mirarHacia(a, a.recursoObjetivo.posicion);
          }
        } else if (a.estado === 'regresando') {
          const puntoEntrega =
            a.entregaObjetivo?.vivo && !a.entregaObjetivo.enConstruccion
              ? a.entregaObjetivo
              : this.obtenerPuntoEntregaMasCercano(a.posicion);
          if (!puntoEntrega) {
            a.estado = 'inactivo';
            a.enMovimiento = false;
            a.destino = null;
            continue;
          }
          a.entregaObjetivo = puntoEntrega;
          const distEntrega = a.posicion.distanceTo(puntoEntrega.posicion);
          if (llego || distEntrega <= puntoEntrega.radio + 0.95) {
            if (a.cantidadCarga > 0 && a.tipoCarga) {
              if (puntoEntrega.tipo === 'deposito') {
                puntoEntrega.almacen[a.tipoCarga] =
                  (puntoEntrega.almacen[a.tipoCarga] || 0) + a.cantidadCarga;
              } else {
                if (a.tipoCarga === 'madera') {
                  this.madera += a.cantidadCarga;
                } else if (a.tipoCarga === 'alimento') {
                  this.alimento += a.cantidadCarga;
                } else if (a.tipoCarga === 'hierro') {
                  this.hierro += a.cantidadCarga;
                } else if (a.tipoCarga === 'oro') {
                  this.oro += a.cantidadCarga;
                }
              }
              this.audio?.reproducirDeposito(a.tipoCarga);
              this.alDepositarRecurso?.(a.tipoCarga, a.cantidadCarga, puntoEntrega.posicion);
            }

            a.cantidadCarga = 0;
            a.tipoCarga = null;
            a.entregaObjetivo = null;
            a.paqueteCarga.visible = false;

            if (a.recursoObjetivo) {
              a.estado = 'yendo_a_recurso';
              a.destino = this._calcularPuntoEnPerimetro(a.recursoObjetivo, a.posicion, i);
            } else {
              a.estado = 'inactivo';
              a.destino = null;
            }
          }
        }
      } else if (a.estado === 'reparando') {
        const objRep = a.objetivoReparacion;
        if (!objRep || !objRep.vivo || objRep.hp >= objRep.maxHp) {
          a.objetivoReparacion = null;
          a.estado = 'inactivo';
          a.modelo.rotation.x = 0;
          a.modelo.position.y = 0;
          continue;
        }

        const distRep = Math.hypot(
          a.posicion.x - objRep.posicion.x,
          a.posicion.z - objRep.posicion.z
        );
        if (distRep > (objRep.radio || 1.2) + 2.3) {
          a.estado = 'yendo_a_reparar';
          a.destino = this._calcularPuntoEnPerimetro(objRep, a.posicion, i);
          continue;
        }

        this._mirarHacia(a, objRep.posicion);

        const curacion = Math.min(objRep.maxHp - objRep.hp, VELOCIDAD_REPARACION_HP * dt);
        a.hpReparadoAcumulado = a.hpReparadoAcumulado || 0;

        if (this.hierro <= 0 && a.hpReparadoAcumulado + curacion >= HP_POR_HIERRO_REPARACION) {
          const ahora = performance.now();
          if (ahora - this._ultimoAvisoSinHierro > 3000) {
            this._ultimoAvisoSinHierro = ahora;
            this.notificar?.('Sin Hierro suficiente para continuar la reparación.', 'error');
          }
          a.objetivoReparacion = null;
          a.estado = 'inactivo';
          continue;
        }

        objRep.hp = Math.min(objRep.maxHp, objRep.hp + curacion);
        a.hpReparadoAcumulado += curacion;

        while (a.hpReparadoAcumulado >= HP_POR_HIERRO_REPARACION) {
          if (this.hierro > 0) {
            this.hierro -= 1;
          }
          a.hpReparadoAcumulado -= HP_POR_HIERRO_REPARACION;
        }

        // Chispas amarillas de soldadura/reparación
        a.temporizadorChispas = (a.temporizadorChispas || 0) + dt;
        if (a.temporizadorChispas >= 0.24) {
          a.temporizadorChispas = 0;
          const posChispa = a.posicion.clone().lerp(objRep.posicion, 0.55);
          posChispa.y =
            Math.max(a.posicion.y, objRep.posicion.y) +
            (objRep.esAerea ? Math.min(2.6, (objRep.alturaVuelo || 4) * 0.45) : 1.15);
          this.combate?.crearChispasImpacto(posChispa, 0xfacc15);
        }

        if (objRep.hp >= objRep.maxHp) {
          objRep.hp = objRep.maxHp;
          a.objetivoReparacion = null;
          a.estado = 'inactivo';
          a.modelo.rotation.x = 0;
          a.modelo.position.y = 0;
          this.gestorEntidades.crearPulsoImpacto(objRep.posicion, 0x4ade80, 2.2, 0.45);
          this.notificar?.(`🔧 ${objRep.nombre} reparado al 100%.`, 'info');
        }
      } else if (a.estado === 'construyendo') {
        const obra = a.obraObjetivo;
        if (!obra || !obra.vivo || !obra.enConstruccion) {
          a.obraObjetivo = null;
          a.estado = 'inactivo';
          continue;
        }

        this._mirarHacia(a, obra.posicion);

        if (!constructoresPorObra.has(obra)) {
          constructoresPorObra.set(obra, []);
        }
        constructoresPorObra.get(obra).push(a);
      } else if (a.estado === 'recolectando') {
        const rec = a.recursoObjetivo;
        if (!rec || !rec.vivo || rec.agotada || (typeof rec.reserva === 'number' && rec.reserva <= 0)) {
          a.recursoObjetivo = null;
          a.estado = 'inactivo';
          continue;
        }

        this._mirarHacia(a, rec.posicion);

        if (rec.tipoRecurso === 'madera') {
          a._timerTala = (a._timerTala || 0) + dt;
          if (a._timerTala >= 0.65) {
            a._timerTala = 0;
            this.audio?.reproducirTala();
          }
        }

        a.progresoRecoleccion += dt * multiplicadorRecoleccion;

        if (a.progresoRecoleccion >= TIEMPO_RECOLECCION_BASE) {
          a.progresoRecoleccion = 0;

          const extraido =
            typeof rec.reserva === 'number' ? Math.min(cargaViaje, Math.ceil(rec.reserva)) : cargaViaje;
          a.cantidadCarga = extraido;
          a.tipoCarga = rec.tipoRecurso;
          if (typeof rec.reserva === 'number') {
            rec.reserva = Math.max(0, rec.reserva - extraido);
            if (rec.reserva <= 0) {
              const eraMina = rec.tipoRecurso === 'hierro' || rec.tipoRecurso === 'oro';
              if (eraMina) {
                this.combate?.crearExplosionParticulas(rec.posicion, true, rec.posicion.y + 0.8);
                this.audio?.reproducirExplosion(false);
                this.notificar?.(`⛏️ ${rec.nombre} se ha agotado por completo.`, 'info');
              } else if (rec.esGranjaConstruida) {
                this.notificar?.(`🌾 ${rec.nombre} agotada. Selecciónala para Resembrar (40 Madera).`, 'info');
              }
              this.gestorEntidades.agotarNodoRecurso(rec);
              a.recursoObjetivo = null;
            }
          }

          a.paqueteCarga.visible = true;
          a.paqueteCarga.material.color.setHex(
            a.tipoCarga === 'madera'
              ? 0x92400e
              : a.tipoCarga === 'oro'
              ? 0xf59e0b
              : a.tipoCarga === 'hierro'
              ? 0x93c5fd
              : 0xfde047
          );

          const puntoEntrega = this.obtenerPuntoEntregaMasCercano(a.posicion);
          if (puntoEntrega) {
            a.entregaObjetivo = puntoEntrega;
            a.estado = 'regresando';
            a.destino = this._calcularPuntoEnPerimetro(puntoEntrega, a.posicion, i);
          } else {
            a.estado = 'inactivo';
          }
        }
      }
    }

    // Avanzar construcción de cada edificio (Cuartel o Torre de Vigilancia)
    for (const [obra, constructores] of constructoresPorObra.entries()) {
      const factorVelocidad = 1 + (constructores.length - 1) * 0.5;
      const avance = dt * factorVelocidad;
      obra.progresoConstruccion = Math.min(
        obra.tiempoConstruccion,
        obra.progresoConstruccion + avance
      );

      const pct = obra.progresoConstruccion / obra.tiempoConstruccion;
      const escalaY = 0.15 + pct * 0.85;
      obra.modeloEpoca1.scale.y = escalaY;
      if (obra.modeloEpoca2) obra.modeloEpoca2.scale.y = escalaY;
      if (obra.modeloEpoca3) obra.modeloEpoca3.scale.y = escalaY;

      const hpBase = obra.hpBaseConstruccion ?? 60;
      const gananciaHp = (obra.maxHp - hpBase) * (avance / obra.tiempoConstruccion);
      obra.hp = Math.min(obra.maxHp, obra.hp + gananciaHp);

      if (obra.progresoConstruccion >= obra.tiempoConstruccion) {
        obra.enConstruccion = false;
        obra.andamio.visible = false;
        obra.modeloEpoca1.scale.y = 1;
        if (obra.modeloEpoca2) obra.modeloEpoca2.scale.y = 1;
        if (obra.modeloEpoca3) obra.modeloEpoca3.scale.y = 1;
        obra.hp = Math.min(obra.maxHp, Math.round(obra.hp));

        this.audio?.reproducirConstruccion();
        this.gestorEntidades.crearPulsoImpacto(obra.posicion, 0x4ade80, 3.2, 0.7);
        if (obra.tipo === 'deposito' && !obra.carreta) {
          this.gestorEntidades.crearCarretaSuministro(obra);
        }

        const mensaje =
          obra.tipo === 'vivienda'
            ? `🏠 ¡${obra.nombre} completada! (+8 población máxima)`
            : obra.tipo === 'centro_urbano'
            ? `🏛️ ¡${obra.nombre} fundado! (+10 población máxima y producción activa)`
            : obra.tipo === 'deposito'
            ? `📦 ¡${obra.nombre} operativo! Carreta de suministro desplegada.`
            : obra.tipo === 'torre'
            ? `¡${obra.nombre} operativa! Protegerá tu base automáticamente.`
            : obra.tipo === 'muralla'
            ? `¡${obra.nombre} levantada!`
            : obra.tipo === 'porton'
            ? `¡${obra.nombre} operativo! Se abrirá automáticamente para tus tropas.`
            : obra.tipo === 'hangar'
            ? `¡${obra.nombre} operativo! Ya puedes desplegar escuadrones aéreos.`
            : obra.tipo === 'universidad'
            ? `¡${obra.nombre} completado! Ya puedes investigar tecnologías permanentes.`
            : obra.tipo === 'fabrica'
            ? `¡${obra.nombre} completada! Ya puedes fabricar vehículos y maquinaria pesada.`
            : `¡${obra.nombre} completado! Ya puedes entrenar tropas.`;
        this.notificar?.(mensaje, 'info');

        for (const aldeano of constructores) {
          aldeano.obraObjetivo = null;
          aldeano.estado = 'inactivo';
          aldeano.modelo.rotation.x = 0;
          aldeano.modelo.position.y = 0;
        }

        // Si terminaron una muralla, encadenar automáticamente con la muralla inacabada más cercana
        if (obra.tipo === 'muralla') {
          let siguienteMuro = null;
          let mejorDist = 20;
          for (const m of this.gestorEntidades.murallas) {
            if (!m.vivo || !m.enConstruccion || m === obra) continue;
            const d = m.posicion.distanceTo(obra.posicion);
            if (d < mejorDist) {
              mejorDist = d;
              siguienteMuro = m;
            }
          }
          if (siguienteMuro) {
            this.ordenarConstruir(constructores, siguienteMuro);
          }
        }
      }
    }
  }

  _moverHacia(aldeano, destino, dt) {
    ajustarPuntoFueraDelAgua(destino, 0.8);

    // Pathfinding A* sobre la cuadrícula 4x4 (recalcula solo al cambiar destino o mapa)
    let metaActual = destino;
    let esWaypointIntermedio = false;

    if (this.navegacion) {
      const necesitaRuta =
        !aldeano.rutaWaypoints ||
        aldeano.rutaWaypoints.length === 0 ||
        !aldeano.rutaDestinoFinal ||
        aldeano.rutaDestinoFinal.distanceToSquared(destino) > 6.25 ||
        aldeano.rutaVersionMapa !== this.navegacion.versionMapa;

      if (necesitaRuta) {
        this.navegacion.asignarRutaUnidad(aldeano, destino);
      }

      if (aldeano.rutaWaypoints && aldeano.rutaWaypoints.length > 0) {
        metaActual = aldeano.rutaWaypoints[0];
        esWaypointIntermedio = aldeano.rutaWaypoints.length > 1;
      }
    } else {
      const usandoPuente = calcularObjetivoConPuente(aldeano.posicion, destino, this._pasoPuente);
      if (usandoPuente) {
        metaActual = this._pasoPuente;
        esWaypointIntermedio = true;
      }
    }

    this._dir.subVectors(metaActual, aldeano.posicion);
    this._dir.y = 0;
    const distancia = this._dir.length();

    if (distancia <= (esWaypointIntermedio ? 1.15 : 0.25)) {
      if (esWaypointIntermedio && aldeano.rutaWaypoints?.length > 1) {
        aldeano.rutaWaypoints.shift();
        return false;
      }
      aldeano.rutaWaypoints = [];
      return !esWaypointIntermedio;
    }

    const paso = Math.min(distancia, aldeano.velocidadMovimiento * dt);
    this._dir.normalize();
    aldeano.posicion.addScaledVector(this._dir, paso);
    ajustarPuntoFueraDelAgua(aldeano.posicion, 0.55);
    this.gestorEntidades.aplicarColisionFortificaciones(aldeano);
    aldeano.mesh.rotation.y = Math.atan2(this._dir.x, this._dir.z);

    // Seguro anti-atasco: si en 1.2s no avanzó al menos 0.5u, impulso lateral y recálculo A*
    if (!aldeano.antiAtascoPos) {
      aldeano.antiAtascoPos = aldeano.posicion.clone();
      aldeano.antiAtascoTiempo = 0;
    } else {
      aldeano.antiAtascoTiempo = (aldeano.antiAtascoTiempo || 0) + dt;
      if (aldeano.antiAtascoTiempo >= 1.2) {
        if (aldeano.posicion.distanceTo(aldeano.antiAtascoPos) < 0.5) {
          const lado = Math.random() > 0.5 ? 1 : -1;
          aldeano.posicion.x += -this._dir.z * lado * 0.85;
          aldeano.posicion.z += this._dir.x * lado * 0.85;
          this.navegacion?.asignarRutaUnidad(aldeano, destino);
        }
        aldeano.antiAtascoPos.copy(aldeano.posicion);
        aldeano.antiAtascoTiempo = 0;
      }
    }

    if (!esWaypointIntermedio && distancia - paso <= 0.25) {
      aldeano.rutaWaypoints = [];
      return true;
    }
    return false;
  }

  _mirarHacia(aldeano, punto) {
    const dx = punto.x - aldeano.posicion.x;
    const dz = punto.z - aldeano.posicion.z;
    if (dx * dx + dz * dz > 0.0001) {
      aldeano.mesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  _aplicarSeparacionAldeanos(aldeanos, dt) {
    const distMinima = 1.05;
    for (let i = 0; i < aldeanos.length; i++) {
      const a = aldeanos[i];
      if (!a.vivo) continue;
      for (let j = i + 1; j < aldeanos.length; j++) {
        const b = aldeanos[j];
        if (!b.vivo) continue;
        this._sep.subVectors(a.posicion, b.posicion);
        this._sep.y = 0;
        const d = this._sep.length();

        if (d > 0.0001 && d < distMinima) {
          const empuje = ((distMinima - d) / distMinima) * 2.2 * dt;
          this._sep.normalize();
          a.posicion.addScaledVector(this._sep, empuje);
          b.posicion.addScaledVector(this._sep, -empuje);
        }
      }
    }
  }
}
