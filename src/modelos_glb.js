import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();

// ---------------------------------------------------------------------------
// Estilo Low-Poly: flat shading + sombras + contornos finos oscuros semitransparentes
// ---------------------------------------------------------------------------
const ANGULO_CONTORNO_GRADOS = 28;
const matContorno = new THREE.LineBasicMaterial({
  color: 0x1c1917,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
});
matContorno.userData.materialContornoCompartido = true;

const cacheContornosGeometria = new WeakMap();

function obtenerContornoGeometria(geometria) {
  let edges = cacheContornosGeometria.get(geometria);
  if (!edges) {
    edges = new THREE.EdgesGeometry(geometria, ANGULO_CONTORNO_GRADOS);
    cacheContornosGeometria.set(geometria, edges);
  }
  return edges;
}

/**
 * Aplica el acabado low-poly facetado a un grupo: `flatShading`, sombras reales y, opcionalmente,
 * un contorno fino (`EdgesGeometry` con umbral de 28°, color 0x1c1917 al 35% de opacidad).
 * Los modelos GLB estáticos reciben su contorno fusionado en `clonarModeloGLB`.
 */
export function aplicarEstiloLowPoly(grupo, { contornos = true } = {}) {
  if (!grupo) return grupo;
  grupo.traverse((obj) => {
    if (!obj.isMesh || obj.userData.ignorarEstilo || obj.userData.esAnilloSeleccion) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && 'flatShading' in m && !m.flatShading) {
        m.flatShading = true;
        m.needsUpdate = true;
      }
    }

    if (!obj.userData.ignorarSombra) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }

    const translucido = mats.some((m) => m?.transparent);
    if (
      contornos &&
      !obj.isSkinnedMesh &&
      !obj.userData.esModeloGLB &&
      !obj.userData.tieneContorno &&
      !obj.userData.ignorarContorno &&
      !translucido &&
      obj.geometry
    ) {
      const lineas = new THREE.LineSegments(obtenerContornoGeometria(obj.geometry), matContorno);
      lineas.raycast = () => {};
      lineas.userData.ignorarEstilo = true;
      lineas.userData.esContorno = true;
      obj.add(lineas);
      obj.userData.tieneContorno = true;
    }
  });
  return grupo;
}

/**
 * Fusiona en una sola geometría los contornos de todas las mallas estáticas de un prototipo GLB
 * (1 solo draw call por árbol, roca o edificio clonado).
 */
function obtenerContornoPrototipo(entrada) {
  if (entrada.contornos !== undefined) return entrada.contornos;
  const piezas = [];
  entrada.prototipo.updateMatrixWorld(true);
  entrada.prototipo.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m?.transparent && m.opacity < 0.95)) return;
    const e = new THREE.EdgesGeometry(o.geometry, ANGULO_CONTORNO_GRADOS);
    e.applyMatrix4(o.matrixWorld);
    piezas.push(e);
  });
  let fusion = null;
  if (piezas.length > 0) {
    try {
      fusion = mergeGeometries(piezas, false);
    } catch {
      fusion = null;
    }
    for (const p of piezas) p.dispose();
  }
  entrada.contornos = fusion;
  return fusion;
}

// Caché global persistente entre reinicios de partida y vueltas al menú principal.
// Almacena { promise, prototipo, animaciones, caja, tamano } por ruta relativa.
const cacheModelos = new Map();

// Caché de texturas recoloreadas por facción (ej: techos/banderas azules -> Dorado Solar / Verde Esmeralda / Rojo Enemigo)
const cacheTexturasFaccion = new Map();

/**
 * Recolorea únicamente los píxeles azules (techos, cúpulas, detalles) y rojos saturados (banderines)
 * de las texturas `colormap.png` de Kenney al color exacto de la civilización elegida,
 * manteniendo intactas la piedra, la madera y los ladrillos.
 */
function obtenerTexturaFaccion(texturaOrig, tinteHex) {
  if (!texturaOrig || !texturaOrig.image || tinteHex === null) return texturaOrig;
  const clave = `${texturaOrig.uuid}_${tinteHex}`;
  if (cacheTexturasFaccion.has(clave)) {
    return cacheTexturasFaccion.get(clave);
  }

  const img = texturaOrig.image;
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  if (!w || !h) return texturaOrig;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Extraer componentes sRGB directos (0..255) sin pasar por la conversión lineal de THREE.Color
  const tR = (tinteHex >> 16) & 255;
  const tG = (tinteHex >> 8) & 255;
  const tB = tinteHex & 255;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const a = d[i + 3];
    if (a < 10) continue;

    // 1. Techos y detalles azules/índigo de Kenney (excluye piedra gris fría como 134,139,161)
    const esAzul = b - r > 32 && b - g > 24 && b > 105;
    // 2. Banderines/telas rojo saturado (ej. 222,67,62; sin tocar madera marrón)
    const esRojoBandera = r > 155 && g < 88 && b < 88 && r - g > 85;

    if (esAzul || esRojoBandera) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 145;
      const brillo = Math.max(0.84, Math.min(1.18, lum));
      d[i] = Math.min(255, Math.round(tR * brillo));
      d[i + 1] = Math.min(255, Math.round(tG * brillo));
      d[i + 2] = Math.min(255, Math.round(tB * brillo));
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const nuevaTex = new THREE.CanvasTexture(canvas);
  nuevaTex.flipY = texturaOrig.flipY;
  nuevaTex.colorSpace = texturaOrig.colorSpace;
  nuevaTex.wrapS = texturaOrig.wrapS;
  nuevaTex.wrapT = texturaOrig.wrapT;
  nuevaTex.minFilter = texturaOrig.minFilter;
  nuevaTex.magFilter = texturaOrig.magFilter;
  nuevaTex.needsUpdate = true;

  cacheTexturasFaccion.set(clave, nuevaTex);
  return nuevaTex;
}

function normalizarRuta(rutaRelativa) {
  const limpia = rutaRelativa.replace(/^\/+/, '');
  return `./models/${limpia}`;
}

/**
 * Carga y cachea un modelo GLB/GLTF una sola vez en toda la vida de la aplicación.
 * @param {string} rutaRelativa Ej: 'nature/tree_oak.glb' o 'characters/Worker_Male.gltf'
 */
export function cargarModeloGLB(rutaRelativa) {
  if (cacheModelos.has(rutaRelativa)) {
    return cacheModelos.get(rutaRelativa).promise;
  }

  const url = normalizarRuta(rutaRelativa);
  const entrada = {
    promise: null,
    prototipo: null,
    animaciones: [],
    caja: null,
    tamano: null,
  };

  entrada.promise = new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const escenaModelo = gltf.scene;
        escenaModelo.updateMatrixWorld(true);
        const caja = new THREE.Box3().setFromObject(escenaModelo);
        const tamano = new THREE.Vector3();
        caja.getSize(tamano);

        escenaModelo.traverse((obj) => {
          if (obj.isMesh) {
            obj.userData.esModeloGLB = true;
            obj.castShadow = true;
            obj.receiveShadow = true;
            const listaMats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of listaMats) {
              if (!m) continue;
              if (typeof m.roughness === 'number' && m.roughness < 0.55) m.roughness = 0.72;
              // Acabado low-poly facetado
              if ('flatShading' in m) m.flatShading = true;
            }
          }
        });

        entrada.prototipo = escenaModelo;
        entrada.animaciones = gltf.animations || [];
        entrada.caja = caja;
        entrada.tamano = tamano;
        resolve(entrada);
      },
      undefined,
      (err) => {
        cacheModelos.delete(rutaRelativa);
        reject(err);
      }
    );
  });

  cacheModelos.set(rutaRelativa, entrada);
  return entrada.promise;
}

/**
 * Clona un modelo estático GLB ya cacheado, lo escala y apoya su base en y = 0.
 * Marca sus mallas con `userData.esModeloGLB = true` para que `destruir()` no libere
 * geometrías ni texturas compartidas con el caché global.
 */
export async function clonarModeloGLB(rutaRelativa, opciones = {}) {
  const {
    escala = null,
    alturaObjetivo = null,
    anchoObjetivo = null,
    centrarBase = true,
    centrarXZ = true,
    castShadow = true,
    receiveShadow = true,
    tinteHex = null,
    fuerzaTinte = 0.52,
    emisivoHex = null,
    emisivoIntensidad = 0.35,
    metalness = null,
    roughness = null,
    contorno = true,
  } = opciones;

  const entrada = await cargarModeloGLB(rutaRelativa);
  const clon = entrada.prototipo.clone(true);

  let factor = 1;
  if (typeof escala === 'number') {
    factor = escala;
  } else if (typeof alturaObjetivo === 'number' && entrada.tamano.y > 0.001) {
    factor = alturaObjetivo / entrada.tamano.y;
  } else if (typeof anchoObjetivo === 'number') {
    const maxXZ = Math.max(entrada.tamano.x, entrada.tamano.z, 0.001);
    factor = anchoObjetivo / maxXZ;
  }

  const contenedor = new THREE.Group();
  clon.scale.setScalar(factor);

  const centro = new THREE.Vector3();
  entrada.caja.getCenter(centro);
  if (centrarXZ) {
    clon.position.x = -centro.x * factor;
    clon.position.z = -centro.z * factor;
  }
  if (centrarBase) {
    clon.position.y = -entrada.caja.min.y * factor;
  }

  const necesitaClonarMaterial =
    tinteHex !== null ||
    emisivoHex !== null ||
    metalness !== null ||
    roughness !== null;

  clon.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.userData.esModeloGLB = true;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;

    if (necesitaClonarMaterial && obj.material) {
      const aplicar = (matOrig) => {
        const m = matOrig.clone();
        if (tinteHex !== null) {
          if (m.map && m.map.image) {
            // Modelos Kenney con colormap.png: recolorear techos y banderas sin ensuciar piedra ni madera
            m.map = obtenerTexturaFaccion(m.map, tinteHex);
          } else if (m.color) {
            // Modelos sin textura (ej. Space Kit o cristales): mezclar color del material
            m.color.lerp(new THREE.Color(tinteHex), fuerzaTinte);
          }
        }
        if (emisivoHex !== null && m.emissive) {
          m.emissive.setHex(emisivoHex);
          m.emissiveIntensity = emisivoIntensidad;
        }
        if (metalness !== null && typeof m.metalness === 'number') {
          m.metalness = metalness;
        }
        if (roughness !== null && typeof m.roughness === 'number') {
          m.roughness = roughness;
        }
        m.userData = { ...(m.userData || {}), materialClonadoGLB: true };
        return m;
      };
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(aplicar)
        : aplicar(obj.material);
    }
  });

  // Contorno fino low-poly fusionado (compartido en caché, sin raycast)
  if (contorno) {
    const geoContorno = obtenerContornoPrototipo(entrada);
    if (geoContorno) {
      const lineas = new THREE.LineSegments(geoContorno, matContorno);
      lineas.raycast = () => {};
      lineas.userData.esModeloGLB = true;
      lineas.userData.esContorno = true;
      lineas.userData.ignorarEstilo = true;
      clon.add(lineas);
    }
  }

  contenedor.add(clon);
  contenedor.userData.esModeloGLB = true;
  contenedor.userData.tamanoFinal = entrada.tamano.clone().multiplyScalar(factor);
  return contenedor;
}

/**
 * Clona un personaje 3D con esqueleto (`SkinnedMesh`) usando `SkeletonUtils.clone`
 * y devuelve su contenedor, `AnimationMixer` y controlador de animaciones con cross-fade suave.
 */
export async function clonarPersonajeAnimado(rutaRelativa, opciones = {}) {
  const {
    alturaObjetivo = 2.05,
    tinteHex = null,
    fuerzaTinte = 0.65,
    emisivoHex = null,
    emisivoIntensidad = 0.25,
    animacionInicial = 'Idle',
    esAnimal = false,
    estiloTunica = false,
    herramientaMano = false,
    armaMano = null,
  } = opciones;

  const entrada = await cargarModeloGLB(rutaRelativa);
  const clon = SkeletonUtils.clone(entrada.prototipo);

  const alturaOrig = Math.max(0.5, entrada.tamano.y || 3.3);
  const factor = alturaObjetivo / alturaOrig;

  const contenedor = new THREE.Group();
  clon.scale.setScalar(factor);
  clon.position.y = Math.max(0, -entrada.caja.min.y * factor);

  const colorFaccion = tinteHex !== null ? new THREE.Color(tinteHex) : new THREE.Color(0x2b6cb0);

  clon.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.userData.esModeloGLB = true;
    obj.castShadow = true;
    obj.receiveShadow = true;
    // Evitar desapariciones por bounding sphere en pose T de SkinnedMesh
    obj.frustumCulled = false;

    if (obj.material) {
      const corregirMaterial = (matOrig) => {
        const m = matOrig.clone();
        const nombre = (m.name || '').toLowerCase();
        m.roughness = 0.78;
        m.metalness = 0.08;

        if (m.map && m.map.image) {
          // Personajes Kenney Mini Characters con colormap.png: conservar textura y aplicar tinte de facción
          if (tinteHex !== null) {
            m.map = obtenerTexturaFaccion(m.map, tinteHex);
          }
          if (emisivoHex !== null && m.emissive) {
            m.emissive.setHex(emisivoHex);
            m.emissiveIntensity = emisivoIntensidad;
          }
        } else if (esAnimal) {
          // Vaca: conservar manchas blancas/negras/rosadas pero levantando el negro puro
          if (nombre.includes('skin') || nombre.includes('black')) {
            m.color.setHex(0x2d2a2e);
          } else if (nombre.includes('white') || nombre.includes('shirt')) {
            m.color.setHex(0xf5f5f4);
          } else if (nombre.includes('pink')) {
            m.color.setHex(0xf472b6);
          }
        } else {
          // Personajes humanoides: corregir el Skin casi negro de Quaternius y aplicar colores vivos del bando
          if (nombre === 'skin') {
            m.color.setHex(0xf1c27d);
          } else if (nombre === 'face') {
            m.color.setHex(0x1e293b);
          } else if (nombre === 'hair' || nombre === 'belt') {
            if (nombre === 'belt' && estiloTunica) {
              // Cinturón/faja con el color de la civilización sobre la túnica clara
              m.color.copy(colorFaccion).multiplyScalar(0.85);
            } else {
              m.color.setHex(nombre === 'belt' ? 0x6b3f1d : 0x7c4a21);
            }
          } else if (
            estiloTunica &&
            (nombre === 'shirt' || nombre === 'main' || nombre === 'red' || nombre === 'darkgreen')
          ) {
            // Túnica clara de lino de aldeano medieval
            m.color.setHex(0xeadfc6);
          } else if (nombre === 'hat') {
            m.color.setHex(0xeab308);
          } else if (nombre === 'armor') {
            m.color.setHex(0xd8e2ec).lerp(colorFaccion, 0.25);
            m.metalness = 0.45;
            m.roughness = 0.42;
          } else if (nombre === 'armor_dark') {
            m.color.setHex(0x64748b).lerp(colorFaccion, 0.35);
            m.metalness = 0.35;
            m.roughness = 0.5;
          } else if (
            nombre === 'shirt' ||
            nombre === 'main' ||
            nombre === 'red' ||
            nombre === 'helmet' ||
            nombre === 'darkgreen'
          ) {
            m.color.copy(colorFaccion);
            if (nombre === 'helmet') {
              m.color.lerp(new THREE.Color(0xe2e8f0), 0.22);
              m.metalness = 0.32;
            }
          } else if (nombre === 'vest') {
            m.color.copy(colorFaccion).lerp(new THREE.Color(0x92400e), 0.35);
          } else if (nombre === 'pants' || nombre === 'black') {
            m.color.setHex(0x334155);
          } else if (nombre === 'grey') {
            m.color.setHex(0x94a3b8);
          } else if (nombre === 'detail' || nombre === 'details') {
            m.color.setHex(0xd97706).lerp(colorFaccion, 0.35);
          } else if (nombre === 'light') {
            m.color.setHex(0xd6b88d);
          } else if (m.color) {
            // Levantar cualquier otro material demasiado oscuro
            m.color.offsetHSL(0, 0, 0.22);
            if (tinteHex !== null) m.color.lerp(colorFaccion, fuerzaTinte * 0.4);
          }

          if (emisivoHex !== null && m.emissive && nombre !== 'skin' && nombre !== 'face') {
            m.emissive.setHex(emisivoHex);
            m.emissiveIntensity = emisivoIntensidad;
          }
        }

        // Acabado low-poly facetado también en personajes
        if ('flatShading' in m) m.flatShading = true;
        m.userData = { ...(m.userData || {}), materialClonadoGLB: true };
        return m;
      };
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(corregirMaterial)
        : corregirMaterial(obj.material);
    }
  });

  // Arma o herramienta low-poly 3D acoplada a la mano derecha del personaje
  const tipoArma = armaMano || (herramientaMano ? 'herramienta' : null);
  if (tipoArma) {
    let mano = null;
    clon.traverse((o) => {
      if (!mano && o.isBone && /(fist|hand|arm)[._-]?r(ight)?$/i.test(o.name)) mano = o;
    });
    if (mano) {
      const k = 1 / Math.max(0.0001, factor);
      const arma = new THREE.Group();
      const matMadera = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9, flatShading: true });
      const matAcero = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.7, flatShading: true });
      const matOscuro = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.5, flatShading: true });
      const matCian = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.4,
        flatShading: true,
      });

      if (tipoArma === 'herramienta') {
        const mango = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * k, 0.034 * k, 0.78 * k, 6), matMadera);
        mango.position.y = 0.2 * k;
        const cabeza = new THREE.Mesh(new THREE.BoxGeometry(0.24 * k, 0.05 * k, 0.09 * k), matAcero);
        cabeza.position.y = 0.58 * k;
        arma.add(mango, cabeza);
      } else if (tipoArma === 'lanza') {
        const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.028 * k, 0.032 * k, 1.55 * k, 6), matMadera);
        asta.position.y = 0.45 * k;
        const punta = new THREE.Mesh(new THREE.ConeGeometry(0.08 * k, 0.34 * k, 4), matAcero);
        punta.position.y = 1.36 * k;
        arma.add(asta, punta);
      } else if (tipoArma === 'hacha') {
        const mango = new THREE.Mesh(new THREE.CylinderGeometry(0.032 * k, 0.036 * k, 0.92 * k, 6), matMadera);
        mango.position.y = 0.28 * k;
        const hoja = new THREE.Mesh(new THREE.BoxGeometry(0.32 * k, 0.24 * k, 0.05 * k), matAcero);
        hoja.position.set(0.12 * k, 0.68 * k, 0);
        arma.add(mango, hoja);
      } else if (tipoArma === 'daga') {
        const emp = new THREE.Mesh(new THREE.CylinderGeometry(0.026 * k, 0.026 * k, 0.22 * k, 6), matOscuro);
        const hoja = new THREE.Mesh(new THREE.ConeGeometry(0.045 * k, 0.48 * k, 4), matAcero);
        hoja.position.y = 0.34 * k;
        arma.add(emp, hoja);
      } else if (tipoArma === 'rifle') {
        const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.09 * k, 0.14 * k, 0.78 * k), matOscuro);
        cuerpo.position.set(0, 0.06 * k, 0.22 * k);
        const canon = new THREE.Mesh(new THREE.CylinderGeometry(0.024 * k, 0.024 * k, 0.46 * k, 6), matAcero);
        canon.rotation.x = Math.PI / 2;
        canon.position.set(0, 0.09 * k, 0.72 * k);
        const cargador = new THREE.Mesh(new THREE.BoxGeometry(0.06 * k, 0.18 * k, 0.08 * k), matOscuro);
        cargador.position.set(0, -0.06 * k, 0.34 * k);
        cargador.rotation.x = 0.2;
        arma.add(cuerpo, canon, cargador);
      } else if (tipoArma === 'plasma') {
        const chasis = new THREE.Mesh(new THREE.BoxGeometry(0.11 * k, 0.16 * k, 0.86 * k), matAcero);
        chasis.position.set(0, 0.06 * k, 0.26 * k);
        const nucleo = new THREE.Mesh(new THREE.BoxGeometry(0.125 * k, 0.06 * k, 0.54 * k), matCian);
        nucleo.position.set(0, 0.1 * k, 0.42 * k);
        arma.add(chasis, nucleo);
      }

      arma.traverse((h) => {
        if (h.isMesh) {
          h.castShadow = true;
          h.userData.ignorarContorno = true;
        }
      });
      mano.add(arma);
    }
  }

  contenedor.add(clon);
  contenedor.userData.esModeloGLB = true;

  // Configurar AnimationMixer y acciones indexadas por nombre
  const mixer = new THREE.AnimationMixer(clon);
  const acciones = new Map();
  for (const clip of entrada.animaciones) {
    acciones.set(clip.name, mixer.clipAction(clip));
  }

  let accionActual = null;
  let nombreActual = null;

  const aliasAnim = {
    Idle: ['idle', 'static'],
    Walk: ['walk'],
    Run: ['sprint', 'walk'],
    Punch: ['attack-melee-right', 'interact-right', 'walk'],
    Sword_Slash: ['attack-melee-right', 'interact-right'],
    Interact: ['interact-right', 'pick-up', 'attack-melee-right'],
    Shoot: ['attack-melee-right', 'interact-right', 'idle'],
  };

  const reproducir = (nombre, { fade = 0.16, velocidad = 1.0, reiniciar = false } = {}) => {
    let accion = acciones.get(nombre);
    if (!accion && aliasAnim[nombre]) {
      for (const alt of aliasAnim[nombre]) {
        if (acciones.has(alt)) {
          accion = acciones.get(alt);
          break;
        }
      }
    }
    if (!accion) {
      accion = acciones.get('Idle') || acciones.get('idle') || acciones.values().next().value;
      if (!accion) return;
    }
    if (nombreActual === nombre && !reiniciar) {
      accion.timeScale = velocidad;
      return;
    }

    accion.timeScale = velocidad;
    accion.reset();
    accion.setLoop(THREE.LoopRepeat, Infinity);
    accion.play();

    if (accionActual && accionActual !== accion) {
      accionActual.crossFadeTo(accion, fade, false);
    }
    accionActual = accion;
    nombreActual = nombre;
  };

  if (acciones.size > 0) {
    reproducir(animacionInicial, { fade: 0.01 });
    // Desfasar ligeramente la fase inicial para que los escuadrones no caminen en espejo exacto
    mixer.update(Math.random() * 0.6);
  }

  return {
    contenedor,
    mixer,
    acciones,
    reproducir,
    obtenerNombreActual: () => nombreActual,
  };
}

/**
 * Precarga una lista de modelos GLB/GLTF en paralelo sin fallar si alguno tarda o falta.
 */
export function precargarModelosGLB(rutas) {
  return Promise.allSettled(rutas.map((r) => cargarModeloGLB(r)));
}
