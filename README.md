# ⚔️ Empire Frontino — RTS 3D Web

🌐 **Jugar en vivo (GitHub Pages):** https://dennylagos-ship-it.github.io/empire-frontino/

**Empire Frontino** es un juego de estrategia en tiempo real (**RTS**) en 3D para navegador inspirado en clásicos como *Age of Empires* y *Empire Earth*, desarrollado con **Vanilla JavaScript, Vite y Three.js** con estética **low-poly facetada**, cámara isométrica diagonal y evolución visual completa a través de **3 Épocas**.

---

## ✨ Características principales

- **Mundo 3D Low-Poly de `400×400`** con relieve orgánico, 6 cordilleras, río diagonal con 3 puentes elevados, cascadas, molinos de agua y viento animados, bosques, ruinas y mesetas planas para cada base.
- **3 Épocas con evolución total (edificios, unidades y HUD):**
  - **Época I — Edad Antigua:** HUD de piedra tallada y bronce envejecido, minimapa circular, Centro Urbano rústico con humo en la chimenea, Lanceros, Catapultas y Aldeanos con túnicas.
  - **Época II — Edad Moderna:** HUD de acero táctico con retícula verde radar, Infantería, Tanques de Combate y Hangar Aéreo con Cazas.
  - **Época III — Era Futura:** HUD holográfico translúcido en neón cian, Torres Láser, Soldados Cibernéticos, Mechas de Asalto, Interceptores Láser y el poder especial **🛰️ Bombardeo Orbital** (350 de daño en área).
- **Economía, Tecnologías y Reparación:**
  - Recolección automática de **Alimento**, **Hierro** y **Oro**.
  - **Centro de Investigación** con 3 tecnologías permanentes (*Herramientas Avanzadas*, *Metalurgia y Balística*, *Blindaje Reforzado*).
  - **Reparación con Aldeanos** (`+15 HP/s`) en edificios y unidades mecánicas con chispas de soldadura.
- **Fortificaciones RTS avanzadas:**
  - **Murallas por arrastre (`Drag-to-Build`)** en rejilla `4×4` con auto-unión visual y pilares/torres en esquinas y cruces.
  - **Portones de Castillo** (o conversión directa de muros en puerta por 10 de Hierro) con apertura automática para aliados y bloqueo contra enemigos terrestres.
  - **Demolición de estructuras propias** con reembolso del **50%** de recursos (`Supr` / botón en el HUD).
- **Combate, Niebla de Guerra e IA Enemiga:**
  - Niebla de guerra dinámica sincronizada con el minimapa circular isométrico.
  - Grupos de control (`Ctrl + 1..3`), formaciones tácticas, audio sintetizado con Web Audio API y 3 niveles de dificultad de IA (*Fácil*, *Normal*, *Difícil*).

---

## 🎮 Controles

| Acción | Control |
| --- | --- |
| Mover cámara (eje isométrico) | `W A S D` o Flechas |
| Zoom de cámara | Rueda del ratón |
| Centrar cámara en tu base | `H` o `Espacio` |
| Seleccionar / Caja múltiple | Clic izquierdo / Arrastrar |
| Mover / Recolectar / Reparar / Atacar | Clic derecho |
| Trazar hilera de murallas | Seleccionar **Muralla** → Arrastrar con clic izquierdo |
| Rotar portón o muralla (45°) | `R` |
| Grupos de control | `Ctrl + 1..3` asignar · `1..3` seleccionar (doble toque centra) |
| Detener unidades | `S` |
| Demoler estructura seleccionada (+50%) | `Supr` (`Delete`) |
| Cancelar construcción / mira orbital | `Esc` o Clic derecho |
| Pausar partida | `P` |

---

## 🛠️ Desarrollo local

```bash
# 1. Instalar dependencias
npm install

# 2. Iniciar servidor de desarrollo
npm run dev

# 3. Compilar para producción
npm run build
```

---

## 📁 Estructura modular

```text
├── index.html          # Estructura del HUD, menús y minimapa
├── style.css           # Estilos y temas evolutivos por época (I, II y III)
├── vite.config.js      # Configuración de Vite (base relativa para GitHub Pages)
├── public/models/      # Assets 3D GLB/GLTF (Kenney & Quaternius)
└── src/
    ├── main.js         # Escena 3D, cámara isométrica, terreno low-poly y game loop
    ├── entidades.js    # Edificios, unidades, murallas auto-conectadas y animaciones
    ├── economia.js     # Recursos, producción, tecnologías, reparación y demolición
    ├── combate.js      # Combate, proyectiles, partículas y Bombardeo Orbital
    ├── controles.js    # Selección, formaciones, arrastre de murallas y atajos
    ├── epocas.js       # Progresión de épocas y cambio de tema del HUD
    ├── ia_enemiga.js   # Oleadas y gestión de base enemiga
    ├── mapa_nature.js  # Heightmap, río, puentes, montañas y naturaleza
    ├── niebla.js       # Niebla de guerra 3D y 2D
    ├── modelos_glb.js  # Caché GLB/GLTF, recoloreo de facción y estilo low-poly
    └── audio.js        # Sintetizador de efectos de sonido (Web Audio API)
```

---

Desarrollado con **Three.js** y **Vite**.
