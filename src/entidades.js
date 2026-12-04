import * as THREE from 'three';
import { MAPA_LIMITE_JUGABLE } from './niebla.js';
import {
  esZonaRioOPuente,
  esZonaMontanosaBloqueada,
  ajustarPuntoFueraDelAgua,
  obtenerElevacionSuelo,
  obtenerAlturaTerreno,
} from './mapa_nature.js';
import { clonarModeloGLB, clonarPersonajeAnimado, aplicarEstiloLowPoly } from './modelos_glb.js';

export const COLORES_CIVILIZACION = {
  azul: { id: 'azul', nombre: 'Azul Imperial', hex: 0x2b6cb0, acento: 0x38bdf8, css: '#2b6cb0' },
  verde: { id: 'verde', nombre: 'Verde Esmeralda', hex: 0x10b981, acento: 0x34d399, css: '#10b981' },
  dorado: { id: 'dorado', nombre: 'Dorado Solar', hex: 0xd69e2e, acento: 0xfacc15, css: '#d69e2e' },
};

/**
 * Libera geometrías y materiales de un Object3D y sus hijos de forma segura
 * sin dañar prototipos GLB compartidos en caché.
 */
function liberarObjeto3D(objeto) {
  if (!objeto) return;
  const geos = new Set();
  const mats = new Set();
  objeto.traverse((hijo) => {
    const esGLB = Boolean(hijo.userData?.esModeloGLB);
    if (hijo.geometry && !esGLB) geos.add(hijo.geometry);
    if (hijo.material) {
      const lista = Array.isArray(hijo.material) ? hijo.material : [hijo.material];
      for (const m of lista) {
        if (!esGLB || m?.userData?.materialClonadoGLB) {
          mats.add(m);
        }
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

/**
 * Interpola suavemente un ángulo en radianes tomando siempre el camino más corto.
 */
function interpolarAngulo(actual, objetivo, factor) {
  let diff = ((objetivo - actual + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return actual + diff * Math.min(1, factor);
}

/**
 * Utilidad para asignar sombras y referencia a la entidad en todos los sub-meshes.
 */
function etiquetarEntidad(grupo, entidad, proyectaSombra = true) {
  grupo.userData.entidad = entidad;
  grupo.traverse((hijo) => {
    hijo.userData.entidad = entidad;
    if (hijo.isMesh) {
      if (hijo.userData.ignorarSombra) return;
      hijo.castShadow = proyectaSombra;
      hijo.receiveShadow = true;
    }
  });
  // Acabado low-poly facetado con contorno fino en edificios, rocas y unidades procedurales
  aplicarEstiloLowPoly(grupo);
}

/**
 * Crea un anillo de selección plano sobre el suelo.
 */
function crearAnilloSeleccion(radioInterior, radioExterior, color = 0x22c55e) {
  const geo = new THREE.RingGeometry(radioInterior, radioExterior, 32);
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const anillo = new THREE.Mesh(geo, mat);
  anillo.rotation.x = -Math.PI / 2;
  anillo.position.y = 0.08;
  anillo.visible = false;
  anillo.userData.ignorarSombra = true;
  anillo.userData.esAnilloSeleccion = true;
  return anillo;
}

/**
 * Construye el modelo del Centro Urbano para Época I: Edad Antigua
 * (o variante roja si pertenece al bando enemigo).
 */
/**
 * Prisma triangular de tejado a dos aguas con la cumbrera a lo largo del eje X.
 * `ancho` = luz en Z, `largo` = longitud en X, `alto` = altura de la cumbrera.
 * Su base queda en y = 0 para apoyarla directamente sobre los muros.
 */
function crearTejadoDosAguas(ancho, largo, alto, material) {
  const r = ancho / Math.sqrt(3);
  const geo = new THREE.CylinderGeometry(r, r, largo, 3);
  geo.rotateZ(Math.PI / 2);
  geo.rotateX(-Math.PI / 2);
  // Prisma equilátero -> escalar a la altura deseada y apoyar la base en y = 0
  const escalaY = alto / (1.5 * r);
  geo.scale(1, escalaY, 1);
  geo.translate(0, 0.5 * r * escalaY, 0);
  return new THREE.Mesh(geo, material);
}

/**
 * Centro Urbano de Época I: casona rústica medieval de piedra y entramado de madera con tejado
 * inclinado cálido, chimenea de piedra con humo suave, vigas, anexo, sendero de tierra y utillaje.
 */
function construirModeloCentroEpoca1(esEnemigo = false, colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matPiedra = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x6b5f5f : 0x8f8777,
    roughness: 0.95,
    flatShading: true,
  });
  const matPiedraClara = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x7b6e6e : 0xa89f8c,
    roughness: 0.95,
    flatShading: true,
  });
  const matEnlucido = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0xc9a79a : 0xe6d6b2,
    roughness: 0.9,
    flatShading: true,
  });
  const matMadera = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x3b1f1a : 0x5a3a1f,
    roughness: 0.9,
    flatShading: true,
  });
  const matTejado = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x9b2c2c : 0xd98a2b,
    roughness: 0.8,
    flatShading: true,
  });
  const matTejadoOscuro = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x7f1d1d : 0xb86d1c,
    roughness: 0.82,
    flatShading: true,
  });
  const matPuerta = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.95, flatShading: true });
  const matVentana = new THREE.MeshStandardMaterial({
    color: 0xf2c76b,
    emissive: 0x8a5a12,
    emissiveIntensity: 0.55,
    roughness: 0.6,
    flatShading: true,
  });
  const matTierra = new THREE.MeshStandardMaterial({ color: 0xb5986b, roughness: 1, flatShading: true });
  const matPaja = new THREE.MeshStandardMaterial({ color: 0xd9a93a, roughness: 0.95, flatShading: true });
  const matBandera = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0xef4444 : colorJugador,
    emissive: esEnemigo ? 0x7f1d1d : 0x000000,
    emissiveIntensity: esEnemigo ? 0.35 : 0,
    roughness: 0.55,
    flatShading: true,
  });

  const sinContorno = (m) => {
    m.userData.ignorarContorno = true;
    return m;
  };

  // --- Sendero y plaza de tierra ocre ---
  const claro = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.6, 0.06, 18), matTierra);
  claro.position.y = 0.03;
  claro.receiveShadow = true;
  sinContorno(claro);
  g.add(claro);
  const sendero = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 6.5), matTierra);
  sendero.position.set(0.4, 0.032, 6.6);
  sendero.rotation.y = 0.12;
  sinContorno(sendero);
  g.add(sendero);

  // --- Zócalo de piedra y muros de enlucido ---
  const zocalo = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.8, 4.6), matPiedra);
  zocalo.position.y = 0.4;
  g.add(zocalo);

  const muros = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.75, 4.2), matEnlucido);
  muros.position.y = 0.8 + 0.875;
  g.add(muros);
  const yMuros = 0.8 + 1.75;

  // --- Vigas de madera (entramado) ---
  for (const sx of [-2.8, 2.8]) {
    for (const sz of [-2.1, 2.1]) {
      const poste = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), matMadera);
      poste.position.set(sx, 0.8 + 0.9, sz);
      g.add(poste);
    }
  }
  for (const sz of [-2.12, 2.12]) {
    const vigaAlta = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.2, 0.16), matMadera);
    vigaAlta.position.set(0, yMuros - 0.12, sz);
    g.add(vigaAlta);
    const vigaMedia = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.14, 0.14), matMadera);
    vigaMedia.position.set(0, 1.55, sz);
    g.add(vigaMedia);
    for (const px of [-1.5, 1.5]) {
      const pie = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.5, 0.14), matMadera);
      pie.position.set(px, 1.58, sz);
      g.add(pie);
    }
    for (const [px, rot] of [
      [-2.15, 0.62],
      [2.15, -0.62],
    ]) {
      const tornapunta = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.15, 0.13), matMadera);
      tornapunta.position.set(px, 1.95, sz);
      tornapunta.rotation.z = rot;
      g.add(tornapunta);
    }
  }
  for (const sx of [-2.82, 2.82]) {
    const vigaLateral = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 4.3), matMadera);
    vigaLateral.position.set(sx, yMuros - 0.12, 0);
    g.add(vigaLateral);
  }

  // --- Tejado inclinado cálido (dos aguas) con alero y cumbrera ---
  const tejado = crearTejadoDosAguas(5.5, 6.5, 2.05, matTejado);
  tejado.position.set(0, yMuros - 0.05, 0);
  g.add(tejado);
  const cumbrera = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.14, 0.2), matMadera);
  cumbrera.position.set(0, yMuros - 0.05 + 2.05, 0);
  g.add(cumbrera);
  const frontonFrente = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.12), matTejadoOscuro);
  frontonFrente.position.set(0, yMuros + 0.45, 2.38);
  frontonFrente.visible = false;
  g.add(frontonFrente);

  // --- Anexo lateral con su propio tejado ---
  const anexoMuro = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.45, 3.2), matEnlucido);
  anexoMuro.position.set(4.05, 0.725, -0.5);
  g.add(anexoMuro);
  const anexoZocalo = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.5, 3.4), matPiedra);
  anexoZocalo.position.set(4.05, 0.25, -0.5);
  g.add(anexoZocalo);
  const anexoTejado = crearTejadoDosAguas(3.0, 3.7, 1.15, matTejadoOscuro);
  anexoTejado.rotation.y = Math.PI / 2;
  anexoTejado.position.set(4.05, 1.4, -0.5);
  g.add(anexoTejado);
  for (const pz of [-2.05, 1.05]) {
    const posteAnexo = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.45, 0.16), matMadera);
    posteAnexo.position.set(2.72, 0.725, pz);
    g.add(posteAnexo);
  }

  // --- Chimenea de piedra con remate ---
  const chimenea = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.1, 0.8), matPiedraClara);
  chimenea.position.set(-1.7, yMuros + 0.8, -0.9);
  g.add(chimenea);
  const remate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 1.0), matPiedra);
  remate.position.set(-1.7, yMuros + 2.4, -0.9);
  g.add(remate);
  const bocaChimenea = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), matPuerta);
  bocaChimenea.position.set(-1.7, yMuros + 2.5, -0.9);
  sinContorno(bocaChimenea);
  g.add(bocaChimenea);

  // --- Puerta con dintel de piedra y porche ---
  const puerta = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.6, 0.14), matPuerta);
  puerta.position.set(0, 0.8 + 0.8, 2.15);
  g.add(puerta);
  const dintel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.28), matPiedra);
  dintel.position.set(0, 0.8 + 1.72, 2.2);
  g.add(dintel);
  for (const px of [-0.72, 0.72]) {
    const jamba = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.7, 0.26), matPiedra);
    jamba.position.set(px, 0.8 + 0.85, 2.2);
    g.add(jamba);
  }
  const peldano = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.7), matPiedraClara);
  peldano.position.set(0, 0.11, 2.55);
  g.add(peldano);

  // --- Ventanas con luz cálida y postigos ---
  for (const px of [-1.95, 1.95]) {
    const ventana = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.1), matVentana);
    ventana.position.set(px, 1.75, 2.15);
    sinContorno(ventana);
    g.add(ventana);
    for (const lado of [-0.46, 0.46]) {
      const postigo = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.66, 0.08), matMadera);
      postigo.position.set(px + lado, 1.75, 2.18);
      g.add(postigo);
    }
  }

  // --- Utillaje de taller: barriles, caja y pacas de paja ---
  for (const [bx, bz] of [
    [-2.45, 3.0],
    [-1.75, 3.35],
  ]) {
    const barril = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.7, 9), matMadera);
    barril.position.set(bx, 0.38, bz);
    g.add(barril);
    const aro = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.07, 9), matPiedra);
    aro.position.set(bx, 0.38, bz);
    sinContorno(aro);
    g.add(aro);
  }
  const caja = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), matMadera);
  caja.position.set(2.4, 0.28, 3.1);
  caja.rotation.y = 0.4;
  g.add(caja);
  for (const [px, pz, rot] of [
    [3.1, 2.7, 0.2],
    [3.3, 3.45, -0.3],
  ]) {
    const paca = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 0.55), matPaja);
    paca.position.set(px, 0.28, pz);
    paca.rotation.y = rot;
    g.add(paca);
  }

  // --- Mástil y bandera de la civilización ---
  const mastil = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.4, 6), matMadera);
  mastil.position.set(-3.3, 1.7, 2.9);
  g.add(mastil);
  const bandera = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.06), matBandera);
  bandera.position.set(-2.7, 2.95, 2.9);
  bandera.name = 'bandera';
  g.add(bandera);

  // --- Humo suave de chimenea (animado en actualizarVisuales) ---
  const geoHumo = new THREE.IcosahedronGeometry(0.28, 0);
  const humos = [];
  for (let i = 0; i < 6; i++) {
    const matHumo = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      roughness: 1,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      flatShading: true,
    });
    const puff = new THREE.Mesh(geoHumo, matHumo);
    puff.userData.ignorarSombra = true;
    puff.castShadow = false;
    puff.receiveShadow = false;
    g.add(puff);
    humos.push({ mesh: puff, fase: i / 6 });
  }
  g.userData.humo = { puffs: humos, origen: new THREE.Vector3(-1.7, yMuros + 2.6, -0.9) };

  return g;
}

/**
 * Versión anterior (castillo de adobe con techo piramidal) conservada como referencia.
 */
function construirModeloCentroEpoca1Legado(esEnemigo = false, colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matPiedra = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x5c5252 : 0xb9aa96,
    roughness: 0.9,
    metalness: 0.08,
  });
  const matTerracota = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0xb91c1c : 0xc25b3c,
    roughness: 0.75,
    metalness: 0.1,
  });
  const matAdobe = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x7f3a3a : 0xd9b894,
    roughness: 0.85,
    metalness: 0.04,
  });
  const matMadera = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x3f1d1d : 0x6b4226,
    roughness: 0.88,
    metalness: 0.05,
  });
  const matPuerta = new THREE.MeshStandardMaterial({
    color: 0x221612,
    roughness: 0.95,
  });
  const matEstandarte = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0xef4444 : colorJugador,
    emissive: esEnemigo ? 0x7f1d1d : 0x000000,
    emissiveIntensity: esEnemigo ? 0.35 : 0,
    roughness: 0.52,
  });

  // Base de piedra
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.55, 5.6), matPiedra);
  base.position.y = 0.275;
  g.add(base);

  // Cuerpo principal
  const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 3.8), matAdobe);
  cuerpo.position.y = 1.65;
  g.add(cuerpo);

  // Techo piramidal
  const techo = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.8, 4), matTerracota);
  techo.position.y = 3.65;
  techo.rotation.y = Math.PI / 4;
  g.add(techo);

  // Torre lateral
  const torre = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.6, 1.45), matPiedra);
  torre.position.set(-1.75, 2.35, -1.35);
  g.add(torre);

  const techoTorre = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.15, 4), matTerracota);
  techoTorre.position.set(-1.75, 4.7, -1.35);
  techoTorre.rotation.y = Math.PI / 4;
  g.add(techoTorre);

  // Columnas del pórtico
  for (const [x, y, z] of [
    [-1.4, 1.5, 2.15],
    [1.4, 1.5, 2.15],
  ]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.9, 8), matMadera);
    col.position.set(x, y, z);
    g.add(col);
  }

  const viga = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.26, 0.7), matMadera);
  viga.position.set(0, 2.5, 2.15);
  g.add(viga);

  const puerta = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.55, 0.18), matPuerta);
  puerta.position.set(0, 1.32, 1.92);
  g.add(puerta);

  // Mástil y bandera
  const mastil = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), matMadera);
  mastil.position.set(1.85, 3.65, 1.4);
  g.add(mastil);

  const bandera = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.58, 0.06), matEstandarte);
  bandera.position.set(2.4, 4.5, 1.4);
  bandera.name = 'bandera';
  g.add(bandera);

  return g;
}

/**
 * Construye el modelo del Centro Urbano para Época II: Edad Moderna
 * (estructura más alta, concreto y acero gris metálico con ventanales).
 */
function construirModeloCentroEpoca2(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matConcreto = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.72,
    metalness: 0.2,
  });
  const matAcero = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.34,
    metalness: 0.72,
  });
  const matAceroOscuro = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.65,
  });
  const matVidrio = new THREE.MeshStandardMaterial({
    color: colorJugador,
    emissive: colorJugador,
    emissiveIntensity: 0.32,
    roughness: 0.18,
    metalness: 0.8,
  });
  const matBaliza = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.65, 6.0), matAceroOscuro);
  base.position.y = 0.325;
  g.add(base);

  const alaBaja = new THREE.Mesh(new THREE.BoxGeometry(5.1, 1.9, 4.4), matConcreto);
  alaBaja.position.set(0, 1.6, 0);
  g.add(alaBaja);

  const ventanasBajas = new THREE.Mesh(new THREE.BoxGeometry(5.18, 0.65, 4.48), matVidrio);
  ventanasBajas.position.set(0, 1.75, 0);
  g.add(ventanasBajas);

  const torreCentral = new THREE.Mesh(new THREE.BoxGeometry(3.1, 4.4, 2.9), matAcero);
  torreCentral.position.set(-0.35, 4.35, -0.2);
  g.add(torreCentral);

  for (const altura of [3.4, 4.6, 5.7]) {
    const banda = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.48, 2.98), matVidrio);
    banda.position.set(-0.35, altura, -0.2);
    g.add(banda);
  }

  const cornisa = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.28, 3.25), matAceroOscuro);
  cornisa.position.set(-0.35, 6.62, -0.2);
  g.add(cornisa);

  const alaLateral = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.85, 2.6), matAceroOscuro);
  alaLateral.position.set(1.85, 2.05, -0.45);
  g.add(alaLateral);

  const anilloHelipuerto = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
  );
  anilloHelipuerto.rotation.x = -Math.PI / 2;
  anilloHelipuerto.position.set(1.85, 3.5, -0.45);
  anilloHelipuerto.userData.ignorarSombra = true;
  g.add(anilloHelipuerto);

  const portico = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 1.15), matAcero);
  portico.position.set(0, 2.1, 2.45);
  g.add(portico);

  const puertaModerna = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.55, 0.2), matVidrio);
  puertaModerna.position.set(0, 1.38, 2.22);
  g.add(puertaModerna);

  const mastilAntena = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.14, 2.3, 10),
    matAcero
  );
  mastilAntena.position.set(-0.95, 7.85, -0.75);
  g.add(mastilAntena);

  const platoRadar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.1, 0.22, 12),
    matAcero
  );
  platoRadar.rotation.z = Math.PI / 3;
  platoRadar.position.set(-0.62, 7.55, -0.75);
  g.add(platoRadar);

  const baliza = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), matBaliza);
  baliza.position.set(-0.95, 9.05, -0.75);
  baliza.name = 'baliza';
  g.add(baliza);

  return g;
}

/**
 * Centro Urbano Época III: Era Futura (blanco/titanio con núcleo energético azul neón).
 */
function construirModeloCentroEpoca3() {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.24,
    metalness: 0.62,
  });
  const matTitanioOscuro = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.3,
    metalness: 0.72,
  });
  const matBase = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.78,
  });
  const matNeon = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.5,
    roughness: 0.12,
  });

  // Plataforma hexagonal futurista
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, 0.65, 6), matBase);
  base.position.y = 0.325;
  g.add(base);

  const anilloBase = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 0.14, 6), matNeon);
  anilloBase.position.y = 0.7;
  g.add(anilloBase);

  // Cuerpo piramidal escalonado blanco titanio
  const nivel1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.3, 2.2, 6), matTitanio);
  nivel1.position.y = 1.85;
  g.add(nivel1);

  const nivel2 = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.4, 3.2, 6), matTitanioOscuro);
  nivel2.position.y = 4.5;
  g.add(nivel2);

  // Aletas arquitectónicas futuristas
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const aleta = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.4, 1.45), matTitanio);
    aleta.position.set(Math.cos(ang) * 2.15, 3.4, Math.sin(ang) * 2.15);
    aleta.rotation.y = -ang;
    g.add(aleta);

    const tiraNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.8, 0.18), matNeon);
    tiraNeon.position.set(Math.cos(ang) * 2.8, 3.4, Math.sin(ang) * 2.8);
    g.add(tiraNeon);
  }

  // Aguja superior con núcleo de energía levitante
  const corona = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.14, 10, 24), matTitanio);
  corona.rotation.x = Math.PI / 2;
  corona.position.y = 6.75;
  g.add(corona);

  const nucleo = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), matNeon);
  nucleo.position.y = 7.75;
  nucleo.name = 'nucleoFuturo';
  g.add(nucleo);

  const anilloEnergia = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 24), matNeon);
  anilloEnergia.position.y = 7.75;
  anilloEnergia.name = 'anilloEnergia';
  g.add(anilloEnergia);

  return g;
}

/**
 * Construye el modelo del Cuartel para Época I (o variante roja enemiga).
 */
function construirModeloCuartelEpoca1(esEnemigo = false, colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matPiedra = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x574c4c : 0x9c9284,
    roughness: 0.9,
  });
  const matMuro = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x6e2c2c : 0xbfa582,
    roughness: 0.86,
  });
  const matTecho = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0x991b1b : 0x8f3f2b,
    roughness: 0.8,
  });
  const matBando = new THREE.MeshStandardMaterial({
    color: esEnemigo ? 0xef4444 : colorJugador,
    roughness: 0.5,
  });
  const matMadera = new THREE.MeshStandardMaterial({
    color: 0x5a3820,
    roughness: 0.9,
  });

  // Base fortificada
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 4.2), matPiedra);
  base.position.y = 0.225;
  g.add(base);

  // Barracón principal
  const nave = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.85, 3.1), matMuro);
  nave.position.y = 1.375;
  g.add(nave);

  // Techo inclinado a dos aguas (prisma triangular usando cilindro de 3 caras)
  const techo = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 4.05, 3), matTecho);
  techo.rotation.z = Math.PI / 2;
  techo.rotation.x = Math.PI / 6;
  techo.position.y = 2.85;
  g.add(techo);

  // Almenas frontales de piedra
  for (const x of [-1.8, 1.8]) {
    const torreta = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.35, 0.75), matPiedra);
    torreta.position.set(x, 1.5, 1.55);
    g.add(torreta);
  }

  // Portón de salida de tropas
  const porton = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 1.45, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x261a14, roughness: 0.95 })
  );
  porton.position.set(0, 1.15, 1.58);
  g.add(porton);

  // Escudo emblemático sobre la entrada
  const escudo = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 12), matBando);
  escudo.rotation.x = Math.PI / 2;
  escudo.position.set(0, 2.25, 1.65);
  g.add(escudo);

  // Estandarte lateral
  const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), matMadera);
  asta.position.set(1.8, 3.4, 1.55);
  g.add(asta);

  const pendon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.48, 0.06), matBando);
  pendon.position.set(2.25, 4.15, 1.55);
  pendon.name = 'pendon';
  g.add(pendon);

  return g;
}

/**
 * Construye el modelo del Cuartel para Época II: Edad Moderna
 * (búnker/hangar metálico gris acero con antena táctica e iluminación azul).
 */
function construirModeloCuartelEpoca2(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matConcreto = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.7,
    metalness: 0.35,
  });
  const matAcero = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.32,
    metalness: 0.76,
  });
  const matOscuro = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.68,
  });
  const matLuzAzul = new THREE.MeshStandardMaterial({
    color: colorJugador,
    emissive: colorJugador,
    emissiveIntensity: 0.72,
    roughness: 0.2,
  });

  // Plataforma de acero reforzado
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.5, 4.4), matOscuro);
  base.position.y = 0.25;
  g.add(base);

  // Hangar principal blindado
  const hangar = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.1, 3.3), matConcreto);
  hangar.position.y = 1.55;
  g.add(hangar);

  // Techo metálico con costillas de refuerzo
  const techo = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.38, 3.55), matAcero);
  techo.position.y = 2.75;
  g.add(techo);

  for (const x of [-1.2, 0, 1.2]) {
    const costilla = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 3.65), matOscuro);
    costilla.position.set(x, 3.02, 0);
    g.add(costilla);
  }

  // Torre táctica de control
  const torre = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.4, 1.35), matAcero);
  torre.position.set(-1.35, 3.5, -0.75);
  g.add(torre);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 1.42), matLuzAzul);
  visor.position.set(-1.35, 3.7, -0.75);
  g.add(visor);

  // Antena de comunicaciones
  const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.7, 8), matAcero);
  antena.position.set(-1.35, 5.0, -0.75);
  g.add(antena);

  // Compuerta blindada frontal + franja luminosa
  const compuerta = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.55, 0.22), matOscuro);
  compuerta.position.set(0.3, 1.25, 1.65);
  g.add(compuerta);

  const franja = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.16, 0.18), matLuzAzul);
  franja.position.set(0.3, 2.22, 1.68);
  g.add(franja);

  return g;
}

/**
 * Cuartel Época III: Era Futura (cuartel cibernético blanco titanio + neón azul).
 */
function construirModeloCuartelEpoca3() {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.65 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.78 });
  const matNeon = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.5, 4.5), matOscuro);
  base.position.y = 0.25;
  g.add(base);

  const modulo = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.35, 3.4), matTitanio);
  modulo.position.y = 1.65;
  g.add(modulo);

  // Arcos futuristas sobre el techo
  for (const x of [-1.25, 0, 1.25]) {
    const arco = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, 3.7), matTitanio);
    arco.position.set(x, 3.05, 0);
    g.add(arco);
    const luzArco = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 3.76), matNeon);
    luzArco.position.set(x, 3.34, 0);
    g.add(luzArco);
  }

  // Portal de despliegue cibernético
  const portal = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.75, 0.22), matOscuro);
  portal.position.set(0, 1.38, 1.7);
  g.add(portal);

  const bordePortal = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.25), matNeon);
  bordePortal.position.set(0, 2.32, 1.72);
  g.add(bordePortal);

  const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 1.9, 8), matTitanio);
  antena.position.set(1.6, 3.85, -1.0);
  g.add(antena);

  const orbe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), matNeon);
  orbe.position.set(1.6, 4.9, -1.0);
  g.add(orbe);

  return g;
}

/**
 * Fábrica Pesada Época I (taller de maquinaria de asedio de piedra y madera).
 */
function construirModeloFabricaEpoca1() {
  const g = new THREE.Group();

  const matPiedra = new THREE.MeshStandardMaterial({ color: 0x8f8578, roughness: 0.92 });
  const matMadera = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.88 });
  const matTecho = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.82 });
  const matHierro = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.65 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.5, 4.8), matPiedra);
  base.position.y = 0.25;
  g.add(base);

  const nave = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.2, 3.8), matMadera);
  nave.position.y = 1.6;
  g.add(nave);

  const techo = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.45, 4.2), matTecho);
  techo.position.y = 2.9;
  g.add(techo);

  // Grúa de vigas para ensamblar catapultas
  const posteGrua = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 0.32), matMadera);
  posteGrua.position.set(2.0, 2.3, 1.6);
  g.add(posteGrua);

  const brazoGrua = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.24), matMadera);
  brazoGrua.position.set(1.15, 3.9, 1.6);
  g.add(brazoGrua);

  // Chimenea de forja
  const forja = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.4, 8), matPiedra);
  forja.position.set(-1.8, 3.4, -1.2);
  g.add(forja);

  const porton = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.85, 0.2), matHierro);
  porton.position.set(-0.2, 1.4, 1.92);
  g.add(porton);

  return g;
}

/**
 * Fábrica Pesada Época II (planta industrial blindada de acero para tanques).
 */
function construirModeloFabricaEpoca2() {
  const g = new THREE.Group();

  const matAcero = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.68 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
  const matClaro = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.34, metalness: 0.78 });
  const matAdvertencia = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.55, 5.0), matOscuro);
  base.position.y = 0.275;
  g.add(base);

  const hangar = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.55, 4.0), matAcero);
  hangar.position.y = 1.8;
  g.add(hangar);

  // Techo industrial en diente de sierra
  for (const x of [-1.4, 0, 1.4]) {
    const tragaluz = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 4.05, 3), matClaro);
    tragaluz.rotation.x = Math.PI / 2;
    tragaluz.position.set(x, 3.4, 0);
    g.add(tragaluz);
  }

  // Dos chimeneas industriales metálicas
  for (const x of [-1.9, -1.0]) {
    const chimenea = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.7, 10), matOscuro);
    chimenea.position.set(x, 4.1, -1.4);
    g.add(chimenea);
  }

  const rampa = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.1), matAdvertencia);
  rampa.position.set(0.3, 0.56, 2.45);
  g.add(rampa);

  const compuerta = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.0, 0.22), matOscuro);
  compuerta.position.set(0.3, 1.55, 2.02);
  g.add(compuerta);

  return g;
}

/**
 * Fábrica Pesada Época III (planta robótica futurista blanco titanio + arcos neón para Mechas).
 */
function construirModeloFabricaEpoca3() {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.65 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.8 });
  const matNeon = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.5,
    roughness: 0.12,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.55, 5.2), matOscuro);
  base.position.y = 0.275;
  g.add(base);

  const nave = new THREE.Mesh(new THREE.BoxGeometry(5.1, 2.9, 4.2), matTitanio);
  nave.position.y = 2.0;
  g.add(nave);

  // Pórtico robótico superior con energía cian
  for (const x of [-1.7, 1.7]) {
    const pilar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.6, 0.9), matTitanio);
    pilar.position.set(x, 2.8, 0.3);
    g.add(pilar);
  }
  const puente = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.55, 0.85), matOscuro);
  puente.position.set(0, 4.95, 0.3);
  g.add(puente);

  const barraNeon = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 0.92), matNeon);
  barraNeon.position.set(0, 4.95, 0.3);
  g.add(barraNeon);

  // Compuerta de lanzamiento de Mechas
  const compuerta = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.3, 0.22), matOscuro);
  compuerta.position.set(0, 1.7, 2.12);
  g.add(compuerta);

  const marcoNeon = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 0.28), matNeon);
  marcoNeon.position.set(0, 2.95, 2.14);
  g.add(marcoNeon);

  return g;
}

/**
 * Hangar Aéreo Época II: Edad Moderna (pista asfaltada con balizas luminosas, estructura techada y radar).
 */
function construirModeloHangarEpoca2(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matPista = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const matLinea = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const matAcero = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.36, metalness: 0.72 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.65 });
  const matFaccion = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.45, metalness: 0.4 });
  const matBaliza = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // Pista de despegue alargada
  const pista = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.24, 5.4), matPista);
  pista.position.y = 0.12;
  g.add(pista);

  // Líneas discontinuas de pista
  for (const lz of [-1.7, -0.5, 0.7, 1.9]) {
    const raya = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.65), matLinea);
    raya.position.set(1.35, 0.25, lz);
    g.add(raya);
  }

  // Hangar techado arqueado en el costado izquierdo de la pista
  const nave = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.75, 4.2), matOscuro);
  nave.position.set(-1.35, 1.1, -0.15);
  g.add(nave);

  const boveda = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 4.25, 12, 1, false, 0, Math.PI),
    matAcero
  );
  boveda.rotation.z = Math.PI / 2;
  boveda.rotation.y = Math.PI / 2;
  boveda.position.set(-1.35, 1.95, -0.15);
  g.add(boveda);

  const franjaFaccion = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.28, 4.26), matFaccion);
  franjaFaccion.position.set(-1.35, 1.85, -0.15);
  g.add(franjaFaccion);

  // Torre de control aérea con radar
  const torre = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 1.1), matAcero);
  torre.position.set(-2.35, 1.8, -2.0);
  g.add(torre);

  const radar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.16), matFaccion);
  radar.position.set(-2.35, 3.7, -2.0);
  radar.name = 'radarHangar';
  g.add(radar);

  // 4 balizas luminosas a lo largo de los bordes de la pista
  for (const [bx, bz] of [
    [0.2, -2.3],
    [0.2, 2.3],
    [2.7, -2.3],
    [2.7, 2.3],
  ]) {
    const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.55, 6), matOscuro);
    poste.position.set(bx, 0.5, bz);
    g.add(poste);
    const luz = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), matBaliza);
    luz.position.set(bx, 0.82, bz);
    luz.name = 'balizaPista';
    g.add(luz);
  }

  return g;
}

/**
 * Hangar Aéreo Época III: Era Futura (plataforma de titanio con guías luminosas neón).
 */
function construirModeloHangarEpoca3(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.68 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.8 });
  const matFaccion = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.35, metalness: 0.5 });
  const matNeon = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.65,
    roughness: 0.12,
  });

  const plataforma = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.32, 5.6), matOscuro);
  plataforma.position.y = 0.16;
  g.add(plataforma);

  // Guías neón de pista de despegue
  for (const gx of [0.35, 2.65]) {
    const guia = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 4.9), matNeon);
    guia.position.set(gx, 0.34, 0);
    g.add(guia);
  }

  // Plataforma circular holográfica de lanzamiento
  const pad = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 24), matNeon);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(1.5, 0.35, 0);
  pad.userData.ignorarSombra = true;
  g.add(pad);

  // Arco futurista del hangar
  const nave = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 4.4), matTitanio);
  nave.position.set(-1.45, 1.4, -0.1);
  g.add(nave);

  for (const az of [-1.4, 0, 1.4]) {
    const costilla = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.32, 0.28), matFaccion);
    costilla.position.set(-1.45, 2.62, az);
    g.add(costilla);
  }

  const torre = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 3.8, 6), matTitanio);
  torre.position.set(-2.4, 2.2, -2.05);
  g.add(torre);

  const baliza = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), matNeon);
  baliza.position.set(-2.4, 4.45, -2.05);
  baliza.name = 'radarHangar';
  g.add(baliza);

  return g;
}

/**
 * Centro de Investigación Época I: Edad Antigua (estructura clásica con cúpula y columnas).
 */
function construirModeloUniversidadEpoca1(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matMarmol = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.78 });
  const matPiedra = new THREE.MeshStandardMaterial({ color: 0xb8aa94, roughness: 0.88 });
  const matCupula = new THREE.MeshStandardMaterial({ color: 0xc25b3c, roughness: 0.72 });
  const matOro = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.75 });
  const matFaccion = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.5 });

  // Escalinata y base de mármol
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.55, 5.2), matPiedra);
  base.position.y = 0.275;
  g.add(base);

  // Cuerpo clásico principal
  const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 3.8), matMarmol);
  cuerpo.position.set(0, 1.65, -0.25);
  g.add(cuerpo);

  // Frontón / pórtico con 4 columnas clásicas al frente
  for (const cx of [-1.65, -0.55, 0.55, 1.65]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 2.2, 10), matMarmol);
    col.position.set(cx, 1.65, 2.05);
    g.add(col);
  }
  const entablamento = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.34, 0.9), matPiedra);
  entablamento.position.set(0, 2.88, 1.85);
  g.add(entablamento);

  // Tambor y gran cúpula clásica
  const tambor = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.8, 0.85, 16), matMarmol);
  tambor.position.set(0, 3.15, -0.25);
  g.add(tambor);

  const cupula = new THREE.Mesh(
    new THREE.SphereGeometry(1.68, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    matCupula
  );
  cupula.position.set(0, 3.55, -0.25);
  g.add(cupula);

  const aguja = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 8), matOro);
  aguja.position.set(0, 5.55, -0.25);
  g.add(aguja);

  const banda = new THREE.Mesh(new THREE.BoxGeometry(4.66, 0.26, 3.86), matFaccion);
  banda.position.set(0, 2.55, -0.25);
  g.add(banda);

  return g;
}

/**
 * Centro de Investigación Época II: Edad Moderna (laboratorio moderno con cúpula observatorio).
 */
function construirModeloUniversidadEpoca2(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matConcreto = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.25 });
  const matAcero = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.72 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const matVidrio = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.16,
    metalness: 0.82,
  });
  const matFaccion = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.42, metalness: 0.45 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.55, 5.4), matOscuro);
  base.position.y = 0.275;
  g.add(base);

  const labPrincipal = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.3, 4.1), matConcreto);
  labPrincipal.position.set(0, 1.7, 0);
  g.add(labPrincipal);

  const ventanales = new THREE.Mesh(new THREE.BoxGeometry(5.28, 0.75, 4.18), matVidrio);
  ventanales.position.set(0, 1.85, 0);
  g.add(ventanales);

  const franja = new THREE.Mesh(new THREE.BoxGeometry(5.32, 0.22, 4.22), matFaccion);
  franja.position.set(0, 2.75, 0);
  g.add(franja);

  // Cúpula metálica de observatorio científico
  const cupulaObs = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    matAcero
  );
  cupulaObs.position.set(-0.65, 2.85, -0.15);
  g.add(cupulaObs);

  const ranuraObs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.55, 1.65), matVidrio);
  ranuraObs.position.set(-0.65, 3.65, 0.45);
  g.add(ranuraObs);

  // Antena parabólica de laboratorio
  const soporteAntena = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.5, 8), matOscuro);
  soporteAntena.position.set(1.75, 3.55, -0.85);
  g.add(soporteAntena);

  const parabolica = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.12, 0.28, 14), matAcero);
  parabolica.position.set(1.75, 4.35, -0.85);
  parabolica.rotation.x = 0.65;
  parabolica.name = 'radarUniversidad';
  g.add(parabolica);

  return g;
}

/**
 * Centro de Investigación Época III: Era Futura (complejo científico titanio + cúpula de energía cian).
 */
function construirModeloUniversidadEpoca3(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.68 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.82 });
  const matFaccion = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.35, metalness: 0.55 });
  const matCupulaEnergia = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.58,
    roughness: 0.08,
    metalness: 0.2,
  });
  const matNucleo = new THREE.MeshStandardMaterial({
    color: 0xa5f3fc,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.6, 8), matOscuro);
  base.position.y = 0.3;
  g.add(base);

  const plataforma = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.2, 1.55, 8), matTitanio);
  plataforma.position.y = 1.38;
  g.add(plataforma);

  // 4 arcos estructurales rodeando la cúpula de energía cian
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const pilar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.2, 0.9), matFaccion);
    pilar.position.set(Math.cos(ang) * 2.35, 2.6, Math.sin(ang) * 2.35);
    pilar.rotation.y = -ang;
    g.add(pilar);
  }

  // Gran cúpula de energía cian translúcida
  const cupulaCian = new THREE.Mesh(
    new THREE.SphereGeometry(2.25, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    matCupulaEnergia
  );
  cupulaCian.position.y = 2.1;
  g.add(cupulaCian);

  // Núcleo científico giratorio dentro de la cúpula
  const nucleo = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), matNucleo);
  nucleo.position.y = 3.25;
  nucleo.name = 'nucleoCiencia';
  g.add(nucleo);

  const anillo = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 8, 24), matNucleo);
  anillo.position.y = 3.25;
  anillo.name = 'anilloCiencia';
  g.add(anillo);

  return g;
}

/**
 * Construye el modelo de Torre de Vigilancia para Época I: Edad Antigua
 * (estructura alta de piedra, madera y techo terracota con mirador).
 */
function construirModeloTorreEpoca1(colorJugador = 0x2b6cb0) {
  const g = new THREE.Group();

  const matPiedra = new THREE.MeshStandardMaterial({ color: 0xa69b8d, roughness: 0.9 });
  const matPiedraOscura = new THREE.MeshStandardMaterial({ color: 0x7c7469, roughness: 0.92 });
  const matMadera = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.88 });
  const matTecho = new THREE.MeshStandardMaterial({ color: 0xb85234, roughness: 0.78 });
  const matBando = new THREE.MeshStandardMaterial({ color: colorJugador, roughness: 0.5 });

  // Basamento ancho de piedra
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.7, 2.7), matPiedraOscura);
  base.position.y = 0.35;
  g.add(base);

  // Cuerpo alto troncocónico/cuadrado de piedra
  const fuste = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 4.1, 8), matPiedra);
  fuste.position.y = 2.65;
  g.add(fuste);

  // Plataforma de madera (mirador)
  const plataforma = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.32, 2.55), matMadera);
  plataforma.position.y = 4.78;
  g.add(plataforma);

  // Almenas / barandal de madera
  const barandales = [
    [0, 5.25, 1.15, 2.55, 0.62, 0.2],
    [0, 5.25, -1.15, 2.55, 0.62, 0.2],
    [1.15, 5.25, 0, 0.2, 0.62, 2.15],
    [-1.15, 5.25, 0, 0.2, 0.62, 2.15],
  ];
  for (const [x, y, z, w, h, d] of barandales) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matMadera);
    m.position.set(x, y, z);
    g.add(m);
  }

  // Pilares esquineros del techo
  for (const [x, z] of [
    [-1.02, -1.02],
    [1.02, -1.02],
    [-1.02, 1.02],
    [1.02, 1.02],
  ]) {
    const pilar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 6), matMadera);
    pilar.position.set(x, 5.65, z);
    g.add(pilar);
  }

  // Techo piramidal terracota
  const techo = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.45, 4), matTecho);
  techo.rotation.y = Math.PI / 4;
  techo.position.y = 6.95;
  g.add(techo);

  // Pendón azul de vigilancia
  const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 6), matMadera);
  asta.position.set(0, 8.05, 0);
  g.add(asta);

  const pendon = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.36, 0.05), matBando);
  pendon.position.set(0.38, 8.35, 0);
  pendon.name = 'pendon';
  g.add(pendon);

  return g;
}

/**
 * Construye el modelo de Torre de Vigilancia para Época II: Edad Moderna
 * (torre blindada metálica gris acero con cabina acristalada y torreta giratoria doble).
 */
function construirModeloTorreEpoca2() {
  const g = new THREE.Group();

  const matOscuro = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.72,
  });
  const matConcreto = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.62,
    metalness: 0.38,
  });
  const matAcero = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.28,
    metalness: 0.82,
  });
  const matLuz = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.95,
    roughness: 0.18,
  });

  // Base blindada octogonal
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.75, 0.85, 8), matOscuro);
  base.position.y = 0.425;
  g.add(base);

  // Columna metálica blindada
  const fuste = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.18, 4.35, 8), matConcreto);
  fuste.position.y = 2.95;
  g.add(fuste);

  // Anillos de refuerzo metálicos
  for (const h of [1.8, 3.3, 4.7]) {
    const aro = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.14, 0.24, 8), matAcero);
    aro.position.y = h;
    g.add(aro);
  }

  // Cabina de sensores iluminada
  const cabina = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.18, 0.85, 8), matOscuro);
  cabina.position.y = 5.45;
  g.add(cabina);

  const visor = new THREE.Mesh(new THREE.CylinderGeometry(1.31, 1.31, 0.26, 8), matLuz);
  visor.position.y = 5.5;
  g.add(visor);

  // Cabeza de torreta giratoria automática
  const torreta = new THREE.Group();
  torreta.position.y = 6.35;
  torreta.name = 'torretaGiratoria';

  const carcasa = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.82, 1.55), matAcero);
  torreta.add(carcasa);

  // Cañones dobles
  for (const x of [-0.32, 0.32]) {
    const canon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.65, 8), matOscuro);
    canon.rotation.x = Math.PI / 2;
    canon.position.set(x, 0.05, 1.15);
    torreta.add(canon);

    const boca = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 8), matLuz);
    boca.rotation.x = Math.PI / 2;
    boca.position.set(x, 0.05, 1.98);
    torreta.add(boca);
  }

  // Antena superior en la torreta
  const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 1.1, 6), matAcero);
  antena.position.set(0, 0.92, -0.35);
  torreta.add(antena);

  const baliza = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), matLuz);
  baliza.position.set(0, 1.52, -0.35);
  baliza.name = 'baliza';
  torreta.add(baliza);

  g.add(torreta);
  return g;
}

/**
 * Torre de Vigilancia Época III: Era Futura (obelisco blanco titanio con emisor láser cian).
 */
function construirModeloTorreEpoca3() {
  const g = new THREE.Group();

  const matTitanio = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.65 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.82 });
  const matNeon = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.7,
    roughness: 0.1,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.85, 6), matOscuro);
  base.position.y = 0.425;
  g.add(base);

  const fuste = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.25, 4.8, 6), matTitanio);
  fuste.position.y = 3.2;
  g.add(fuste);

  // Aletas verticales con franja neón
  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const aleta = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.6, 0.85), matTitanio);
    aleta.position.set(Math.cos(ang) * 0.95, 3.2, Math.sin(ang) * 0.95);
    aleta.rotation.y = -ang;
    g.add(aleta);
  }

  // Emisor láser giratorio en la cúspide
  const torreta = new THREE.Group();
  torreta.position.y = 6.35;
  torreta.name = 'torretaGiratoria';

  const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 8, 20), matOscuro);
  anillo.rotation.x = Math.PI / 2;
  torreta.add(anillo);

  const cristal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), matNeon);
  cristal.position.y = 0.45;
  cristal.name = 'nucleoFuturo';
  torreta.add(cristal);

  const proyector = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.35, 8), matTitanio);
  proyector.rotation.x = Math.PI / 2;
  proyector.position.set(0, 0.35, 0.9);
  torreta.add(proyector);

  const lente = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), matNeon);
  lente.position.set(0, 0.35, 1.58);
  torreta.add(lente);

  g.add(torreta);
  return g;
}

/**
 * Armazón ligero visible mientras una Torre de Vigilancia está en construcción.
 */
function construirAndamioTorre() {
  const g = new THREE.Group();
  const matAndamio = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.2, 2.9),
    new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95 })
  );
  base.position.y = 0.1;
  g.add(base);

  for (const [x, z] of [
    [-1.25, -1.25],
    [1.25, -1.25],
    [-1.25, 1.25],
    [1.25, 1.25],
  ]) {
    const poste = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.4, 0.14), matAndamio);
    poste.position.set(x, 2.2, z);
    g.add(poste);
  }

  for (const y of [2.1, 4.1]) {
    const v1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.1), matAndamio);
    v1.position.set(0, y, 1.25);
    g.add(v1);
    const v2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.1), matAndamio);
    v2.position.set(0, y, -1.25);
    g.add(v2);
  }

  return g;
}

/**
 * Armazón ligero visible mientras un Cuartel está en construcción.
 */
function construirAndamioConstruccion() {
  const g = new THREE.Group();
  const matAndamio = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.85,
  });

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95 })
  );
  base.position.y = 0.1;
  g.add(base);

  const esquinas = [
    [-2.0, -1.8],
    [2.0, -1.8],
    [-2.0, 1.8],
    [2.0, 1.8],
  ];
  for (const [x, z] of esquinas) {
    const poste = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.16), matAndamio);
    poste.position.set(x, 1.2, z);
    g.add(poste);
  }

  // Travesaños superiores
  const viga1 = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.12, 0.12), matAndamio);
  viga1.position.set(0, 2.25, 1.8);
  g.add(viga1);

  const viga2 = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.12, 0.12), matAndamio);
  viga2.position.set(0, 2.25, -1.8);
  g.add(viga2);

  return g;
}

/**
 * Gestor central de todas las entidades 3D del juego.
 */
export class GestorEntidades {
  constructor(escena, colorJugadorHex = COLORES_CIVILIZACION.azul.hex) {
    this.escena = escena;
    this.colorJugadorHex = colorJugadorHex;
    this.centroUrbano = null;
    this.centrosUrbanosJugador = [];
    this.centroUrbanoEnemigo = null;
    this.cuarteles = [];
    this.fabricas = [];
    this.hangares = [];
    this.universidades = [];
    this.torres = [];
    this.viviendas = [];
    this.depositos = [];
    this.carretas = [];
    this.murallas = [];
    this.portones = [];
    this.recursos = [];
    this.aldeanos = [];
    this.unidadesMilitares = [];

    this.marcadoresOrden = [];
    this.efectosPulso = [];

    this.siguienteIdAldeano = 1;
    this.siguienteIdMilitar = 1;
    this.siguienteIdCentro = 1;
    this.siguienteIdCuartel = 1;
    this.siguienteIdFabrica = 1;
    this.siguienteIdHangar = 1;
    this.siguienteIdUniversidad = 1;
    this.siguienteIdTorre = 1;
    this.siguienteIdVivienda = 1;
    this.siguienteIdDeposito = 1;
    this.siguienteIdCarreta = 1;
    this.siguienteIdMuralla = 1;
    this.siguienteIdPorton = 1;
    this.epocaActual = 1;

    // Bonificaciones permanentes del Centro de Investigación (jugador)
    this.multiplicadorDanoJugador = 1.0;
    this.multiplicadorVidaJugador = 1.0;

    // Datos de decoración instanciada (árboles y rocas) sincronizable con la Niebla de Guerra
    this._decoracionInstanciada = null;
    this._matrizCero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.navegacion = null;
  }

  vincularNavegacion(navegacion) {
    this.navegacion = navegacion;
  }

  /**
   * Crea un Centro Urbano (jugador o enemigo).
   */
  crearCentroUrbano(x = 0, z = 0, bando = 'jugador', enConstruccion = false) {
    const esEnemigo = bando === 'enemigo';
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca1 = construirModeloCentroEpoca1(esEnemigo, this.colorJugadorHex);
    const modeloEpoca2 = esEnemigo ? null : construirModeloCentroEpoca2(this.colorJugadorHex);
    const modeloEpoca3 = esEnemigo ? null : construirModeloCentroEpoca3();
    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.45, 1.25, 1.35);

    if (!esEnemigo) {
      modeloEpoca1.visible = this.epocaActual === 1;
      if (modeloEpoca2) modeloEpoca2.visible = this.epocaActual === 2;
      if (modeloEpoca3) modeloEpoca3.visible = this.epocaActual >= 3;
    } else {
      if (modeloEpoca2) modeloEpoca2.visible = false;
      if (modeloEpoca3) modeloEpoca3.visible = false;
    }

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      if (modeloEpoca2) modeloEpoca2.scale.y = 0.15;
      if (modeloEpoca3) modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(
      4.15,
      4.55,
      esEnemigo ? 0xef4444 : 0x22c55e
    );

    grupo.add(modeloEpoca1, andamio, anilloSeleccion);
    if (modeloEpoca2) grupo.add(modeloEpoca2);
    if (modeloEpoca3) grupo.add(modeloEpoca3);

    const numCentro = esEnemigo ? 0 : this.siguienteIdCentro++;
    const maxHpReal = esEnemigo ? 500 : Math.round(500 * this.multiplicadorVidaJugador);
    const entidad = {
      id: esEnemigo ? 'centro-urbano-enemigo' : `centro-urbano-jugador-${numCentro}`,
      tipo: 'centro_urbano',
      bando,
      esEdificio: true,
      nombre: esEnemigo
        ? 'Centro Urbano Enemigo'
        : numCentro === 1
        ? 'Centro Urbano'
        : `Centro Urbano #${numCentro}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 3.9,
      radioVisionNiebla: esEnemigo ? 0 : 32,
      alturaBarraHp: 8.2,
      maxHpBase: 500,
      hp: enConstruccion ? 100 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 100,
      vivo: true,
      seleccionado: false,
      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 6.0,
      tiempoConstruccion: 6.0,
      colaProduccion: [],
      animacionEvolucion: 0,
      humoChimenea: modeloEpoca1.userData.humo || null,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    if (esEnemigo) {
      this.centroUrbanoEnemigo = entidad;
    } else {
      this.centrosUrbanosJugador.push(entidad);
      if (!this.centroUrbano || !this.centroUrbano.vivo) {
        this.centroUrbano = entidad;
      }
    }
    this.navegacion?.actualizarMapaNavegacion();

    // Mejorar Centro Urbano Época II (City Kit) y Época III (Space Kit) para el jugador
    if (!esEnemigo && modeloEpoca2) {
      Promise.all([
        clonarModeloGLB('city/building-skyscraper-a.glb', {
          alturaObjetivo: 11.6,
          tinteHex: this.colorJugadorHex,
        }),
        clonarModeloGLB('city/building-d.glb', {
          alturaObjetivo: 5.4,
          tinteHex: this.colorJugadorHex,
        }),
      ])
        .then(([torreCentral, alaLat]) => {
          if (!entidad.vivo) return;
          for (const ch of modeloEpoca2.children) ch.visible = false;
          torreCentral.position.set(0, 0, -0.45);
          alaLat.position.set(-3.45, 0, 0.65);
          const alaDer = alaLat.clone(true);
          alaDer.position.set(3.45, 0, 0.65);
          modeloEpoca2.add(torreCentral, alaLat, alaDer);
          etiquetarEntidad(modeloEpoca2, entidad, true);
        })
        .catch(() => {});
    }

    if (!esEnemigo && modeloEpoca3) {
      Promise.all([
        clonarModeloGLB('space/structure_detailed.glb', {
          anchoObjetivo: 8.4,
          tinteHex: this.colorJugadorHex,
        }),
        clonarModeloGLB('space/hangar_roundB.glb', {
          anchoObjetivo: 6.1,
          emisivoHex: 0x06b6d4,
          emisivoIntensidad: 0.28,
        }),
        clonarModeloGLB('space/machine_generatorLarge.glb', {
          alturaObjetivo: 3.6,
          emisivoHex: 0x06b6d4,
          emisivoIntensidad: 0.35,
        }),
        clonarModeloGLB('space/satelliteDish_large.glb', {
          alturaObjetivo: 3.9,
          emisivoHex: 0x22d3ee,
          emisivoIntensidad: 0.3,
        }),
      ])
        .then(([baseSciFi, cupula, gen, antena]) => {
          if (!entidad.vivo) return;
          for (const ch of modeloEpoca3.children) ch.visible = false;
          baseSciFi.position.set(0, 0, 0);
          cupula.position.set(0, 3.1, -0.25);
          gen.position.set(3.3, 0, 2.0);
          antena.position.set(-2.2, 5.35, -0.45);
          antena.name = 'radarHangar';
          modeloEpoca3.add(baseSciFi, cupula, gen, antena);
          etiquetarEntidad(modeloEpoca3, entidad, true);
        })
        .catch(() => {});
    }

    if (esEnemigo) {
      this.centroUrbanoEnemigo = entidad;
    } else if (!this.centroUrbano) {
      this.centroUrbano = entidad;
    }
    return entidad;
  }

  crearFantasmaCentroUrbano() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.6, 4.8), matFantasma);
    base.position.y = 1.3;
    grupo.add(base);
    const techo = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.0, 4), matFantasma);
    techo.rotation.y = Math.PI / 4;
    techo.position.y = 3.5;
    grupo.add(techo);
    const borde = new THREE.Mesh(
      new THREE.RingGeometry(3.8, 4.2, 36),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);
    grupo.visible = false;
    this.escena.add(grupo);
    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea una Vivienda (+8 población máxima, evoluciona visualmente en las 3 épocas).
   */
  crearVivienda(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    // Época I: Cabaña medieval de piedra, madera y tejado cálido
    const modeloEpoca1 = new THREE.Group();
    const matPiedra = new THREE.MeshStandardMaterial({ color: 0x8f8777, roughness: 0.95, flatShading: true });
    const matEnlucido = new THREE.MeshStandardMaterial({ color: 0xe6d6b2, roughness: 0.9, flatShading: true });
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x5a3a1f, roughness: 0.9, flatShading: true });
    const matTejado = new THREE.MeshStandardMaterial({ color: 0xc27828, roughness: 0.82, flatShading: true });
    const matPuerta = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.95, flatShading: true });
    const zoc1 = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.45, 2.7), matPiedra);
    zoc1.position.y = 0.225;
    const muro1 = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.35, 2.5), matEnlucido);
    muro1.position.y = 1.12;
    const tej1 = crearTejadoDosAguas(3.3, 3.6, 1.35, matTejado);
    tej1.position.y = 1.76;
    const puerta1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.05, 0.14), matPuerta);
    puerta1.position.set(0, 0.72, 1.26);
    const chim1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 0.45), matPiedra);
    chim1.position.set(-0.9, 2.45, -0.5);
    const viga1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 2.58), matMadera);
    viga1.position.y = 1.75;
    modeloEpoca1.add(zoc1, muro1, tej1, puerta1, chim1, viga1);

    // Época II: Casa residencial moderna de hormigón y techo de color facción
    const modeloEpoca2 = new THREE.Group();
    const matPared2 = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.72, flatShading: true });
    const matTecho2 = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.55, flatShading: true });
    const matVidrio2 = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.2, metalness: 0.6, flatShading: true });
    const cuerpo2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.8), matPared2);
    cuerpo2.position.y = 1.1;
    const techo2 = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.35, 3.1), matTecho2);
    techo2.position.y = 2.35;
    const vent2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 2.86), matVidrio2);
    vent2.position.y = 1.35;
    modeloEpoca2.add(cuerpo2, techo2, vent2);

    // Época III: Módulo habitacional futurista con domo luminoso cian
    const modeloEpoca3 = new THREE.Group();
    const matTit3 = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.72, flatShading: true });
    const matNeon3 = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      roughness: 0.15,
      flatShading: true,
    });
    const base3 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 1.1, 8), matTit3);
    base3.position.y = 0.55;
    const domo3 = new THREE.Mesh(new THREE.SphereGeometry(1.45, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), matNeon3);
    domo3.position.y = 1.05;
    modeloEpoca3.add(base3, domo3);

    const andamio = construirAndamioConstruccion();
    andamio.scale.set(0.85, 0.8, 0.85);
    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;
    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(2.05, 2.35, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const num = this.siguienteIdVivienda++;
    const maxHpReal = Math.round(180 * this.multiplicadorVidaJugador);
    const entidad = {
      id: `vivienda-${bando}-${num}`,
      tipo: 'vivienda',
      bando,
      esEdificio: true,
      nombre: `Vivienda #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 2.0,
      radioVisionNiebla: 12,
      alturaBarraHp: 3.9,
      maxHpBase: 180,
      hp: enConstruccion ? 45 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 45,
      vivo: true,
      seleccionado: false,
      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 2.5,
      tiempoConstruccion: 2.5,
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.viviendas.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();
    return entidad;
  }

  crearFantasmaVivienda() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.8, 2.7), matFantasma);
    cuerpo.position.y = 0.9;
    grupo.add(cuerpo);
    const techo = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.2, 4), matFantasma);
    techo.rotation.y = Math.PI / 4;
    techo.position.y = 2.4;
    grupo.add(techo);
    const borde = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.2, 28),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);
    grupo.visible = false;
    this.escena.add(grupo);
    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea un Depósito de Recursos (acopio cercano para aldeanos + 1 Carreta automática).
   */
  crearDepositoRecursos(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    // Época I: Almacén medieval de madera y piedra con techado abierto y cajas
    const modeloEpoca1 = new THREE.Group();
    const matPiedra = new THREE.MeshStandardMaterial({ color: 0x857867, roughness: 0.94, flatShading: true });
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9, flatShading: true });
    const matTecho = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.72, flatShading: true });
    const matOro = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.4, flatShading: true });
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 3.4), matPiedra);
    base1.position.y = 0.175;
    const muroFondo = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.8, 1.4), matMadera);
    muroFondo.position.set(0, 1.25, -0.75);
    for (const px of [-1.8, 1.8]) {
      const poste = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.9, 0.24), matMadera);
      poste.position.set(px, 1.3, 1.35);
      modeloEpoca1.add(poste);
    }
    const tejado1 = crearTejadoDosAguas(3.9, 4.5, 1.3, matTecho);
    tejado1.position.y = 2.15;
    const pilaCajas = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.9), matOro);
    pilaCajas.position.set(-0.7, 0.72, 0.55);
    modeloEpoca1.add(base1, muroFondo, tejado1, pilaCajas);

    // Época II: Nave logística de acero con plataforma de carga
    const modeloEpoca2 = new THREE.Group();
    const matAcero = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6, flatShading: true });
    const matFacc2 = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.48, flatShading: true });
    const nave2 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.4, 3.4), matAcero);
    nave2.position.y = 1.2;
    const franja2 = new THREE.Mesh(new THREE.BoxGeometry(4.48, 0.38, 3.48), matFacc2);
    franja2.position.y = 2.15;
    modeloEpoca2.add(nave2, franja2);

    // Época III: Terminal de tele-carga futurista con anillo cian
    const modeloEpoca3 = new THREE.Group();
    const matTit3 = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.24, metalness: 0.75, flatShading: true });
    const matCian3 = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.35,
      flatShading: true,
    });
    const pad3 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.9, 3.6), matTit3);
    pad3.position.y = 0.45;
    const nucleo3 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), matTit3);
    nucleo3.position.set(0, 1.6, -0.35);
    const luz3 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.35, 2.3), matCian3);
    luz3.position.set(0, 2.45, -0.35);
    modeloEpoca3.add(pad3, nucleo3, luz3);

    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.05, 0.95, 0.95);
    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;
    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(2.55, 2.88, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const num = this.siguienteIdDeposito++;
    const maxHpReal = Math.round(260 * this.multiplicadorVidaJugador);
    const entidad = {
      id: `deposito-${bando}-${num}`,
      tipo: 'deposito',
      bando,
      esEdificio: true,
      nombre: `Depósito de Recursos #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 2.55,
      radioVisionNiebla: 18,
      alturaBarraHp: 4.5,
      maxHpBase: 260,
      hp: enConstruccion ? 60 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 60,
      vivo: true,
      seleccionado: false,
      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 3.5,
      tiempoConstruccion: 3.5,
      almacen: { madera: 0, alimento: 0, hierro: 0, oro: 0 },
      temporizadorEnvio: 0,
      carreta: null,
      temporizadorReemplazoCarreta: 0,
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.depositos.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();
    return entidad;
  }

  crearFantasmaDeposito() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const caja = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 3.4), matFantasma);
    caja.position.y = 1.1;
    grupo.add(caja);
    const borde = new THREE.Mesh(
      new THREE.RingGeometry(2.45, 2.8, 30),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);
    grupo.visible = false;
    this.escena.add(grupo);
    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea una Carreta / Vehículo de Suministro vinculado a un Depósito de Recursos.
   */
  crearCarretaSuministro(deposito) {
    const puntoSpawn = this.obtenerPuntoSpawnEdificio(deposito, 0);
    const grupo = new THREE.Group();
    grupo.position.set(puntoSpawn.x, obtenerElevacionSuelo(puntoSpawn.x, puntoSpawn.z), puntoSpawn.z);

    // Fallback visual rápido por época
    const modeloEpoca1 = new THREE.Group();
    const matMad = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9, flatShading: true });
    const matCarga = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65, flatShading: true });
    const caja1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 1.55), matMad);
    caja1.position.y = 0.55;
    const carga1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 1.05), matCarga);
    carga1.position.y = 0.95;
    carga1.name = 'cargaVisual';
    carga1.visible = false;

    // Caballo de tiro low-poly enganchado al frente de la carreta (+Z) en Época I
    const caballo = new THREE.Group();
    caballo.position.set(0, 0, 1.38);
    const matPeloCab = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.88, flatShading: true });
    const matCrin = new THREE.MeshStandardMaterial({ color: 0x2b180c, roughness: 0.92, flatShading: true });
    const matArnes = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.6, flatShading: true });
    const lomo = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 1.08), matPeloCab);
    lomo.position.y = 0.84;
    const cuello = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.34), matPeloCab);
    cuello.position.set(0, 1.16, 0.44);
    cuello.rotation.x = 0.35;
    const cabezaCab = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.48), matPeloCab);
    cabezaCab.position.set(0, 1.32, 0.72);
    cabezaCab.rotation.x = 0.25;
    const crin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.16), matCrin);
    crin.position.set(0, 1.24, 0.34);
    crin.rotation.x = 0.35;
    const cola = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.12), matCrin);
    cola.position.set(0, 0.76, -0.58);
    cola.rotation.x = -0.35;
    const arnes = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.22), matArnes);
    arnes.position.set(0, 0.86, 0.18);
    caballo.add(lomo, cuello, cabezaCab, crin, cola, arnes);
    for (const [px, pz] of [
      [-0.18, 0.36],
      [0.18, 0.36],
      [-0.18, -0.36],
      [0.18, -0.36],
    ]) {
      const pata = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.14), matPeloCab);
      pata.position.set(px, 0.31, pz);
      caballo.add(pata);
    }
    // Dos varas de tiro conectando el arnés con la carreta
    for (const vx of [-0.34, 0.34]) {
      const vara = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.15), matMad);
      vara.position.set(vx, 0.72, -0.45);
      caballo.add(vara);
    }

    modeloEpoca1.add(caja1, carga1, caballo);

    const modeloEpoca2 = new THREE.Group();
    const matCam = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.45, metalness: 0.45, flatShading: true });
    const chasis2 = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.75, 1.9), matCam);
    chasis2.position.y = 0.55;
    modeloEpoca2.add(chasis2);

    const modeloEpoca3 = new THREE.Group();
    const matHover = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.78, flatShading: true });
    const matNeon = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.4, flatShading: true });
    const casco3 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 1.95), matHover);
    casco3.position.y = 0.85;
    const aura3 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.6), matNeon);
    aura3.position.y = 0.48;
    modeloEpoca3.add(casco3, aura3);

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    const anilloSeleccion = crearAnilloSeleccion(0.95, 1.18, 0xfacc15);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, anilloSeleccion);

    const num = this.siguienteIdCarreta++;
    const carreta = {
      id: `carreta-${num}`,
      tipo: 'carreta',
      bando: 'jugador',
      esEdificio: false,
      esPesada: true,
      nombre: `Carreta de Suministro #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 0.85,
      radioVisionNiebla: 14,
      alturaBarraHp: 2.3,
      maxHpBase: 110,
      hp: 110,
      maxHp: 110,
      vivo: true,
      seleccionado: false,
      deposito,
      estado: 'esperando', // 'esperando' | 'entregando' | 'regresando'
      carga: { madera: 0, alimento: 0, hierro: 0, oro: 0 },
      centroObjetivo: null,
      velocidadMovimiento: 6.2,
      rutaWaypoints: [],
      antiAtascoPos: null,
      antiAtascoTiempo: 0,
    };

    etiquetarEntidad(grupo, carreta, true);
    this.escena.add(grupo);
    this.carretas.push(carreta);
    deposito.carreta = carreta;

    // Vestir con modelos GLB de Kenney por época
    clonarModeloGLB('town/cart.glb', { anchoObjetivo: 1.75 })
      .then((m1) => {
        if (!carreta.vivo) return;
        caja1.visible = false;
        m1.rotation.y = 0;
        modeloEpoca1.add(m1);
        etiquetarEntidad(modeloEpoca1, carreta, true);
      })
      .catch(() => {});
    clonarModeloGLB('car/truck.glb', { anchoObjetivo: 2.0, tinteHex: this.colorJugadorHex })
      .then((m2) => {
        if (!carreta.vivo) return;
        chasis2.visible = false;
        modeloEpoca2.add(m2);
        etiquetarEntidad(modeloEpoca2, carreta, true);
      })
      .catch(() => {});
    clonarModeloGLB('space/rover.glb', {
      anchoObjetivo: 2.0,
      tinteHex: this.colorJugadorHex,
      emisivoHex: 0x06b6d4,
      emisivoIntensidad: 0.3,
    })
      .then((m3) => {
        if (!carreta.vivo) return;
        casco3.visible = false;
        m3.position.y = 0.25;
        modeloEpoca3.add(m3);
        etiquetarEntidad(modeloEpoca3, carreta, true);
      })
      .catch(() => {});

    return carreta;
  }

  /**
   * Crea un Cuartel (jugador o enemigo), opcionalmente en modo construcción.
   */
  crearCuartel(x, z, bando = 'jugador', enConstruccion = false) {
    const esEnemigo = bando === 'enemigo';
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca1 = construirModeloCuartelEpoca1(esEnemigo, this.colorJugadorHex);
    const modeloEpoca2 = esEnemigo ? null : construirModeloCuartelEpoca2(this.colorJugadorHex);
    const modeloEpoca3 = esEnemigo ? null : construirModeloCuartelEpoca3();
    const andamio = construirAndamioConstruccion();

    modeloEpoca1.visible = esEnemigo || this.epocaActual === 1;
    if (modeloEpoca2) modeloEpoca2.visible = !esEnemigo && this.epocaActual === 2;
    if (modeloEpoca3) modeloEpoca3.visible = !esEnemigo && this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      if (modeloEpoca2) modeloEpoca2.scale.y = 0.15;
      if (modeloEpoca3) modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(
      3.3,
      3.65,
      esEnemigo ? 0xef4444 : 0x22c55e
    );

    grupo.add(modeloEpoca1, andamio, anilloSeleccion);
    if (modeloEpoca2) grupo.add(modeloEpoca2);
    if (modeloEpoca3) grupo.add(modeloEpoca3);

    const num = this.siguienteIdCuartel++;
    const entidad = {
      id: `cuartel-${bando}-${num}`,
      tipo: 'cuartel',
      bando,
      esEdificio: true,
      nombre: esEnemigo ? 'Cuartel Enemigo' : `Cuartel #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 3.0,
      radioVisionNiebla: esEnemigo ? 0 : 22,
      alturaBarraHp: 6.2,
      maxHpBase: 300,
      hp: enConstruccion
        ? 60
        : esEnemigo
        ? 300
        : Math.round(300 * this.multiplicadorVidaJugador),
      maxHp: esEnemigo ? 300 : Math.round(300 * this.multiplicadorVidaJugador),
      vivo: true,
      seleccionado: false,

      // Construcción y cola militar propia del cuartel
      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 4.0,
      tiempoConstruccion: 4.0,
      colaEntrenamiento: [],
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.cuarteles.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Reemplazar Cuartel Época I por fortaleza militar real (Kenney Castle Kit)
    const colorBandoCuartel = esEnemigo ? 0xdc2626 : this.colorJugadorHex;
    Promise.all([
      clonarModeloGLB('castle/tower-square-mid-door.glb', { anchoObjetivo: 4.1 }),
      clonarModeloGLB('castle/tower-square-top-roof.glb', {
        anchoObjetivo: 4.3,
        tinteHex: colorBandoCuartel,
        fuerzaTinte: 0.45,
      }),
      clonarModeloGLB('castle/wall.glb', { anchoObjetivo: 2.85 }),
      clonarModeloGLB('castle/flag-pennant.glb', {
        alturaObjetivo: 2.1,
        centrarXZ: false,
        tinteHex: colorBandoCuartel,
        fuerzaTinte: 0.72,
      }),
    ])
      .then(([cuerpo, techo, muro, estandarte]) => {
        if (!entidad.vivo) return;
        for (const ch of [...modeloEpoca1.children]) ch.visible = false;
        cuerpo.position.set(0, 0, 0);
        const hC = cuerpo.userData.tamanoFinal?.y || 2.8;
        techo.position.set(0, hC * 0.9, 0);
        const hTechoC = techo.userData.tamanoFinal?.y || 2.2;

        // Puerta frontal medieval visible hacia la cámara isométrica (+Z)
        const matMaderaPuerta = new THREE.MeshStandardMaterial({
          color: 0x3b2314,
          roughness: 0.92,
          flatShading: true,
        });
        const matMarcoPiedra = new THREE.MeshStandardMaterial({
          color: 0x7c7468,
          roughness: 0.95,
          flatShading: true,
        });
        const puertaCuartel = new THREE.Group();
        puertaCuartel.position.set(0, 0, 2.06);
        const hojaC = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.72, 0.16), matMaderaPuerta);
        hojaC.position.y = 0.86;
        const dintelC = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.24, 0.28), matMarcoPiedra);
        dintelC.position.y = 1.82;
        for (const jx of [-0.68, 0.68]) {
          const jamba = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.78, 0.26), matMarcoPiedra);
          jamba.position.set(jx, 0.89, 0);
          puertaCuartel.add(jamba);
        }
        const escalonC = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.55), matMarcoPiedra);
        escalonC.position.set(0, 0.08, 0.28);
        puertaCuartel.add(hojaC, dintelC, escalonC);

        const muroIzq = muro.clone(true);
        muroIzq.position.set(-2.65, 0, 0.3);
        muro.position.set(2.65, 0, 0.3);

        estandarte.position.set(0, hC * 0.9 + hTechoC * 0.88, 0);
        estandarte.name = 'pendonGLB';

        entidad.banderasAnimadas = [{ mesh: estandarte, fase: 0.3, rotBaseY: 0.15 }];

        modeloEpoca1.add(cuerpo, techo, puertaCuartel, muro, muroIzq, estandarte);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    if (!esEnemigo && modeloEpoca2) {
      clonarModeloGLB('city/building-g.glb', {
        alturaObjetivo: 7.0,
        tinteHex: this.colorJugadorHex,
      })
        .then((edMod) => {
          if (!entidad.vivo) return;
          for (const ch of modeloEpoca2.children) ch.visible = false;
          modeloEpoca2.add(edMod);
          etiquetarEntidad(modeloEpoca2, entidad, true);
        })
        .catch(() => {});
    }

    if (!esEnemigo && modeloEpoca3) {
      Promise.all([
        clonarModeloGLB('space/hangar_smallA.glb', {
          anchoObjetivo: 6.0,
          tinteHex: this.colorJugadorHex,
          emisivoHex: 0x06b6d4,
          emisivoIntensidad: 0.22,
        }),
        clonarModeloGLB('space/machine_wireless.glb', {
          alturaObjetivo: 3.0,
          emisivoHex: 0x22d3ee,
          emisivoIntensidad: 0.45,
        }),
      ])
        .then(([cuartelFut, baliza]) => {
          if (!entidad.vivo) return;
          for (const ch of modeloEpoca3.children) ch.visible = false;
          baliza.position.set(2.35, 0, -1.95);
          modeloEpoca3.add(cuartelFut, baliza);
          etiquetarEntidad(modeloEpoca3, entidad, true);
        })
        .catch(() => {});
    }

    return entidad;
  }

  /**
   * Crea el edificio fantasma semitransparente para previsualizar colocación de Cuarteles.
   */
  crearFantasmaCuartel() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 3.8), matFantasma);
    cuerpo.position.y = 1.1;
    grupo.add(cuerpo);

    const techo = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.3, 4), matFantasma);
    techo.rotation.y = Math.PI / 4;
    techo.position.y = 2.85;
    grupo.add(techo);

    const borde = new THREE.Mesh(
      new THREE.RingGeometry(2.7, 3.05, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea una Fábrica Pesada de Maquinaria y Vehículos (Catapultas, Tanques, Mechas).
   */
  crearFabricaPesada(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca1 = construirModeloFabricaEpoca1();
    const modeloEpoca2 = construirModeloFabricaEpoca2();
    const modeloEpoca3 = construirModeloFabricaEpoca3();
    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.22, 1.15, 1.18);

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(3.35, 3.72, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const num = this.siguienteIdFabrica++;
    const entidad = {
      id: `fabrica-${bando}-${num}`,
      tipo: 'fabrica',
      bando,
      esEdificio: true,
      nombre: `Fábrica Pesada #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 3.1,
      radioVisionNiebla: 24,
      alturaBarraHp: 5.4,
      maxHpBase: 420,
      hp: enConstruccion ? 80 : Math.round(420 * this.multiplicadorVidaJugador),
      maxHp: Math.round(420 * this.multiplicadorVidaJugador),
      hpBaseConstruccion: 80,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 5.0,
      tiempoConstruccion: 5.0,
      colaEntrenamiento: [],
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.fabricas.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Fábrica Pesada Época I: Taller de Asedio Medieval sólido (Castle Kit + Fantasy Town Kit)
    Promise.all([
      clonarModeloGLB('castle/tower-square-base.glb', { anchoObjetivo: 4.9 }),
      clonarModeloGLB('castle/tower-square-mid-door.glb', { anchoObjetivo: 4.55 }),
      clonarModeloGLB('castle/tower-square-top-roof.glb', {
        anchoObjetivo: 4.85,
        tinteHex: this.colorJugadorHex,
        fuerzaTinte: 0.42,
      }),
      clonarModeloGLB('castle/siege-ballista.glb', { anchoObjetivo: 2.1 }),
      clonarModeloGLB('town/cart-high.glb', { anchoObjetivo: 1.6 }),
    ])
      .then(([baseTaller, cuerpoTaller, techo, balista, carreta]) => {
        if (!entidad.vivo) return;
        for (const ch of [...modeloEpoca1.children]) ch.visible = false;
        baseTaller.position.set(0, 0, -0.45);
        baseTaller.scale.y *= 0.45;
        const hBase = (baseTaller.userData.tamanoFinal?.y || 2.2) * 0.42;

        cuerpoTaller.position.set(0, hBase, -0.45);
        const hCuerpo = cuerpoTaller.userData.tamanoFinal?.y || 2.8;

        techo.position.set(0, hBase + hCuerpo * 0.9, -0.45);

        // Portón ancho de taller de asedio visible al frente (+Z)
        const matPortonMadera = new THREE.MeshStandardMaterial({
          color: 0x3b2314,
          roughness: 0.92,
          flatShading: true,
        });
        const matHerraje = new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.55,
          metalness: 0.5,
          flatShading: true,
        });
        const matMarcoTaller = new THREE.MeshStandardMaterial({
          color: 0x7c7468,
          roughness: 0.95,
          flatShading: true,
        });
        const portonTaller = new THREE.Group();
        portonTaller.position.set(0, 0, 1.85);
        const hojaTaller = new THREE.Mesh(new THREE.BoxGeometry(1.95, 2.05, 0.18), matPortonMadera);
        hojaTaller.position.y = 1.025;
        const barraCentro = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.05, 0.22), matHerraje);
        barraCentro.position.y = 1.025;
        const barraHoriz = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.14, 0.22), matHerraje);
        barraHoriz.position.y = 1.15;
        const dintelT = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.28, 0.32), matMarcoTaller);
        dintelT.position.y = 2.16;
        for (const jx of [-1.08, 1.08]) {
          const jamba = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.1, 0.3), matMarcoTaller);
          jamba.position.set(jx, 1.05, 0);
          portonTaller.add(jamba);
        }
        portonTaller.add(hojaTaller, barraCentro, barraHoriz, dintelT);

        balista.position.set(-2.3, 0, 2.25);
        balista.rotation.y = 0.5;
        carreta.position.set(2.25, 0, 2.15);
        carreta.rotation.y = -0.55;
        modeloEpoca1.add(baseTaller, cuerpoTaller, techo, portonTaller, balista, carreta);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    // Fábrica Pesada Época II (City Kit + vehículos de apoyo del Car Kit)
    Promise.all([
      clonarModeloGLB('city/building-n.glb', {
        alturaObjetivo: 7.8,
        tinteHex: this.colorJugadorHex,
      }),
      clonarModeloGLB('car/tractor-shovel.glb', { anchoObjetivo: 1.5 }),
      clonarModeloGLB('car/truck.glb', { anchoObjetivo: 1.65 }),
    ])
      .then(([naveMod, pala, camion]) => {
        if (!entidad.vivo) return;
        for (const ch of modeloEpoca2.children) ch.visible = false;
        naveMod.position.set(0, 0, -0.45);
        pala.position.set(-2.0, 0, 2.5);
        pala.rotation.y = 0.55;
        camion.position.set(1.9, 0, 2.55);
        camion.rotation.y = -0.45;
        modeloEpoca2.add(naveMod, pala, camion);
        etiquetarEntidad(modeloEpoca2, entidad, true);
      })
      .catch(() => {});

    // Fábrica Pesada Época III (Space Kit + Rover de apoyo)
    Promise.all([
      clonarModeloGLB('space/hangar_roundA.glb', {
        anchoObjetivo: 6.8,
        tinteHex: this.colorJugadorHex,
        emisivoHex: 0x06b6d4,
        emisivoIntensidad: 0.25,
      }),
      clonarModeloGLB('space/machine_generatorLarge.glb', {
        alturaObjetivo: 3.0,
        emisivoHex: 0x22d3ee,
        emisivoIntensidad: 0.4,
      }),
      clonarModeloGLB('space/rover.glb', { anchoObjetivo: 1.65 }),
    ])
      .then(([fabFut, gen, rover]) => {
        if (!entidad.vivo) return;
        for (const ch of modeloEpoca3.children) ch.visible = false;
        gen.position.set(-2.7, 0, -2.0);
        rover.position.set(2.2, 0, 2.55);
        rover.rotation.y = -0.6;
        modeloEpoca3.add(fabFut, gen, rover);
        etiquetarEntidad(modeloEpoca3, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  /**
   * Crea el edificio fantasma semitransparente para previsualizar colocación de Fábricas Pesadas.
   */
  crearFantasmaFabrica() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const nave = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.5, 4.2), matFantasma);
    nave.position.y = 1.25;
    grupo.add(nave);

    const torre = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.5, 8), matFantasma);
    torre.position.set(-1.7, 3.2, -1.2);
    grupo.add(torre);

    const borde = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.58, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea un Hangar / Base Aérea (450 HP, pista iluminada, disponible desde Época II).
   */
  crearHangarAereo(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca2 = construirModeloHangarEpoca2(this.colorJugadorHex);
    const modeloEpoca3 = construirModeloHangarEpoca3(this.colorJugadorHex);
    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.38, 1.1, 1.28);

    modeloEpoca2.visible = this.epocaActual < 3;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(3.6, 3.98, 0x22c55e);
    grupo.add(modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const num = this.siguienteIdHangar++;
    const entidad = {
      id: `hangar-${bando}-${num}`,
      tipo: 'hangar',
      bando,
      esEdificio: true,
      nombre: `Hangar Aéreo #${num}`,
      mesh: grupo,
      modeloEpoca1: modeloEpoca2,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 3.35,
      radioVisionNiebla: 28,
      alturaBarraHp: 5.2,
      maxHpBase: 450,
      hp: enConstruccion ? 90 : Math.round(450 * this.multiplicadorVidaJugador),
      maxHp: Math.round(450 * this.multiplicadorVidaJugador),
      hpBaseConstruccion: 90,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 5.0,
      tiempoConstruccion: 5.0,
      colaEntrenamiento: [],
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.hangares.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Hangar Aéreo Época II: terminal moderna City Kit + vehículo de pista junto a la pista iluminada
    Promise.all([
      clonarModeloGLB('city/building-l.glb', {
        alturaObjetivo: 6.6,
        tinteHex: this.colorJugadorHex,
      }),
      clonarModeloGLB('car/tractor-police.glb', { anchoObjetivo: 1.35 }),
    ])
      .then(([edificioHangar, vehiculoPista]) => {
        if (!entidad.vivo) return;
        edificioHangar.position.set(-1.7, 0.14, -0.35);
        vehiculoPista.position.set(2.2, 0.14, 2.05);
        vehiculoPista.rotation.y = -0.7;
        modeloEpoca2.add(edificioHangar, vehiculoPista);
        etiquetarEntidad(modeloEpoca2, entidad, true);
      })
      .catch(() => {});

    // Hangar Aéreo Época III: Space Kit hangar_largeA + radar satelital giratorio
    Promise.all([
      clonarModeloGLB('space/hangar_largeA.glb', {
        anchoObjetivo: 6.8,
        tinteHex: this.colorJugadorHex,
        emisivoHex: 0x06b6d4,
        emisivoIntensidad: 0.3,
      }),
      clonarModeloGLB('space/satelliteDish_detailed.glb', {
        alturaObjetivo: 2.8,
        emisivoHex: 0x22d3ee,
        emisivoIntensidad: 0.4,
      }),
    ])
      .then(([hangarSciFi, radar]) => {
        if (!entidad.vivo) return;
        hangarSciFi.position.set(-0.9, 0.16, -0.2);
        radar.position.set(2.7, 0.16, -2.1);
        radar.name = 'radarHangar';
        modeloEpoca3.add(hangarSciFi, radar);
        etiquetarEntidad(modeloEpoca3, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  /**
   * Crea el edificio fantasma semitransparente para previsualizar colocación de Hangares Aéreos.
   */
  crearFantasmaHangar() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const pista = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.3, 5.4), matFantasma);
    pista.position.y = 0.15;
    grupo.add(pista);

    const nave = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.2, 4.2), matFantasma);
    nave.position.set(-1.35, 1.25, -0.1);
    grupo.add(nave);

    const borde = new THREE.Mesh(
      new THREE.RingGeometry(3.45, 3.85, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea un Centro de Investigación / Universidad (450 HP, cúpula clásica -> laboratorio -> energía cian).
   */
  crearCentroInvestigacion(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca1 = construirModeloUniversidadEpoca1(this.colorJugadorHex);
    const modeloEpoca2 = construirModeloUniversidadEpoca2(this.colorJugadorHex);
    const modeloEpoca3 = construirModeloUniversidadEpoca3(this.colorJugadorHex);
    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.26, 1.25, 1.18);

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(3.35, 3.72, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const maxHpReal = Math.round(450 * this.multiplicadorVidaJugador);
    const num = this.siguienteIdUniversidad++;
    const entidad = {
      id: `universidad-${bando}-${num}`,
      tipo: 'universidad',
      bando,
      esEdificio: true,
      nombre: `Centro de Investigación #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 3.15,
      radioVisionNiebla: 26,
      alturaBarraHp: 6.1,
      maxHpBase: 450,
      hp: enConstruccion ? 90 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 90,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 5.0,
      tiempoConstruccion: 5.0,
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.universidades.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Centro de Investigación Época I: Torre Académica Medieval (Castle Kit + Fantasy Town)
    Promise.all([
      clonarModeloGLB('castle/tower-hexagon-base.glb', { anchoObjetivo: 4.6 }),
      clonarModeloGLB('castle/tower-hexagon-mid.glb', { anchoObjetivo: 4.4 }),
      clonarModeloGLB('castle/tower-hexagon-roof.glb', {
        anchoObjetivo: 4.8,
        tinteHex: this.colorJugadorHex,
        fuerzaTinte: 0.45,
      }),
      clonarModeloGLB('town/fountain-round-detail.glb', { anchoObjetivo: 1.9 }),
      clonarModeloGLB('town/lantern.glb', { alturaObjetivo: 2.1 }),
    ])
      .then(([base, mid, techo, fuente, farol]) => {
        if (!entidad.vivo) return;
        for (const ch of [...modeloEpoca1.children]) ch.visible = false;
        base.position.set(0, 0, -0.4);
        const h1 = base.userData.tamanoFinal?.y || 2.15;
        mid.position.set(0, h1 * 0.9, -0.4);
        const h2 = mid.userData.tamanoFinal?.y || 2.4;
        techo.position.set(0, mid.position.y + h2 * 0.9, -0.4);
        fuente.position.set(0, 0, 2.55);
        farol.position.set(-2.5, 0, 1.8);
        const farolDer = farol.clone(true);
        farolDer.position.set(2.5, 0, 1.8);
        modeloEpoca1.add(base, mid, techo, fuente, farol, farolDer);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    // Centro de Investigación Época II: laboratorio City Kit + antena satelital giratoria
    Promise.all([
      clonarModeloGLB('city/building-d.glb', {
        alturaObjetivo: 7.8,
        tinteHex: this.colorJugadorHex,
      }),
      clonarModeloGLB('space/satelliteDish_detailed.glb', {
        alturaObjetivo: 2.6,
        emisivoHex: 0x38bdf8,
        emisivoIntensidad: 0.35,
      }),
    ])
      .then(([labMod, antena]) => {
        if (!entidad.vivo) return;
        for (const ch of modeloEpoca2.children) ch.visible = false;
        antena.position.set(0, 7.65, 0);
        antena.name = 'radarUniversidad';
        modeloEpoca2.add(labMod, antena);
        etiquetarEntidad(modeloEpoca2, entidad, true);
      })
      .catch(() => {});

    // Centro de Investigación Época III: cúpula científica acristalada Space Kit + antena giratoria
    Promise.all([
      clonarModeloGLB('space/hangar_roundGlass.glb', {
        anchoObjetivo: 6.8,
        tinteHex: this.colorJugadorHex,
        emisivoHex: 0x06b6d4,
        emisivoIntensidad: 0.42,
      }),
      clonarModeloGLB('space/satelliteDish_large.glb', {
        alturaObjetivo: 3.2,
        emisivoHex: 0x22d3ee,
        emisivoIntensidad: 0.45,
      }),
      clonarModeloGLB('space/machine_wireless.glb', {
        alturaObjetivo: 2.8,
        emisivoHex: 0x22d3ee,
        emisivoIntensidad: 0.5,
      }),
    ])
      .then(([cupulaSci, antena, torreCom]) => {
        if (!entidad.vivo) return;
        for (const ch of modeloEpoca3.children) ch.visible = false;
        antena.position.set(0, 3.7, 0);
        antena.name = 'radarUniversidad';
        torreCom.position.set(2.7, 0, -1.9);
        modeloEpoca3.add(cupulaSci, antena, torreCom);
        etiquetarEntidad(modeloEpoca3, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  /**
   * Crea el edificio fantasma semitransparente para colocar Centros de Investigación.
   */
  crearFantasmaUniversidad() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.2, 4.2), matFantasma);
    base.position.y = 1.1;
    grupo.add(base);

    const cupula = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      matFantasma
    );
    cupula.position.y = 2.2;
    grupo.add(cupula);

    const borde = new THREE.Mesh(
      new THREE.RingGeometry(3.25, 3.62, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea una Torre de Vigilancia defensiva (Época I: 350 HP flechas; Época II: 500 HP torreta; Época III: 650 HP láser).
   */
  crearTorreVigilancia(x, z, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const modeloEpoca1 = construirModeloTorreEpoca1(this.colorJugadorHex);
    const modeloEpoca2 = construirModeloTorreEpoca2();
    const modeloEpoca3 = construirModeloTorreEpoca3();
    const andamio = construirAndamioTorre();

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(1.85, 2.15, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const maxHpBase = this.epocaActual >= 3 ? 650 : this.epocaActual === 2 ? 500 : 350;
    const maxHpInicial = Math.round(maxHpBase * this.multiplicadorVidaJugador);
    const hpInicial = enConstruccion ? 70 : maxHpInicial;
    const danoBase = this.epocaActual >= 3 ? 28 : this.epocaActual === 2 ? 22 : 18;
    const num = this.siguienteIdTorre++;

    const entidad = {
      id: `torre-${bando}-${num}`,
      tipo: 'torre',
      bando,
      esEdificio: true,
      nombre: `Torre de Vigilancia #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 1.75,
      radioVisionNiebla: 30,
      alturaBarraHp: 8.6,
      maxHpBase,
      hp: hpInicial,
      maxHp: maxHpInicial,
      hpBaseConstruccion: 70,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 3.5,
      tiempoConstruccion: 3.5,
      animacionEvolucion: 0,

      danoBase,
      dano: Math.round(danoBase * this.multiplicadorDanoJugador),
      rangoAtaque: this.epocaActual >= 3 ? 20.0 : this.epocaActual === 2 ? 18.0 : 16.0,
      cadenciaAtaque: this.epocaActual >= 3 ? 0.48 : this.epocaActual === 2 ? 0.7 : 1.35,
      enfriamientoAtaque: 0,
      tipoProyectil:
        this.epocaActual >= 3 ? 'laser_torre' : this.epocaActual === 2 ? 'torreta' : 'flecha',
      objetivoAtaque: null,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.torres.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Mejorar visualmente la Torre Época I con piezas modulares del Tower Defense Kit + Balista giratoria
    Promise.all([
      clonarModeloGLB('td/tower-round-base.glb', { anchoObjetivo: 3.65 }),
      clonarModeloGLB('td/tower-round-middle-a.glb', { anchoObjetivo: 3.15 }),
      clonarModeloGLB('td/tower-round-top-a.glb', { anchoObjetivo: 3.3 }),
      clonarModeloGLB('td/weapon-ballista.glb', {
        anchoObjetivo: 2.6,
        tinteHex: this.colorJugadorHex,
      }),
    ])
      .then(([base, medio, cima, balista]) => {
        if (!entidad.vivo) return;
        for (const child of [...modeloEpoca1.children]) {
          child.visible = false;
        }
        base.position.y = 0;
        const hBase = base.userData.tamanoFinal?.y || 1.9;
        medio.position.y = hBase * 0.9;
        const hMed = medio.userData.tamanoFinal?.y || 1.9;
        cima.position.y = medio.position.y + hMed * 0.9;
        const hCima = cima.userData.tamanoFinal?.y || 1.9;

        const torretaBalista = new THREE.Group();
        torretaBalista.name = 'torretaGiratoria';
        torretaBalista.position.y = cima.position.y + hCima * 0.82;
        torretaBalista.add(balista);

        modeloEpoca1.add(base, medio, cima, torretaBalista);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    // Torre Época II (Torre cuadrada blindada TD Kit + Torreta giratoria automática)
    Promise.all([
      clonarModeloGLB('td/tower-square-bottom-b.glb', { anchoObjetivo: 3.65 }),
      clonarModeloGLB('td/tower-square-middle-b.glb', { anchoObjetivo: 3.2 }),
      clonarModeloGLB('td/tower-square-top-b.glb', { anchoObjetivo: 3.35 }),
      clonarModeloGLB('td/weapon-turret.glb', {
        anchoObjetivo: 2.7,
        tinteHex: this.colorJugadorHex,
      }),
    ])
      .then(([base, medio, cima, torretaArma]) => {
        if (!entidad.vivo) return;
        for (const ch of [...modeloEpoca2.children]) ch.visible = false;
        base.position.y = 0;
        const hBase = base.userData.tamanoFinal?.y || 1.95;
        medio.position.y = hBase * 0.92;
        const hMed = medio.userData.tamanoFinal?.y || 1.95;
        cima.position.y = medio.position.y + hMed * 0.92;
        const hCima = cima.userData.tamanoFinal?.y || 1.95;

        const pivote = new THREE.Group();
        pivote.name = 'torretaGiratoria';
        pivote.position.y = cima.position.y + hCima * 0.85;
        pivote.add(torretaArma);

        modeloEpoca2.add(base, medio, cima, pivote);
        etiquetarEntidad(modeloEpoca2, entidad, true);
      })
      .catch(() => {});

    // Torre Época III (Plataforma Space Kit + Torre de Cristales Neón + Torreta Doble Láser)
    Promise.all([
      clonarModeloGLB('space/platform_high.glb', { anchoObjetivo: 3.85 }),
      clonarModeloGLB('td/tower-round-crystals.glb', {
        alturaObjetivo: 5.5,
        tinteHex: this.colorJugadorHex,
        emisivoHex: 0x06b6d4,
        emisivoIntensidad: 0.55,
      }),
      clonarModeloGLB('space/turret_double.glb', {
        anchoObjetivo: 2.8,
        tinteHex: this.colorJugadorHex,
        emisivoHex: 0x22d3ee,
        emisivoIntensidad: 0.55,
      }),
    ])
      .then(([plat, cristales, torretaDoble]) => {
        if (!entidad.vivo) return;
        for (const ch of [...modeloEpoca3.children]) ch.visible = false;
        plat.position.y = 0;
        cristales.position.y = 1.3;

        const pivote = new THREE.Group();
        pivote.name = 'torretaGiratoria';
        pivote.position.y = 6.55;
        pivote.add(torretaDoble);

        modeloEpoca3.add(plat, cristales, pivote);
        etiquetarEntidad(modeloEpoca3, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  /**
   * Crea el edificio fantasma semitransparente para previsualizar colocación de Torres de Vigilancia.
   */
  crearFantasmaTorre() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const fuste = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.3, 4.8, 8), matFantasma);
    fuste.position.y = 2.4;
    grupo.add(fuste);

    const cima = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.5, 4), matFantasma);
    cima.rotation.y = Math.PI / 4;
    cima.position.y = 5.55;
    grupo.add(cima);

    // Anillo de base + anillo sutil de alcance defensivo
    const borde = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.08, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);

    const rangoVisual = new THREE.Mesh(
      new THREE.RingGeometry(15.6, 16.0, 56),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      })
    );
    rangoVisual.rotation.x = -Math.PI / 2;
    rangoVisual.position.y = 0.05;
    grupo.add(rangoVisual);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea un tramo de Muralla defensiva (280 HP, bloquea tropas terrestres y evoluciona por época).
   */
  crearMuralla(x, z, anguloY = 0, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);
    grupo.rotation.y = anguloY;

    // Época I: Muro de piedra medieval (ancho 4.2 para solapar en rejilla 4x4 sin rendijas)
    const modeloEpoca1 = new THREE.Group();
    const matPiedra = new THREE.MeshStandardMaterial({ color: 0x9c8f7d, roughness: 0.9, flatShading: true });
    const matPilar1 = new THREE.MeshStandardMaterial({ color: 0x857867, roughness: 0.92, flatShading: true });
    const cuerpoBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.9, 1.35), matPiedra);
    cuerpoBase.position.y = 1.45;
    modeloEpoca1.add(cuerpoBase);
    const pilarUnion1 = new THREE.Group();
    pilarUnion1.name = 'pilarUnion';
    const torreU1 = new THREE.Mesh(new THREE.BoxGeometry(1.88, 3.65, 1.88), matPilar1);
    torreU1.position.y = 1.825;
    const remateU1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 2.1), matPiedra);
    remateU1.position.y = 3.72;
    pilarUnion1.add(torreU1, remateU1);
    modeloEpoca1.add(pilarUnion1);

    // Época II: Muro de hormigón armado con refuerzos metálicos
    const modeloEpoca2 = new THREE.Group();
    const matHormigon = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.25, flatShading: true });
    const matAcero = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.72, flatShading: true });
    const matFranja = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.45, flatShading: true });
    const pared2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.1, 1.4), matHormigon);
    pared2.position.y = 1.55;
    modeloEpoca2.add(pared2);
    const franja2 = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.32, 1.46), matFranja);
    franja2.position.y = 2.65;
    modeloEpoca2.add(franja2);
    const pilarUnion2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.85, 1.9), matAcero);
    pilarUnion2.position.y = 1.925;
    pilarUnion2.name = 'pilarUnion';
    modeloEpoca2.add(pilarUnion2);

    // Época III: Barrera de titanio con campo de energía cian
    const modeloEpoca3 = new THREE.Group();
    const matTit = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.24, metalness: 0.72, flatShading: true });
    const matCampo = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.3,
      transparent: true,
      opacity: 0.62,
      roughness: 0.1,
    });
    const base3 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.85, 1.45), matTit);
    base3.position.y = 0.425;
    modeloEpoca3.add(base3);
    const campo3 = new THREE.Mesh(new THREE.BoxGeometry(4.15, 2.6, 0.24), matCampo);
    campo3.position.y = 2.15;
    modeloEpoca3.add(campo3);
    const pilarUnion3 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.95, 1.8), matTit);
    pilarUnion3.position.y = 1.975;
    pilarUnion3.name = 'pilarUnion';
    modeloEpoca3.add(pilarUnion3);

    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.12, 0.9, 0.46);

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(2.35, 2.65, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const maxHpReal = Math.round(280 * this.multiplicadorVidaJugador);
    const num = this.siguienteIdMuralla++;
    const entidad = {
      id: `muralla-${bando}-${num}`,
      tipo: 'muralla',
      bando,
      esEdificio: true,
      esFortificacion: true,
      nombre: `Muralla #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      anguloY,
      semiLargo: 2.15,
      semiGrosor: 0.85,
      radio: 1.9,
      radioVisionNiebla: 14,
      alturaBarraHp: 4.3,
      maxHpBase: 280,
      hp: enConstruccion ? 60 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 60,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 2.0,
      tiempoConstruccion: 2.0,
      animacionEvolucion: 0,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.murallas.push(entidad);
    this.actualizarConexionesMurallas();
    this.navegacion?.actualizarMapaNavegacion();

    // Vestir Época I con muralla de piedra medieval (solapada a 4.2u para evitar rendijas)
    clonarModeloGLB('castle/wall.glb', { anchoObjetivo: 4.25 })
      .then((muroBase) => {
        if (!entidad.vivo) return;
        cuerpoBase.visible = false;
        muroBase.scale.set(1.06, 0.86, 0.48);
        muroBase.position.set(0, 0, 0);
        modeloEpoca1.add(muroBase);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  /**
   * Auto-unión de murallas: verifica los 4 vecinos cardinales (N, S, E, O a 4u) y diagonales,
   * orienta los tramos rectos y activa el pilar/torre de unión en esquinas (L), T, cruces o extremos.
   */
  actualizarConexionesMurallas() {
    const fortificaciones = [
      ...this.murallas.filter((m) => m.vivo),
      ...this.portones.filter((p) => p.vivo),
    ];

    const hayVecinoEn = (origen, dx, dz) => {
      const tx = origen.posicion.x + dx;
      const tz = origen.posicion.z + dz;
      for (const f of fortificaciones) {
        if (f === origen) continue;
        if (Math.hypot(f.posicion.x - tx, f.posicion.z - tz) <= 1.35) return true;
      }
      return false;
    };

    for (const m of this.murallas) {
      if (!m.vivo) continue;
      const n = hayVecinoEn(m, 0, -4);
      const s = hayVecinoEn(m, 0, 4);
      const e = hayVecinoEn(m, 4, 0);
      const o = hayVecinoEn(m, -4, 0);
      const diag =
        hayVecinoEn(m, 4, 4) ||
        hayVecinoEn(m, -4, 4) ||
        hayVecinoEn(m, 4, -4) ||
        hayVecinoEn(m, -4, -4);

      const tieneH = e || o;
      const tieneV = n || s;
      const totalCard = (n ? 1 : 0) + (s ? 1 : 0) + (e ? 1 : 0) + (o ? 1 : 0);

      // Alinear automáticamente tramos cardinales rectos
      if (tieneH && !tieneV) {
        m.anguloY = 0;
        m.mesh.rotation.y = 0;
      } else if (tieneV && !tieneH) {
        m.anguloY = Math.PI / 2;
        m.mesh.rotation.y = Math.PI / 2;
      }

      // Mostrar pilar/torre de unión en esquinas (L), T, cruces (+) o extremos sueltos
      const mostrarPilar = (tieneH && tieneV) || (totalCard <= 1 && !diag);
      for (const mod of [m.modeloEpoca1, m.modeloEpoca2, m.modeloEpoca3]) {
        const pilar = mod?.getObjectByName('pilarUnion');
        if (pilar) pilar.visible = mostrarPilar;
      }
    }
  }

  crearFantasmaMuralla() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });

    const bloque = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.0, 1.35), matFantasma);
    bloque.position.y = 1.5;
    grupo.add(bloque);

    const huella = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 1.65),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    huella.rotation.x = -Math.PI / 2;
    huella.position.y = 0.09;
    grupo.add(huella);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        huella.material.color.setHex(hex);
      },
    };
  }

  /**
   * Crea un Portón de Castillo (420 HP): se abre automáticamente al paso de tus tropas/aldeanos
   * y permanece cerrado bloqueando a los enemigos.
   */
  crearPorton(x, z, anguloY = 0, bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);
    grupo.rotation.y = anguloY;

    // Época I: Portón medieval con reja levadiza real (castle/gate.glb + castle/metal-gate.glb)
    const modeloEpoca1 = new THREE.Group();
    const matPiedra = new THREE.MeshStandardMaterial({ color: 0x8f8373, roughness: 0.9 });
    const pilarFallbackIzq = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.8, 1.7), matPiedra);
    pilarFallbackIzq.position.set(-2.2, 1.9, 0);
    const pilarFallbackDer = pilarFallbackIzq.clone();
    pilarFallbackDer.position.set(2.2, 1.9, 0);
    const arcoFallback = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.0, 1.6), matPiedra);
    arcoFallback.position.set(0, 3.4, 0);
    modeloEpoca1.add(pilarFallbackIzq, pilarFallbackDer, arcoFallback);

    // Época II: Portón blindado de acero con compuerta corrediza vertical
    const modeloEpoca2 = new THREE.Group();
    const matAcero = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.68 });
    const matFaccion = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.42 });
    for (const px of [-2.35, 2.35]) {
      const torreon = new THREE.Mesh(new THREE.BoxGeometry(1.45, 4.4, 1.95), matAcero);
      torreon.position.set(px, 2.2, 0);
      modeloEpoca2.add(torreon);
    }
    const dintel2 = new THREE.Mesh(new THREE.BoxGeometry(6.1, 1.0, 1.85), matFaccion);
    dintel2.position.set(0, 3.9, 0);
    modeloEpoca2.add(dintel2);
    const compuerta2 = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.1, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 })
    );
    compuerta2.position.set(0, 1.55, 0);
    compuerta2.name = 'rejaPuerta';
    modeloEpoca2.add(compuerta2);

    // Época III: Compuerta energética futurista con haz cian retráctil
    const modeloEpoca3 = new THREE.Group();
    const matTit = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.72 });
    const matNeon = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.55,
      transparent: true,
      opacity: 0.65,
    });
    for (const px of [-2.4, 2.4]) {
      const pilon = new THREE.Mesh(new THREE.BoxGeometry(1.35, 4.6, 1.85), matTit);
      pilon.position.set(px, 2.3, 0);
      modeloEpoca3.add(pilon);
    }
    const puenteSup3 = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.85, 1.75), matTit);
    puenteSup3.position.set(0, 4.2, 0);
    modeloEpoca3.add(puenteSup3);
    const barrera3 = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.4, 0.24), matNeon);
    barrera3.position.set(0, 1.7, 0);
    barrera3.name = 'rejaPuerta';
    modeloEpoca3.add(barrera3);

    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.26, 1.1, 0.56);

    modeloEpoca1.visible = this.epocaActual === 1;
    modeloEpoca2.visible = this.epocaActual === 2;
    modeloEpoca3.visible = this.epocaActual >= 3;

    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.15;
      modeloEpoca2.scale.y = 0.15;
      modeloEpoca3.scale.y = 0.15;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(2.75, 3.1, 0x22c55e);
    grupo.add(modeloEpoca1, modeloEpoca2, modeloEpoca3, andamio, anilloSeleccion);

    const maxHpReal = Math.round(420 * this.multiplicadorVidaJugador);
    const num = this.siguienteIdPorton++;
    const entidad = {
      id: `porton-${bando}-${num}`,
      tipo: 'porton',
      bando,
      esEdificio: true,
      esFortificacion: true,
      nombre: `Portón de Castillo #${num}`,
      mesh: grupo,
      modeloEpoca1,
      modeloEpoca2,
      modeloEpoca3,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      anguloY,
      semiLargo: 2.85,
      semiGrosor: 1.05,
      radio: 2.55,
      radioVisionNiebla: 18,
      alturaBarraHp: 5.4,
      maxHpBase: 420,
      hp: enConstruccion ? 85 : maxHpReal,
      maxHp: maxHpReal,
      hpBaseConstruccion: 85,
      vivo: true,
      seleccionado: false,

      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 3.0,
      tiempoConstruccion: 3.0,
      animacionEvolucion: 0,
      abierto: false,
      progresoApertura: 0,
      rejaEpoca1: null,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.portones.push(entidad);
    this.navegacion?.actualizarMapaNavegacion();

    // Vestir Portón Época I con arco real (gate.glb), reja levadiza (metal-gate.glb), torres laterales y banderines
    Promise.all([
      clonarModeloGLB('castle/gate.glb', { anchoObjetivo: 3.85 }),
      clonarModeloGLB('castle/metal-gate.glb', { anchoObjetivo: 3.35 }),
      clonarModeloGLB('castle/wall-pillar.glb', { anchoObjetivo: 1.85 }),
      clonarModeloGLB('castle/flag-pennant.glb', {
        alturaObjetivo: 1.9,
        centrarXZ: false,
        tinteHex: this.colorJugadorHex,
        fuerzaTinte: 0.72,
      }),
    ])
      .then(([arco, reja, pilar, banderin]) => {
        if (!entidad.vivo) return;
        pilarFallbackIzq.visible = false;
        pilarFallbackDer.visible = false;
        arcoFallback.visible = false;

        arco.rotation.y = Math.PI / 2;
        arco.position.set(0, 0, 0);

        reja.rotation.y = Math.PI / 2;
        reja.position.set(0, 0, 0);
        entidad.rejaEpoca1 = reja;

        const hPil = pilar.userData.tamanoFinal?.y || 3.2;
        pilar.position.set(-2.45, 0, 0);
        const pilarDer = pilar.clone(true);
        pilarDer.position.set(2.45, 0, 0);

        banderin.position.set(-2.45, hPil * 0.94, 0);
        const banderinDer = banderin.clone(true);
        banderinDer.position.set(2.45, hPil * 0.94, 0);

        entidad.banderasAnimadas = [
          { mesh: banderin, fase: 0.2, rotBaseY: 0.15 },
          { mesh: banderinDer, fase: 1.7, rotBaseY: 0.15 },
        ];

        modeloEpoca1.add(arco, reja, pilar, pilarDer, banderin, banderinDer);
        etiquetarEntidad(modeloEpoca1, entidad, true);
      })
      .catch(() => {});

    return entidad;
  }

  crearFantasmaPorton() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });

    for (const px of [-2.3, 2.3]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.8, 1.8), matFantasma);
      p.position.set(px, 1.9, 0);
      grupo.add(p);
    }
    const arco = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 1.7), matFantasma);
    arco.position.set(0, 3.5, 0);
    grupo.add(arco);

    // Flecha indicadora del sentido de paso del portón
    const paso = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 4.0),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    paso.rotation.x = -Math.PI / 2;
    paso.position.y = 0.09;
    grupo.add(paso);

    grupo.visible = false;
    this.escena.add(grupo);

    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        paso.material.color.setHex(valido ? 0x38bdf8 : 0xef4444);
      },
    };
  }

  /**
   * Resuelve colisión física (OBB rotado) contra Murallas y Portones cerrados para unidades terrestres.
   * Devuelve la fortificación que bloqueó el paso (útil para que enemigos la ataquen) o null.
   */
  aplicarColisionFortificaciones(unidad) {
    if (!unidad || !unidad.vivo || unidad.esAerea) return null;

    let bloqueador = null;
    const radioU = unidad.radio || 0.58;

    const comprobarLista = (lista, esPorton) => {
      for (let i = 0; i < lista.length; i++) {
        const f = lista[i];
        if (!f.vivo) continue;
        // Los aldeanos construyendo esa misma obra no deben rebotar antes de tocarla
        if (unidad.obraObjetivo === f) continue;
        // Los portones dejan pasar libremente a todas las unidades del mismo bando
        if (esPorton && f.bando === unidad.bando) continue;

        const dx = unidad.posicion.x - f.posicion.x;
        const dz = unidad.posicion.z - f.posicion.z;
        const cos = Math.cos(-f.anguloY);
        const sin = Math.sin(-f.anguloY);
        // Coordenadas en el espacio local de la muralla/portón (X = largo, Z = grosor)
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;

        const limX = f.semiLargo + radioU;
        const limZ = f.semiGrosor + radioU;

        if (Math.abs(lx) < limX && Math.abs(lz) < limZ) {
          const penX = limX - Math.abs(lx);
          const penZ = limZ - Math.abs(lz);

          let pushLx = 0;
          let pushLz = 0;
          if (penZ <= penX) {
            pushLz = lz >= 0 ? penZ : -penZ;
          } else {
            pushLx = lx >= 0 ? penX : -penX;
          }

          // Convertir el empuje de vuelta al mundo
          const cosW = Math.cos(f.anguloY);
          const sinW = Math.sin(f.anguloY);
          unidad.posicion.x += pushLx * cosW - pushLz * sinW;
          unidad.posicion.z += pushLx * sinW + pushLz * cosW;
          bloqueador = f;
        }
      }
    };

    comprobarLista(this.murallas, false);
    comprobarLista(this.portones, true);
    return bloqueador;
  }

  /**
   * Comprueba si una coordenada XZ está libre para construir un edificio.
   */
  posicionValidaParaEdificio(x, z, radioEdificio = 2.8, esFortificacion = false) {
    const limite = MAPA_LIMITE_JUGABLE - 2;
    if (Math.abs(x) > limite || Math.abs(z) > limite) return false;
    if (esZonaRioOPuente(x, z, esFortificacion ? 1.1 : radioEdificio * 0.75)) return false;
    if (esZonaMontanosaBloqueada(x, z, radioEdificio * 0.5)) return false;

    const obstaculos = [
      ...this.recursos,
      ...this.cuarteles.filter((c) => c.vivo),
      ...this.fabricas.filter((f) => f.vivo),
      ...this.hangares.filter((h) => h.vivo),
      ...this.universidades.filter((u) => u.vivo),
      ...this.torres.filter((t) => t.vivo),
      ...this.murallas.filter((m) => m.vivo),
      ...this.portones.filter((p) => p.vivo),
    ];
    if (this.centroUrbano?.vivo) obstaculos.push(this.centroUrbano);
    if (this.centroUrbanoEnemigo?.vivo) obstaculos.push(this.centroUrbanoEnemigo);

    for (const obs of obstaculos) {
      const dx = x - obs.posicion.x;
      const dz = z - obs.posicion.z;
      // Permitir que murallas y portones queden pegados borde con borde sin huecos
      const ambasFortif = esFortificacion && obs.esFortificacion;
      const minDist = ambasFortif
        ? radioEdificio + obs.radio - 0.55
        : radioEdificio + obs.radio + (esFortificacion ? 0.25 : 0.85);
      if (dx * dx + dz * dz < minDist * minDist) {
        return false;
      }
    }
    return true;
  }

  /**
   * Crea un nodo de Granja de Alimento.
   */
  /**
   * Crea un árbol recolectable (150 de Madera) que desaparece al agotarse y libera su celda A*.
   */
  crearArbolRecolectable(x, z, nombre = 'Árbol Maderable') {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const matTronco = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.94, flatShading: true });
    const matCopa1 = new THREE.MeshStandardMaterial({ color: 0x2f6b2f, roughness: 0.88, flatShading: true });
    const matCopa2 = new THREE.MeshStandardMaterial({ color: 0x3f8434, roughness: 0.88, flatShading: true });

    const tronco = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.2, 6), matTronco);
    tronco.position.y = 1.1;
    const copaInf = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.5, 6), matCopa1);
    copaInf.position.y = 2.65;
    const copaSup = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.0, 6), matCopa2);
    copaSup.position.y = 4.05;
    grupo.add(tronco, copaInf, copaSup);

    const anilloSeleccion = crearAnilloSeleccion(1.4, 1.68, 0xa16207);
    grupo.add(anilloSeleccion);

    const entidad = {
      id: `arbol-${this.recursos.length + 1}`,
      tipo: 'recurso',
      bando: 'neutral',
      tipoRecurso: 'madera',
      nombre,
      mesh: grupo,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 1.45,
      reserva: 150,
      reservaMax: 150,
      vivo: true,
      seleccionado: false,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.recursos.push(entidad);
    return entidad;
  }

  /**
   * Crea un arbusto de bayas silvestres (300 de Alimento) para el arranque temprano.
   */
  crearArbustoBayas(x, z, nombre = 'Arbusto de Bayas') {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const matArbusto = new THREE.MeshStandardMaterial({ color: 0x3b7a2c, roughness: 0.9, flatShading: true });
    const matBaya = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55, flatShading: true });

    for (const [bx, by, bz, r] of [
      [0, 0.72, 0, 0.95],
      [-0.78, 0.52, 0.35, 0.68],
      [0.72, 0.55, -0.28, 0.7],
      [0.18, 0.5, 0.72, 0.62],
    ]) {
      const mata = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), matArbusto);
      mata.position.set(bx, by, bz);
      grupo.add(mata);
    }
    for (const [rx, ry, rz] of [
      [0.3, 1.35, 0.35],
      [-0.45, 1.2, 0.45],
      [0.65, 0.95, 0.25],
      [-0.85, 0.95, 0.55],
      [0.1, 1.05, 0.95],
      [0.45, 1.1, -0.45],
    ]) {
      const baya = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), matBaya);
      baya.position.set(rx, ry, rz);
      baya.userData.ignorarContorno = true;
      grupo.add(baya);
    }

    const anilloSeleccion = crearAnilloSeleccion(1.65, 1.92, 0xfacc15);
    grupo.add(anilloSeleccion);

    const entidad = {
      id: `bayas-${this.recursos.length + 1}`,
      tipo: 'recurso',
      bando: 'neutral',
      tipoRecurso: 'alimento',
      esBayas: true,
      nombre,
      mesh: grupo,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 1.65,
      reserva: 300,
      reservaMax: 300,
      vivo: true,
      seleccionado: false,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.recursos.push(entidad);
    return entidad;
  }

  crearFantasmaGranja() {
    const grupo = new THREE.Group();
    const matFantasma = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const parcela = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.4, 4.4), matFantasma);
    parcela.position.y = 0.2;
    grupo.add(parcela);
    const borde = new THREE.Mesh(
      new THREE.RingGeometry(2.55, 2.9, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.y = 0.08;
    grupo.add(borde);
    grupo.visible = false;
    this.escena.add(grupo);
    return {
      grupo,
      setColorValido(valido) {
        const hex = valido ? 0x4ade80 : 0xef4444;
        matFantasma.color.setHex(hex);
        borde.material.color.setHex(hex);
      },
    };
  }

  /**
   * Agota un nodo de recurso al llegar a 0:
   * - Árbol / Bayas: desaparece de la escena y libera su celda A*.
   * - Mina / Veta de Oro: deja un cráter/roca vacía no recolectable y actualiza A*.
   * - Granja construida: queda seca/cosechada lista para Resembrar (40 Madera) o demoler.
   */
  agotarNodoRecurso(recurso) {
    if (!recurso || !recurso.vivo) return;

    if (recurso.esGranjaConstruida) {
      recurso.reserva = 0;
      recurso.agotada = true;
      recurso.mesh.traverse((h) => {
        if (h.isMesh && h.userData.esCultivoGranja && h.material) {
          h.material.color.setHex(0x8c7146);
        }
      });
      return;
    }

    const pos = recurso.posicion.clone();
    const eraMina = recurso.tipoRecurso === 'hierro' || recurso.tipoRecurso === 'oro';

    recurso.vivo = false;
    recurso.seleccionado = false;
    if (recurso.mesh?.parent) {
      this.escena.remove(recurso.mesh);
    }
    const idx = this.recursos.indexOf(recurso);
    if (idx !== -1) this.recursos.splice(idx, 1);

    if (eraMina) {
      // Dejar un cráter/roca vacía no recolectable en el lugar de la mina agotada
      const crater = new THREE.Group();
      crater.position.copy(pos);
      const matCrater = new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 1, flatShading: true });
      const disco = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 0.14, 10), matCrater);
      disco.position.y = 0.07;
      const escombro = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), matCrater);
      escombro.position.set(0.55, 0.3, -0.35);
      crater.add(disco, escombro);
      this.escena.add(crater);
    }

    this.navegacion?.actualizarMapaNavegacion();
  }

  crearGranjaAlimento(x, z, nombre = 'Granja de Alimento', bando = 'jugador', enConstruccion = true) {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const matTierra = new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.96 });
    const matCultivo = new THREE.MeshStandardMaterial({ color: 0xdca523, roughness: 0.82 });
    const matHojas = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.85 });
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9 });
    const matTechoGranero = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });

    const modeloEpoca1 = new THREE.Group();
    const parcela = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 4.4), matTierra);
    parcela.position.y = 0.11;
    modeloEpoca1.add(parcela);

    for (let i = -1.45; i <= 1.45; i += 0.72) {
      const filaBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 0.34), matHojas);
      filaBase.position.set(0, 0.3, i);
      filaBase.userData.esCultivoGranja = true;
      modeloEpoca1.add(filaBase);

      for (let j = -1.35; j <= 1.35; j += 0.68) {
        const espiga = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 5), matCultivo);
        espiga.position.set(j, 0.65, i);
        espiga.userData.esCultivoGranja = true;
        modeloEpoca1.add(espiga);
      }
    }

    const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 1.35, 10), matMadera);
    silo.position.set(-1.65, 0.78, -1.65);
    modeloEpoca1.add(silo);

    const techoSilo = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.7, 10), matTechoGranero);
    techoSilo.position.set(-1.65, 1.8, -1.65);
    modeloEpoca1.add(techoSilo);

    for (const [cx, cz] of [
      [2.05, 2.05],
      [2.05, -2.05],
      [-2.05, 2.05],
    ]) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.75, 6), matMadera);
      poste.position.set(cx, 0.48, cz);
      modeloEpoca1.add(poste);
    }

    const andamio = construirAndamioConstruccion();
    andamio.scale.set(1.0, 0.7, 1.0);
    if (enConstruccion) {
      modeloEpoca1.scale.y = 0.2;
      andamio.visible = true;
    } else {
      andamio.visible = false;
    }

    const anilloSeleccion = crearAnilloSeleccion(2.65, 2.95, 0xfacc15);
    grupo.add(modeloEpoca1, andamio, anilloSeleccion);

    const entidad = {
      id: `granja-${this.recursos.length + 1}`,
      tipo: 'recurso',
      bando,
      esEdificio: true,
      esGranjaConstruida: true,
      tipoRecurso: 'alimento',
      nombre,
      mesh: grupo,
      modeloEpoca1,
      andamio,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 2.55,
      radioVisionNiebla: 12,
      alturaBarraHp: 3.2,
      hp: enConstruccion ? 40 : 150,
      maxHp: 150,
      hpBaseConstruccion: 40,
      enConstruccion,
      progresoConstruccion: enConstruccion ? 0 : 3.0,
      tiempoConstruccion: 3.0,
      reserva: 600,
      reservaMax: 600,
      agotada: false,
      maxAldeanos: 2,
      vivo: true,
      seleccionado: false,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.recursos.push(entidad);
    return entidad;
  }

  /**
   * Crea un nodo de Mina de Hierro.
   */
  crearMinaHierro(x, z, nombre = 'Mina de Hierro') {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const matRoca = new THREE.MeshStandardMaterial({ color: 0x525864, roughness: 0.92, metalness: 0.12 });
    const matRocaOscura = new THREE.MeshStandardMaterial({ color: 0x3b404a, roughness: 0.95 });
    const matHierro = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x1e3a5f,
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.85,
    });
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });

    const rocaPrincipal = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 0), matRoca);
    rocaPrincipal.scale.set(1.2, 0.95, 1.05);
    rocaPrincipal.position.set(-0.2, 1.1, -0.2);
    grupo.add(rocaPrincipal);

    const rocaSecundaria = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), matRocaOscura);
    rocaSecundaria.scale.set(1.1, 0.85, 1.0);
    rocaSecundaria.position.set(1.15, 0.72, 0.55);
    grupo.add(rocaSecundaria);

    const rocaTrasera = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.2, 6), matRoca);
    rocaTrasera.position.set(-0.95, 1.1, -0.8);
    grupo.add(rocaTrasera);

    for (const [vx, vy, vz, radio] of [
      [0.45, 1.55, 0.65, 0.42],
      [-0.7, 1.25, 0.85, 0.36],
      [1.35, 0.9, 0.95, 0.32],
      [-0.15, 1.85, -0.25, 0.38],
    ]) {
      const mineral = new THREE.Mesh(new THREE.OctahedronGeometry(radio, 0), matHierro);
      mineral.position.set(vx, vy, vz);
      mineral.rotation.set(vx, vy, vz);
      grupo.add(mineral);
    }

    const posteIzq = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 0.2), matMadera);
    posteIzq.position.set(-0.55, 0.67, 1.45);
    grupo.add(posteIzq);

    const posteDer = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 0.2), matMadera);
    posteDer.position.set(0.55, 0.67, 1.45);
    grupo.add(posteDer);

    const dintel = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.28), matMadera);
    dintel.position.set(0, 1.35, 1.45);
    grupo.add(dintel);

    const boca = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.18, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 1 })
    );
    boca.position.set(0, 0.6, 1.3);
    grupo.add(boca);

    const anilloSeleccion = crearAnilloSeleccion(2.35, 2.65, 0x60a5fa);
    grupo.add(anilloSeleccion);

    const entidad = {
      id: `mina-${this.recursos.length + 1}`,
      tipo: 'recurso',
      bando: 'neutral',
      tipoRecurso: 'hierro',
      nombre,
      mesh: grupo,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 2.3,
      reserva: 800,
      reservaMax: 800,
      vivo: true,
      seleccionado: false,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.recursos.push(entidad);
    return entidad;
  }

  /**
   * Crea una Veta de Oro / Energía (rocas oscuras con grandes cristales dorados brillantes).
   */
  crearVetaOro(x, z, nombre = 'Veta de Oro') {
    const grupo = new THREE.Group();
    grupo.position.set(x, obtenerElevacionSuelo(x, z), z);

    const matRocaOscura = new THREE.MeshStandardMaterial({
      color: 0x3b3834,
      roughness: 0.94,
      metalness: 0.15,
    });
    const matOro = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.92,
    });

    const baseRoca = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 0), matRocaOscura);
    baseRoca.scale.set(1.25, 0.72, 1.15);
    baseRoca.position.set(0, 0.75, 0);
    grupo.add(baseRoca);

    const rocaLateral = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), matRocaOscura);
    rocaLateral.scale.set(1.1, 0.7, 1.0);
    rocaLateral.position.set(-1.1, 0.52, 0.7);
    grupo.add(rocaLateral);

    // Cristales / filones de oro brillante emergiendo de la roca
    const filones = [
      [0.0, 1.55, 0.0, 0.45, 1.85, 0.15, -0.1],
      [0.85, 1.25, 0.45, 0.34, 1.45, -0.25, 0.2],
      [-0.75, 1.15, -0.55, 0.36, 1.35, 0.2, 0.25],
      [0.35, 1.05, -0.85, 0.3, 1.15, -0.18, -0.22],
      [-0.95, 0.95, 0.75, 0.28, 1.1, 0.28, -0.18],
    ];
    for (const [fx, fy, fz, rad, alt, rx, rz] of filones) {
      const cristal = new THREE.Mesh(new THREE.OctahedronGeometry(rad, 0), matOro);
      cristal.scale.set(1, alt / (rad * 2), 1);
      cristal.position.set(fx, fy, fz);
      cristal.rotation.set(rx, fx + fz, rz);
      grupo.add(cristal);
    }

    const anilloSeleccion = crearAnilloSeleccion(2.3, 2.62, 0xfbbf24);
    grupo.add(anilloSeleccion);

    const entidad = {
      id: `oro-${this.recursos.length + 1}`,
      tipo: 'recurso',
      bando: 'neutral',
      tipoRecurso: 'oro',
      nombre,
      mesh: grupo,
      anilloSeleccion,
      posicion: grupo.position,
      radio: 2.3,
      reserva: 600,
      reservaMax: 600,
      vivo: true,
      seleccionado: false,
    };

    etiquetarEntidad(grupo, entidad, true);
    this.escena.add(grupo);
    this.recursos.push(entidad);
    return entidad;
  }

  /**
   * Crea un Aldeano controlable con piernas/brazos articulados, HP y anillo verde.
   */
  crearAldeano(x, z) {
    const grupo = new THREE.Group();
    grupo.position.set(x, 0, z);

    const modelo = new THREE.Group();

    const matTunica = new THREE.MeshStandardMaterial({ color: this.colorJugadorHex, roughness: 0.72, metalness: 0.08 });
    const matPantalon = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.88 });
    const matPiel = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 });
    const matSombrero = new THREE.MeshStandardMaterial({ color: 0xd9a74a, roughness: 0.85 });
    const matCasco = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.4 });

    // Piernas articuladas con pivote en la cadera (y = 0.48)
    const geoPierna = new THREE.CylinderGeometry(0.085, 0.095, 0.48, 8);
    const piernaIzq = new THREE.Group();
    piernaIzq.position.set(-0.12, 0.48, 0);
    const meshPI = new THREE.Mesh(geoPierna, matPantalon);
    meshPI.position.y = -0.24;
    piernaIzq.add(meshPI);
    modelo.add(piernaIzq);

    const piernaDer = new THREE.Group();
    piernaDer.position.set(0.12, 0.48, 0);
    const meshPD = new THREE.Mesh(geoPierna, matPantalon);
    meshPD.position.y = -0.24;
    piernaDer.add(meshPD);
    modelo.add(piernaDer);

    // Torso / cuerpo superior
    const torso = new THREE.Group();
    torso.position.y = 0.78;
    const meshTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.28, 0.64, 10), matTunica);
    torso.add(meshTorso);

    // Brazos articulados con pivote en los hombros
    const geoBrazo = new THREE.CylinderGeometry(0.065, 0.07, 0.46, 8);
    const brazoIzq = new THREE.Group();
    brazoIzq.position.set(-0.27, 0.22, 0);
    const meshBI = new THREE.Mesh(geoBrazo, matTunica);
    meshBI.position.y = -0.2;
    brazoIzq.add(meshBI);
    torso.add(brazoIzq);

    const brazoDer = new THREE.Group();
    brazoDer.position.set(0.27, 0.22, 0);
    const meshBD = new THREE.Mesh(geoBrazo, matTunica);
    meshBD.position.y = -0.2;
    brazoDer.add(meshBD);
    torso.add(brazoDer);

    // Cabeza y sombrero/casco
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), matPiel);
    cabeza.position.y = 0.5;
    torso.add(cabeza);

    const sombreroEpoca1 = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.24, 12), matSombrero);
    sombreroEpoca1.position.y = 0.72;
    sombreroEpoca1.visible = this.epocaActual === 1;
    torso.add(sombreroEpoca1);

    const cascoEpoca2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      matCasco
    );
    cascoEpoca2.position.y = 0.54;
    cascoEpoca2.visible = this.epocaActual >= 2;
    torso.add(cascoEpoca2);

    const paqueteCarga = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5, metalness: 0.2 })
    );
    paqueteCarga.position.set(0, 0.05, 0.34);
    paqueteCarga.visible = false;
    torso.add(paqueteCarga);

    modelo.add(torso);

    const anilloSeleccion = crearAnilloSeleccion(0.54, 0.72, 0x22c55e);

    grupo.add(modelo, anilloSeleccion);

    // Guardar referencias directas a las extremidades en userData para la animación procedural
    grupo.userData.piernaIzq = piernaIzq;
    grupo.userData.piernaDer = piernaDer;
    grupo.userData.brazoIzq = brazoIzq;
    grupo.userData.brazoDer = brazoDer;
    grupo.userData.torso = torso;
    grupo.userData.torsoBaseY = 0.78;

    const idNum = this.siguienteIdAldeano++;
    const aldeano = {
      id: `aldeano-${idNum}`,
      nombre: `Aldeano #${idNum}`,
      tipo: 'aldeano',
      bando: 'jugador',
      esEdificio: false,
      mesh: grupo,
      modelo,
      anilloSeleccion,
      paqueteCarga,
      sombreroEpoca1,
      cascoEpoca2,
      posicion: grupo.position,
      radio: 0.55,
      radioVisionNiebla: 22,
      alturaBarraHp: 2.15,
      hp: 60,
      maxHp: 60,
      vivo: true,
      seleccionado: false,

      estado: 'inactivo',
      enMovimiento: false,
      destino: null,
      recursoObjetivo: null,
      obraObjetivo: null,
      tipoCarga: null,
      cantidadCarga: 0,
      progresoRecoleccion: 0,
      velocidadMovimiento: 5.2,
      faseAnimacion: Math.random() * Math.PI * 2,
      rutaWaypoints: [],
      antiAtascoPos: null,
      antiAtascoTiempo: 0,
    };

    etiquetarEntidad(grupo, aldeano, true);
    this.escena.add(grupo);
    this.aldeanos.push(aldeano);

    aldeano.esFemenino = idNum % 2 === 0;
    aldeano.piezasProcedurales = [piernaIzq, piernaDer, torso];
    this._cargarAspectoAldeano(aldeano);

    return aldeano;
  }

  /**
   * Carga o evoluciona el modelo 3D animado de un Aldeano según la época actual:
   * - Época I (Medieval): Casual_Male / Casual_Female (sin casco de obra).
   * - Época II y III (Moderna/Futura): Worker_Male / Worker_Female (con casco de construcción).
   */
  _cargarAspectoAldeano(aldeano) {
    const epocaObjetivo = this.epocaActual >= 2 ? 2 : 1;
    if (aldeano.epocaVisualActual === epocaObjetivo) return;
    aldeano.epocaVisualActual = epocaObjetivo;

    const rutaModelo =
      epocaObjetivo === 1
        ? aldeano.esFemenino
          ? 'characters/Casual_Female.gltf'
          : 'characters/Casual_Male.gltf'
        : aldeano.esFemenino
        ? 'characters/Worker_Female.gltf'
        : 'characters/Worker_Male.gltf';

    clonarPersonajeAnimado(rutaModelo, {
      alturaObjetivo: 1.25,
      tinteHex: this.colorJugadorHex,
      fuerzaTinte: 0.25,
      animacionInicial: 'Idle',
      // Época I: túnica clara de lino con cinturón del color de la civilización y herramienta en mano
      estiloTunica: epocaObjetivo === 1,
      herramientaMano: epocaObjetivo === 1,
    })
      .then((animData) => {
        if (!aldeano.vivo || aldeano.epocaVisualActual !== epocaObjetivo) return;

        // Ocultar piezas procedurales iniciales y reubicar paquete de carga frente al pecho
        if (aldeano.piezasProcedurales) {
          for (const p of aldeano.piezasProcedurales) p.visible = false;
        }
        if (aldeano.animador3D?.contenedor) {
          aldeano.modelo.remove(aldeano.animador3D.contenedor);
          liberarObjeto3D(aldeano.animador3D.contenedor);
        }

        aldeano.modelo.add(aldeano.paqueteCarga);
        aldeano.paqueteCarga.scale.setScalar(0.68);
        aldeano.paqueteCarga.position.set(0, 0.64, 0.3);

        aldeano.modelo.add(animData.contenedor);
        aldeano.animador3D = animData;
        etiquetarEntidad(animData.contenedor, aldeano, true);
      })
      .catch(() => {});
  }

  /**
   * Crea una unidad militar, de reconocimiento o vehículo pesado:
   * - 'explorador', 'lancero', 'infanteria', 'cibernetico', 'catapulta', 'tanque', 'mecha', 'enemigo'
   */
  crearUnidadMilitar(x, z, config) {
    const {
      bando = 'jugador',
      subtipo = 'lancero',
      nombreBase = 'Lancero',
      hp = 100,
      dano = 15,
      rangoAtaque = 2.4,
      rangoVision = 13,
      radioVisionNiebla = 22,
      velocidadMovimiento = 5.4,
      cadenciaAtaque = 1.2,
      esPesada = false,
      esAerea = false,
    } = config;

    const esEnemigo = bando === 'enemigo';
    const esUnidadAerea = esAerea || subtipo === 'caza' || subtipo === 'dron';
    const grupo = new THREE.Group();
    grupo.position.set(x, 0, z);

    const modelo = new THREE.Group();
    let radioUnidad = 0.62;
    let alturaBarraHp = 2.35;
    let radioAnilloInt = 0.58;
    let radioAnilloExt = 0.78;

    if (subtipo === 'caza') {
      // Caza de Combate (Época II): fuselaje aerodinámico, alas en delta, cola y hélice/turbina a y = 7.5
      radioUnidad = 1.05;
      alturaBarraHp = 9.25;
      radioAnilloInt = 1.1;
      radioAnilloExt = 1.38;
      modelo.position.y = 7.5;

      const matFuselaje = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0x991b1b : 0xcbd5e1,
        roughness: 0.3,
        metalness: 0.74,
      });
      const matFaccion = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xef4444 : this.colorJugadorHex,
        roughness: 0.36,
        metalness: 0.55,
      });
      const matCabina = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xfca5a5 : 0x38bdf8,
        emissive: esEnemigo ? 0x991b1b : 0x0284c7,
        emissiveIntensity: 0.55,
        roughness: 0.15,
        metalness: 0.85,
      });
      const matTurbina = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
      });

      // Fuselaje central
      const fuselaje = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.35, 10), matFuselaje);
      fuselaje.rotation.x = Math.PI / 2;
      modelo.add(fuselaje);

      // Nariz cónica
      const nariz = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.75, 10), matFaccion);
      nariz.rotation.x = Math.PI / 2;
      nariz.position.z = 1.55;
      modelo.add(nariz);

      // Cabina acristalada
      const cabina = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), matCabina);
      cabina.scale.set(0.85, 0.72, 1.75);
      cabina.position.set(0, 0.22, 0.35);
      modelo.add(cabina);

      // Alas en delta (dos alas barridas hacia atrás)
      const alaPrincipal = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 1.05), matFaccion);
      alaPrincipal.position.set(0, 0, -0.15);
      modelo.add(alaPrincipal);

      const bordeDelta = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.7, 3), matFuselaje);
      bordeDelta.rotation.x = Math.PI / 2;
      bordeDelta.scale.set(1.0, 1.0, 0.08);
      bordeDelta.position.set(0, -0.02, 0.12);
      modelo.add(bordeDelta);

      // Estabilizador vertical de cola
      const cola = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.65), matFaccion);
      cola.position.set(0, 0.42, -0.95);
      modelo.add(cola);

      // Turbina / llama trasera
      const llama = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 8), matTurbina);
      llama.rotation.x = -Math.PI / 2;
      llama.position.z = -1.48;
      llama.name = 'turbinaAerea';
      modelo.add(llama);

      // Sombra oscura proyectada en el suelo para ubicar su posición exacta
      const sombraSuelo = new THREE.Mesh(
        new THREE.CircleGeometry(1.18, 20),
        new THREE.MeshBasicMaterial({
          color: 0x05080c,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      sombraSuelo.rotation.x = -Math.PI / 2;
      sombraSuelo.position.y = 0.04;
      sombraSuelo.userData.ignorarSombra = true;
      grupo.add(sombraSuelo);

      grupo.userData.turbina = llama;
    } else if (subtipo === 'dron') {
      // Nave Dron / Interceptor Láser (Época III): nave futurista de titanio con propulsores neón a y = 7.5
      radioUnidad = 1.1;
      alturaBarraHp = 9.35;
      radioAnilloInt = 1.15;
      radioAnilloExt = 1.44;
      modelo.position.y = 7.5;

      const matTitanio = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0x27272a : 0xf1f5f9,
        roughness: 0.2,
        metalness: 0.78,
      });
      const matFaccion = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xdc2626 : this.colorJugadorHex,
        roughness: 0.34,
        metalness: 0.65,
      });
      const matNeon = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xf43f5e : 0x22d3ee,
        emissive: esEnemigo ? 0xe11d48 : 0x06b6d4,
        emissiveIntensity: 2.0,
        roughness: 0.1,
      });

      // Casco futurista en V
      const casco = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), matTitanio);
      casco.scale.set(1.1, 0.42, 2.1);
      modelo.add(casco);

      // Núcleo visor central neón
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.95), matNeon);
      visor.position.set(0, 0.16, 0.38);
      modelo.add(visor);

      // Alas barridas futuristas con líneas neón
      for (const lado of [-1, 1]) {
        const ala = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.95), matFaccion);
        ala.position.set(lado * 1.15, 0, -0.15);
        ala.rotation.y = lado * -0.35;
        modelo.add(ala);

        const bordeNeon = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 0.12), matNeon);
        bordeNeon.position.set(lado * 1.15, 0.06, 0.28);
        bordeNeon.rotation.y = lado * -0.35;
        modelo.add(bordeNeon);

        // Propulsor neón trasero
        const propulsor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.65, 10), matNeon);
        propulsor.rotation.x = Math.PI / 2;
        propulsor.position.set(lado * 0.62, -0.02, -1.25);
        modelo.add(propulsor);
      }

      // Sombra oscura proyectada en el suelo
      const sombraSuelo = new THREE.Mesh(
        new THREE.CircleGeometry(1.25, 20),
        new THREE.MeshBasicMaterial({
          color: 0x05080c,
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
        })
      );
      sombraSuelo.rotation.x = -Math.PI / 2;
      sombraSuelo.position.y = 0.04;
      sombraSuelo.userData.ignorarSombra = true;
      grupo.add(sombraSuelo);
    } else if (subtipo === 'catapulta') {
      // Catapulta de Asedio (Época I): ruedas giratorias y superestructura rotatoria con brazo lanzador
      radioUnidad = 1.1;
      alturaBarraHp = 2.95;
      radioAnilloInt = 1.15;
      radioAnilloExt = 1.42;

      const matMadera = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.88 });
      const matMaderaOsc = new THREE.MeshStandardMaterial({ color: 0x4a2c16, roughness: 0.92 });
      const matRoca = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
      const matBando = new THREE.MeshStandardMaterial({ color: esEnemigo ? 0xdc2626 : this.colorJugadorHex });

      const chasis = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 2.0), matMadera);
      chasis.position.y = 0.52;
      modelo.add(chasis);

      const ruedas = [];
      for (const [wx, wz] of [
        [-0.82, 0.68],
        [0.82, 0.68],
        [-0.82, -0.68],
        [0.82, -0.68],
      ]) {
        const rueda = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 12), matMaderaOsc);
        rueda.rotation.z = Math.PI / 2;
        rueda.position.set(wx, 0.45, wz);
        modelo.add(rueda);
        ruedas.push(rueda);
      }

      // Superestructura giratoria (apunta suavemente al objetivo)
      const torreta = new THREE.Group();
      torreta.position.y = 0.66;
      torreta.name = 'torretaGiratoria';

      for (const sx of [-0.56, 0.56]) {
        const pilar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 0.2), matMadera);
        pilar.position.set(sx, 0.65, 0.3);
        torreta.add(pilar);
      }
      const travesano = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.22, 0.22), matBando);
      travesano.position.set(0, 1.24, 0.3);
      torreta.add(travesano);

      const brazo = new THREE.Group();
      brazo.position.set(0, 0.42, 0.15);
      const vigaBrazo = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 2.0), matMaderaOsc);
      vigaBrazo.position.set(0, 0.45, -0.55);
      vigaBrazo.rotation.x = 0.45;
      brazo.add(vigaBrazo);

      const roca = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), matRoca);
      roca.position.set(0, 0.92, -1.25);
      brazo.add(roca);
      torreta.add(brazo);

      modelo.add(torreta);
      grupo.userData.torreta = torreta;
      grupo.userData.brazoDer = brazo;
      grupo.userData.ruedas = ruedas;
    } else if (subtipo === 'tanque') {
      // Tanque de Combate Low-Poly detallado (chasis inclinado, orugas con ruedas, faldones, torreta biselada y cañón con freno de boca)
      radioUnidad = 1.3;
      alturaBarraHp = 2.85;
      radioAnilloInt = 1.35;
      radioAnilloExt = 1.65;

      const matOruga = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.9, flatShading: true });
      const matRueda = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.45, flatShading: true });
      const matBlindaje = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0x7f1d1d : 0x4b5d3b,
        roughness: 0.68,
        metalness: 0.22,
        flatShading: true,
      });
      const matFaccion = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xdc2626 : this.colorJugadorHex,
        roughness: 0.48,
        metalness: 0.35,
        flatShading: true,
      });
      const matAcero = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.7, flatShading: true });

      for (const ox of [-0.94, 0.94]) {
        const oruga = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 2.85), matOruga);
        oruga.position.set(ox, 0.26, 0);
        modelo.add(oruga);
        const faldon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 2.75), matBlindaje);
        faldon.position.set(ox + Math.sign(ox) * 0.22, 0.5, 0);
        modelo.add(faldon);
        for (const wz of [-1.05, -0.52, 0, 0.52, 1.05]) {
          const rueda = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.48, 8), matRueda);
          rueda.rotation.z = Math.PI / 2;
          rueda.position.set(ox, 0.22, wz);
          modelo.add(rueda);
        }
      }

      const chasis = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.56, 2.45), matBlindaje);
      chasis.position.set(0, 0.66, -0.05);
      modelo.add(chasis);

      const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.4, 0.68), matBlindaje);
      glacis.position.set(0, 0.58, 1.32);
      glacis.rotation.x = 0.48;
      modelo.add(glacis);

      const rejillaMotor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.65), matOruga);
      rejillaMotor.position.set(0, 0.96, -0.82);
      modelo.add(rejillaMotor);

      for (const bx of [-0.46, 0.46]) {
        const tambor = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.52, 8), matFaccion);
        tambor.rotation.z = Math.PI / 2;
        tambor.position.set(bx, 0.72, -1.36);
        modelo.add(tambor);
      }

      const torreta = new THREE.Group();
      torreta.position.set(0, 1.08, 0.08);
      torreta.name = 'torretaGiratoria';

      const cuerpoTorreta = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.94, 0.48, 6), matBlindaje);
      cuerpoTorreta.position.y = 0.22;
      cuerpoTorreta.rotation.y = Math.PI / 6;
      torreta.add(cuerpoTorreta);

      const franjaTorreta = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 0.48), matFaccion);
      franjaTorreta.position.set(0, 0.24, -0.62);
      torreta.add(franjaTorreta);

      const cupulaCmd = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.18, 8), matAcero);
      cupulaCmd.position.set(-0.26, 0.52, -0.14);
      torreta.add(cupulaCmd);

      const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.95, 5), matOruga);
      antena.position.set(0.45, 0.85, -0.45);
      torreta.add(antena);

      const mantelete = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.36), matAcero);
      mantelete.position.set(0, 0.22, 0.82);
      torreta.add(mantelete);

      const canonBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 2.25, 8), matAcero);
      canonBase.rotation.x = Math.PI / 2;
      canonBase.position.set(0, 0.24, 1.92);
      torreta.add(canonBase);

      const extractor = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.38, 8), matBlindaje);
      extractor.rotation.x = Math.PI / 2;
      extractor.position.set(0, 0.24, 1.72);
      torreta.add(extractor);

      const frenoBoca = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.26), matOruga);
      frenoBoca.position.set(0, 0.24, 3.05);
      torreta.add(frenoBoca);

      modelo.add(torreta);
      grupo.userData.torreta = torreta;
    } else if (subtipo === 'mecha') {
      // Mecha de Asalto Láser (Época III): ~35% más alto e imponente que la infantería (~2.55u),
      // piernas articuladas en cadera, torso giratorio y cañones de plasma neón brillantes.
      radioUnidad = 1.05;
      alturaBarraHp = 3.25;
      radioAnilloInt = 1.05;
      radioAnilloExt = 1.32;

      const matTitanio = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0x27272a : 0xf1f5f9,
        roughness: 0.22,
        metalness: 0.74,
      });
      const matArticulacion = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0x7f1d1d : this.colorJugadorHex,
        roughness: 0.36,
        metalness: 0.7,
      });
      const matNeon = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xf43f5e : 0x22d3ee,
        emissive: esEnemigo ? 0xe11d48 : 0x06b6d4,
        emissiveIntensity: 2.0,
        roughness: 0.1,
      });

      // Pivotes de piernas articuladas en cadera (y = 1.26)
      const crearPiernaMecha = (ladoX) => {
        const pivote = new THREE.Group();
        pivote.position.set(ladoX, 1.26, 0);

        const muslo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.34), matArticulacion);
        muslo.position.set(0, -0.28, 0.04);
        muslo.rotation.x = 0.14;
        pivote.add(muslo);

        const rodilla = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.16), matNeon);
        rodilla.position.set(0, -0.58, 0.18);
        pivote.add(rodilla);

        const tibia = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.7, 0.3), matTitanio);
        tibia.position.set(0, -0.84, -0.03);
        tibia.rotation.x = -0.14;
        pivote.add(tibia);

        const pie = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.72), matArticulacion);
        pie.position.set(0, -1.17, 0.08);
        pivote.add(pie);

        return pivote;
      };

      const piernaIzq = crearPiernaMecha(-0.46);
      const piernaDer = crearPiernaMecha(0.46);
      modelo.add(piernaIzq, piernaDer);

      // Pelvis
      const pelvis = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.28, 0.68), matArticulacion);
      pelvis.position.y = 1.32;
      modelo.add(pelvis);

      // Torso superior giratorio (con balanceo vertical al caminar y rotación suave hacia el objetivo)
      const torsoSup = new THREE.Group();
      torsoSup.position.y = 1.92;
      torsoSup.name = 'torretaGiratoria';

      const pecho = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.96, 1.05), matTitanio);
      torsoSup.add(pecho);

      // Visor panorámico luminoso neón + núcleo frontal
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.28), matNeon);
      visor.position.set(0, 0.18, 0.48);
      torsoSup.add(visor);

      const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12), matNeon);
      reactor.rotation.x = Math.PI / 2;
      reactor.position.set(0, -0.2, 0.52);
      torsoSup.add(reactor);

      // Cresta de sensores superior
      const cabezaSensores = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.24, 0.62), matArticulacion);
      cabezaSensores.position.set(0, 0.58, -0.05);
      torsoSup.add(cabezaSensores);

      // Brazos / cañones de plasma gemelos articulados
      const crearBrazoMecha = (ladoX) => {
        const brazo = new THREE.Group();
        brazo.position.set(ladoX, 0.1, 0);

        const hombro = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.62), matArticulacion);
        brazo.add(hombro);

        const tiraHombro = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.52), matNeon);
        tiraHombro.position.y = 0.24;
        brazo.add(tiraHombro);

        const canonPlasma = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.45, 10), matTitanio);
        canonPlasma.rotation.x = Math.PI / 2;
        canonPlasma.position.set(0, -0.06, 0.68);
        brazo.add(canonPlasma);

        const nucleoCanon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.9), matNeon);
        nucleoCanon.position.set(0, 0.05, 0.72);
        brazo.add(nucleoCanon);

        const boquilla = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 10), matNeon);
        boquilla.rotation.x = Math.PI / 2;
        boquilla.position.set(0, -0.06, 1.42);
        brazo.add(boquilla);

        return brazo;
      };

      const brazoIzq = crearBrazoMecha(-0.92);
      const brazoDer = crearBrazoMecha(0.92);
      torsoSup.add(brazoIzq, brazoDer);

      modelo.add(torsoSup);

      grupo.userData.piernaIzq = piernaIzq;
      grupo.userData.piernaDer = piernaDer;
      grupo.userData.brazoIzq = brazoIzq;
      grupo.userData.brazoDer = brazoDer;
      grupo.userData.torso = torsoSup;
      grupo.userData.torreta = torsoSup;
      grupo.userData.torsoBaseY = 1.92;
    } else {
      // Unidades humanoides con piernas y brazos articulados: Explorador, Lancero, Infantería, Cibernético, Enemigo
      const colorUniforme = esEnemigo
        ? 0xb91c1c
        : subtipo === 'cibernetico'
        ? 0xf1f5f9
        : this.colorJugadorHex;

      const matUniforme = new THREE.MeshStandardMaterial({
        color: colorUniforme,
        roughness: subtipo === 'cibernetico' ? 0.24 : subtipo === 'infanteria' ? 0.48 : 0.65,
        metalness: subtipo === 'cibernetico' ? 0.75 : subtipo === 'infanteria' ? 0.35 : 0.16,
      });
      const matFaccion = new THREE.MeshStandardMaterial({
        color: esEnemigo ? 0xef4444 : this.colorJugadorHex,
        roughness: 0.42,
        metalness: 0.45,
      });
      const matBotas = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 });
      const matPiel = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 });
      const matMetal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });

      // Dos piernas articuladas con pivote en cadera (y = 0.54)
      const geoPierna = new THREE.CylinderGeometry(0.09, 0.1, 0.54, 8);
      const piernaIzq = new THREE.Group();
      piernaIzq.position.set(-0.13, 0.54, 0);
      const meshPI = new THREE.Mesh(geoPierna, matBotas);
      meshPI.position.y = -0.27;
      piernaIzq.add(meshPI);
      modelo.add(piernaIzq);

      const piernaDer = new THREE.Group();
      piernaDer.position.set(0.13, 0.54, 0);
      const meshPD = new THREE.Mesh(geoPierna, matBotas);
      meshPD.position.y = -0.27;
      piernaDer.add(meshPD);
      modelo.add(piernaDer);

      // Grupo superior (torso + brazos + cabeza + equipo)
      const torso = new THREE.Group();
      torso.position.y = 0.88;

      const meshTorso = new THREE.Mesh(
        new THREE.CylinderGeometry(
          subtipo === 'explorador' ? 0.21 : 0.26,
          subtipo === 'explorador' ? 0.26 : 0.3,
          0.7,
          10
        ),
        matUniforme
      );
      torso.add(meshTorso);

      if (subtipo !== 'explorador') {
        const hombreras = new THREE.Mesh(
          new THREE.BoxGeometry(0.74, 0.2, 0.34),
          subtipo === 'cibernetico' ? matFaccion : matUniforme
        );
        hombreras.position.y = 0.28;
        torso.add(hombreras);
      }

      const geoBrazo = new THREE.CylinderGeometry(0.068, 0.072, 0.48, 8);
      const brazoIzq = new THREE.Group();
      brazoIzq.position.set(-0.32, 0.24, 0);
      const meshBI = new THREE.Mesh(geoBrazo, matUniforme);
      meshBI.position.y = -0.22;
      brazoIzq.add(meshBI);
      torso.add(brazoIzq);

      const brazoDer = new THREE.Group();
      brazoDer.position.set(0.32, 0.24, 0);
      const meshBD = new THREE.Mesh(geoBrazo, matUniforme);
      meshBD.position.y = -0.22;
      brazoDer.add(meshBD);
      torso.add(brazoDer);

      const cabeza = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 14, 12),
        subtipo === 'cibernetico' ? matUniforme : matPiel
      );
      cabeza.position.y = 0.54;
      torso.add(cabeza);

      if (subtipo === 'cibernetico') {
        const matNeon = new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x06b6d4,
          emissiveIntensity: 1.6,
        });
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.18), matNeon);
        visor.position.set(0, 0.56, 0.18);
        torso.add(visor);

        const nucleoPecho = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.12), matNeon);
        nucleoPecho.position.set(0, 0.1, 0.28);
        torso.add(nucleoPecho);

        const riflePlasma = new THREE.Mesh(
          new THREE.BoxGeometry(0.13, 0.16, 1.05),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.3 })
        );
        riflePlasma.position.set(0.04, -0.2, 0.42);
        brazoDer.add(riflePlasma);

        const canonNeon = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.72), matNeon);
        canonNeon.position.set(0.04, -0.16, 0.74);
        brazoDer.add(canonNeon);
      } else if (subtipo === 'explorador') {
        const capa = new THREE.Mesh(
          new THREE.ConeGeometry(0.36, 0.86, 8),
          new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.72 })
        );
        capa.position.set(0, 0.04, -0.14);
        capa.rotation.x = -0.22;
        torso.add(capa);

        const sombrero = new THREE.Mesh(
          new THREE.ConeGeometry(0.32, 0.3, 10),
          new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.75 })
        );
        sombrero.position.set(0, 0.76, -0.02);
        sombrero.rotation.x = -0.15;
        torso.add(sombrero);

        const pluma = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.32, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
        );
        pluma.position.set(0.18, 0.88, -0.05);
        pluma.rotation.z = -0.35;
        torso.add(pluma);

        const catalejo = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.075, 0.5, 8),
          new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.75, roughness: 0.3 })
        );
        catalejo.rotation.x = Math.PI / 2;
        catalejo.position.set(0, -0.16, 0.3);
        brazoDer.add(catalejo);
      } else if (subtipo === 'infanteria') {
        const matCascoMod = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.65 });
        const casco = new THREE.Mesh(
          new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
          matCascoMod
        );
        casco.position.y = 0.58;
        torso.add(casco);

        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 0.1, 0.14),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.6 })
        );
        visor.position.set(0, 0.56, 0.19);
        torso.add(visor);

        const matRifle = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 });
        const cuerpoRifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.88), matRifle);
        cuerpoRifle.position.set(0.04, -0.2, 0.36);
        brazoDer.add(cuerpoRifle);

        const canon = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 8), matMetal);
        canon.rotation.x = Math.PI / 2;
        canon.position.set(0.04, -0.18, 0.9);
        brazoDer.add(canon);
      } else {
        const matYelmo = new THREE.MeshStandardMaterial({
          color: esEnemigo ? 0x7f1d1d : 0x64748b,
          roughness: 0.35,
          metalness: 0.72,
        });
        const yelmo = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.34, 8), matYelmo);
        yelmo.position.y = 0.8;
        torso.add(yelmo);

        const asta = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 1.95, 8),
          new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 })
        );
        asta.position.set(0.04, 0.06, 0.18);
        asta.rotation.x = 0.24;
        brazoDer.add(asta);

        const punta = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.36, 6), matMetal);
        punta.position.set(0.04, 1.1, 0.44);
        punta.rotation.x = 0.24;
        brazoDer.add(punta);

        const escudo = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.68, 0.52),
          matFaccion
        );
        escudo.position.set(-0.08, -0.2, 0.22);
        escudo.rotation.y = 0.3;
        brazoIzq.add(escudo);
      }

      modelo.add(torso);

      grupo.userData.piernaIzq = piernaIzq;
      grupo.userData.piernaDer = piernaDer;
      grupo.userData.brazoIzq = brazoIzq;
      grupo.userData.brazoDer = brazoDer;
      grupo.userData.torso = torso;
      grupo.userData.torsoBaseY = 0.88;
    }

    const anilloSeleccion = crearAnilloSeleccion(
      radioAnilloInt,
      radioAnilloExt,
      esEnemigo ? 0xef4444 : 0x22c55e
    );

    grupo.add(modelo, anilloSeleccion);

    const idNum = this.siguienteIdMilitar++;
    const multVida = esEnemigo ? 1.0 : this.multiplicadorVidaJugador;
    const multDano = esEnemigo ? 1.0 : this.multiplicadorDanoJugador;
    const hpFinal = Math.round(hp * multVida);
    const danoFinal = Math.round(dano * multDano);

    const unidad = {
      id: `militar-${bando}-${idNum}`,
      nombre: `${nombreBase} #${idNum}`,
      nombreBase,
      tipo: 'militar',
      subtipo,
      bando,
      esEdificio: false,
      esPesada: esPesada || subtipo === 'catapulta' || subtipo === 'tanque' || subtipo === 'mecha',
      esAerea: esUnidadAerea,
      alturaVuelo: esUnidadAerea ? 7.5 : 0,
      rollActual: 0,
      mesh: grupo,
      modelo,
      anilloSeleccion,
      posicion: grupo.position,
      radio: radioUnidad,
      radioVisionNiebla: esEnemigo ? 0 : radioVisionNiebla,
      alturaBarraHp,
      maxHpBase: hp,
      hp: hpFinal,
      maxHp: hpFinal,
      vivo: true,
      seleccionado: false,

      danoBase: dano,
      dano: danoFinal,
      rangoAtaque,
      rangoVision,
      cadenciaAtaque,
      enfriamientoAtaque: 0,
      objetivoAtaque: null,
      estado: 'inactivo',
      enMovimiento: false,
      retrocesoDisparo: 0,
      temporizadorPolvo: 0,
      destino: null,
      velocidadMovimiento,
      faseAnimacion: Math.random() * Math.PI * 2,
    };

    etiquetarEntidad(grupo, unidad, true);
    this.escena.add(grupo);
    this.unidadesMilitares.push(unidad);

    // Sustitución visual por modelos GLB curados de Kenney (Catapulta, Caza y Dron Interceptor)
    if (subtipo === 'catapulta') {
      clonarModeloGLB('castle/siege-catapult.glb', {
        anchoObjetivo: 2.25,
        tinteHex: esEnemigo ? 0xdc2626 : this.colorJugadorHex,
      })
        .then((catMesh) => {
          if (!unidad.vivo) return;
          for (const ch of modelo.children) ch.visible = false;
          const pivote = new THREE.Group();
          pivote.name = 'torretaGiratoria';
          catMesh.rotation.y = -Math.PI / 2;
          pivote.add(catMesh);
          modelo.add(pivote);
          grupo.userData.torreta = pivote;
          grupo.userData.brazoDer = null;
          grupo.userData.ruedas = null;
          etiquetarEntidad(pivote, unidad, true);
        })
        .catch(() => {});
    } else if (subtipo === 'caza') {
      clonarModeloGLB('space/craft_speederC.glb', {
        anchoObjetivo: 3.0,
        tinteHex: esEnemigo ? 0xef4444 : this.colorJugadorHex,
        metalness: 0.55,
        roughness: 0.35,
      })
        .then((cazaMesh) => {
          if (!unidad.vivo) return;
          for (const ch of modelo.children) {
            if (ch.name !== 'turbinaAerea') ch.visible = false;
          }
          cazaMesh.position.y = -0.35;
          // Orientar la nariz del Caza hacia adelante (+Z)
          cazaMesh.rotation.y = Math.PI;
          modelo.add(cazaMesh);
          etiquetarEntidad(cazaMesh, unidad, true);
        })
        .catch(() => {});
    } else if (subtipo === 'dron') {
      clonarModeloGLB('space/craft_speederD.glb', {
        anchoObjetivo: 3.2,
        tinteHex: esEnemigo ? 0xef4444 : this.colorJugadorHex,
        emisivoHex: esEnemigo ? 0xe11d48 : 0x06b6d4,
        emisivoIntensidad: 0.48,
        metalness: 0.68,
        roughness: 0.22,
      })
        .then((naveMesh) => {
          if (!unidad.vivo) return;
          for (const ch of modelo.children) ch.visible = false;
          naveMesh.position.y = -0.45;
          naveMesh.rotation.y = Math.PI;
          modelo.add(naveMesh);
          etiquetarEntidad(naveMesh, unidad, true);
        })
        .catch(() => {});
    } else if (!esUnidadAerea && subtipo !== 'tanque' && subtipo !== 'mecha') {
      // Reemplazar infantería y exploradores por personajes 3D riggeados a escala real frente a puertas
      const mapaPersonajes = {
        explorador: { ruta: 'characters/Ninja_Male.gltf', altura: 1.26, fuerza: 0.24, emisivo: null, arma: 'daga' },
        lancero: { ruta: 'characters/Knight_Male.gltf', altura: 1.38, fuerza: 0.34, emisivo: null, arma: 'lanza' },
        infanteria: {
          ruta: 'characters/BlueSoldier_Male.gltf',
          altura: 1.36,
          fuerza: 0.28,
          emisivo: null,
          arma: 'rifle',
        },
        cibernetico: {
          ruta: 'characters/Soldier_Male.gltf',
          altura: 1.44,
          fuerza: 0.25,
          emisivo: 0x06b6d4,
          arma: 'plasma',
        },
        enemigo: { ruta: 'characters/Viking_Male.gltf', altura: 1.38, fuerza: 0.45, emisivo: null, arma: 'hacha' },
      };
      const cfgChar = mapaPersonajes[subtipo] || mapaPersonajes.lancero;
      clonarPersonajeAnimado(cfgChar.ruta, {
        alturaObjetivo: cfgChar.altura,
        tinteHex: esEnemigo ? 0xdc2626 : this.colorJugadorHex,
        armaMano: cfgChar.arma,
        fuerzaTinte: cfgChar.fuerza,
        emisivoHex: cfgChar.emisivo,
        emisivoIntensidad: cfgChar.emisivo ? 0.36 : 0,
        animacionInicial: 'Idle',
      })
        .then((animData) => {
          if (!unidad.vivo) return;
          for (const ch of modelo.children) ch.visible = false;
          modelo.add(animData.contenedor);
          unidad.animador3D = animData;
          etiquetarEntidad(animData.contenedor, unidad, true);
        })
        .catch(() => {});
    }

    return unidad;
  }

  /**
   * Elimina de la escena y listas internas una unidad o edificio destruido.
   */
  eliminarEntidad(entidad) {
    if (!entidad) return;
    entidad.vivo = false;
    entidad.seleccionado = false;

    this.crearPulsoImpacto(
      entidad.posicion,
      entidad.esEdificio ? 0xf97316 : 0xef4444,
      entidad.esEdificio ? 3.8 : 1.4
    );

    if (entidad.mesh && entidad.mesh.parent) {
      this.escena.remove(entidad.mesh);
    }

    if (entidad.tipo === 'aldeano') {
      const idx = this.aldeanos.indexOf(entidad);
      if (idx !== -1) this.aldeanos.splice(idx, 1);
    } else if (entidad.tipo === 'militar') {
      const idx = this.unidadesMilitares.indexOf(entidad);
      if (idx !== -1) this.unidadesMilitares.splice(idx, 1);
    } else if (entidad.tipo === 'cuartel') {
      const idx = this.cuarteles.indexOf(entidad);
      if (idx !== -1) this.cuarteles.splice(idx, 1);
    } else if (entidad.tipo === 'fabrica') {
      const idx = this.fabricas.indexOf(entidad);
      if (idx !== -1) this.fabricas.splice(idx, 1);
    } else if (entidad.tipo === 'hangar') {
      const idx = this.hangares.indexOf(entidad);
      if (idx !== -1) this.hangares.splice(idx, 1);
    } else if (entidad.tipo === 'universidad') {
      const idx = this.universidades.indexOf(entidad);
      if (idx !== -1) this.universidades.splice(idx, 1);
    } else if (entidad.tipo === 'torre') {
      const idx = this.torres.indexOf(entidad);
      if (idx !== -1) this.torres.splice(idx, 1);
    } else if (entidad.tipo === 'muralla') {
      const idx = this.murallas.indexOf(entidad);
      if (idx !== -1) this.murallas.splice(idx, 1);
      this.actualizarConexionesMurallas();
    } else if (entidad.tipo === 'porton') {
      const idx = this.portones.indexOf(entidad);
      if (idx !== -1) this.portones.splice(idx, 1);
      this.actualizarConexionesMurallas();
    } else if (entidad.tipo === 'vivienda') {
      const idx = this.viviendas.indexOf(entidad);
      if (idx !== -1) this.viviendas.splice(idx, 1);
    } else if (entidad.tipo === 'deposito') {
      const idx = this.depositos.indexOf(entidad);
      if (idx !== -1) this.depositos.splice(idx, 1);
    } else if (entidad.tipo === 'carreta') {
      const idx = this.carretas.indexOf(entidad);
      if (idx !== -1) this.carretas.splice(idx, 1);
      if (entidad.deposito && entidad.deposito.carreta === entidad) {
        entidad.deposito.carreta = null;
        entidad.deposito.temporizadorReemplazoCarreta = 15.0;
      }
    } else if (entidad.tipo === 'centro_urbano' && entidad.bando === 'jugador') {
      const idx = this.centrosUrbanosJugador.indexOf(entidad);
      if (idx !== -1) this.centrosUrbanosJugador.splice(idx, 1);
      this.centroUrbano = this.centrosUrbanosJugador.find((tc) => tc.vivo) || null;
    } else if (entidad.tipo === 'recurso') {
      const idx = this.recursos.indexOf(entidad);
      if (idx !== -1) this.recursos.splice(idx, 1);
    }

    if (entidad.esEdificio) {
      this.navegacion?.actualizarMapaNavegacion();
    }
  }

  /**
   * Devuelve todas las entidades vivas que tienen HP (unidades y edificios de ambos bandos).
   */
  obtenerEntidadesConVida() {
    const lista = [];
    for (const tc of this.centrosUrbanosJugador) if (tc.vivo) lista.push(tc);
    if (this.centroUrbanoEnemigo?.vivo) lista.push(this.centroUrbanoEnemigo);
    for (const c of this.cuarteles) if (c.vivo) lista.push(c);
    for (const f of this.fabricas) if (f.vivo) lista.push(f);
    for (const h of this.hangares) if (h.vivo) lista.push(h);
    for (const u of this.universidades) if (u.vivo) lista.push(u);
    for (const t of this.torres) if (t.vivo) lista.push(t);
    for (const v of this.viviendas) if (v.vivo) lista.push(v);
    for (const dp of this.depositos) if (dp.vivo) lista.push(dp);
    for (const cr of this.carretas) if (cr.vivo) lista.push(cr);
    for (const mr of this.murallas) if (mr.vivo) lista.push(mr);
    for (const pt of this.portones) if (pt.vivo) lista.push(pt);
    for (const a of this.aldeanos) if (a.vivo) lista.push(a);
    for (const m of this.unidadesMilitares) if (m.vivo) lista.push(m);
    return lista;
  }

  /**
   * Aplica mejoras permanentes del Centro de Investigación a todas las unidades y edificios
   * aliados actuales y futuros.
   */
  aplicarMejoraTecnologica(idTech) {
    if (idTech === 'balistica') {
      this.multiplicadorDanoJugador = 1.25;
      for (const m of this.unidadesMilitares) {
        if (!m.vivo || m.bando !== 'jugador') continue;
        m.dano = Math.round((m.danoBase ?? m.dano) * this.multiplicadorDanoJugador);
      }
      for (const t of this.torres) {
        if (!t.vivo || t.bando !== 'jugador') continue;
        t.dano = Math.round((t.danoBase ?? t.dano) * this.multiplicadorDanoJugador);
        this.crearPulsoImpacto(t.posicion, 0xf59e0b, 3.0, 0.7);
      }
    } else if (idTech === 'blindaje') {
      this.multiplicadorVidaJugador = 1.25;
      const mejorarHp = (ent) => {
        if (!ent || !ent.vivo || ent.bando !== 'jugador') return;
        const base = ent.maxHpBase ?? ent.maxHp;
        const nuevoMax = Math.round(base * this.multiplicadorVidaJugador);
        const incremento = Math.max(0, nuevoMax - ent.maxHp);
        ent.maxHp = nuevoMax;
        if (!ent.enConstruccion) {
          ent.hp = Math.min(ent.maxHp, ent.hp + incremento);
        }
      };

      for (const tc of this.centrosUrbanosJugador) mejorarHp(tc);
      for (const c of this.cuarteles) mejorarHp(c);
      for (const f of this.fabricas) mejorarHp(f);
      for (const h of this.hangares) mejorarHp(h);
      for (const u of this.universidades) mejorarHp(u);
      for (const t of this.torres) mejorarHp(t);
      for (const v of this.viviendas) mejorarHp(v);
      for (const dp of this.depositos) mejorarHp(dp);
      for (const mr of this.murallas) mejorarHp(mr);
      for (const pt of this.portones) mejorarHp(pt);
      for (const m of this.unidadesMilitares) mejorarHp(m);
    }

    for (const u of this.universidades) {
      if (u.vivo) this.crearPulsoImpacto(u.posicion, 0xa855f7, 4.8, 0.9);
    }
  }

  /**
   * Actualiza la apariencia de todos los edificios del jugador (Centro Urbano, Cuarteles,
   * Fábricas Pesadas y Torres de Vigilancia) y aldeanos al avanzar a Época II o Época III.
   */
  aplicarAspectoEpoca(numeroEpoca) {
    this.epocaActual = numeroEpoca;
    const colorPulso = numeroEpoca >= 3 ? 0x22d3ee : 0x38bdf8;

    const alternarModelos = (edificio) => {
      if (edificio.modeloEpoca1) edificio.modeloEpoca1.visible = numeroEpoca === 1;
      if (edificio.modeloEpoca2) edificio.modeloEpoca2.visible = numeroEpoca === 2;
      if (edificio.modeloEpoca3) edificio.modeloEpoca3.visible = numeroEpoca >= 3;
      edificio.animacionEvolucion = 1.0;
      if (!edificio.enConstruccion) {
        if (edificio.modeloEpoca2) edificio.modeloEpoca2.scale.y = 1;
        if (edificio.modeloEpoca3) edificio.modeloEpoca3.scale.y = 1;
      }
      this.crearPulsoImpacto(edificio.posicion, colorPulso, 5.2, 1.15);
    };

    for (const tc of this.centrosUrbanosJugador) {
      if (tc.vivo) alternarModelos(tc);
    }

    for (const v of this.viviendas) {
      if (v.bando === 'jugador' && v.vivo) alternarModelos(v);
    }

    for (const dp of this.depositos) {
      if (dp.bando === 'jugador' && dp.vivo) alternarModelos(dp);
    }

    for (const cr of this.carretas) {
      if (cr.bando === 'jugador' && cr.vivo) alternarModelos(cr);
    }

    for (const cuartel of this.cuarteles) {
      if (cuartel.bando === 'jugador' && cuartel.vivo) {
        alternarModelos(cuartel);
      }
    }

    for (const fabrica of this.fabricas) {
      if (fabrica.bando === 'jugador' && fabrica.vivo) {
        alternarModelos(fabrica);
      }
    }

    for (const hangar of this.hangares) {
      if (hangar.bando === 'jugador' && hangar.vivo) {
        if (hangar.modeloEpoca2) hangar.modeloEpoca2.visible = numeroEpoca < 3;
        if (hangar.modeloEpoca3) hangar.modeloEpoca3.visible = numeroEpoca >= 3;
        hangar.animacionEvolucion = 1.0;
        if (!hangar.enConstruccion && hangar.modeloEpoca3) {
          hangar.modeloEpoca3.scale.y = 1;
        }
        this.crearPulsoImpacto(hangar.posicion, colorPulso, 5.2, 1.15);
      }
    }

    for (const univ of this.universidades) {
      if (univ.bando === 'jugador' && univ.vivo) {
        alternarModelos(univ);
      }
    }

    for (const fort of [...this.murallas, ...this.portones]) {
      if (fort.bando === 'jugador' && fort.vivo) {
        alternarModelos(fort);
      }
    }

    for (const torre of this.torres) {
      if (torre.bando === 'jugador' && torre.vivo) {
        alternarModelos(torre);
        if (numeroEpoca === 2) {
          torre.maxHpBase = 500;
          const nuevoMax = Math.round(500 * this.multiplicadorVidaJugador);
          const bonoHp = nuevoMax - torre.maxHp;
          torre.maxHp = nuevoMax;
          if (!torre.enConstruccion) {
            torre.hp = Math.min(torre.maxHp, torre.hp + Math.max(0, bonoHp));
          }
          torre.danoBase = 22;
          torre.dano = Math.round(22 * this.multiplicadorDanoJugador);
          torre.rangoAtaque = 18.0;
          torre.cadenciaAtaque = 0.7;
          torre.tipoProyectil = 'torreta';
        } else if (numeroEpoca >= 3) {
          torre.maxHpBase = 650;
          const nuevoMax = Math.round(650 * this.multiplicadorVidaJugador);
          const bonoHp = nuevoMax - torre.maxHp;
          torre.maxHp = nuevoMax;
          if (!torre.enConstruccion) {
            torre.hp = Math.min(torre.maxHp, torre.hp + Math.max(0, bonoHp));
          }
          torre.danoBase = 28;
          torre.dano = Math.round(28 * this.multiplicadorDanoJugador);
          torre.rangoAtaque = 20.0;
          torre.cadenciaAtaque = 0.48;
          torre.tipoProyectil = 'laser_torre';
        }
      }
    }

    for (const aldeano of this.aldeanos) {
      aldeano.sombreroEpoca1.visible = numeroEpoca === 1;
      aldeano.cascoEpoca2.visible = numeroEpoca >= 2;
      if (aldeano.vivo) {
        this._cargarAspectoAldeano(aldeano);
      }
    }
  }

  /**
   * Crea un marcador visual temporal en el suelo al emitir una orden con clic derecho.
   */
  crearMarcadorOrden(posicion, color = 0x4ade80) {
    const grupo = new THREE.Group();
    grupo.position.set(posicion.x, obtenerAlturaTerreno(posicion.x, posicion.z) + 0.14, posicion.z);

    const geoAnillo = new THREE.RingGeometry(0.28, 0.44, 28);
    const matAnillo = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const anillo = new THREE.Mesh(geoAnillo, matAnillo);
    anillo.rotation.x = -Math.PI / 2;

    const geoCentro = new THREE.CircleGeometry(0.14, 16);
    const matCentro = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const centro = new THREE.Mesh(geoCentro, matCentro);
    centro.rotation.x = -Math.PI / 2;

    grupo.add(anillo, centro);
    this.escena.add(grupo);

    this.marcadoresOrden.push({
      grupo,
      anillo,
      centro,
      edad: 0,
      duracion: 0.72,
    });
  }

  /**
   * Onda expansiva luminosa al evolucionar de época.
   */
  crearPulsoEvolucion(posicion) {
    this.crearPulsoImpacto(posicion, 0x38bdf8, 5.2, 1.15);
  }

  /**
   * Onda expansiva reutilizable para impactos, destrucción o evolución.
   */
  crearPulsoImpacto(posicion, color = 0xfacc15, escalaFinal = 2.0, duracion = 0.45) {
    const geo = new THREE.RingGeometry(0.45, 0.85, 28);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(posicion.x, 0.22, posicion.z);
    this.escena.add(mesh);

    this.efectosPulso.push({
      mesh,
      edad: 0,
      duracion,
      escalaFinal,
    });
  }

  /**
   * Decoración ambiental repartida por todo el mapa 260x260 usando InstancedMesh
   * para mantener 60 FPS fluidos y sincronizar visibilidad con la Niebla de Guerra.
   */
  crearDecoracionMapa() {
    // Generador pseudoaleatorio determinista para un mapa equilibrado
    let semilla = 1337;
    const rand = () => {
      semilla = (semilla * 16807) % 2147483647;
      return (semilla - 1) / 2147483646;
    };

    const zonaDespejada = (x, z, margen = 8) => {
      if (Math.abs(x) > MAPA_LIMITE_JUGABLE || Math.abs(z) > MAPA_LIMITE_JUGABLE) return false;
      // Despejar alrededores de ambas bases
      if (Math.hypot(x - -95, z - 95) < 22) return false;
      if (Math.hypot(x - 95, z - -95) < 24) return false;
      // Despejar nodos de recursos
      for (const r of this.recursos) {
        if (Math.hypot(x - r.posicion.x, z - r.posicion.z) < margen + r.radio) return false;
      }
      return true;
    };

    // Centros de bosquecillos repartidos por el mapa como referencias visuales al explorar
    const centrosBosques = [
      [-115, 50], [-85, 48], [-110, -25], [-70, -75], [-25, -95],
      [35, -108], [108, -32], [95, 22], [105, 85], [45, 105],
      [-18, 108], [-42, 4], [24, -22], [58, 48], [-55, -35], [14, 62],
    ];

    const arboles = [];
    for (const [bx, bz] of centrosBosques) {
      const cantidad = 6 + Math.floor(rand() * 4);
      for (let k = 0; k < cantidad; k++) {
        const ang = rand() * Math.PI * 2;
        const dist = 2 + rand() * 11;
        const x = bx + Math.cos(ang) * dist;
        const z = bz + Math.sin(ang) * dist;
        if (!zonaDespejada(x, z, 6.5)) continue;
        arboles.push({ x, z, escala: 0.9 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
      }
    }

    // Grupos de rocas repartidos por colinas y rutas intermedias
    const centrosRocas = [
      [-68, 72], [-35, 38], [-16, -24], [28, 36], [62, -6],
      [68, -68], [-82, -55], [10, -72], [-5, 75], [82, 55],
    ];
    const rocas = [];
    for (const [rx, rz] of centrosRocas) {
      const cantidad = 4 + Math.floor(rand() * 3);
      for (let k = 0; k < cantidad; k++) {
        const ang = rand() * Math.PI * 2;
        const dist = 1.5 + rand() * 8.5;
        const x = rx + Math.cos(ang) * dist;
        const z = rz + Math.sin(ang) * dist;
        if (!zonaDespejada(x, z, 6.0)) continue;
        rocas.push({
          x,
          z,
          escalaX: 0.9 + rand() * 0.85,
          escalaY: 0.5 + rand() * 0.5,
          escalaZ: 0.85 + rand() * 0.75,
          rotY: rand() * Math.PI * 2,
        });
      }
    }

    const matTronco = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.95 });
    const matCopa1 = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.88 });
    const matCopa2 = new THREE.MeshStandardMaterial({ color: 0x3a7d44, roughness: 0.85 });
    const matRoca = new THREE.MeshStandardMaterial({ color: 0x70757c, roughness: 0.92 });

    const instTroncos = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.28, 1.3, 6),
      matTronco,
      arboles.length
    );
    const instCopas1 = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.2, 2.0, 6),
      matCopa1,
      arboles.length
    );
    const instCopas2 = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.86, 1.6, 6),
      matCopa2,
      arboles.length
    );
    const instRocas = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.0, 0),
      matRoca,
      rocas.length
    );

    for (const inst of [instTroncos, instCopas1, instCopas2, instRocas]) {
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.escena.add(inst);
    }

    const dummy = new THREE.Object3D();
    const arbolesDatos = arboles.map((a, i) => {
      dummy.position.set(a.x, 0.65 * a.escala, a.z);
      dummy.rotation.set(0, a.rotY, 0);
      dummy.scale.setScalar(a.escala);
      dummy.updateMatrix();
      const matT = dummy.matrix.clone();

      dummy.position.set(a.x, 2.05 * a.escala, a.z);
      dummy.updateMatrix();
      const matC1 = dummy.matrix.clone();

      dummy.position.set(a.x, 3.1 * a.escala, a.z);
      dummy.updateMatrix();
      const matC2 = dummy.matrix.clone();

      // Inicialmente ocultos (escala 0) hasta ser explorados por la niebla
      instTroncos.setMatrixAt(i, this._matrizCero);
      instCopas1.setMatrixAt(i, this._matrizCero);
      instCopas2.setMatrixAt(i, this._matrizCero);

      return { x: a.x, z: a.z, descubierto: false, matT, matC1, matC2 };
    });

    const rocasDatos = rocas.map((r, i) => {
      dummy.position.set(r.x, 0.4 * r.escalaY, r.z);
      dummy.rotation.set(0, r.rotY, 0);
      dummy.scale.set(r.escalaX, r.escalaY, r.escalaZ);
      dummy.updateMatrix();
      const matR = dummy.matrix.clone();

      instRocas.setMatrixAt(i, this._matrizCero);
      return { x: r.x, z: r.z, descubierto: false, matR };
    });

    instTroncos.instanceMatrix.needsUpdate = true;
    instCopas1.instanceMatrix.needsUpdate = true;
    instCopas2.instanceMatrix.needsUpdate = true;
    instRocas.instanceMatrix.needsUpdate = true;

    this._decoracionInstanciada = {
      instTroncos,
      instCopas1,
      instCopas2,
      instRocas,
      arbolesDatos,
      rocasDatos,
    };
  }

  /**
   * Revela en el InstancedMesh los árboles y rocas conforme las zonas son exploradas.
   */
  actualizarVisibilidadDecoracion(estaExploradoFn) {
    const deco = this._decoracionInstanciada;
    if (!deco) return;

    let cambioArboles = false;
    for (let i = 0; i < deco.arbolesDatos.length; i++) {
      const a = deco.arbolesDatos[i];
      if (!a.descubierto && estaExploradoFn(a.x, a.z)) {
        a.descubierto = true;
        deco.instTroncos.setMatrixAt(i, a.matT);
        deco.instCopas1.setMatrixAt(i, a.matC1);
        deco.instCopas2.setMatrixAt(i, a.matC2);
        cambioArboles = true;
      }
    }
    if (cambioArboles) {
      deco.instTroncos.instanceMatrix.needsUpdate = true;
      deco.instCopas1.instanceMatrix.needsUpdate = true;
      deco.instCopas2.instanceMatrix.needsUpdate = true;
    }

    let cambioRocas = false;
    for (let i = 0; i < deco.rocasDatos.length; i++) {
      const r = deco.rocasDatos[i];
      if (!r.descubierto && estaExploradoFn(r.x, r.z)) {
        r.descubierto = true;
        deco.instRocas.setMatrixAt(i, r.matR);
        cambioRocas = true;
      }
    }
    if (cambioRocas) {
      deco.instRocas.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * Devuelve un punto de salida despejado frente a un edificio (Centro Urbano o Cuartel).
   */
  obtenerPuntoSpawnEdificio(edificio, indiceExtra = 0) {
    const angulo = -Math.PI * 0.25 + ((indiceExtra % 6) * 0.26);
    const radio = (edificio ? edificio.radio : 3.2) + 1.45 + Math.floor(indiceExtra / 6) * 0.9;
    const cx = edificio ? edificio.posicion.x : 0;
    const cz = edificio ? edificio.posicion.z : 0;
    return new THREE.Vector3(cx + Math.sin(angulo) * radio, 0, cz + Math.cos(angulo) * radio);
  }

  obtenerPuntoSpawnCentroUrbano() {
    return this.obtenerPuntoSpawnEdificio(this.centroUrbano, this.aldeanos.length);
  }

  /**
   * Aplica una fuerza de separación suave (flocking) entre unidades aliadas activas
   * que estén a menos de 1.8 unidades entre sí, excluyendo a las que están construyendo
   * o depositando recursos en el Centro Urbano.
   */
  aplicarSeparacionAliada(dt) {
    const DIST_MIN_BASE = 1.8;
    const FUERZA = 3.8;

    const esElegible = (u) => {
      if (!u.vivo) return false;
      if (u.tipo === 'aldeano') {
        // Excluir aldeanos construyendo o regresando a depositar en el Centro Urbano
        if (
          u.estado === 'construyendo' ||
          u.estado === 'yendo_a_construir' ||
          u.estado === 'regresando'
        ) {
          return false;
        }
      }
      return true;
    };

    const aliadas = [];
    for (let i = 0; i < this.aldeanos.length; i++) {
      if (esElegible(this.aldeanos[i])) aliadas.push(this.aldeanos[i]);
    }
    for (let i = 0; i < this.unidadesMilitares.length; i++) {
      const m = this.unidadesMilitares[i];
      if (m.vivo && m.bando === 'jugador') aliadas.push(m);
    }

    const total = aliadas.length;
    if (total < 2) return;

    for (let i = 0; i < total; i++) {
      const a = aliadas[i];
      for (let j = i + 1; j < total; j++) {
        const b = aliadas[j];
        // Las unidades aéreas vuelan a y = 7.5 y no colisionan con tropas de tierra
        if (Boolean(a.esAerea) !== Boolean(b.esAerea)) continue;

        let dx = a.posicion.x - b.posicion.x;
        let dz = a.posicion.z - b.posicion.z;
        let distSq = dx * dx + dz * dz;

        const distMin = a.esAerea
          ? 2.7
          : Math.max(DIST_MIN_BASE, a.radio + b.radio + 0.35);
        if (distSq >= distMin * distMin) continue;

        let dist = Math.sqrt(distSq);
        if (dist < 0.001) {
          const ang = ((i * 7 + j * 13) % 12) * (Math.PI / 6);
          dx = Math.cos(ang);
          dz = Math.sin(ang);
          dist = 1;
        } else {
          dx /= dist;
          dz /= dist;
        }

        const empuje = ((distMin - dist) / distMin) * FUERZA * dt;

        a.posicion.x = THREE.MathUtils.clamp(
          a.posicion.x + dx * empuje,
          -MAPA_LIMITE_JUGABLE,
          MAPA_LIMITE_JUGABLE
        );
        a.posicion.z = THREE.MathUtils.clamp(
          a.posicion.z + dz * empuje,
          -MAPA_LIMITE_JUGABLE,
          MAPA_LIMITE_JUGABLE
        );
        b.posicion.x = THREE.MathUtils.clamp(
          b.posicion.x - dx * empuje,
          -MAPA_LIMITE_JUGABLE,
          MAPA_LIMITE_JUGABLE
        );
        b.posicion.z = THREE.MathUtils.clamp(
          b.posicion.z - dz * empuje,
          -MAPA_LIMITE_JUGABLE,
          MAPA_LIMITE_JUGABLE
        );

        if (!a.esAerea) {
          ajustarPuntoFueraDelAgua(a.posicion, 0.5);
          this.aplicarColisionFortificaciones(a);
        }
        if (!b.esAerea) {
          ajustarPuntoFueraDelAgua(b.posicion, 0.5);
          this.aplicarColisionFortificaciones(b);
        }
      }
    }
  }

  /**
   * Anima proceduralmente las extremidades (piernas, brazos, torso, torretas y ruedas)
   * de todas las unidades usando deltaTime únicamente cuando están en movimiento o combatiendo.
   */
  actualizarAnimacionesUnidades(dt) {
    const retorno = Math.min(1, dt * 11);

    // 1. Aldeanos
    for (let i = 0; i < this.aldeanos.length; i++) {
      const a = this.aldeanos[i];
      if (!a.vivo) continue;
      a.posicion.y = obtenerAlturaTerreno(a.posicion.x, a.posicion.z);

      if (a.animador3D) {
        if (a.enMovimiento) {
          a.animador3D.reproducir(a.paqueteCarga.visible ? 'Run_Carry' : 'Run', {
            velocidad: 1.05,
          });
        } else if (a.estado === 'recolectando' || a.estado === 'construyendo') {
          a.animador3D.reproducir('Punch', { velocidad: 1.35 });
        } else {
          a.animador3D.reproducir('Idle', { velocidad: 1.0 });
        }
        a.animador3D.mixer.update(dt);
        continue;
      }

      const ud = a.mesh.userData;
      const { piernaIzq, piernaDer, brazoIzq, brazoDer, torso, torsoBaseY } = ud;

      if (a.enMovimiento) {
        a.faseAnimacion += dt * 11.5;
        const paso = Math.sin(a.faseAnimacion);
        piernaIzq.rotation.x = paso * 0.62;
        piernaDer.rotation.x = -paso * 0.62;
        if (a.paqueteCarga.visible) {
          // Llevando recurso: brazos adelantados sujetando la carga
          brazoIzq.rotation.x = -0.75;
          brazoDer.rotation.x = -0.75;
        } else {
          brazoIzq.rotation.x = -paso * 0.48;
          brazoDer.rotation.x = paso * 0.48;
        }
        torso.position.y = torsoBaseY + Math.abs(paso) * 0.08;
        torso.rotation.x = 0.06;
      } else if (a.estado === 'recolectando' || a.estado === 'construyendo') {
        a.faseAnimacion += dt * 11;
        const trabajo = Math.sin(a.faseAnimacion);
        piernaIzq.rotation.x = THREE.MathUtils.lerp(piernaIzq.rotation.x, 0, retorno);
        piernaDer.rotation.x = THREE.MathUtils.lerp(piernaDer.rotation.x, 0, retorno);
        brazoDer.rotation.x = -0.65 + trabajo * 0.58;
        brazoIzq.rotation.x = -0.35 - trabajo * 0.25;
        torso.position.y = torsoBaseY + Math.abs(trabajo) * 0.04;
        torso.rotation.x = 0.14 + trabajo * 0.1;
      } else {
        piernaIzq.rotation.x = THREE.MathUtils.lerp(piernaIzq.rotation.x, 0, retorno);
        piernaDer.rotation.x = THREE.MathUtils.lerp(piernaDer.rotation.x, 0, retorno);
        brazoIzq.rotation.x = THREE.MathUtils.lerp(brazoIzq.rotation.x, 0, retorno);
        brazoDer.rotation.x = THREE.MathUtils.lerp(brazoDer.rotation.x, 0, retorno);
        torso.position.y = THREE.MathUtils.lerp(torso.position.y, torsoBaseY, retorno);
        torso.rotation.x = THREE.MathUtils.lerp(torso.rotation.x, 0, retorno);
      }
    }

    // 2. Unidades Militares, Exploradores, Catapultas, Tanques y Mechas
    for (let i = 0; i < this.unidadesMilitares.length; i++) {
      const u = this.unidadesMilitares[i];
      if (!u.vivo) continue;
      // Tanto tropas terrestres como sombras de aeronaves acompañan el relieve 3D del terreno
      u.posicion.y = obtenerAlturaTerreno(u.posicion.x, u.posicion.z);
      const ud = u.mesh.userData;

      if (u.retrocesoDisparo > 0) {
        u.retrocesoDisparo = Math.max(0, u.retrocesoDisparo - dt * 5.0);
      }

      if (u.esAerea) {
        // Vuelo constante a y = 7.5 con oscilación aerodinámica suave e inclinación (roll) al girar
        u.faseAnimacion += dt * 3.4;
        u.modelo.position.y = u.alturaVuelo + Math.sin(u.faseAnimacion) * 0.16;
        u.rollActual = THREE.MathUtils.lerp(u.rollActual || 0, 0, Math.min(1, dt * 5.0));
        u.modelo.rotation.z = u.rollActual;

        const turbina = ud.turbina;
        if (turbina) {
          turbina.scale.y = 0.85 + Math.sin(u.faseAnimacion * 7) * 0.25;
        }
      } else if (u.subtipo === 'mecha') {
        const { piernaIzq, piernaDer, brazoIzq, brazoDer, torso, torreta, torsoBaseY } = ud;
        if (u.enMovimiento) {
          u.faseAnimacion += dt * 7.8;
          const zancada = Math.sin(u.faseAnimacion);
          piernaIzq.rotation.x = zancada * 0.55;
          piernaDer.rotation.x = -zancada * 0.55;
          torso.position.y = torsoBaseY + Math.abs(zancada) * 0.11;
        } else {
          piernaIzq.rotation.x = THREE.MathUtils.lerp(piernaIzq.rotation.x, 0, retorno);
          piernaDer.rotation.x = THREE.MathUtils.lerp(piernaDer.rotation.x, 0, retorno);
          torso.position.y = THREE.MathUtils.lerp(torso.position.y, torsoBaseY, retorno);
        }

        // Retroceso de los cañones de plasma al disparar
        const rec = u.retrocesoDisparo * 0.22;
        brazoIzq.position.z = -rec;
        brazoDer.position.z = -rec;

        // Rotación suave del torso superior hacia el objetivo en combate
        if (u.objetivoAtaque?.vivo) {
          const dx = u.objetivoAtaque.posicion.x - u.posicion.x;
          const dz = u.objetivoAtaque.posicion.z - u.posicion.z;
          const angRelativo = Math.atan2(dx, dz) - u.mesh.rotation.y;
          torreta.rotation.y = interpolarAngulo(torreta.rotation.y, angRelativo, dt * 8.5);
        } else {
          torreta.rotation.y = interpolarAngulo(torreta.rotation.y, 0, dt * 6.0);
        }
      } else if (u.subtipo === 'tanque' || u.subtipo === 'catapulta') {
        const { torreta, ruedas, brazoDer } = ud;
        if (ruedas && u.enMovimiento) {
          for (const rueda of ruedas) {
            rueda.rotation.x += dt * u.velocidadMovimiento * 1.4;
          }
        }
        if (u.subtipo === 'catapulta' && brazoDer) {
          brazoDer.rotation.x = -u.retrocesoDisparo * 0.85;
        }
        if (torreta) {
          if (u.objetivoAtaque?.vivo) {
            const dx = u.objetivoAtaque.posicion.x - u.posicion.x;
            const dz = u.objetivoAtaque.posicion.z - u.posicion.z;
            const angRelativo = Math.atan2(dx, dz) - u.mesh.rotation.y;
            torreta.rotation.y = interpolarAngulo(torreta.rotation.y, angRelativo, dt * 7.5);
          } else {
            torreta.rotation.y = interpolarAngulo(torreta.rotation.y, 0, dt * 5.0);
          }
        }
      } else {
        // Infantería, Exploradores, Lanceros, Soldados, Cibernéticos y Enemigos
        if (u.animador3D) {
          if (u.enMovimiento) {
            const vel = u.subtipo === 'explorador' ? 1.35 : 1.05;
            u.animador3D.reproducir('Run', { velocidad: vel });
          } else if (u.retrocesoDisparo > 0.1 || (u.objetivoAtaque?.vivo && !u.enMovimiento)) {
            const esArmaFuego = u.subtipo === 'infanteria' || u.subtipo === 'cibernetico';
            u.animador3D.reproducir(esArmaFuego ? 'Shoot_OneHanded' : 'SwordSlash', {
              velocidad: esArmaFuego ? 1.25 : 1.3,
            });
          } else {
            u.animador3D.reproducir('Idle', { velocidad: 1.0 });
          }
          u.animador3D.mixer.update(dt);
          continue;
        }

        const { piernaIzq, piernaDer, brazoIzq, brazoDer, torso, torsoBaseY } = ud;
        if (!piernaIzq || !piernaDer || !torso) continue;

        if (u.enMovimiento) {
          const freq = u.subtipo === 'explorador' ? 14.5 : 11.8;
          u.faseAnimacion += dt * freq;
          const paso = Math.sin(u.faseAnimacion);
          piernaIzq.rotation.x = paso * 0.65;
          piernaDer.rotation.x = -paso * 0.65;
          brazoIzq.rotation.x = -paso * 0.45;
          brazoDer.rotation.x = paso * 0.35 - u.retrocesoDisparo * 0.45;
          torso.position.y = torsoBaseY + Math.abs(paso) * 0.08;
          torso.rotation.x = 0.07;
        } else {
          piernaIzq.rotation.x = THREE.MathUtils.lerp(piernaIzq.rotation.x, 0, retorno);
          piernaDer.rotation.x = THREE.MathUtils.lerp(piernaDer.rotation.x, 0, retorno);
          brazoIzq.rotation.x = THREE.MathUtils.lerp(brazoIzq.rotation.x, 0, retorno);
          const objetivoBrazoDer = u.retrocesoDisparo > 0 ? -0.55 * u.retrocesoDisparo : 0;
          brazoDer.rotation.x = THREE.MathUtils.lerp(brazoDer.rotation.x, objetivoBrazoDer, retorno);
          torso.position.y = THREE.MathUtils.lerp(torso.position.y, torsoBaseY, retorno);
          torso.rotation.x = THREE.MathUtils.lerp(torso.rotation.x, u.retrocesoDisparo * 0.16, retorno);
        }
      }
    }
  }

  /**
   * Actualiza animaciones visuales sutiles (banderas, baliza, marcadores, pulsos).
   */
  actualizarVisuales(dt, tiempoTotal) {
    // Centros Urbanos
    for (const tc of [...this.centrosUrbanosJugador, this.centroUrbanoEnemigo]) {
      if (!tc || !tc.vivo) continue;

      if (tc.animacionEvolucion > 0 && tc.modeloEpoca2) {
        tc.animacionEvolucion = Math.max(0, tc.animacionEvolucion - dt * 1.8);
        const rebote = 1 + Math.sin(tc.animacionEvolucion * Math.PI) * 0.14;
        tc.modeloEpoca2.scale.set(1, rebote, 1);
      } else if (tc.modeloEpoca2) {
        tc.modeloEpoca2.scale.set(1, 1, 1);
      }

      if (tc.banderasAnimadas && tc.modeloEpoca1.visible) {
        for (const b of tc.banderasAnimadas) {
          const t = tiempoTotal * 4.2 + b.fase;
          // El mástil está clavado en (0, 0): rotar únicamente en Y para que la tela ondee sin mover el asta
          b.mesh.rotation.y = b.rotBaseY + Math.sin(t) * 0.28 + Math.sin(t * 2.1) * 0.08;
        }
      } else {
        const bandera = tc.modeloEpoca1.getObjectByName('bandera');
        if (bandera && tc.modeloEpoca1.visible) {
          bandera.rotation.y = Math.sin(tiempoTotal * 3.5) * 0.18;
        }
      }

      // Humo suave de la chimenea de piedra (Época I)
      if (tc.humoChimenea && tc.modeloEpoca1.visible) {
        const { puffs, origen } = tc.humoChimenea;
        for (const p of puffs) {
          const t = (tiempoTotal * 0.3 + p.fase) % 1;
          p.mesh.position.set(
            origen.x + t * 1.1 + Math.sin(t * 6 + p.fase * 9) * 0.12,
            origen.y + t * 3.4,
            origen.z + Math.sin(t * 4 + p.fase * 5) * 0.1
          );
          p.mesh.scale.setScalar(0.45 + t * 1.35);
          p.mesh.material.opacity = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.5;
        }
      }

      const baliza = tc.modeloEpoca2?.getObjectByName('baliza');
      if (baliza && tc.modeloEpoca2.visible) {
        baliza.material.emissiveIntensity = 0.8 + Math.sin(tiempoTotal * 5) * 0.65;
      }

      if (tc.modeloEpoca3?.visible) {
        const radarTC = tc.modeloEpoca3.getObjectByName('radarHangar');
        if (radarTC) radarTC.rotation.y = tiempoTotal * 1.3;
        const nucleo = tc.modeloEpoca3.getObjectByName('nucleoFuturo');
        if (nucleo) {
          nucleo.rotation.y = tiempoTotal * 1.4;
          nucleo.position.y = 7.75 + Math.sin(tiempoTotal * 2.6) * 0.2;
        }
        const aro = tc.modeloEpoca3.getObjectByName('anilloEnergia');
        if (aro) {
          aro.rotation.x = tiempoTotal * 1.1;
          aro.rotation.y = tiempoTotal * 1.6;
        }
      }
    }

    // Cuarteles, Fábricas, Hangares y Centros de Investigación
    for (const ed of [...this.cuarteles, ...this.fabricas, ...this.hangares, ...this.universidades]) {
      if (!ed.vivo) continue;
      const modeloActivo = ed.modeloEpoca3?.visible
        ? ed.modeloEpoca3
        : ed.modeloEpoca2?.visible
        ? ed.modeloEpoca2
        : null;
      if (ed.animacionEvolucion > 0 && modeloActivo && !ed.enConstruccion) {
        ed.animacionEvolucion = Math.max(0, ed.animacionEvolucion - dt * 1.8);
        const rebote = 1 + Math.sin(ed.animacionEvolucion * Math.PI) * 0.14;
        modeloActivo.scale.set(1, rebote, 1);
      } else if (modeloActivo && !ed.enConstruccion) {
        modeloActivo.scale.set(1, 1, 1);
      }

      if (ed.banderasAnimadas && ed.modeloEpoca1?.visible) {
        for (const b of ed.banderasAnimadas) {
          const t = tiempoTotal * 4.4 + b.fase;
          b.mesh.rotation.y = b.rotBaseY + Math.sin(t) * 0.25 + Math.sin(t * 2.0) * 0.07;
        }
      } else {
        const pendon = ed.modeloEpoca1?.getObjectByName('pendon');
        if (pendon && ed.modeloEpoca1.visible) {
          pendon.rotation.y = Math.sin(tiempoTotal * 4.0) * 0.18;
        }
      }

      if (ed.tipo === 'hangar' && modeloActivo) {
        const radar = modeloActivo.getObjectByName('radarHangar');
        if (radar) radar.rotation.y = tiempoTotal * 2.2;
      }

      if (ed.tipo === 'universidad' && modeloActivo) {
        const radar = modeloActivo.getObjectByName('radarUniversidad');
        if (radar) radar.rotation.y = tiempoTotal * 1.5;
        const nucleo = modeloActivo.getObjectByName('nucleoCiencia');
        if (nucleo) {
          nucleo.rotation.y = tiempoTotal * 1.8;
          nucleo.position.y = 3.25 + Math.sin(tiempoTotal * 2.8) * 0.16;
        }
        const anillo = modeloActivo.getObjectByName('anilloCiencia');
        if (anillo) {
          anillo.rotation.x = tiempoTotal * 1.2;
          anillo.rotation.y = tiempoTotal * 1.9;
        }
      }
    }

    // Torres de Vigilancia
    for (const t of this.torres) {
      if (!t.vivo) continue;
      const modeloActivo = t.modeloEpoca3?.visible
        ? t.modeloEpoca3
        : t.modeloEpoca2?.visible
        ? t.modeloEpoca2
        : null;
      if (t.animacionEvolucion > 0 && modeloActivo && !t.enConstruccion) {
        t.animacionEvolucion = Math.max(0, t.animacionEvolucion - dt * 1.8);
        const rebote = 1 + Math.sin(t.animacionEvolucion * Math.PI) * 0.14;
        modeloActivo.scale.set(1, rebote, 1);
      } else if (modeloActivo && !t.enConstruccion) {
        modeloActivo.scale.set(1, 1, 1);
      }

      const pendon = t.modeloEpoca1.getObjectByName('pendon');
      if (pendon && t.modeloEpoca1.visible) {
        pendon.rotation.y = Math.sin(tiempoTotal * 4.2) * 0.2;
      }

      const baliza = t.modeloEpoca2.getObjectByName('baliza');
      if (baliza && t.modeloEpoca2.visible) {
        baliza.material.emissiveIntensity = 0.8 + Math.sin(tiempoTotal * 6) * 0.65;
      }

      const cristal = t.modeloEpoca3?.getObjectByName('nucleoFuturo');
      if (cristal && t.modeloEpoca3.visible) {
        cristal.rotation.y = tiempoTotal * 2.4;
      }
    }

    // Portones de Castillo: apertura automática suave para unidades aliadas cercanas + banderines
    for (const pt of this.portones) {
      if (!pt.vivo) continue;

      if (pt.banderasAnimadas && pt.modeloEpoca1?.visible) {
        for (const b of pt.banderasAnimadas) {
          const t = tiempoTotal * 4.3 + b.fase;
          b.mesh.rotation.y = b.rotBaseY + Math.sin(t) * 0.25 + Math.sin(t * 2.0) * 0.07;
        }
      }

      if (pt.enConstruccion) continue;

      let aliadoCerca = false;
      const radioDeteccionSq = 6.4 * 6.4;
      for (let i = 0; i < this.aldeanos.length && !aliadoCerca; i++) {
        const a = this.aldeanos[i];
        if (!a.vivo || a.bando !== pt.bando) continue;
        const dx = a.posicion.x - pt.posicion.x;
        const dz = a.posicion.z - pt.posicion.z;
        if (dx * dx + dz * dz <= radioDeteccionSq) aliadoCerca = true;
      }
      for (let i = 0; i < this.unidadesMilitares.length && !aliadoCerca; i++) {
        const m = this.unidadesMilitares[i];
        if (!m.vivo || m.esAerea || m.bando !== pt.bando) continue;
        const dx = m.posicion.x - pt.posicion.x;
        const dz = m.posicion.z - pt.posicion.z;
        if (dx * dx + dz * dz <= radioDeteccionSq) aliadoCerca = true;
      }

      pt.abierto = aliadoCerca;
      const objetivoAp = aliadoCerca ? 1 : 0;
      pt.progresoApertura = THREE.MathUtils.lerp(
        pt.progresoApertura || 0,
        objetivoAp,
        Math.min(1, dt * 6.5)
      );

      if (pt.rejaEpoca1) {
        pt.rejaEpoca1.position.y = pt.progresoApertura * 2.45;
      }
      const reja2 = pt.modeloEpoca2?.getObjectByName('rejaPuerta');
      if (reja2) {
        reja2.position.y = 1.55 + pt.progresoApertura * 2.55;
      }
      const reja3 = pt.modeloEpoca3?.getObjectByName('rejaPuerta');
      if (reja3) {
        reja3.scale.y = Math.max(0.02, 1 - pt.progresoApertura);
        reja3.visible = pt.progresoApertura < 0.96;
      }
    }

    // Marcadores temporales de clic derecho
    for (let i = this.marcadoresOrden.length - 1; i >= 0; i--) {
      const m = this.marcadoresOrden[i];
      m.edad += dt;
      const progreso = m.edad / m.duracion;
      if (progreso >= 1) {
        this.escena.remove(m.grupo);
        m.anillo.geometry.dispose();
        m.anillo.material.dispose();
        m.centro.geometry.dispose();
        m.centro.material.dispose();
        this.marcadoresOrden.splice(i, 1);
      } else {
        const escala = 0.6 + progreso * 1.55;
        m.anillo.scale.setScalar(escala);
        m.anillo.material.opacity = (1 - progreso) * 0.95;
        m.centro.scale.setScalar(1 - progreso * 0.6);
        m.centro.material.opacity = (1 - progreso) * 0.85;
      }
    }

    // Pulsos de impacto / evolución
    for (let i = this.efectosPulso.length - 1; i >= 0; i--) {
      const p = this.efectosPulso[i];
      p.edad += dt;
      const progreso = p.edad / p.duracion;
      if (progreso >= 1) {
        this.escena.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.efectosPulso.splice(i, 1);
      } else {
        p.mesh.scale.setScalar(1 + progreso * p.escalaFinal);
        p.mesh.material.opacity = (1 - progreso) * 0.85;
      }
    }
  }

  /**
   * Libera todas las entidades, decoración instanciada, marcadores y pulsos de la escena.
   */
  destruir() {
    const removerYDisponer = (entidad) => {
      if (!entidad?.mesh) return;
      this.escena.remove(entidad.mesh);
      liberarObjeto3D(entidad.mesh);
    };

    removerYDisponer(this.centroUrbano);
    removerYDisponer(this.centroUrbanoEnemigo);
    for (const c of this.cuarteles) removerYDisponer(c);
    for (const f of this.fabricas) removerYDisponer(f);
    for (const h of this.hangares) removerYDisponer(h);
    for (const u of this.universidades) removerYDisponer(u);
    for (const t of this.torres) removerYDisponer(t);
    for (const mr of this.murallas) removerYDisponer(mr);
    for (const pt of this.portones) removerYDisponer(pt);
    for (const r of this.recursos) removerYDisponer(r);
    for (const a of this.aldeanos) removerYDisponer(a);
    for (const m of this.unidadesMilitares) removerYDisponer(m);

    for (const mk of this.marcadoresOrden) {
      this.escena.remove(mk.grupo);
      liberarObjeto3D(mk.grupo);
    }
    for (const p of this.efectosPulso) {
      this.escena.remove(p.mesh);
      liberarObjeto3D(p.mesh);
    }

    if (this._decoracionInstanciada) {
      const { instTroncos, instCopas1, instCopas2, instRocas } = this._decoracionInstanciada;
      for (const inst of [instTroncos, instCopas1, instCopas2, instRocas]) {
        if (!inst) continue;
        this.escena.remove(inst);
        inst.geometry.dispose();
        inst.material.dispose();
      }
      this._decoracionInstanciada = null;
    }

    this.centroUrbano = null;
    this.centroUrbanoEnemigo = null;
    this.cuarteles.length = 0;
    this.fabricas.length = 0;
    this.hangares.length = 0;
    this.universidades.length = 0;
    this.torres.length = 0;
    this.murallas.length = 0;
    this.portones.length = 0;
    this.recursos.length = 0;
    this.aldeanos.length = 0;
    this.unidadesMilitares.length = 0;
    this.marcadoresOrden.length = 0;
    this.efectosPulso.length = 0;
  }
}
