import * as THREE from 'three';
import { BASE_ENEMIGA } from './mapa_nature.js';

export const DIFICULTADES = {
  facil: {
    id: 'facil',
    nombre: 'Fácil',
    tiempoGracia: 120.0,
    intervaloOleada: 75.0,
    maxSoldados: 10,
    minutoTanques: Infinity,
    minutoMechas: Infinity,
  },
  normal: {
    id: 'normal',
    nombre: 'Normal',
    tiempoGracia: 90.0,
    intervaloOleada: 60.0,
    maxSoldados: 16,
    minutoTanques: 240.0, // Minuto 4
    minutoMechas: 360.0, // Minuto 6
  },
  dificil: {
    id: 'dificil',
    nombre: 'Difícil',
    tiempoGracia: 55.0,
    intervaloOleada: 40.0,
    maxSoldados: 22,
    minutoTanques: 150.0, // Minuto 2.5
    minutoMechas: 240.0, // Minuto 4
  },
};

/**
 * Gestiona la Base Enemiga roja en (95, -95) y el bucle de IA adaptado
 * a la dificultad seleccionada (Fácil, Normal o Difícil).
 */
export class SistemaIAEnemiga {
  constructor({ escena, gestorEntidades, combate, dificultad = 'normal', notificar }) {
    this.escena = escena;
    this.gestorEntidades = gestorEntidades;
    this.combate = combate;
    this.config = DIFICULTADES[dificultad] || DIFICULTADES.normal;
    this.notificar = notificar;

    this.cuartelesEnemigos = [];
    this.plazaEnemigaMesh = null;
    this.tiempoTranscurrido = 0;
    this.tiempoProximaOleada = this.config.tiempoGracia;
    this.numeroOleada = 0;
  }

  /**
   * Construye la base roja enemiga en la esquina noreste opuesta (x: 95, z: -95).
   * En Difícil añade un segundo Cuartel y guardias veteranos adicionales.
   */
  inicializarBaseEnemiga() {
    const ex = BASE_ENEMIGA.x;
    const ez = BASE_ENEMIGA.z;

    const plazaEnemiga = new THREE.Mesh(
      new THREE.CircleGeometry(7.8, 36),
      new THREE.MeshStandardMaterial({
        color: 0x6b4b43,
        roughness: 0.96,
      })
    );
    plazaEnemiga.rotation.x = -Math.PI / 2;
    plazaEnemiga.position.set(ex - 1, 0.02, ez + 1);
    plazaEnemiga.receiveShadow = true;
    plazaEnemiga.visible = false;
    this.escena.add(plazaEnemiga);
    this.plazaEnemigaMesh = plazaEnemiga;

    // Centro Urbano Enemigo (500 HP)
    this.gestorEntidades.crearCentroUrbano(ex, ez, 'enemigo');

    // Cuartel Enemigo principal
    this.cuartelesEnemigos.push(
      this.gestorEntidades.crearCuartel(ex - 8.5, ez + 8.5, 'enemigo', false)
    );

    if (this.config.id === 'facil') {
      // Defensas ligeras en Fácil
      this._crearSoldadoEnemigo(ex - 12.5, ez + 11.5, 'explorador');
      this._crearSoldadoEnemigo(ex - 5.5, ez + 14.5, 'estandar');
    } else if (this.config.id === 'dificil') {
      // Más defensas iniciales en Difícil: segundo cuartel + 4 guardias (2 veteranos)
      this.cuartelesEnemigos.push(
        this.gestorEntidades.crearCuartel(ex + 1.0, ez + 13.0, 'enemigo', false)
      );
      this._crearSoldadoEnemigo(ex - 13.5, ez + 11.5, 'veterano');
      this._crearSoldadoEnemigo(ex - 6.5, ez + 15.5, 'veterano');
      this._crearSoldadoEnemigo(ex - 11.0, ez + 18.5, 'estandar');
      this._crearSoldadoEnemigo(ex - 1.5, ez + 19.5, 'estandar');
    } else {
      // Normal: 2 guardias iniciales
      this._crearSoldadoEnemigo(ex - 13.0, ez + 11.5, 'estandar');
      this._crearSoldadoEnemigo(ex - 5.0, ez + 14.5, 'estandar');
    }
  }

  _crearSoldadoEnemigo(x, z, perfil = 'estandar') {
    if (perfil === 'explorador') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'enemigo',
        nombreBase: 'Explorador Enemigo',
        hp: 65,
        dano: 8,
        rangoAtaque: 2.8,
        rangoVision: 14.0,
        velocidadMovimiento: 5.5,
      });
    }

    if (perfil === 'veterano') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'enemigo',
        nombreBase: 'Guardia Veterano Enemigo',
        hp: 125,
        dano: 17,
        rangoAtaque: 3.8,
        rangoVision: 15.0,
        velocidadMovimiento: 5.1,
      });
    }

    if (perfil === 'tanque') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'tanque',
        nombreBase: 'Tanque Enemigo',
        hp: 340,
        dano: 55,
        rangoAtaque: 14.0,
        rangoVision: 18.0,
        velocidadMovimiento: 4.4,
        cadenciaAtaque: 1.55,
        esPesada: true,
      });
    }

    if (perfil === 'caza') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'caza',
        nombreBase: 'Caza Enemigo',
        hp: 155,
        dano: 28,
        rangoAtaque: 13.0,
        rangoVision: 22.0,
        velocidadMovimiento: 9.8,
        cadenciaAtaque: 0.9,
        esAerea: true,
      });
    }

    if (perfil === 'dron') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'dron',
        nombreBase: 'Dron Interceptor Enemigo',
        hp: 230,
        dano: 46,
        rangoAtaque: 14.5,
        rangoVision: 24.0,
        velocidadMovimiento: 11.8,
        cadenciaAtaque: 0.95,
        esAerea: true,
      });
    }

    if (perfil === 'mecha') {
      return this.gestorEntidades.crearUnidadMilitar(x, z, {
        bando: 'enemigo',
        subtipo: 'mecha',
        nombreBase: 'Mecha de Asalto Enemigo',
        hp: 480,
        dano: 80,
        rangoAtaque: 15.5,
        rangoVision: 19.5,
        velocidadMovimiento: 4.8,
        cadenciaAtaque: 1.35,
        esPesada: true,
      });
    }

    return this.gestorEntidades.crearUnidadMilitar(x, z, {
      bando: 'enemigo',
      subtipo: 'enemigo',
      nombreBase: 'Soldado Enemigo',
      hp: 100,
      dano: 14,
      rangoAtaque: 3.4,
      rangoVision: 14.5,
      velocidadMovimiento: 5.0,
    });
  }

  obtenerEstadoTemporizador() {
    if (!this._baseActiva()) {
      return { baseActiva: false, enGracia: false, segundos: 0, proximaOleada: 0 };
    }
    const segundos = Math.max(0, Math.ceil(this.tiempoProximaOleada - this.tiempoTranscurrido));
    return {
      baseActiva: true,
      enGracia: this.numeroOleada === 0,
      segundos,
      proximaOleada: this.numeroOleada + 1,
    };
  }

  _obtenerCuartelVivo() {
    return this.cuartelesEnemigos.find((c) => c.vivo) || null;
  }

  _baseActiva() {
    return Boolean(this.gestorEntidades.centroUrbanoEnemigo?.vivo || this._obtenerCuartelVivo());
  }

  actualizar(dt) {
    if (this.combate.partidaTerminada) return;
    if (!this._baseActiva()) return;
    if (!this.gestorEntidades.centroUrbano?.vivo) return;

    this.tiempoTranscurrido += dt;

    if (this.tiempoTranscurrido >= this.tiempoProximaOleada) {
      this._lanzarOleada();
      this.tiempoProximaOleada = this.tiempoTranscurrido + this.config.intervaloOleada;
    }
  }

  /**
   * Composición de oleadas escalada según la dificultad y el tiempo de partida.
   */
  _definirComposicionOleada(numOleada) {
    if (this.config.id === 'facil') {
      if (numOleada === 1) return ['explorador'];
      if (numOleada === 2) return ['explorador', 'estandar'];
      return ['estandar', 'estandar'];
    }

    if (this.config.id === 'dificil') {
      if (numOleada === 1) return ['estandar', 'estandar'];
      if (this.tiempoTranscurrido >= this.config.minutoMechas) {
        return numOleada % 2 === 0
          ? ['mecha', 'tanque', 'dron', 'dron']
          : ['mecha', 'tanque', 'veterano', 'caza'];
      }
      if (this.tiempoTranscurrido >= this.config.minutoTanques) {
        return ['tanque', 'veterano', 'caza', 'caza'];
      }
      // Desde la 3ª oleada ya envía apoyo aéreo
      return numOleada >= 3 ? ['veterano', 'estandar', 'caza'] : ['veterano', 'estandar', 'estandar'];
    }

    // Normal: desde la 3ª oleada incorpora incursiones ocasionales de 1-2 Cazas/Drones rojos
    if (numOleada === 1) return ['explorador'];
    if (numOleada === 2) return ['estandar', 'estandar'];
    if (this.tiempoTranscurrido >= this.config.minutoMechas) {
      return numOleada % 2 === 0
        ? ['mecha', 'tanque', 'dron', 'veterano']
        : ['mecha', 'tanque', 'caza', 'caza'];
    }
    if (this.tiempoTranscurrido >= this.config.minutoTanques) {
      return numOleada % 2 === 0
        ? ['tanque', 'veterano', 'caza']
        : ['tanque', 'tanque', 'caza', 'caza'];
    }
    return numOleada === 3 ? ['estandar', 'estandar', 'caza'] : ['estandar', 'estandar', 'veterano'];
  }

  _lanzarOleada() {
    const edificioOrigen =
      this._obtenerCuartelVivo() || this.gestorEntidades.centroUrbanoEnemigo;

    if (!edificioOrigen || !edificioOrigen.vivo) return;

    const enemigosActuales = this.gestorEntidades.unidadesMilitares.filter(
      (u) => u.vivo && u.bando === 'enemigo'
    ).length;

    const cupoDisponible = Math.max(0, this.config.maxSoldados - enemigosActuales);
    if (cupoDisponible <= 0) return;

    this.numeroOleada += 1;
    const composicion = this._definirComposicionOleada(this.numeroOleada).slice(0, cupoDisponible);
    const escuadron = [];

    for (let i = 0; i < composicion.length; i++) {
      const spawn = this.gestorEntidades.obtenerPuntoSpawnEdificio(
        edificioOrigen,
        this.numeroOleada * 3 + i
      );
      const soldado = this._crearSoldadoEnemigo(spawn.x, spawn.z, composicion[i]);
      escuadron.push(soldado);
    }

    const tieneAereas = escuadron.some((u) => u.esAerea);
    const destinoJugador = this.gestorEntidades.centroUrbano.posicion;
    this.combate.ordenarAtaqueMovimiento(escuadron, destinoJugador);

    const textoOleada =
      this.numeroOleada === 1 && escuadron.length === 1
        ? '¡Un explorador enemigo se aproxima desde el noreste!'
        : tieneAereas
        ? `¡Alerta aérea! Oleada #${this.numeroOleada} con Cazas/Drones enemigos aproximándose.`
        : `¡Oleada enemiga #${this.numeroOleada} (${escuadron.length} tropas) avanzando desde el noreste!`;
    this.notificar?.(textoOleada, 'alert');
  }

  destruir() {
    if (this.plazaEnemigaMesh) {
      this.escena.remove(this.plazaEnemigaMesh);
      this.plazaEnemigaMesh.geometry.dispose();
      this.plazaEnemigaMesh.material.dispose();
      this.plazaEnemigaMesh = null;
    }
    this.cuartelesEnemigos.length = 0;
  }
}
