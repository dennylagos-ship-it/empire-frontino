import * as THREE from 'three';
import { MAPA_LIMITE_JUGABLE } from './niebla.js';
import { obtenerElevacionSuelo } from './mapa_nature.js';
import { COSTE_BOMBARDEO_ORO, RADIO_BOMBARDEO } from './combate.js';
import { COSTE_MURALLA_HIERRO } from './economia.js';

/**
 * Sistema de controles RTS:
 * - Clic izquierdo: selección individual o colocación de Cuartel / Torre en modo construcción.
 * - Arrastrar con clic izquierdo: Box Selection (cuadro verde) para aldeanos y tropas militares.
 * - Clic derecho: mover, recolectar, construir edificios inacabados, atacar enemigos o cancelar obra.
 * - Escape: cancelar modo construcción sin gastar recursos.
 */
export class SistemaControles {
  constructor({
    domElement,
    camara,
    sueloMesh,
    gestorEntidades,
    economia,
    combate,
    niebla,
    cuadroSeleccionEl,
    alCambiarSeleccion,
    alCambiarModoConstruccion,
    alCambiarModoOrbital,
    notificar,
  }) {
    this.domElement = domElement;
    this.camara = camara;
    this.sueloMesh = sueloMesh;
    this.gestorEntidades = gestorEntidades;
    this.economia = economia;
    this.combate = combate;
    this.niebla = niebla;
    this.cuadroSeleccionEl = cuadroSeleccionEl;
    this.alCambiarSeleccion = alCambiarSeleccion;
    this.alCambiarModoConstruccion = alCambiarModoConstruccion;
    this.alCambiarModoOrbital = alCambiarModoOrbital;
    this.notificar = notificar;

    this.raycaster = new THREE.Raycaster();
    this.punteroNDC = new THREE.Vector2();
    this._proyeccion = new THREE.Vector3();

    // Edificios fantasma semitransparentes para colocación
    this.fantasmaCuartel = this.gestorEntidades.crearFantasmaCuartel();
    this.fantasmaFabrica = this.gestorEntidades.crearFantasmaFabrica();
    this.fantasmaHangar = this.gestorEntidades.crearFantasmaHangar();
    this.fantasmaUniversidad = this.gestorEntidades.crearFantasmaUniversidad();
    this.fantasmaTorre = this.gestorEntidades.crearFantasmaTorre();
    this.fantasmaVivienda = this.gestorEntidades.crearFantasmaVivienda();
    this.fantasmaGranja = this.gestorEntidades.crearFantasmaGranja();
    this.fantasmaCentroUrbano = this.gestorEntidades.crearFantasmaCentroUrbano();
    this.fantasmaDeposito = this.gestorEntidades.crearFantasmaDeposito();
    this.fantasmaMuralla = this.gestorEntidades.crearFantasmaMuralla();
    this.fantasmaPorton = this.gestorEntidades.crearFantasmaPorton();
    this.modoConstruccion = null; // null | 'cuartel' | 'fabrica' | 'hangar' | 'universidad' | 'torre' | 'muralla' | 'porton'
    this.anguloConstruccion = 0;
    this.posicionFantasma = new THREE.Vector3();
    this.posicionFantasmaValida = false;

    // Trazado continuo de murallas en hilera (Drag-to-Build en rejilla 4x4)
    this.arrastrandoMuralla = false;
    this.inicioMuralla = null;
    this.segmentosMurallaPreview = [];
    this.poolFantasmasMuralla = [];
    this.etiquetaCostoMuralla = document.getElementById('wall-drag-tooltip');

    // Modo objetivo para el Poder Especial de Época III (Bombardeo Orbital)
    this.modoBombardeoOrbital = false;
    this.reticulaOrbital = this._crearReticulaOrbital();

    // Estado de selección actual
    this.seleccion = {
      tipo: 'ninguno', // 'ninguno' | 'centro_urbano' | 'cuartel' | 'fabrica' | 'hangar' | 'universidad' | 'torre' | 'unidades' | 'recurso' | 'enemigo'
      entidades: [],
    };

    // Grupos de control rápido (Ctrl + 1..3 / 1..3)
    this.gruposControl = {
      1: [],
      2: [],
      3: [],
    };
    this._ultimoToqueGrupo = { numero: null, tiempo: 0 };

    // Estado de arrastre (Box Selection)
    this.arrastrando = false;
    this.esCaja = false;
    this.inicioX = 0;
    this.inicioY = 0;
    this.actualX = 0;
    this.actualY = 0;

    this._vincularEventos();
  }

  _vincularEventos() {
    this._onPointerDown = this._manejarPointerDown.bind(this);
    this._onPointerMove = this._manejarPointerMove.bind(this);
    this._onPointerUp = this._manejarPointerUp.bind(this);
    this._onContextMenu = this._manejarContextMenu.bind(this);
    this._onWindowBlur = this._cancelarArrastre.bind(this);
    this._onKeyDown = this._manejarKeyDown.bind(this);

    this.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.domElement.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('blur', this._onWindowBlur);
    window.addEventListener('keydown', this._onKeyDown);
  }

  _ocultarFantasmas() {
    this.cancelarModoBombardeoOrbital(false);
    this.fantasmaCuartel.grupo.visible = false;
    this.fantasmaFabrica.grupo.visible = false;
    this.fantasmaHangar.grupo.visible = false;
    this.fantasmaUniversidad.grupo.visible = false;
    this.fantasmaTorre.grupo.visible = false;
    this.fantasmaVivienda.grupo.visible = false;
    this.fantasmaGranja.grupo.visible = false;
    this.fantasmaCentroUrbano.grupo.visible = false;
    this.fantasmaDeposito.grupo.visible = false;
    this.fantasmaMuralla.grupo.visible = false;
    this.fantasmaPorton.grupo.visible = false;
    this._limpiarPreviewMuralla();
  }

  _limpiarPreviewMuralla() {
    this.arrastrandoMuralla = false;
    this.inicioMuralla = null;
    this.segmentosMurallaPreview = [];
    for (const f of this.poolFantasmasMuralla) {
      f.grupo.visible = false;
    }
    if (this.etiquetaCostoMuralla) {
      this.etiquetaCostoMuralla.classList.add('hidden');
    }
  }

  _ajustarRejilla4(valor) {
    return Math.round(valor / 4) * 4;
  }

  _calcularHileraMuralla(inicio, fin) {
    const dx = fin.x - inicio.x;
    const dz = fin.z - inicio.z;
    if (dx === 0 && dz === 0) {
      return [{ x: inicio.x, z: inicio.z, anguloY: this.anguloConstruccion }];
    }

    const absX = Math.abs(dx);
    const absZ = Math.abs(dz);
    let stepX = 0;
    let stepZ = 0;
    let pasos = 0;
    let anguloY = 0;

    if (absX > absZ * 2.1) {
      stepX = Math.sign(dx) * 4;
      pasos = Math.min(24, Math.round(absX / 4));
      anguloY = 0;
    } else if (absZ > absX * 2.1) {
      stepZ = Math.sign(dz) * 4;
      pasos = Math.min(24, Math.round(absZ / 4));
      anguloY = Math.PI / 2;
    } else {
      stepX = Math.sign(dx) * 4;
      stepZ = Math.sign(dz) * 4;
      pasos = Math.min(20, Math.round(Math.max(absX, absZ) / 4));
      anguloY = stepX * stepZ > 0 ? -Math.PI / 4 : Math.PI / 4;
    }

    const segmentos = [];
    for (let i = 0; i <= pasos; i++) {
      segmentos.push({
        x: inicio.x + stepX * i,
        z: inicio.z + stepZ * i,
        anguloY,
      });
    }
    return segmentos;
  }

  _actualizarPreviewHileraMuralla(segmentos, clientX, clientY) {
    this.segmentosMurallaPreview = segmentos;
    while (this.poolFantasmasMuralla.length < segmentos.length) {
      this.poolFantasmasMuralla.push(this.gestorEntidades.crearFantasmaMuralla());
    }

    const cMuro = this.economia.obtenerCostoMuralla();
    const costeTotal = segmentos.length * cMuro.cantidad;
    const tieneRecurso = this.economia[cMuro.recurso] >= costeTotal;
    let todosValidos = true;

    for (let i = 0; i < this.poolFantasmasMuralla.length; i++) {
      const f = this.poolFantasmasMuralla[i];
      if (i < segmentos.length) {
        const s = segmentos[i];
        const validoCelda = this.gestorEntidades.posicionValidaParaEdificio(s.x, s.z, 1.9, true);
        if (!validoCelda) todosValidos = false;
        f.grupo.position.set(s.x, obtenerElevacionSuelo(s.x, s.z), s.z);
        f.grupo.rotation.y = s.anguloY;
        f.setColorValido(validoCelda && tieneRecurso);
        f.grupo.visible = true;
      } else {
        f.grupo.visible = false;
      }
    }

    if (this.etiquetaCostoMuralla) {
      this.etiquetaCostoMuralla.textContent = `${segmentos.length} ${
        segmentos.length === 1 ? 'tramo' : 'tramos'
      } — ${costeTotal} ${cMuro.etiqueta}`;
      this.etiquetaCostoMuralla.style.left = `${clientX + 18}px`;
      this.etiquetaCostoMuralla.style.top = `${clientY - 14}px`;
      this.etiquetaCostoMuralla.classList.toggle('insuficiente', !tieneRecurso || !todosValidos);
      this.etiquetaCostoMuralla.classList.remove('hidden');
    }
  }

  demolerSeleccionActual() {
    if (!this.seleccion?.entidades || this.seleccion.entidades.length !== 1) return false;
    const ent = this.seleccion.entidades[0];
    if (!this.economia.puedeDemolerEstructura(ent)) return false;
    const demolido = this.economia.demolerEstructura(ent);
    if (demolido) {
      this.establecerSeleccion('ninguno', []);
    }
    return demolido;
  }

  _crearReticulaOrbital() {
    const grupo = new THREE.Group();
    const matExterior = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const anilloExt = new THREE.Mesh(
      new THREE.RingGeometry(RADIO_BOMBARDEO - 0.35, RADIO_BOMBARDEO, 48),
      matExterior
    );
    anilloExt.rotation.x = -Math.PI / 2;
    grupo.add(anilloExt);

    const matInterior = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const discoInt = new THREE.Mesh(new THREE.CircleGeometry(RADIO_BOMBARDEO, 40), matInterior);
    discoInt.rotation.x = -Math.PI / 2;
    discoInt.position.y = -0.02;
    grupo.add(discoInt);

    const anilloCentro = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 24), matExterior);
    anilloCentro.rotation.x = -Math.PI / 2;
    grupo.add(anilloCentro);

    grupo.visible = false;
    this.gestorEntidades.escena.add(grupo);
    return {
      grupo,
      setValido(valido) {
        const hex = valido ? 0x00f0ff : 0xef4444;
        matExterior.color.setHex(hex);
        matInterior.color.setHex(hex);
      },
    };
  }

  activarModoBombardeoOrbital(epocaActual = 1) {
    if (epocaActual < 3) {
      this.notificar?.('El Bombardeo Orbital se desbloquea en la Época III (Era Futura).', 'error');
      return false;
    }
    if (this.combate.enfriamientoBombardeo > 0) {
      const segs = Math.ceil(this.combate.enfriamientoBombardeo);
      this.notificar?.(`Bombardeo Orbital en recarga (${segs}s restantes).`, 'error');
      return false;
    }
    if (this.economia.oro < COSTE_BOMBARDEO_ORO) {
      this.notificar?.(
        `Oro insuficiente: necesitas ${COSTE_BOMBARDEO_ORO} de Oro para lanzar el Bombardeo Orbital.`,
        'error'
      );
      return false;
    }

    this.cancelarModoConstruccion(false);
    this.modoBombardeoOrbital = true;
    this.reticulaOrbital.grupo.visible = true;
    document.body.classList.add('orbital-targeting');
    this.alCambiarModoOrbital?.(true);
    return true;
  }

  cancelarModoBombardeoOrbital(mostrarAviso = false) {
    if (!this.modoBombardeoOrbital) return;
    this.modoBombardeoOrbital = false;
    this.reticulaOrbital.grupo.visible = false;
    document.body.classList.remove('orbital-targeting');
    this.alCambiarModoOrbital?.(false);
    if (mostrarAviso) {
      this.notificar?.('Objetivo orbital cancelado.', 'info');
    }
  }

  activarModoConstruccionCuartel() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirCuartel()) {
      this.notificar?.('Hierro insuficiente: necesitas 100 de Hierro para un Cuartel.', 'error');
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'cuartel';
    this.fantasmaCuartel.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionFabrica() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirFabrica()) {
      this.notificar?.(
        'Recursos insuficientes: necesitas 150 Hierro y 50 Oro para una Fábrica Pesada.',
        'error'
      );
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'fabrica';
    this.fantasmaFabrica.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionHangar() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirHangar()) {
      this.notificar?.(
        'Requiere Época II+, 180 Hierro y 100 Oro para construir un Hangar Aéreo.',
        'error'
      );
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'hangar';
    this.fantasmaHangar.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionUniversidad() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirUniversidad()) {
      this.notificar?.(
        'Recursos insuficientes: necesitas 140 Hierro y 80 Oro para un Centro de Investigación.',
        'error'
      );
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'universidad';
    this.fantasmaUniversidad.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionTorre() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirTorre()) {
      this.notificar?.(
        'Hierro insuficiente: necesitas 80 de Hierro para una Torre de Vigilancia.',
        'error'
      );
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'torre';
    this.fantasmaTorre.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionGranja() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirGranja()) {
      this.notificar?.('Madera insuficiente: necesitas 60 de Madera para construir una Granja.', 'error');
      return false;
    }
    this._ocultarFantasmas();
    this.modoConstruccion = 'granja';
    this.fantasmaGranja.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionVivienda() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirVivienda()) {
      this.notificar?.('Recursos insuficientes: necesitas 40 Alimento y 30 Hierro para una Vivienda.', 'error');
      return false;
    }
    this._ocultarFantasmas();
    this.modoConstruccion = 'vivienda';
    this.fantasmaVivienda.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionCentroUrbano() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirCentroUrbano()) {
      this.notificar?.('Recursos insuficientes: necesitas 250 Hierro y 150 Oro para un Centro Urbano.', 'error');
      return false;
    }
    this._ocultarFantasmas();
    this.modoConstruccion = 'centro_urbano';
    this.fantasmaCentroUrbano.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionDeposito() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirDeposito()) {
      this.notificar?.('Recursos insuficientes: necesitas 90 Hierro y 30 Oro para un Depósito de Recursos.', 'error');
      return false;
    }
    this._ocultarFantasmas();
    this.modoConstruccion = 'deposito';
    this.fantasmaDeposito.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionMuralla() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirMuralla()) {
      this.notificar?.('Hierro insuficiente: necesitas 25 de Hierro para una Muralla.', 'error');
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'muralla';
    this.fantasmaMuralla.grupo.rotation.y = this.anguloConstruccion;
    this.fantasmaMuralla.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  activarModoConstruccionPorton() {
    const aldeanos = this.obtenerAldeanosSeleccionados();
    if (aldeanos.length === 0) return false;
    if (!this.economia.puedeConstruirPorton()) {
      this.notificar?.(
        'Hierro insuficiente: necesitas 60 de Hierro para un Portón de Castillo.',
        'error'
      );
      return false;
    }

    this._ocultarFantasmas();
    this.modoConstruccion = 'porton';
    this.fantasmaPorton.grupo.rotation.y = this.anguloConstruccion;
    this.fantasmaPorton.grupo.visible = true;
    this.alCambiarModoConstruccion?.(this.modoConstruccion);
    return true;
  }

  cancelarModoConstruccion(mostrarAviso = false) {
    if (!this.modoConstruccion) return;
    this.modoConstruccion = null;
    this._ocultarFantasmas();
    this.alCambiarModoConstruccion?.(null);
    if (mostrarAviso) {
      this.notificar?.('Modo construcción cancelado.', 'info');
    }
  }

  obtenerAldeanosSeleccionados() {
    if (this.seleccion.tipo !== 'unidades') return [];
    return this.seleccion.entidades.filter((e) => e.vivo && e.tipo === 'aldeano');
  }

  obtenerMilitaresSeleccionados() {
    if (this.seleccion.tipo !== 'unidades') return [];
    return this.seleccion.entidades.filter((e) => e.vivo && e.tipo === 'militar');
  }

  /**
   * Detiene la acción actual de todas las unidades seleccionadas (atajo tecla S).
   * Devuelve true si detuvo alguna acción activa.
   */
  detenerSeleccionActual() {
    if (this.seleccion.tipo !== 'unidades' || this.seleccion.entidades.length === 0) {
      return false;
    }

    const aldeanos = this.obtenerAldeanosSeleccionados();
    const militares = this.obtenerMilitaresSeleccionados();

    const habiaAccion =
      aldeanos.some((a) => a.estado !== 'inactivo') ||
      militares.some((m) => m.estado !== 'inactivo' || Boolean(m.objetivoAtaque));

    this.economia.detenerAldeanos(aldeanos);
    this.combate.detenerUnidades(militares);
    this.alCambiarSeleccion?.(this.seleccion);
    return habiaAccion;
  }

  /**
   * Deselecciona un objetivo enemigo si volvió a quedar oculto bajo la Niebla de Guerra.
   */
  deseleccionarSiOculto(entidad) {
    if (this.seleccion.tipo === 'enemigo' && this.seleccion.entidades.includes(entidad)) {
      this.establecerSeleccion('ninguno', []);
    }
  }

  /**
   * Guarda las unidades actualmente seleccionadas en el grupo de control (1, 2 o 3).
   */
  asignarGrupoControl(numero) {
    if (!this.gruposControl[numero]) return false;
    if (this.seleccion.tipo !== 'unidades') return false;

    const unidadesVivas = this.seleccion.entidades.filter(
      (e) => e.vivo && e.bando === 'jugador' && (e.tipo === 'aldeano' || e.tipo === 'militar')
    );
    if (unidadesVivas.length === 0) return false;

    this.gruposControl[numero] = [...unidadesVivas];
    this.notificar?.(
      `Grupo [${numero}] asignado (${unidadesVivas.length} ${unidadesVivas.length === 1 ? 'unidad' : 'unidades'}).`,
      'info'
    );
    return true;
  }

  /**
   * Selecciona las unidades vivas del grupo de control (1, 2 o 3).
   * Detecta doble toque en < 400 ms para centrar la cámara sobre el escuadrón.
   */
  seleccionarGrupoControl(numero) {
    if (!this.gruposControl[numero]) {
      return { seleccionado: false, dobleToque: false, centro: null };
    }

    const vivas = this.gruposControl[numero].filter((u) => u.vivo);
    this.gruposControl[numero] = vivas;

    if (vivas.length === 0) {
      return { seleccionado: false, dobleToque: false, centro: null };
    }

    this.establecerSeleccion('unidades', vivas);

    const ahora = performance.now();
    const esDobleToque =
      this._ultimoToqueGrupo.numero === numero && ahora - this._ultimoToqueGrupo.tiempo < 400;
    this._ultimoToqueGrupo = { numero, tiempo: ahora };

    let sumaX = 0;
    let sumaZ = 0;
    for (const u of vivas) {
      sumaX += u.posicion.x;
      sumaZ += u.posicion.z;
    }

    return {
      seleccionado: true,
      dobleToque: esDobleToque,
      centro: { x: sumaX / vivas.length, z: sumaZ / vivas.length },
    };
  }

  /**
   * Devuelve el estado actual de los grupos [1], [2] y [3] filtrando bajas en combate.
   */
  obtenerResumenGrupos() {
    const selActual =
      this.seleccion.tipo === 'unidades' ? new Set(this.seleccion.entidades) : null;
    const resumen = {};

    for (const num of [1, 2, 3]) {
      const vivas = this.gruposControl[num].filter((u) => u.vivo);
      this.gruposControl[num] = vivas;
      const coincide =
        Boolean(selActual) &&
        vivas.length > 0 &&
        vivas.length === selActual.size &&
        vivas.every((u) => selActual.has(u));
      resumen[num] = { cantidad: vivas.length, activo: coincide };
    }
    return resumen;
  }

  /**
   * Remueve de la selección y de los grupos de control cualquier unidad o edificio destruido.
   */
  limpiarEntidadDestruida(entidad) {
    for (const num of [1, 2, 3]) {
      if (this.gruposControl[num].includes(entidad)) {
        this.gruposControl[num] = this.gruposControl[num].filter((e) => e !== entidad && e.vivo);
      }
    }

    if (!this.seleccion.entidades.includes(entidad)) return;

    const restantes = this.seleccion.entidades.filter((e) => e !== entidad && e.vivo);
    if (restantes.length === 0) {
      this.cancelarModoConstruccion(false);
      this.establecerSeleccion('ninguno', []);
    } else {
      if (this.modoConstruccion && !restantes.some((e) => e.tipo === 'aldeano')) {
        this.cancelarModoConstruccion(false);
      }
      this.establecerSeleccion(this.seleccion.tipo, restantes);
    }
  }

  _actualizarNDC(clientX, clientY) {
    const rect = this.domElement.getBoundingClientRect();
    this.punteroNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.punteroNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  _obtenerPuntoEnSuelo(clientX, clientY) {
    this._actualizarNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.punteroNDC, this.camara);
    const impactos = this.raycaster.intersectObject(this.sueloMesh, false);
    if (impactos.length === 0) return null;
    return impactos[0].point;
  }

  _manejarKeyDown(evento) {
    if (evento.code === 'Delete' && !evento.repeat) {
      if (this.demolerSeleccionActual()) {
        evento.preventDefault();
      }
      return;
    }

    if (evento.code === 'Escape' && this.modoBombardeoOrbital) {
      evento.preventDefault();
      this.cancelarModoBombardeoOrbital(true);
      return;
    }

    if (evento.code === 'Escape' && this.modoConstruccion) {
      evento.preventDefault();
      this.cancelarModoConstruccion(true);
      return;
    }

    // Tecla R: rotar Murallas y Portones en pasos de 45° antes de colocar
    if (
      evento.code === 'KeyR' &&
      !evento.repeat &&
      (this.modoConstruccion === 'muralla' || this.modoConstruccion === 'porton')
    ) {
      evento.preventDefault();
      this.anguloConstruccion = (this.anguloConstruccion + Math.PI / 4) % (Math.PI * 2);
      this.fantasmaMuralla.grupo.rotation.y = this.anguloConstruccion;
      this.fantasmaPorton.grupo.rotation.y = this.anguloConstruccion;
    }
  }

  _manejarPointerDown(evento) {
    if (evento.button !== 0) return;

    // Lanzamiento del Poder Especial: Bombardeo Orbital
    if (this.modoBombardeoOrbital) {
      const punto = this._obtenerPuntoEnSuelo(evento.clientX, evento.clientY);
      if (punto) {
        const esVisible = !this.niebla || this.niebla.esVisible(punto.x, punto.z);
        if (!esVisible) {
          this.notificar?.(
            'Debes seleccionar un punto visible (fuera de la Niebla de Guerra) para el Bombardeo Orbital.',
            'error'
          );
          return;
        }
        if (this.combate.enfriamientoBombardeo > 0) {
          this.cancelarModoBombardeoOrbital(false);
          return;
        }
        if (this.economia.oro < COSTE_BOMBARDEO_ORO) {
          this.notificar?.(
            `Oro insuficiente: necesitas ${COSTE_BOMBARDEO_ORO} de Oro.`,
            'error'
          );
          this.cancelarModoBombardeoOrbital(false);
          return;
        }
        this.economia.oro -= COSTE_BOMBARDEO_ORO;
        this.combate.ejecutarBombardeoOrbital(punto);
        this.cancelarModoBombardeoOrbital(false);
      }
      return;
    }

    // Colocación de edificio en modo construcción
    if (this.modoConstruccion) {
      const punto = this._obtenerPuntoEnSuelo(evento.clientX, evento.clientY);
      if (punto) {
        // Murallas: arrastre continuo en rejilla 4x4 (Drag-to-Build)
        if (this.modoConstruccion === 'muralla') {
          const gx = this._ajustarRejilla4(punto.x);
          const gz = this._ajustarRejilla4(punto.z);
          this.arrastrandoMuralla = true;
          this.inicioMuralla = { x: gx, z: gz };
          this.fantasmaMuralla.grupo.visible = false;
          this._actualizarPreviewHileraMuralla(
            [{ x: gx, z: gz, anguloY: this.anguloConstruccion }],
            evento.clientX,
            evento.clientY
          );
          return;
        }

        const aldeanos = this.obtenerAldeanosSeleccionados();
        const edificio =
          this.modoConstruccion === 'vivienda'
            ? this.economia.colocarYConstruirVivienda(aldeanos, punto)
            : this.modoConstruccion === 'granja'
            ? this.economia.colocarYConstruirGranja(aldeanos, punto)
            : this.modoConstruccion === 'centro_urbano'
            ? this.economia.colocarYConstruirCentroUrbano(aldeanos, punto)
            : this.modoConstruccion === 'deposito'
            ? this.economia.colocarYConstruirDeposito(aldeanos, punto)
            : this.modoConstruccion === 'muralla'
            ? this.economia.colocarYConstruirMuralla(aldeanos, punto, this.anguloConstruccion)
            : this.modoConstruccion === 'porton'
            ? this.economia.colocarYConstruirPorton(aldeanos, punto, this.anguloConstruccion)
            : this.modoConstruccion === 'torre'
            ? this.economia.colocarYConstruirTorre(aldeanos, punto)
            : this.modoConstruccion === 'hangar'
            ? this.economia.colocarYConstruirHangar(aldeanos, punto)
            : this.modoConstruccion === 'universidad'
            ? this.economia.colocarYConstruirUniversidad(aldeanos, punto)
            : this.modoConstruccion === 'fabrica'
            ? this.economia.colocarYConstruirFabrica(aldeanos, punto)
            : this.economia.colocarYConstruirCuartel(aldeanos, punto);
        if (edificio) {
          this.gestorEntidades.crearMarcadorOrden(punto, 0xf59e0b);
          // Con Shift al colocar murallas se mantiene activo el modo para trazar líneas continuas
          const seguirMuralla =
            this.modoConstruccion === 'muralla' &&
            evento.shiftKey &&
            this.economia.puedeConstruirMuralla();
          if (!seguirMuralla) {
            this.cancelarModoConstruccion(false);
          }
        }
      }
      return;
    }

    this.arrastrando = true;
    this.esCaja = false;
    this.inicioX = evento.clientX;
    this.inicioY = evento.clientY;
    this.actualX = evento.clientX;
    this.actualY = evento.clientY;
  }

  _manejarPointerMove(evento) {
    // Actualizar retícula del Bombardeo Orbital sobre el terreno
    if (this.modoBombardeoOrbital) {
      const punto = this._obtenerPuntoEnSuelo(evento.clientX, evento.clientY);
      if (punto) {
        const ySuelo = obtenerElevacionSuelo(punto.x, punto.z);
        this.reticulaOrbital.grupo.position.set(punto.x, ySuelo + 0.18, punto.z);
        const visible = !this.niebla || this.niebla.esVisible(punto.x, punto.z);
        this.reticulaOrbital.setValido(visible);
      }
      return;
    }

    // Actualizar posición y color del edificio fantasma
    if (this.modoConstruccion) {
      const punto = this._obtenerPuntoEnSuelo(evento.clientX, evento.clientY);
      if (punto) {
        if (this.modoConstruccion === 'muralla') {
          const gx = this._ajustarRejilla4(punto.x);
          const gz = this._ajustarRejilla4(punto.z);
          if (this.arrastrandoMuralla && this.inicioMuralla) {
            const segmentos = this._calcularHileraMuralla(this.inicioMuralla, { x: gx, z: gz });
            this._actualizarPreviewHileraMuralla(segmentos, evento.clientX, evento.clientY);
            return;
          }
          this.posicionFantasma.set(gx, obtenerElevacionSuelo(gx, gz), gz);
          this.fantasmaMuralla.grupo.position.copy(this.posicionFantasma);
          this.fantasmaMuralla.grupo.rotation.y = this.anguloConstruccion;
          this.posicionFantasmaValida = this.gestorEntidades.posicionValidaParaEdificio(
            gx,
            gz,
            1.9,
            true
          );
          this.fantasmaMuralla.setColorValido(
            this.posicionFantasmaValida && this.economia.puedeConstruirMuralla()
          );
          return;
        }

        this.posicionFantasma.set(punto.x, obtenerElevacionSuelo(punto.x, punto.z), punto.z);
        const fantasma =
          this.modoConstruccion === 'vivienda'
            ? this.fantasmaVivienda
            : this.modoConstruccion === 'granja'
            ? this.fantasmaGranja
            : this.modoConstruccion === 'centro_urbano'
            ? this.fantasmaCentroUrbano
            : this.modoConstruccion === 'deposito'
            ? this.fantasmaDeposito
            : this.modoConstruccion === 'muralla'
            ? this.fantasmaMuralla
            : this.modoConstruccion === 'porton'
            ? this.fantasmaPorton
            : this.modoConstruccion === 'torre'
            ? this.fantasmaTorre
            : this.modoConstruccion === 'hangar'
            ? this.fantasmaHangar
            : this.modoConstruccion === 'universidad'
            ? this.fantasmaUniversidad
            : this.modoConstruccion === 'fabrica'
            ? this.fantasmaFabrica
            : this.fantasmaCuartel;
        const esFortificacion =
          this.modoConstruccion === 'muralla' || this.modoConstruccion === 'porton';
        const radio =
          this.modoConstruccion === 'vivienda'
            ? 2.1
            : this.modoConstruccion === 'granja'
            ? 2.55
            : this.modoConstruccion === 'centro_urbano'
            ? 3.9
            : this.modoConstruccion === 'deposito'
            ? 2.6
            : this.modoConstruccion === 'muralla'
            ? 2.25
            : this.modoConstruccion === 'porton'
            ? 2.55
            : this.modoConstruccion === 'torre'
            ? 1.9
            : this.modoConstruccion === 'hangar'
            ? 3.45
            : this.modoConstruccion === 'universidad'
            ? 3.25
            : this.modoConstruccion === 'fabrica'
            ? 3.2
            : 2.7;

        fantasma.grupo.position.copy(this.posicionFantasma);
        if (esFortificacion) {
          fantasma.grupo.rotation.y = this.anguloConstruccion;
        }
        this.posicionFantasmaValida = this.gestorEntidades.posicionValidaParaEdificio(
          punto.x,
          punto.z,
          radio,
          esFortificacion
        );
        fantasma.setColorValido(this.posicionFantasmaValida);
      }
      return;
    }

    if (!this.arrastrando) return;

    this.actualX = evento.clientX;
    this.actualY = evento.clientY;

    const dx = Math.abs(this.actualX - this.inicioX);
    const dy = Math.abs(this.actualY - this.inicioY);

    if (!this.esCaja && (dx > 6 || dy > 6)) {
      this.esCaja = true;
      this.cuadroSeleccionEl.style.display = 'block';
    }

    if (this.esCaja) {
      const izq = Math.min(this.inicioX, this.actualX);
      const sup = Math.min(this.inicioY, this.actualY);
      const ancho = Math.abs(this.actualX - this.inicioX);
      const alto = Math.abs(this.actualY - this.inicioY);

      this.cuadroSeleccionEl.style.left = `${izq}px`;
      this.cuadroSeleccionEl.style.top = `${sup}px`;
      this.cuadroSeleccionEl.style.width = `${ancho}px`;
      this.cuadroSeleccionEl.style.height = `${alto}px`;
    }
  }

  _manejarPointerUp(evento) {
    if (evento.button === 0 && this.arrastrandoMuralla) {
      const aldeanos = this.obtenerAldeanosSeleccionados();
      const segmentos = [...this.segmentosMurallaPreview];
      this._limpiarPreviewMuralla();

      if (aldeanos.length > 0 && segmentos.length > 0) {
        const creadas = this.economia.colocarHileraMurallas(aldeanos, segmentos);
        if (creadas.length > 0) {
          this.gestorEntidades.crearMarcadorOrden(creadas[0].posicion, 0xf59e0b);
        }
      }

      if (evento.shiftKey && this.economia.puedeConstruirMuralla()) {
        this.fantasmaMuralla.grupo.visible = true;
      } else {
        this.cancelarModoConstruccion(false);
      }
      return;
    }

    if (evento.button !== 0 || !this.arrastrando) return;

    const fueCaja = this.esCaja;
    this.arrastrando = false;
    this.esCaja = false;
    this.cuadroSeleccionEl.style.display = 'none';

    if (fueCaja) {
      this._seleccionarEnCaja(evento.shiftKey);
    } else {
      this._seleccionarPorClic(evento.clientX, evento.clientY, evento.shiftKey);
    }
  }

  _cancelarArrastre() {
    this.arrastrando = false;
    this.esCaja = false;
    this.cuadroSeleccionEl.style.display = 'none';
  }

  _seleccionarPorClic(clientX, clientY, conShift) {
    this._actualizarNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.punteroNDC, this.camara);

    const objetivos = [
      ...this.gestorEntidades.aldeanos.filter((a) => a.vivo && a.mesh.visible).map((a) => a.mesh),
      ...this.gestorEntidades.unidadesMilitares
        .filter((m) => m.vivo && m.mesh.visible)
        .map((m) => m.mesh),
      ...this.gestorEntidades.cuarteles.filter((c) => c.vivo && c.mesh.visible).map((c) => c.mesh),
      ...this.gestorEntidades.fabricas.filter((f) => f.vivo && f.mesh.visible).map((f) => f.mesh),
      ...this.gestorEntidades.hangares.filter((h) => h.vivo && h.mesh.visible).map((h) => h.mesh),
      ...this.gestorEntidades.universidades
        .filter((u) => u.vivo && u.mesh.visible)
        .map((u) => u.mesh),
      ...this.gestorEntidades.torres.filter((t) => t.vivo && t.mesh.visible).map((t) => t.mesh),
      ...this.gestorEntidades.viviendas.filter((v) => v.vivo && v.mesh.visible).map((v) => v.mesh),
      ...this.gestorEntidades.depositos.filter((dp) => dp.vivo && dp.mesh.visible).map((dp) => dp.mesh),
      ...this.gestorEntidades.carretas.filter((cr) => cr.vivo && cr.mesh.visible).map((cr) => cr.mesh),
      ...this.gestorEntidades.murallas.filter((mr) => mr.vivo && mr.mesh.visible).map((mr) => mr.mesh),
      ...this.gestorEntidades.portones.filter((pt) => pt.vivo && pt.mesh.visible).map((pt) => pt.mesh),
      ...this.gestorEntidades.recursos.filter((r) => r.mesh.visible).map((r) => r.mesh),
    ];
    for (const tc of this.gestorEntidades.centrosUrbanosJugador) {
      if (tc.vivo && tc.mesh.visible) objetivos.push(tc.mesh);
    }
    if (
      this.gestorEntidades.centroUrbanoEnemigo?.vivo &&
      this.gestorEntidades.centroUrbanoEnemigo.mesh.visible
    ) {
      objetivos.push(this.gestorEntidades.centroUrbanoEnemigo.mesh);
    }

    const impactos = this.raycaster.intersectObjects(objetivos, true);
    const impactoValido = impactos.find(
      (hit) =>
        hit.object.visible &&
        !hit.object.userData.esAnilloSeleccion &&
        hit.object.userData.entidad?.vivo &&
        hit.object.userData.entidad?.mesh?.visible
    );

    if (!impactoValido) {
      if (!conShift) {
        this.establecerSeleccion('ninguno', []);
      }
      return;
    }

    const entidad = impactoValido.object.userData.entidad;

    if (entidad.bando === 'enemigo') {
      this.establecerSeleccion('enemigo', [entidad]);
      return;
    }

    if (entidad.tipo === 'aldeano' || entidad.tipo === 'militar') {
      if (conShift && this.seleccion.tipo === 'unidades') {
        const yaExiste = this.seleccion.entidades.includes(entidad);
        const nuevaLista = yaExiste
          ? this.seleccion.entidades.filter((e) => e !== entidad)
          : [...this.seleccion.entidades, entidad];
        this.establecerSeleccion(nuevaLista.length > 0 ? 'unidades' : 'ninguno', nuevaLista);
      } else {
        this.establecerSeleccion('unidades', [entidad]);
      }
    } else if (entidad.tipo === 'centro_urbano') {
      this.establecerSeleccion('centro_urbano', [entidad]);
    } else if (entidad.tipo === 'cuartel') {
      this.establecerSeleccion('cuartel', [entidad]);
    } else if (entidad.tipo === 'fabrica') {
      this.establecerSeleccion('fabrica', [entidad]);
    } else if (entidad.tipo === 'hangar') {
      this.establecerSeleccion('hangar', [entidad]);
    } else if (entidad.tipo === 'universidad') {
      this.establecerSeleccion('universidad', [entidad]);
    } else if (entidad.tipo === 'torre') {
      this.establecerSeleccion('torre', [entidad]);
    } else if (entidad.tipo === 'muralla' || entidad.tipo === 'porton' || entidad.tipo === 'vivienda' || entidad.tipo === 'deposito' || entidad.tipo === 'carreta') {
      this.establecerSeleccion('fortificacion', [entidad]);
    } else if (entidad.tipo === 'recurso') {
      this.establecerSeleccion('recurso', [entidad]);
    }
  }

  _seleccionarEnCaja(conShift) {
    const minX = Math.min(this.inicioX, this.actualX);
    const maxX = Math.max(this.inicioX, this.actualX);
    const minY = Math.min(this.inicioY, this.actualY);
    const maxY = Math.max(this.inicioY, this.actualY);

    const rect = this.domElement.getBoundingClientRect();
    const capturadas = [];

    const unidadesJugador = [
      ...this.gestorEntidades.aldeanos.filter((a) => a.vivo),
      ...this.gestorEntidades.unidadesMilitares.filter((m) => m.vivo && m.bando === 'jugador'),
    ];

    for (const unidad of unidadesJugador) {
      const alturasPrueba = unidad.esAerea ? [unidad.alturaVuelo, 0.2] : [0.75];
      let dentro = false;

      for (const alt of alturasPrueba) {
        this._proyeccion.copy(unidad.posicion);
        this._proyeccion.y += alt;
        this._proyeccion.project(this.camara);

        if (this._proyeccion.z > 1) continue;

        const pantallaX = rect.left + ((this._proyeccion.x + 1) * 0.5) * rect.width;
        const pantallaY = rect.top + ((-this._proyeccion.y + 1) * 0.5) * rect.height;

        if (pantallaX >= minX && pantallaX <= maxX && pantallaY >= minY && pantallaY <= maxY) {
          dentro = true;
          break;
        }
      }

      if (dentro) capturadas.push(unidad);
    }

    if (conShift && this.seleccion.tipo === 'unidades') {
      const combinadas = Array.from(new Set([...this.seleccion.entidades, ...capturadas]));
      this.establecerSeleccion(combinadas.length > 0 ? 'unidades' : 'ninguno', combinadas);
    } else {
      this.establecerSeleccion(capturadas.length > 0 ? 'unidades' : 'ninguno', capturadas);
    }
  }

  _manejarContextMenu(evento) {
    evento.preventDefault();

    // Clic derecho cancela objetivo orbital o edificio fantasma sin gastar recursos
    if (this.modoBombardeoOrbital) {
      this.cancelarModoBombardeoOrbital(true);
      return;
    }

    if (this.modoConstruccion) {
      this.cancelarModoConstruccion(true);
      return;
    }

    if (this.seleccion.tipo !== 'unidades' || this.seleccion.entidades.length === 0) {
      return;
    }

    const aldeanos = this.obtenerAldeanosSeleccionados();
    const militares = this.obtenerMilitaresSeleccionados();

    this._actualizarNDC(evento.clientX, evento.clientY);
    this.raycaster.setFromCamera(this.punteroNDC, this.camara);

    // 1. Clic derecho sobre unidad o edificio ENEMIGO visible -> atacar
    const meshesEnemigos = [
      ...this.gestorEntidades.unidadesMilitares
        .filter((m) => m.vivo && m.bando === 'enemigo' && m.mesh.visible)
        .map((m) => m.mesh),
      ...this.gestorEntidades.cuarteles
        .filter((c) => c.vivo && c.bando === 'enemigo' && c.mesh.visible)
        .map((c) => c.mesh),
    ];
    if (
      this.gestorEntidades.centroUrbanoEnemigo?.vivo &&
      this.gestorEntidades.centroUrbanoEnemigo.mesh.visible
    ) {
      meshesEnemigos.push(this.gestorEntidades.centroUrbanoEnemigo.mesh);
    }

    const enemigoHit = this.raycaster
      .intersectObjects(meshesEnemigos, true)
      .find(
        (hit) =>
          !hit.object.userData.esAnilloSeleccion &&
          hit.object.userData.entidad?.vivo &&
          hit.object.userData.entidad?.mesh?.visible
      );

    if (enemigoHit && militares.length > 0) {
      const objetivo = enemigoHit.object.userData.entidad;
      this.combate.ordenarAtacar(militares, objetivo);
      this.gestorEntidades.crearMarcadorOrden(objetivo.posicion, 0xef4444);
      return;
    }

    // 2. Clic derecho de aldeanos sobre edificio aliado en construcción (Cuartel o Torre)
    if (aldeanos.length > 0) {
      const obrasPendientes = [
        ...this.gestorEntidades.cuarteles.filter(
          (c) => c.vivo && c.bando === 'jugador' && c.enConstruccion
        ),
        ...this.gestorEntidades.fabricas.filter(
          (f) => f.vivo && f.bando === 'jugador' && f.enConstruccion
        ),
        ...this.gestorEntidades.hangares.filter(
          (h) => h.vivo && h.bando === 'jugador' && h.enConstruccion
        ),
        ...this.gestorEntidades.universidades.filter(
          (u) => u.vivo && u.bando === 'jugador' && u.enConstruccion
        ),
        ...this.gestorEntidades.torres.filter(
          (t) => t.vivo && t.bando === 'jugador' && t.enConstruccion
        ),
        ...this.gestorEntidades.viviendas.filter(
          (v) => v.vivo && v.bando === 'jugador' && v.enConstruccion
        ),
        ...this.gestorEntidades.depositos.filter(
          (dp) => dp.vivo && dp.bando === 'jugador' && dp.enConstruccion
        ),
        ...this.gestorEntidades.centrosUrbanosJugador.filter(
          (tc) => tc.vivo && tc.enConstruccion
        ),
        ...this.gestorEntidades.recursos.filter(
          (r) => r.vivo && r.esGranjaConstruida && r.enConstruccion
        ),
        ...this.gestorEntidades.murallas.filter(
          (mr) => mr.vivo && mr.bando === 'jugador' && mr.enConstruccion
        ),
        ...this.gestorEntidades.portones.filter(
          (pt) => pt.vivo && pt.bando === 'jugador' && pt.enConstruccion
        ),
      ].map((e) => e.mesh);

      if (obrasPendientes.length > 0) {
        const hitObra = this.raycaster
          .intersectObjects(obrasPendientes, true)
          .find((h) => !h.object.userData.esAnilloSeleccion && h.object.userData.entidad);
        if (hitObra) {
          const edificio = hitObra.object.userData.entidad;
          this.economia.ordenarConstruir(aldeanos, edificio);
          this.gestorEntidades.crearMarcadorOrden(edificio.posicion, 0xf59e0b);
          return;
        }
      }

      // 2b. Clic derecho de aldeanos sobre edificio aliado dañado o unidad mecánica dañada -> reparar
      const candidatosReparacion = this.gestorEntidades
        .obtenerEntidadesConVida()
        .filter((e) => e.mesh?.visible && this.economia.esObjetivoReparable(e))
        .map((e) => e.mesh);

      if (candidatosReparacion.length > 0) {
        const hitRep = this.raycaster
          .intersectObjects(candidatosReparacion, true)
          .find(
            (h) =>
              !h.object.userData.esAnilloSeleccion &&
              this.economia.esObjetivoReparable(h.object.userData.entidad)
          );
        if (hitRep) {
          const objetivoRep = hitRep.object.userData.entidad;
          if (this.economia.ordenarReparar(aldeanos, objetivoRep)) {
            this.gestorEntidades.crearMarcadorOrden(objetivoRep.posicion, 0xfacc15);
          }
          return;
        }
      }
    }

    // 3. Clic derecho sobre nodo de recurso descubierto (Granja o Mina) -> recolectar
    if (aldeanos.length > 0) {
      const meshesRecursos = this.gestorEntidades.recursos
        .filter((r) => r.mesh.visible)
        .map((r) => r.mesh);
      const recursoHit = this.raycaster
        .intersectObjects(meshesRecursos, true)
        .find((hit) => !hit.object.userData.esAnilloSeleccion && hit.object.userData.entidad);

      if (recursoHit) {
        const nodoRecurso = recursoHit.object.userData.entidad;
        this.economia.ordenarRecolectar(aldeanos, nodoRecurso);
        const colorOrden =
          nodoRecurso.tipoRecurso === 'oro'
            ? 0xf59e0b
            : nodoRecurso.tipoRecurso === 'hierro'
            ? 0x60a5fa
            : 0xfacc15;
        this.gestorEntidades.crearMarcadorOrden(nodoRecurso.posicion, colorOrden);
        return;
      }
    }

    // 4. Clic derecho sobre el terreno -> mover unidades en formación en cuadrícula táctica orientada
    const impactosSuelo = this.raycaster.intersectObject(this.sueloMesh, false);
    if (impactosSuelo.length > 0) {
      const punto = impactosSuelo[0].point.clone();
      punto.x = THREE.MathUtils.clamp(punto.x, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE);
      punto.z = THREE.MathUtils.clamp(punto.z, -MAPA_LIMITE_JUGABLE, MAPA_LIMITE_JUGABLE);
      punto.y = 0;

      const todas = [...militares, ...aldeanos];
      if (todas.length === 1) {
        const unica = todas[0];
        if (unica.tipo === 'aldeano') {
          this.economia.ordenarMoverIndividual(unica, punto);
        } else {
          this.combate.ordenarMoverIndividual(unica, punto);
        }
      } else if (todas.length >= 2) {
        this._ordenarFormacionCuadriculaTactica(todas, punto);
      }
      this.gestorEntidades.crearMarcadorOrden(punto, 0x4ade80);
    }
  }

  /**
   * Calcula una formación en cuadrícula/filas centrada en el punto del clic con 2.8 unidades
   * de separación y orientada hacia la dirección de marcha del escuadrón.
   */
  _ordenarFormacionCuadriculaTactica(unidades, puntoDestino) {
    const ESPACIADO = 2.8;

    // 1. Centroide actual del escuadrón para orientar la línea de batalla hacia el destino
    let cx = 0;
    let cz = 0;
    for (const u of unidades) {
      cx += u.posicion.x;
      cz += u.posicion.z;
    }
    cx /= unidades.length;
    cz /= unidades.length;

    let fwdX = puntoDestino.x - cx;
    let fwdZ = puntoDestino.z - cz;
    const len = Math.hypot(fwdX, fwdZ);
    if (len > 0.2) {
      fwdX /= len;
      fwdZ /= len;
    } else {
      fwdX = 0;
      fwdZ = -1;
    }

    // Vector perpendicular lateral (derecha respecto a la dirección de marcha)
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // 2. Orden táctico de filas: blindados/mechas y vanguardia al frente, apoyo y aldeanos detrás
    const prioridadFila = (u) => {
      if (u.subtipo === 'tanque' || u.subtipo === 'mecha') return 0;
      if (u.subtipo === 'lancero') return 1;
      if (u.subtipo === 'infanteria' || u.subtipo === 'cibernetico') return 2;
      if (u.subtipo === 'explorador') return 3;
      if (u.subtipo === 'catapulta') return 4;
      return 5; // aldeanos en retaguardia
    };
    const ordenadas = [...unidades].sort((a, b) => prioridadFila(a) - prioridadFila(b));

    // 3. Dimensiones de cuadrícula centrada (hasta 5 por fila en línea de batalla ordenada)
    const total = ordenadas.length;
    const columnas = Math.min(5, Math.ceil(Math.sqrt(total)));
    const filas = Math.ceil(total / columnas);

    ordenadas.forEach((u, idx) => {
      const fila = Math.floor(idx / columnas);
      const col = idx % columnas;
      const colsEnEstaFila = fila === filas - 1 ? total - fila * columnas : columnas;

      const offsetLateral = (col - (colsEnEstaFila - 1) / 2) * ESPACIADO;
      const offsetProfundidad = ((filas - 1) / 2 - fila) * ESPACIADO;

      const destinoX = THREE.MathUtils.clamp(
        puntoDestino.x + rightX * offsetLateral + fwdX * offsetProfundidad,
        -MAPA_LIMITE_JUGABLE,
        MAPA_LIMITE_JUGABLE
      );
      const destinoZ = THREE.MathUtils.clamp(
        puntoDestino.z + rightZ * offsetLateral + fwdZ * offsetProfundidad,
        -MAPA_LIMITE_JUGABLE,
        MAPA_LIMITE_JUGABLE
      );

      const posSlot = new THREE.Vector3(destinoX, 0, destinoZ);
      if (u.tipo === 'aldeano') {
        this.economia.ordenarMoverIndividual(u, posSlot);
      } else {
        this.combate.ordenarMoverIndividual(u, posSlot);
      }
    });
  }

  /**
   * Aplica visualmente los anillos de selección y notifica al HUD.
   */
  establecerSeleccion(tipo, entidades) {
    for (const tc of this.gestorEntidades.centrosUrbanosJugador) {
      tc.seleccionado = false;
      tc.anilloSeleccion.visible = false;
    }
    for (const v of this.gestorEntidades.viviendas) {
      v.seleccionado = false;
      v.anilloSeleccion.visible = false;
    }
    for (const dp of this.gestorEntidades.depositos) {
      dp.seleccionado = false;
      dp.anilloSeleccion.visible = false;
    }
    for (const cr of this.gestorEntidades.carretas) {
      cr.seleccionado = false;
      cr.anilloSeleccion.visible = false;
    }
    if (this.gestorEntidades.centroUrbanoEnemigo) {
      this.gestorEntidades.centroUrbanoEnemigo.seleccionado = false;
      this.gestorEntidades.centroUrbanoEnemigo.anilloSeleccion.visible = false;
    }
    for (const c of this.gestorEntidades.cuarteles) {
      c.seleccionado = false;
      c.anilloSeleccion.visible = false;
    }
    for (const f of this.gestorEntidades.fabricas) {
      f.seleccionado = false;
      f.anilloSeleccion.visible = false;
    }
    for (const h of this.gestorEntidades.hangares) {
      h.seleccionado = false;
      h.anilloSeleccion.visible = false;
    }
    for (const u of this.gestorEntidades.universidades) {
      u.seleccionado = false;
      u.anilloSeleccion.visible = false;
    }
    for (const t of this.gestorEntidades.torres) {
      t.seleccionado = false;
      t.anilloSeleccion.visible = false;
    }
    for (const mr of this.gestorEntidades.murallas) {
      mr.seleccionado = false;
      mr.anilloSeleccion.visible = false;
    }
    for (const pt of this.gestorEntidades.portones) {
      pt.seleccionado = false;
      pt.anilloSeleccion.visible = false;
    }
    for (const a of this.gestorEntidades.aldeanos) {
      a.seleccionado = false;
      a.anilloSeleccion.visible = false;
    }
    for (const m of this.gestorEntidades.unidadesMilitares) {
      m.seleccionado = false;
      m.anilloSeleccion.visible = false;
    }
    for (const r of this.gestorEntidades.recursos) {
      r.seleccionado = false;
      r.anilloSeleccion.visible = false;
    }

    for (const entidad of entidades) {
      if (!entidad.vivo) continue;
      entidad.seleccionado = true;
      if (entidad.anilloSeleccion) {
        entidad.anilloSeleccion.visible = true;
      }
    }

    if (tipo !== 'unidades' || !entidades.some((e) => e.tipo === 'aldeano')) {
      this.cancelarModoConstruccion(false);
    }

    this.seleccion = { tipo, entidades };
    this.alCambiarSeleccion?.(this.seleccion);
  }

  /**
   * Remueve todos los listeners del DOM y libera los edificios fantasma al reiniciar/salir.
   */
  destruir() {
    this.cancelarModoConstruccion(false);
    this.cancelarModoBombardeoOrbital(false);
    this._cancelarArrastre();

    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onWindowBlur);
    window.removeEventListener('keydown', this._onKeyDown);

    for (const fantasma of [
      this.fantasmaCuartel,
      this.fantasmaFabrica,
      this.fantasmaHangar,
      this.fantasmaUniversidad,
      this.fantasmaTorre,
      this.fantasmaVivienda,
      this.fantasmaGranja,
      this.fantasmaCentroUrbano,
      this.fantasmaDeposito,
      this.fantasmaMuralla,
      this.fantasmaPorton,
    ]) {
      if (!fantasma?.grupo) continue;
      this.gestorEntidades.escena.remove(fantasma.grupo);
      fantasma.grupo.traverse((h) => {
        if (h.geometry) h.geometry.dispose();
        if (h.material) h.material.dispose();
      });
    }

    for (const f of this.poolFantasmasMuralla) {
      if (!f?.grupo) continue;
      this.gestorEntidades.escena.remove(f.grupo);
      f.grupo.traverse((h) => {
        if (h.geometry) h.geometry.dispose();
        if (h.material) h.material.dispose();
      });
    }
    this.poolFantasmasMuralla.length = 0;

    if (this.reticulaOrbital?.grupo) {
      this.gestorEntidades.escena.remove(this.reticulaOrbital.grupo);
      this.reticulaOrbital.grupo.traverse((h) => {
        if (h.geometry) h.geometry.dispose();
        if (h.material) h.material.dispose();
      });
    }
  }
}
