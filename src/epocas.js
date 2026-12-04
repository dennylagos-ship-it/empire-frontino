export const TECNOLOGIAS = {
  herramientas: {
    id: 'herramientas',
    nombre: 'Herramientas Avanzadas',
    costeAlimento: 100,
    costeHierro: 0,
    costeOro: 80,
    duracion: 6.0,
    descripcionCorta: '100 Alimento · 80 Oro · +30% y +15/viaje',
  },
  balistica: {
    id: 'balistica',
    nombre: 'Metalurgia y Balística',
    costeAlimento: 0,
    costeHierro: 120,
    costeOro: 100,
    duracion: 6.0,
    descripcionCorta: '120 Hierro · 100 Oro · +25% Daño',
  },
  blindaje: {
    id: 'blindaje',
    nombre: 'Blindaje Reforzado',
    costeAlimento: 0,
    costeHierro: 150,
    costeOro: 120,
    duracion: 6.0,
    descripcionCorta: '150 Hierro · 120 Oro · +25% HP',
  },
};

export const UNIDAD_EXPLORADOR = {
  subtipo: 'explorador',
  nombreBase: 'Explorador',
  icono: '🧭',
  costeAlimento: 40,
  duracion: 2.5,
  hp: 75,
  dano: 6,
  rangoAtaque: 3.0,
  rangoVision: 15.0,
  radioVisionNiebla: 35,
  velocidadMovimiento: 8.32, // 1.6x la velocidad del aldeano (5.2)
  cadenciaAtaque: 1.2,
};

export const EPOCAS = {
  1: {
    numero: 1,
    nombre: 'Época I: Edad Antigua',
    nombreCorto: 'Edad Antigua',
    multiplicadorRecoleccion: 1.0,
    tiempoRecoleccionBase: 2.0,
    unidadCuartel: {
      subtipo: 'lancero',
      nombreBase: 'Lancero',
      nombreBoton: 'Entrenar Lancero / Guerrero',
      icono: '🛡',
      costeAlimento: 60,
      costeHierro: 40,
      duracion: 3.0,
      hp: 100,
      dano: 15,
      rangoAtaque: 2.5,
      rangoVision: 13.5,
      radioVisionNiebla: 22,
      velocidadMovimiento: 5.5,
      cadenciaAtaque: 1.2,
    },
    unidadFabrica: {
      subtipo: 'catapulta',
      nombreBase: 'Catapulta',
      nombreBoton: 'Construir Catapulta',
      icono: '🪨',
      costeHierro: 80,
      costeOro: 40,
      duracion: 5.0,
      hp: 220,
      dano: 45,
      rangoAtaque: 17.5,
      rangoVision: 20.0,
      radioVisionNiebla: 24,
      velocidadMovimiento: 3.4,
      cadenciaAtaque: 1.9,
      esPesada: true,
    },
  },
  2: {
    numero: 2,
    nombre: 'Época II: Edad Moderna',
    nombreCorto: 'Edad Moderna',
    multiplicadorRecoleccion: 1.65,
    tiempoRecoleccionBase: 2.0,
    costeAlimento: 150,
    costeHierro: 150,
    costeOro: 0,
    duracionInvestigacion: 3.0,
    unidadCuartel: {
      subtipo: 'infanteria',
      nombreBase: 'Soldado de Infantería',
      nombreBoton: 'Entrenar Soldado de Infantería',
      icono: '🪖',
      costeAlimento: 60,
      costeHierro: 40,
      duracion: 3.0,
      hp: 130,
      dano: 25,
      rangoAtaque: 11.5,
      rangoVision: 16.5,
      radioVisionNiebla: 22,
      velocidadMovimiento: 5.9,
      cadenciaAtaque: 1.2,
    },
    unidadFabrica: {
      subtipo: 'tanque',
      nombreBase: 'Tanque de Combate',
      nombreBoton: 'Construir Tanque de Combate',
      icono: '🚜',
      costeHierro: 120,
      costeOro: 80,
      duracion: 5.0,
      hp: 380,
      dano: 65,
      rangoAtaque: 14.5,
      rangoVision: 18.5,
      radioVisionNiebla: 24,
      velocidadMovimiento: 4.6,
      cadenciaAtaque: 1.45,
      esPesada: true,
    },
    unidadHangar: {
      subtipo: 'caza',
      nombreBase: 'Caza de Combate',
      nombreBoton: 'Construir Caza de Combate',
      icono: '✈️',
      costeHierro: 100,
      costeOro: 80,
      duracion: 5.0,
      hp: 180,
      dano: 35,
      rangoAtaque: 13.5,
      rangoVision: 22.0,
      radioVisionNiebla: 32,
      velocidadMovimiento: 10.6, // x1.8 respecto a infantería (5.9)
      cadenciaAtaque: 0.78,
      esAerea: true,
    },
  },
  3: {
    numero: 3,
    nombre: 'Época III: Era Futura',
    nombreCorto: 'Era Futura',
    multiplicadorRecoleccion: 2.2,
    tiempoRecoleccionBase: 2.0,
    costeAlimento: 300,
    costeHierro: 300,
    costeOro: 200,
    duracionInvestigacion: 4.0,
    unidadCuartel: {
      subtipo: 'cibernetico',
      nombreBase: 'Soldado Cibernético',
      nombreBoton: 'Entrenar Soldado Cibernético',
      icono: '🤖',
      costeAlimento: 60,
      costeHierro: 40,
      duracion: 3.0,
      hp: 200,
      dano: 40,
      rangoAtaque: 13.0,
      rangoVision: 18.0,
      radioVisionNiebla: 24,
      velocidadMovimiento: 6.2,
      cadenciaAtaque: 1.05,
    },
    unidadFabrica: {
      subtipo: 'mecha',
      nombreBase: 'Mecha de Asalto Láser',
      nombreBoton: 'Construir Mecha de Asalto Láser',
      icono: '🦾',
      costeHierro: 150,
      costeOro: 120,
      duracion: 5.0,
      hp: 550,
      dano: 95,
      rangoAtaque: 16.0,
      rangoVision: 20.0,
      radioVisionNiebla: 26,
      velocidadMovimiento: 5.0,
      cadenciaAtaque: 1.25,
      esPesada: true,
    },
    unidadHangar: {
      subtipo: 'dron',
      nombreBase: 'Interceptor Láser',
      nombreBoton: 'Construir Interceptor Láser',
      icono: '🛸',
      costeHierro: 100,
      costeOro: 80,
      duracion: 5.0,
      hp: 280,
      dano: 60,
      rangoAtaque: 15.5,
      rangoVision: 24.0,
      radioVisionNiebla: 32,
      velocidadMovimiento: 13.2,
      cadenciaAtaque: 0.85,
      esAerea: true,
    },
  },
};

export const EPOCA_MAXIMA = 3;

/**
 * Gestiona la progresión de épocas del imperio (I -> II -> III), evolución visual
 * de todos los edificios y desbloqueo de tropas y vehículos pesados.
 */
export class SistemaEpocas {
  constructor({ economia, gestorEntidades, audio, alCambiarEpoca, notificar }) {
    this.economia = economia;
    this.gestorEntidades = gestorEntidades;
    this.audio = audio;
    this.alCambiarEpoca = alCambiarEpoca;
    this.notificar = notificar;

    this.epocaActual = 1;
    this.investigando = false;
    this.progresoInvestigacion = 0;

    this.aplicarTemaHUD(this.epocaActual);
  }

  aplicarTemaHUD(numeroEpoca = this.epocaActual) {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.remove('tema-epoca-1', 'tema-epoca-2', 'tema-epoca-3');
    const ep = Math.min(3, Math.max(1, Number(numeroEpoca) || 1));
    document.body.classList.add(`tema-epoca-${ep}`);
  }

  obtenerDatosEpocaActual() {
    return EPOCAS[this.epocaActual];
  }

  obtenerSiguienteEpoca() {
    if (this.epocaActual >= EPOCA_MAXIMA) return null;
    return EPOCAS[this.epocaActual + 1];
  }

  obtenerUnidadMilitarActual() {
    return EPOCAS[this.epocaActual].unidadCuartel;
  }

  obtenerUnidadFabricaActual() {
    return EPOCAS[this.epocaActual].unidadFabrica;
  }

  obtenerUnidadHangarActual() {
    return EPOCAS[this.epocaActual].unidadHangar || null;
  }

  obtenerMultiplicadorRecoleccion() {
    return EPOCAS[this.epocaActual].multiplicadorRecoleccion;
  }

  obtenerTiempoRecoleccionActual() {
    const epoca = EPOCAS[this.epocaActual];
    return epoca.tiempoRecoleccionBase / epoca.multiplicadorRecoleccion;
  }

  puedeAvanzar() {
    const siguiente = this.obtenerSiguienteEpoca();
    if (!siguiente || this.investigando) return false;
    return (
      this.economia.alimento >= siguiente.costeAlimento &&
      this.economia.hierro >= siguiente.costeHierro &&
      this.economia.oro >= (siguiente.costeOro || 0)
    );
  }

  iniciarAvanceEpoca() {
    const siguiente = this.obtenerSiguienteEpoca();
    if (!siguiente || this.investigando) return false;

    const costeOro = siguiente.costeOro || 0;
    if (
      this.economia.alimento < siguiente.costeAlimento ||
      this.economia.hierro < siguiente.costeHierro ||
      this.economia.oro < costeOro
    ) {
      const textoOro = costeOro > 0 ? ` y ${costeOro} Oro` : '';
      this.notificar?.(
        `Recursos insuficientes: necesitas ${siguiente.costeAlimento} Alimento, ${siguiente.costeHierro} Hierro${textoOro}.`,
        'error'
      );
      return false;
    }

    this.economia.alimento -= siguiente.costeAlimento;
    this.economia.hierro -= siguiente.costeHierro;
    this.economia.oro -= costeOro;
    this.investigando = true;
    this.progresoInvestigacion = 0;

    this.notificar?.(`Investigando avance a ${siguiente.nombre}...`, 'info');
    return true;
  }

  actualizar(dt) {
    if (!this.investigando) return;

    const siguiente = this.obtenerSiguienteEpoca();
    if (!siguiente) {
      this.investigando = false;
      return;
    }

    this.progresoInvestigacion += dt;

    if (this.progresoInvestigacion >= siguiente.duracionInvestigacion) {
      this.investigando = false;
      this.progresoInvestigacion = 0;
      this.epocaActual = siguiente.numero;

      this.aplicarTemaHUD(this.epocaActual);
      this.gestorEntidades.aplicarAspectoEpoca(this.epocaActual);
      this.audio?.reproducirFanfarriaEpoca(this.epocaActual);

      if (this.epocaActual === 2) {
        this.notificar?.(
          '¡Época II: Edad Moderna alcanzada! Infantería, Tanques y Hangar Aéreo (Cazas) desbloqueados.',
          'epoch'
        );
      } else if (this.epocaActual === 3) {
        this.notificar?.(
          '¡Época III: Era Futura alcanzada! Torres Láser, Cibernéticos, Mechas, Interceptores y Bombardeo Orbital desbloqueados.',
          'epoch'
        );
      }

      this.alCambiarEpoca?.(siguiente);
    }
  }

  obtenerPorcentajeInvestigacion() {
    const siguiente = this.obtenerSiguienteEpoca();
    if (!this.investigando || !siguiente) return 0;
    return Math.min(1, this.progresoInvestigacion / siguiente.duracionInvestigacion);
  }
}
