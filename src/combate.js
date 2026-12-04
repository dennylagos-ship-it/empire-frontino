import * as THREE from 'three';
import { MAPA_LIMITE_JUGABLE } from './niebla.js';
import {
  calcularObjetivoConPuente,
  ajustarPuntoFueraDelAgua,
  obtenerElevacionSuelo,
} from './mapa_nature.js';

export const COSTE_BOMBARDEO_ORO = 150;
export const COOLDOWN_BOMBARDEO = 45;
export const RADIO_BOMBARDEO = 12;
export const DANO_BOMBARDEO = 350;

/**
 * Gestiona combate automático, órdenes de ataque, proyectiles visuales,
 * puntos de vida (HP), barras de vida flotantes y condición de Victoria/Derrota.
 */
export class SistemaCombate {
  constructor({
    escena,
    gestorEntidades,
    audio,
    contenedorBarrasHp,
    alDestruirEntidad,
    alTerminarPartida,
    notificar,
  }) {
    this.escena = escena;
    this.gestorEntidades = gestorEntidades;
    this.audio = audio;
    this.contenedorBarrasHp = contenedorBarrasHp;
    this.alDestruirEntidad = alDestruirEntidad;
    this.alTerminarPartida = alTerminarPartida;
    this.notificar = notificar;

    this.proyectiles = [];
    this.hacesLaser = [];
    this.particulas = [];
    this.bombardeosActivos = [];
    this.enfriamientoBombardeo = 0;
    this.navegacion = null;
    this.barrasDom = new Map();
    this.partidaTerminada = false;

    // Geometrías y materiales compartidos para partículas (máximo rendimiento a 60 FPS)
    this._geoParticulaCubo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    this._geoParticulaEsfera = new THREE.SphereGeometry(0.18, 6, 6);
    this._geoChispa = new THREE.OctahedronGeometry(0.16, 0);
    this._geoPolvo = new THREE.SphereGeometry(0.24, 6, 6);

    this._matExplosionNaranja = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this._matExplosionAmarillo = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    this._matHumoGris = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.78,
    });
    this._matChispaCian = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    this._matChispaRoja = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    this._matChispaNaranja = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    this._matPolvoGris = new THREE.MeshBasicMaterial({
      color: 0xd1d5db,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });

    // Vectores reutilizables
    this._dir = new THREE.Vector3();
    this._sep = new THREE.Vector3();
    this._proy = new THREE.Vector3();
    this._pasoPuente = new THREE.Vector3();
    this._ejeY = new THREE.Vector3(0, 1, 0);
  }

  vincularNavegacion(navegacion) {
    this.navegacion = navegacion;
  }

  /**
   * Genera entre 8 y 14 cubos/esferas de colores naranja, amarillo y humo gris
   * con física balística (gravedad) que se desvanecen en 0.6 segundos.
   */
  crearExplosionParticulas(posicion, esGrande = false, alturaBase = 0.7) {
    const cantidad = esGrande
      ? 12 + Math.floor(Math.random() * 3) // 12-14 partículas
      : 8 + Math.floor(Math.random() * 3); // 8-10 partículas

    const materiales = [
      this._matExplosionNaranja,
      this._matExplosionAmarillo,
      this._matHumoGris,
    ];

    for (let i = 0; i < cantidad; i++) {
      const usarCubo = i % 2 === 0;
      const mat = materiales[i % materiales.length];
      const mesh = new THREE.Mesh(
        usarCubo ? this._geoParticulaCubo : this._geoParticulaEsfera,
        mat
      );

      const escalaBase = (esGrande ? 1.15 : 0.78) + Math.random() * 0.55;
      mesh.scale.setScalar(escalaBase);
      mesh.position.set(
        posicion.x + (Math.random() - 0.5) * (esGrande ? 1.6 : 0.7),
        alturaBase + Math.random() * 0.6,
        posicion.z + (Math.random() - 0.5) * (esGrande ? 1.6 : 0.7)
      );
      this.escena.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const velHoriz = (esGrande ? 3.5 : 2.2) + Math.random() * (esGrande ? 4.8 : 3.2);
      this.particulas.push({
        mesh,
        vx: Math.cos(ang) * velHoriz,
        vy: (esGrande ? 4.8 : 3.4) + Math.random() * 3.8,
        vz: Math.sin(ang) * velHoriz,
        gravedad: 14.5,
        rotSpeed: 4 + Math.random() * 6,
        escalaBase,
        creceAlFinal: false,
        edad: 0,
        duracion: 0.6,
      });
    }
  }

  /**
   * Genera destello + chispas rápidas en el punto de impacto de láseres y proyectiles pesados.
   */
  crearChispasImpacto(posicion, colorHex = 0x22d3ee) {
    const matChispa =
      colorHex === 0xf43f5e || colorHex === 0xef4444
        ? this._matChispaRoja
        : colorHex === 0xf97316 || colorHex === 0xfacc15
        ? this._matChispaNaranja
        : this._matChispaCian;

    // Destello central breve
    const destello = new THREE.Mesh(this._geoParticulaEsfera, matChispa);
    destello.position.copy(posicion);
    destello.scale.setScalar(1.45);
    this.escena.add(destello);
    this.particulas.push({
      mesh: destello,
      vx: 0,
      vy: 0.4,
      vz: 0,
      gravedad: 0,
      rotSpeed: 0,
      escalaBase: 1.45,
      creceAlFinal: false,
      edad: 0,
      duracion: 0.16,
    });

    // 5 chispas saliendo disparadas
    for (let i = 0; i < 5; i++) {
      const chispa = new THREE.Mesh(this._geoChispa, matChispa);
      chispa.position.copy(posicion);
      chispa.scale.setScalar(0.65);
      this.escena.add(chispa);

      const ang = Math.random() * Math.PI * 2;
      const vel = 3.2 + Math.random() * 3.5;
      this.particulas.push({
        mesh: chispa,
        vx: Math.cos(ang) * vel,
        vy: 1.5 + Math.random() * 2.8,
        vz: Math.sin(ang) * vel,
        gravedad: 9.0,
        rotSpeed: 10,
        escalaBase: 0.65,
        creceAlFinal: false,
        edad: 0,
        duracion: 0.24,
      });
    }
  }

  /**
   * Emite partículas sutiles de polvo gris claro detrás de Mechas o Tanques al moverse.
   */
  _emitirPolvoMovimiento(unidad, dt) {
    if (!unidad.enMovimiento || !unidad.mesh.visible) return;
    if (unidad.subtipo !== 'mecha' && unidad.subtipo !== 'tanque') return;

    unidad.temporizadorPolvo = (unidad.temporizadorPolvo || 0) + dt;
    if (unidad.temporizadorPolvo < 0.13) return;
    unidad.temporizadorPolvo = 0;

    const atrasX = -Math.sin(unidad.mesh.rotation.y);
    const atrasZ = -Math.cos(unidad.mesh.rotation.y);
    const lateralX = Math.cos(unidad.mesh.rotation.y);
    const lateralZ = -Math.sin(unidad.mesh.rotation.y);
    const lado = (Math.random() > 0.5 ? 1 : -1) * (unidad.subtipo === 'tanque' ? 0.72 : 0.42);

    const mesh = new THREE.Mesh(this._geoPolvo, this._matPolvoGris);
    mesh.position.set(
      unidad.posicion.x + atrasX * 0.95 + lateralX * lado,
      0.16,
      unidad.posicion.z + atrasZ * 0.95 + lateralZ * lado
    );
    const escalaBase = 0.62 + Math.random() * 0.35;
    mesh.scale.setScalar(escalaBase);
    this.escena.add(mesh);

    this.particulas.push({
      mesh,
      vx: atrasX * 0.6 + (Math.random() - 0.5) * 0.4,
      vy: 0.65 + Math.random() * 0.35,
      vz: atrasZ * 0.6 + (Math.random() - 0.5) * 0.4,
      gravedad: 0,
      rotSpeed: 1.5,
      escalaBase,
      creceAlFinal: true,
      edad: 0,
      duracion: 0.42,
    });
  }

  _actualizarParticulas(dt) {
    for (let i = this.particulas.length - 1; i >= 0; i--) {
      const p = this.particulas[i];
      p.edad += dt;
      const t = p.edad / p.duracion;
      if (t >= 1) {
        this.escena.remove(p.mesh);
        this.particulas.splice(i, 1);
        continue;
      }

      p.vy -= p.gravedad * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vy = Math.abs(p.vy) * 0.32;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }

      if (p.rotSpeed > 0) {
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.y += p.rotSpeed * 0.8 * dt;
      }

      // Desvanecer suavemente por escala (permite compartir materiales en GPU sin overhead)
      const factorEscala = p.creceAlFinal
        ? Math.sin((1 - t) * Math.PI * 0.5) * (0.8 + t * 0.65)
        : Math.max(0.01, 1 - t);
      p.mesh.scale.setScalar(p.escalaBase * factorEscala);
    }
  }

  /**
   * Ordena a una unidad militar moverse a una posición táctica exacta (formación en cuadrícula).
   */
  ordenarMoverIndividual(unidad, puntoDestino) {
    if (!unidad || !unidad.vivo) return;
    unidad.objetivoAtaque = null;
    unidad.estado = 'moviendose';
    unidad.destino = new THREE.Vector3(
      THREE.MathUtils.clamp(puntoDestino.x, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE),
      0,
      THREE.MathUtils.clamp(puntoDestino.z, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE)
    );
  }

  /**
   * Ordena a unidades militares moverse en formación a un punto.
   */
  ordenarMover(unidades, puntoDestino) {
    if (!unidades || unidades.length === 0) return;

    const total = unidades.length;
    const columnas = Math.ceil(Math.sqrt(total));
    const espaciado = 1.65;

    unidades.forEach((u, idx) => {
      if (!u.vivo) return;
      let offsetX = 0;
      let offsetZ = 0;
      if (total > 1) {
        const fila = Math.floor(idx / columnas);
        const col = idx % columnas;
        offsetX = (col - (columnas - 1) / 2) * espaciado;
        offsetZ = (fila - (Math.ceil(total / columnas) - 1) / 2) * espaciado;
      }

      u.objetivoAtaque = null;
      u.estado = 'moviendose';
      u.destino = new THREE.Vector3(
        THREE.MathUtils.clamp(puntoDestino.x + offsetX, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE),
        0,
        THREE.MathUtils.clamp(puntoDestino.z + offsetZ, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE)
      );
    });
  }

  /**
   * Ordena a unidades militares avanzar atacando a cualquier enemigo en su camino.
   */
  ordenarAtaqueMovimiento(unidades, puntoDestino) {
    if (!unidades || unidades.length === 0) return;
    unidades.forEach((u, idx) => {
      if (!u.vivo) return;
      const offsetX = ((idx % 3) - 1) * 1.6;
      const offsetZ = (Math.floor(idx / 3) - 0.5) * 1.6;
      u.objetivoAtaque = null;
      u.estado = 'ataque_movimiento';
      u.destino = new THREE.Vector3(
        THREE.MathUtils.clamp(puntoDestino.x + offsetX, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE),
        0,
        THREE.MathUtils.clamp(puntoDestino.z + offsetZ, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE)
      );
    });
  }

  /**
   * Ordena a unidades militares enfocar su ataque en un enemigo específico (clic derecho).
   */
  ordenarAtacar(unidades, objetivo) {
    if (!unidades || unidades.length === 0 || !objetivo || !objetivo.vivo) return;
    for (const u of unidades) {
      if (!u.vivo) continue;
      u.objetivoAtaque = objetivo;
      u.destino = null;
      u.estado = 'atacando';
    }
  }

  /**
   * Detiene inmediatamente movimiento y combate actual de las unidades militares (atajo tecla S).
   */
  detenerUnidades(unidades) {
    if (!unidades) return;
    for (const u of unidades) {
      if (!u.vivo) continue;
      u.objetivoAtaque = null;
      u.destino = null;
      u.estado = 'inactivo';
      u.modelo.position.y = 0;
      u.modelo.rotation.x = 0;
    }
  }

  _puedeAtacarObjetivo(atacante, objetivo) {
    if (!objetivo || !objetivo.vivo) return false;
    if (!objetivo.esAerea) return true;

    // A objetivos aéreos les pueden disparar: Torres, unidades aéreas, Infantería, Cibernéticos, Mechas y Soldados Enemigos
    if (atacante.tipo === 'torre' || atacante.esAerea) return true;
    return (
      atacante.subtipo === 'infanteria' ||
      atacante.subtipo === 'cibernetico' ||
      atacante.subtipo === 'mecha' ||
      atacante.subtipo === 'enemigo'
    );
  }

  /**
   * Busca el enemigo vivo más cercano dentro del rango de visión de una unidad o torre.
   */
  _buscarEnemigoCercano(unidad, radioBusqueda) {
    const bandoEnemigo = unidad.bando === 'jugador' ? 'enemigo' : 'jugador';
    const candidatos = this.gestorEntidades.obtenerEntidadesConVida();

    let mejor = null;
    let mejorDistSq = Infinity;

    for (const c of candidatos) {
      if (!c.vivo || c.bando !== bandoEnemigo) continue;
      if (!this._puedeAtacarObjetivo(unidad, c)) continue;
      const dx = c.posicion.x - unidad.posicion.x;
      const dz = c.posicion.z - unidad.posicion.z;
      const distSq = dx * dx + dz * dz;
      const rangoEfectivo = radioBusqueda + c.radio;

      if (distSq <= rangoEfectivo * rangoEfectivo && distSq < mejorDistSq) {
        mejorDistSq = distSq;
        mejor = c;
      }
    }

    return mejor;
  }

  /**
   * Crea un haz láser instantáneo (usado por Torres de Vigilancia de Época III).
   */
  _dispararLaserInstantaneo(origen, objetivo, dano, color = 0x22d3ee) {
    const meta = objetivo.posicion.clone();
    meta.y += objetivo.esAerea ? objetivo.alturaVuelo : objetivo.esEdificio ? 1.6 : 1.0;

    const delta = meta.clone().sub(origen);
    const longitud = Math.max(0.2, delta.length());
    const puntoMedio = origen.clone().add(meta).multiplyScalar(0.5);

    const geo = new THREE.CylinderGeometry(0.09, 0.09, longitud, 6);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const haz = new THREE.Mesh(geo, mat);
    haz.position.copy(puntoMedio);
    haz.quaternion.setFromUnitVectors(this._ejeY, delta.normalize());
    this.escena.add(haz);

    this.hacesLaser.push({ mesh: haz, edad: 0, duracion: 0.17 });
    this.gestorEntidades.crearPulsoImpacto(meta, color, 1.35, 0.25);

    if (objetivo.mesh?.visible) {
      this.crearChispasImpacto(meta, color);
      this.audio?.reproducirDisparo('laser_torre');
    }
    this.aplicarDano(objetivo, dano);
  }

  /**
   * Dispara un proyectil visual 3D (flecha, obús, proyectil parabólico o rayo láser) hacia el objetivo.
   */
  _dispararProyectil(atacante, objetivo) {
    const origen = atacante.posicion.clone();
    if (atacante.tipo === 'torre') {
      origen.y += atacante.tipoProyectil === 'laser_torre' ? 6.75 : atacante.tipoProyectil === 'torreta' ? 6.45 : 5.55;
    } else if (atacante.esAerea) {
      origen.y += atacante.alturaVuelo - 0.15;
    } else if (atacante.subtipo === 'mecha') {
      origen.y += 1.98;
    } else if (atacante.subtipo === 'catapulta') {
      origen.y += 1.95;
    } else if (atacante.subtipo === 'tanque') {
      origen.y += 1.35;
    } else {
      origen.y += 1.25;
    }

    // Torres de Vigilancia de Época III disparan rayos láser instantáneos
    if (atacante.tipo === 'torre' && atacante.tipoProyectil === 'laser_torre') {
      this._dispararLaserInstantaneo(origen, objetivo, atacante.dano, 0x22d3ee);
      return;
    }

    const meta = objetivo.posicion.clone();
    meta.y += objetivo.esAerea ? objetivo.alturaVuelo : objetivo.esEdificio ? 1.6 : 1.0;

    let mesh;
    let velocidad = 26;
    let colorImpacto = 0x38bdf8;
    let tipoSonido = 'normal';
    let parabolico = false;
    let alturaArco = 0;

    if (atacante.tipo === 'torre') {
      if (atacante.tipoProyectil === 'torreta') {
        const geo = new THREE.CylinderGeometry(0.075, 0.075, 1.35, 6);
        const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        mesh = new THREE.Mesh(geo, mat);
        mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
        velocidad = 44;
        colorImpacto = 0x38bdf8;
        tipoSonido = 'torreta';
      } else {
        const geo = new THREE.CylinderGeometry(0.035, 0.06, 1.15, 6);
        const mat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
        mesh = new THREE.Mesh(geo, mat);
        mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
        velocidad = 34;
        colorImpacto = 0xfacc15;
        tipoSonido = 'flecha';
      }
    } else if (atacante.subtipo === 'caza') {
      // Ráfaga aérea rápida del Caza de Combate
      const colorCaza = atacante.bando === 'enemigo' ? 0xff453a : 0xfde047;
      const geo = new THREE.CylinderGeometry(0.06, 0.06, 1.45, 6);
      const mat = new THREE.MeshBasicMaterial({ color: colorCaza });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 48;
      colorImpacto = colorCaza;
      tipoSonido = 'infanteria';
    } else if (atacante.subtipo === 'dron') {
      // Rayo de plasma aire-tierra del Interceptor Láser
      const colorDron = atacante.bando === 'enemigo' ? 0xf43f5e : 0x22d3ee;
      const geo = new THREE.CylinderGeometry(0.095, 0.095, 2.1, 6);
      const mat = new THREE.MeshBasicMaterial({ color: colorDron });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 56;
      colorImpacto = colorDron;
      tipoSonido = 'laser_mecha';
    } else if (atacante.subtipo === 'catapulta') {
      // Proyectil parabólico grande de roca
      const geo = new THREE.DodecahedronGeometry(0.42, 0);
      const mat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
      mesh = new THREE.Mesh(geo, mat);
      velocidad = 16.5;
      colorImpacto = 0xf97316;
      tipoSonido = 'catapulta';
      parabolico = true;
      alturaArco = Math.min(9.5, Math.max(4.0, origen.distanceTo(meta) * 0.42));
    } else if (atacante.subtipo === 'tanque') {
      // Obús pesado de tanque
      const geo = new THREE.SphereGeometry(0.24, 8, 8);
      const mat = new THREE.MeshBasicMaterial({
        color: atacante.bando === 'enemigo' ? 0xff453a : 0xf59e0b,
      });
      mesh = new THREE.Mesh(geo, mat);
      velocidad = 32;
      colorImpacto = 0xf97316;
      tipoSonido = 'tanque';
    } else if (atacante.subtipo === 'mecha') {
      // Rayo láser de plasma cian/neón (jugador) o carmesí neón (enemigo)
      const colorLaser = atacante.bando === 'enemigo' ? 0xf43f5e : 0x22d3ee;
      const geo = new THREE.CylinderGeometry(0.11, 0.11, 2.2, 6);
      const mat = new THREE.MeshBasicMaterial({ color: colorLaser });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 52;
      colorImpacto = colorLaser;
      tipoSonido = 'laser_mecha';
    } else if (atacante.subtipo === 'cibernetico') {
      const geo = new THREE.CylinderGeometry(0.065, 0.065, 1.35, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 44;
      colorImpacto = 0x22d3ee;
      tipoSonido = 'cibernetico';
    } else if (atacante.bando === 'enemigo') {
      const geo = new THREE.SphereGeometry(0.18, 8, 8);
      const mat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      mesh = new THREE.Mesh(geo, mat);
      velocidad = 24;
      colorImpacto = 0xef4444;
      tipoSonido = 'normal';
    } else if (atacante.subtipo === 'explorador') {
      const geo = new THREE.SphereGeometry(0.12, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
      mesh = new THREE.Mesh(geo, mat);
      velocidad = 28;
      colorImpacto = 0x2dd4bf;
      tipoSonido = 'flecha';
    } else if (atacante.subtipo === 'infanteria') {
      const geo = new THREE.CylinderGeometry(0.06, 0.06, 1.05, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 36;
      colorImpacto = 0x38bdf8;
      tipoSonido = 'infanteria';
    } else {
      const geo = new THREE.CylinderGeometry(0.05, 0.09, 0.72, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0x93c5fd });
      mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(this._ejeY, meta.clone().sub(origen).normalize());
      velocidad = 26;
      colorImpacto = 0x93c5fd;
      tipoSonido = 'normal';
    }

    mesh.position.copy(origen);
    mesh.visible = Boolean(atacante.mesh?.visible || objetivo.mesh?.visible);
    this.escena.add(mesh);

    if (mesh.visible) {
      this.audio?.reproducirDisparo(tipoSonido);
    }

    const distanciaTotal = Math.max(0.5, origen.distanceTo(meta));
    this.proyectiles.push({
      mesh,
      posicion: mesh.position,
      origen: origen.clone(),
      objetivo,
      ultimaPosObjetivo: meta,
      dano: atacante.dano,
      velocidad,
      colorImpacto,
      parabolico,
      alturaArco,
      progreso: 0,
      duracionVuelo: distanciaTotal / velocidad,
      esPesado: atacante.esPesada,
    });
  }

  /**
   * Aplica daño a una unidad o edificio y evalúa su destrucción / victoria / derrota.
   */
  aplicarDano(objetivo, cantidad) {
    if (!objetivo || !objetivo.vivo || this.partidaTerminada) return;

    objetivo.hp = Math.max(0, objetivo.hp - cantidad);

    if (objetivo.hp <= 0) {
      const esTcEnemigo = objetivo === this.gestorEntidades.centroUrbanoEnemigo;
      const esTcJugador = objetivo === this.gestorEntidades.centroUrbano;
      const eraVisible = Boolean(objetivo.mesh?.visible);

      if (eraVisible) {
        const esGrande = Boolean(objetivo.esEdificio || objetivo.esPesada || objetivo.esAerea);
        const alturaExp = objetivo.esAerea ? objetivo.alturaVuelo : esGrande ? 1.1 : 0.7;
        this.crearExplosionParticulas(objetivo.posicion, esGrande, alturaExp);
        this.audio?.reproducirExplosion(esGrande);
      }

      this.gestorEntidades.eliminarEntidad(objetivo);
      this._eliminarBarraHp(objetivo.id);
      this.alDestruirEntidad?.(objetivo);

      if (esTcEnemigo) {
        this.partidaTerminada = true;
        this.alTerminarPartida?.('victoria');
      } else if (
        objetivo.tipo === 'centro_urbano' &&
        objetivo.bando === 'jugador' &&
        !this.gestorEntidades.centrosUrbanosJugador.some((tc) => tc.vivo)
      ) {
        this.partidaTerminada = true;
        this.alTerminarPartida?.('derrota');
      } else if (objetivo.esEdificio) {
        this.notificar?.(`${objetivo.nombre} ha sido destruido.`, objetivo.bando === 'jugador' ? 'alert' : 'info');
      }
    }
  }

  /**
   * Poder Especial de Época III: desciende un haz láser orbital gigante que provoca una
   * explosión masiva de radio 12 con 350 de daño en área a enemigos y edificios enemigos.
   */
  ejecutarBombardeoOrbital(punto) {
    if (!punto || this.partidaTerminada) return 0;

    this.enfriamientoBombardeo = COOLDOWN_BOMBARDEO;
    const ySuelo = obtenerElevacionSuelo(punto.x, punto.z);
    const origenImpacto = new THREE.Vector3(punto.x, ySuelo, punto.z);

    // 1. Haz láser orbital gigante descendiendo desde el cielo
    const alturaHaz = 90;
    const grupoHaz = new THREE.Group();
    grupoHaz.position.set(punto.x, ySuelo, punto.z);

    const matExterior = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hazExterior = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.6, alturaHaz, 18, 1, true),
      matExterior
    );
    hazExterior.position.y = alturaHaz * 0.5;
    grupoHaz.add(hazExterior);

    const matNucleo = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const hazNucleo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 1.0, alturaHaz, 14),
      matNucleo
    );
    hazNucleo.position.y = alturaHaz * 0.5;
    grupoHaz.add(hazNucleo);

    // 2. Onda expansiva en el suelo + domo energético de detonación
    const matOnda = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const onda = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 42), matOnda);
    onda.rotation.x = -Math.PI / 2;
    onda.position.y = 0.22;
    onda.scale.setScalar(1.5);
    grupoHaz.add(onda);

    const matDomo = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const domo = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), matDomo);
    domo.position.y = 0.4;
    domo.scale.setScalar(1.2);
    grupoHaz.add(domo);

    // Empieza arriba en el cielo y cae en ~0.22s
    grupoHaz.position.y = ySuelo + 60;
    this.escena.add(grupoHaz);

    this.bombardeosActivos.push({
      grupo: grupoHaz,
      hazExterior,
      hazNucleo,
      onda,
      domo,
      yBase: ySuelo,
      edad: 0,
      duracion: 1.55,
    });

    // 3. Partículas masivas de explosión y chispas en toda el área de impacto
    this.crearExplosionParticulas(origenImpacto, true, ySuelo + 0.9);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const dist = 3.5 + Math.random() * 5.5;
      const posExtra = new THREE.Vector3(
        punto.x + Math.cos(ang) * dist,
        obtenerElevacionSuelo(punto.x + Math.cos(ang) * dist, punto.z + Math.sin(ang) * dist) + 0.8,
        punto.z + Math.sin(ang) * dist
      );
      this.crearChispasImpacto(posExtra, i % 2 === 0 ? 0x22d3ee : 0xfacc15);
    }
    this.gestorEntidades.crearPulsoImpacto(origenImpacto, 0x00f0ff, RADIO_BOMBARDEO * 0.95, 0.9);
    this.audio?.reproducirBombardeoOrbital();

    // 4. Daño masivo en área (350 HP en radio 12) a todas las unidades y edificios enemigos
    const candidatos = [...this.gestorEntidades.obtenerEntidadesConVida()];
    let alcanzados = 0;
    for (const c of candidatos) {
      if (!c.vivo || c.bando !== 'enemigo') continue;
      const dx = c.posicion.x - punto.x;
      const dz = c.posicion.z - punto.z;
      const radioEfectivo = RADIO_BOMBARDEO + (c.radio || 0);
      if (dx * dx + dz * dz <= radioEfectivo * radioEfectivo) {
        alcanzados++;
        this.aplicarDano(c, DANO_BOMBARDEO);
      }
    }

    this.notificar?.(
      alcanzados > 0
        ? `🛰️ ¡Bombardeo Orbital impactó! ${alcanzados} ${alcanzados === 1 ? 'objetivo enemigo alcanzado' : 'objetivos enemigos alcanzados'} (-${DANO_BOMBARDEO} HP).`
        : '🛰️ ¡Bombardeo Orbital detonado en la zona objetivo!',
      'epoch'
    );

    return alcanzados;
  }

  _actualizarBombardeosOrbitales(dt) {
    if (this.enfriamientoBombardeo > 0) {
      this.enfriamientoBombardeo = Math.max(0, this.enfriamientoBombardeo - dt);
    }

    for (let i = this.bombardeosActivos.length - 1; i >= 0; i--) {
      const b = this.bombardeosActivos[i];
      b.edad += dt;
      const t = b.edad / b.duracion;
      if (t >= 1) {
        this.escena.remove(b.grupo);
        b.grupo.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) obj.material.dispose();
        });
        this.bombardeosActivos.splice(i, 1);
        continue;
      }

      // Fase de descenso ultrarrápido del haz (0 -> 0.16s)
      if (b.edad < 0.16) {
        const k = b.edad / 0.16;
        b.grupo.position.y = b.yBase + (1 - k) * 60;
      } else {
        b.grupo.position.y = b.yBase;
      }

      // Expansión de la onda expansiva hasta radio 12.5
      const tExp = Math.min(1, Math.max(0, (b.edad - 0.1) / 1.15));
      const escalaOnda = 1.5 + tExp * (RADIO_BOMBARDEO - 0.5);
      b.onda.scale.setScalar(escalaOnda);
      b.onda.material.opacity = Math.max(0, (1 - tExp) * 0.92);

      // Domo luminoso que se expande y disipa
      b.domo.scale.setScalar(1.4 + tExp * (RADIO_BOMBARDEO * 0.75));
      b.domo.material.opacity = Math.max(0, (1 - tExp) * 0.48);

      // Desvanecimiento del haz vertical
      const fadeHaz = Math.max(0, 1 - Math.max(0, (t - 0.28) / 0.72));
      b.hazExterior.material.opacity = 0.72 * fadeHaz;
      b.hazNucleo.material.opacity = 0.96 * fadeHaz;
      const pulsoAncho = 1 + Math.sin(b.edad * 38) * 0.12;
      b.hazExterior.scale.set(pulsoAncho * (0.4 + 0.6 * fadeHaz), 1, pulsoAncho * (0.4 + 0.6 * fadeHaz));
      b.hazNucleo.scale.set(0.35 + 0.65 * fadeHaz, 1, 0.35 + 0.65 * fadeHaz);
    }
  }

  actualizar(dt) {
    this._actualizarProyectiles(dt);
    this._actualizarParticulas(dt);
    this._actualizarBombardeosOrbitales(dt);
    if (this.partidaTerminada) return;

    const militares = this.gestorEntidades.unidadesMilitares;

    for (let i = 0; i < militares.length; i++) {
      const u = militares[i];
      if (!u.vivo) continue;

      u.enMovimiento = false;

      if (u.enfriamientoAtaque > 0) {
        u.enfriamientoAtaque = Math.max(0, u.enfriamientoAtaque - dt);
      }

      if (u.objetivoAtaque && !u.objetivoAtaque.vivo) {
        u.objetivoAtaque = null;
        if (u.estado === 'atacando') {
          u.estado = u.destino ? 'ataque_movimiento' : 'inactivo';
        }
      }

      if (!u.objetivoAtaque && (u.estado === 'inactivo' || u.estado === 'ataque_movimiento')) {
        const enemigo = this._buscarEnemigoCercano(u, u.rangoVision);
        if (enemigo) {
          u.objetivoAtaque = enemigo;
        }
      }

      // 1. Si tiene un objetivo enemigo, acercarse o disparar
      if (u.objetivoAtaque && u.objetivoAtaque.vivo) {
        const obj = u.objetivoAtaque;
        const dist = u.posicion.distanceTo(obj.posicion);
        const alcanceEfectivo = u.rangoAtaque + obj.radio;

        if (dist > alcanceEfectivo) {
          this._moverHacia(u, obj.posicion, dt);
          u.enMovimiento = true;
          this._emitirPolvoMovimiento(u, dt);
        } else {
          // En rango de ataque: las torretas de Mecha/Tanque/Catapulta rotan suavemente
          // en actualizarAnimacionesUnidades; la infantería gira directamente al objetivo.
          const torreta = u.mesh.userData.torreta;
          let alineado = true;
          if (torreta) {
            const dx = obj.posicion.x - u.posicion.x;
            const dz = obj.posicion.z - u.posicion.z;
            const angObjetivo = Math.atan2(dx, dz) - u.mesh.rotation.y;
            let diff = ((angObjetivo - torreta.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
            if (diff < -Math.PI) diff += Math.PI * 2;
            alineado = Math.abs(diff) < 0.35;
          } else {
            this._mirarHacia(u, obj.posicion);
          }

          if (u.enfriamientoAtaque <= 0 && alineado) {
            this._dispararProyectil(u, obj);
            u.enfriamientoAtaque = u.cadenciaAtaque;
            u.retrocesoDisparo = 1.0;
          }
        }
        continue;
      }

      // 2. Movimiento normal o ataque-movimiento hacia un destino
      if ((u.estado === 'moviendose' || u.estado === 'ataque_movimiento') && u.destino) {
        const llego = this._moverHacia(u, u.destino, dt);
        if (llego) {
          u.destino = null;
          u.estado = 'inactivo';
          u.enMovimiento = false;
        } else {
          u.enMovimiento = true;
          this._emitirPolvoMovimiento(u, dt);
        }
        continue;
      }
    }

    this._aplicarSeparacionMilitares(militares, dt);
    this._actualizarTorres(dt);
  }

  /**
   * Disparo defensivo automático de las Torres de Vigilancia operativas.
   */
  _actualizarTorres(dt) {
    const torres = this.gestorEntidades.torres;
    for (let i = 0; i < torres.length; i++) {
      const t = torres[i];
      if (!t.vivo || t.enConstruccion) continue;

      if (t.enfriamientoAtaque > 0) {
        t.enfriamientoAtaque = Math.max(0, t.enfriamientoAtaque - dt);
      }

      // Verificar si el objetivo actual sigue vivo y dentro del rango
      if (t.objetivoAtaque) {
        const obj = t.objetivoAtaque;
        const fueraDeRango =
          !obj.vivo || t.posicion.distanceTo(obj.posicion) > t.rangoAtaque + obj.radio;
        if (fueraDeRango) {
          t.objetivoAtaque = null;
        }
      }

      if (!t.objetivoAtaque) {
        t.objetivoAtaque = this._buscarEnemigoCercano(t, t.rangoAtaque);
      }

      if (t.objetivoAtaque && t.objetivoAtaque.vivo) {
        // Girar la torreta / balista (Época I, II o III) hacia el blanco
        const modeloTorreta = t.modeloEpoca3?.visible
          ? t.modeloEpoca3
          : t.modeloEpoca2?.visible
          ? t.modeloEpoca2
          : t.modeloEpoca1?.visible
          ? t.modeloEpoca1
          : null;
        if (modeloTorreta) {
          const torreta = modeloTorreta.getObjectByName('torretaGiratoria');
          if (torreta) {
            const dx = t.objetivoAtaque.posicion.x - t.posicion.x;
            const dz = t.objetivoAtaque.posicion.z - t.posicion.z;
            torreta.rotation.y = Math.atan2(dx, dz);
          }
        }

        if (t.enfriamientoAtaque <= 0) {
          this._dispararProyectil(t, t.objetivoAtaque);
          t.enfriamientoAtaque = t.cadenciaAtaque;
        }
      }
    }
  }

  _actualizarProyectiles(dt) {
    // Actualizar haces láser instantáneos (fade-out rápido)
    for (let i = this.hacesLaser.length - 1; i >= 0; i--) {
      const h = this.hacesLaser[i];
      h.edad += dt;
      const pct = h.edad / h.duracion;
      if (pct >= 1) {
        this.escena.remove(h.mesh);
        h.mesh.geometry.dispose();
        h.mesh.material.dispose();
        this.hacesLaser.splice(i, 1);
      } else {
        h.mesh.material.opacity = (1 - pct) * 0.95;
      }
    }

    // Actualizar proyectiles móviles y parabólicos
    for (let i = this.proyectiles.length - 1; i >= 0; i--) {
      const p = this.proyectiles[i];

      if (p.objetivo && p.objetivo.vivo) {
        p.ultimaPosObjetivo.copy(p.objetivo.posicion);
        p.ultimaPosObjetivo.y += p.objetivo.esAerea
          ? p.objetivo.alturaVuelo
          : p.objetivo.esEdificio
          ? 1.6
          : 1.0;
      }

      if (p.parabolico) {
        p.progreso += dt / Math.max(0.25, p.duracionVuelo);
        if (p.progreso >= 1) {
          if (p.objetivo && p.objetivo.vivo) {
            this.aplicarDano(p.objetivo, p.dano);
          }
          this.gestorEntidades.crearPulsoImpacto(p.ultimaPosObjetivo, p.colorImpacto, 2.2, 0.35);
          if (p.mesh.visible) {
            this.crearChispasImpacto(p.ultimaPosObjetivo, p.colorImpacto);
            this.audio?.reproducirExplosion(false);
          }
          this.escena.remove(p.mesh);
          p.mesh.geometry.dispose();
          p.mesh.material.dispose();
          this.proyectiles.splice(i, 1);
        } else {
          const t = p.progreso;
          p.posicion.lerpVectors(p.origen, p.ultimaPosObjetivo, t);
          p.posicion.y += 4 * p.alturaArco * t * (1 - t);
          p.mesh.rotation.x += dt * 7;
          p.mesh.rotation.z += dt * 5;
        }
        continue;
      }

      this._dir.subVectors(p.ultimaPosObjetivo, p.posicion);
      const dist = this._dir.length();
      const paso = p.velocidad * dt;

      if (dist <= paso + 0.25) {
        if (p.objetivo && p.objetivo.vivo) {
          this.aplicarDano(p.objetivo, p.dano);
        }
        if (p.mesh.visible && (p.esPesado || p.colorImpacto === 0x22d3ee || p.colorImpacto === 0xf43f5e)) {
          this.crearChispasImpacto(p.ultimaPosObjetivo, p.colorImpacto);
        }
        this.gestorEntidades.crearPulsoImpacto(
          p.ultimaPosObjetivo,
          p.colorImpacto,
          p.esPesado ? 1.8 : 0.95,
          p.esPesado ? 0.3 : 0.22
        );

        this.escena.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.proyectiles.splice(i, 1);
      } else {
        this._dir.normalize();
        p.posicion.addScaledVector(this._dir, paso);
      }
    }
  }

  _moverHacia(unidad, destino, dt) {
    let metaActual = destino;
    let esWaypointIntermedio = false;

    // Unidades aéreas (Cazas y Drones) omiten A* y vuelan en línea recta por encima de todo
    if (!unidad.esAerea) {
      if (destino === unidad.destino) {
        ajustarPuntoFueraDelAgua(destino, 0.8);
      }

      if (this.navegacion) {
        const necesitaRuta =
          !unidad.rutaWaypoints ||
          unidad.rutaWaypoints.length === 0 ||
          !unidad.rutaDestinoFinal ||
          unidad.rutaDestinoFinal.distanceToSquared(destino) > 9.0 ||
          unidad.rutaVersionMapa !== this.navegacion.versionMapa;

        if (necesitaRuta) {
          this.navegacion.asignarRutaUnidad(unidad, destino);
        }

        if (unidad.rutaWaypoints && unidad.rutaWaypoints.length > 0) {
          metaActual = unidad.rutaWaypoints[0];
          esWaypointIntermedio = unidad.rutaWaypoints.length > 1;
        }
      } else {
        const usandoPuente = calcularObjetivoConPuente(unidad.posicion, destino, this._pasoPuente);
        if (usandoPuente) {
          metaActual = this._pasoPuente;
          esWaypointIntermedio = true;
        }
      }
    }

    this._dir.subVectors(metaActual, unidad.posicion);
    this._dir.y = 0;
    const distancia = this._dir.length();

    if (distancia <= (esWaypointIntermedio ? 1.25 : 0.25)) {
      if (esWaypointIntermedio && unidad.rutaWaypoints?.length > 1) {
        unidad.rutaWaypoints.shift();
        return false;
      }
      unidad.rutaWaypoints = [];
      return !esWaypointIntermedio;
    }

    const paso = Math.min(distancia, unidad.velocidadMovimiento * dt);
    this._dir.normalize();
    unidad.posicion.addScaledVector(this._dir, paso);
    if (!unidad.esAerea) {
      ajustarPuntoFueraDelAgua(unidad.posicion, 0.55);
      const bloqueador = this.gestorEntidades.aplicarColisionFortificaciones(unidad);
      if (bloqueador && bloqueador.bando !== unidad.bando) {
        unidad.objetivoAtaque = bloqueador;
      }

      // Seguro anti-atasco: si en 1.2s no avanzó al menos 0.5u, impulso lateral y recálculo A*
      if (!unidad.antiAtascoPos) {
        unidad.antiAtascoPos = unidad.posicion.clone();
        unidad.antiAtascoTiempo = 0;
      } else {
        unidad.antiAtascoTiempo = (unidad.antiAtascoTiempo || 0) + dt;
        if (unidad.antiAtascoTiempo >= 1.2) {
          if (unidad.posicion.distanceTo(unidad.antiAtascoPos) < 0.5) {
            const lado = Math.random() > 0.5 ? 1 : -1;
            unidad.posicion.x += -this._dir.z * lado * 0.9;
            unidad.posicion.z += this._dir.x * lado * 0.9;
            this.navegacion?.asignarRutaUnidad(unidad, destino);
          }
          unidad.antiAtascoPos.copy(unidad.posicion);
          unidad.antiAtascoTiempo = 0;
        }
      }
    }

    const angObjetivo = Math.atan2(this._dir.x, this._dir.z);
    if (unidad.esAerea) {
      // Giro aerodinámico suave con inclinación lateral (roll) proporcional al viraje
      let diff = ((angObjetivo - unidad.mesh.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      unidad.mesh.rotation.y += diff * Math.min(1, dt * 6.5);
      const rollObjetivo = THREE.MathUtils.clamp(-diff * 1.45, -0.58, 0.58);
      unidad.rollActual = THREE.MathUtils.lerp(unidad.rollActual || 0, rollObjetivo, Math.min(1, dt * 8));
    } else {
      unidad.mesh.rotation.y = angObjetivo;
    }

    if (!esWaypointIntermedio && distancia - paso <= 0.25) {
      unidad.rutaWaypoints = [];
      return true;
    }
    return false;
  }

  _mirarHacia(unidad, punto) {
    const dx = punto.x - unidad.posicion.x;
    const dz = punto.z - unidad.posicion.z;
    if (dx * dx + dz * dz > 0.0001) {
      unidad.mesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  _aplicarSeparacionMilitares(militares, dt) {
    // Las unidades aliadas usan gestorEntidades.aplicarSeparacionAliada(dt);
    // aquí mantenemos la separación entre unidades enemigas.
    const distMinima = 1.6;
    for (let i = 0; i < militares.length; i++) {
      const a = militares[i];
      if (!a.vivo || a.bando !== 'enemigo') continue;
      for (let j = i + 1; j < militares.length; j++) {
        const b = militares[j];
        if (!b.vivo || b.bando !== 'enemigo') continue;
        if (Boolean(a.esAerea) !== Boolean(b.esAerea)) continue;
        this._sep.subVectors(a.posicion, b.posicion);
        this._sep.y = 0;
        const d = this._sep.length();

        if (d > 0.0001 && d < distMinima) {
          const empuje = ((distMinima - d) / distMinima) * 2.8 * dt;
          this._sep.normalize();
          a.posicion.addScaledVector(this._sep, empuje);
          b.posicion.addScaledVector(this._sep, -empuje);
          if (!a.esAerea) {
            ajustarPuntoFueraDelAgua(a.posicion, 0.5);
            this.gestorEntidades.aplicarColisionFortificaciones(a);
          }
          if (!b.esAerea) {
            ajustarPuntoFueraDelAgua(b.posicion, 0.5);
            this.gestorEntidades.aplicarColisionFortificaciones(b);
          }
        }
      }
    }
  }

  /**
   * Proyecta y actualiza las barras de vida flotantes encima de unidades/edificios dañados o seleccionados.
   */
  actualizarBarrasVida(camara, anchoPantalla, altoPantalla) {
    const entidades = this.gestorEntidades.obtenerEntidadesConVida();
    const idsActivos = new Set();

    for (const e of entidades) {
      if (!e.mesh?.visible) continue;
      const debeMostrar = e.seleccionado || e.hp < e.maxHp || e.enConstruccion;
      if (!debeMostrar) continue;

      this._proy.copy(e.posicion);
      this._proy.y += e.alturaBarraHp || 2.2;
      this._proy.project(camara);

      // Ocultar si está detrás de la cámara o fuera de pantalla
      if (this._proy.z > 1 || Math.abs(this._proy.x) > 1.15 || Math.abs(this._proy.y) > 1.15) {
        continue;
      }

      idsActivos.add(e.id);
      let barra = this.barrasDom.get(e.id);
      if (!barra) {
        const wrapper = document.createElement('div');
        wrapper.className = e.esEdificio ? 'hp-bar-float building' : 'hp-bar-float';
        const fill = document.createElement('div');
        fill.className = 'hp-bar-fill';
        wrapper.appendChild(fill);
        this.contenedorBarrasHp.appendChild(wrapper);
        barra = { wrapper, fill };
        this.barrasDom.set(e.id, barra);
      }

      const x = (this._proy.x * 0.5 + 0.5) * anchoPantalla;
      const y = (-this._proy.y * 0.5 + 0.5) * altoPantalla;
      const anchoBarra = e.esEdificio ? 72 : 44;

      barra.wrapper.style.transform = `translate3d(${Math.round(x - anchoBarra / 2)}px, ${Math.round(y)}px, 0)`;

      const pct = e.enConstruccion
        ? Math.max(4, Math.round((e.progresoConstruccion / e.tiempoConstruccion) * 100))
        : Math.max(0, Math.round((e.hp / e.maxHp) * 100));

      barra.fill.style.width = `${pct}%`;
      barra.fill.classList.toggle('enemy', e.bando === 'enemigo');
      barra.fill.classList.toggle('construction', Boolean(e.enConstruccion));
    }

    // Remover barras que ya no deben mostrarse
    for (const [id, barra] of this.barrasDom.entries()) {
      if (!idsActivos.has(id)) {
        barra.wrapper.remove();
        this.barrasDom.delete(id);
      }
    }
  }

  _eliminarBarraHp(id) {
    const barra = this.barrasDom.get(id);
    if (barra) {
      barra.wrapper.remove();
      this.barrasDom.delete(id);
    }
  }

  /**
   * Limpia proyectiles, láseres, partículas, materiales compartidos y barras HP del DOM.
   */
  destruir() {
    for (const p of this.proyectiles) {
      this.escena.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.proyectiles.length = 0;

    for (const h of this.hacesLaser) {
      this.escena.remove(h.mesh);
      h.mesh.geometry.dispose();
      h.mesh.material.dispose();
    }
    this.hacesLaser.length = 0;

    for (const pt of this.particulas) {
      this.escena.remove(pt.mesh);
    }
    this.particulas.length = 0;

    for (const b of this.bombardeosActivos) {
      this.escena.remove(b.grupo);
      b.grupo.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    }
    this.bombardeosActivos.length = 0;
    this.enfriamientoBombardeo = 0;

    // Liberar geometrías y materiales compartidos de partículas
    this._geoParticulaCubo.dispose();
    this._geoParticulaEsfera.dispose();
    this._geoChispa.dispose();
    this._geoPolvo.dispose();
    this._matExplosionNaranja.dispose();
    this._matExplosionAmarillo.dispose();
    this._matHumoGris.dispose();
    this._matChispaCian.dispose();
    this._matChispaRoja.dispose();
    this._matChispaNaranja.dispose();
    this._matPolvoGris.dispose();

    for (const barra of this.barrasDom.values()) {
      barra.wrapper.remove();
    }
    this.barrasDom.clear();
  }
}
