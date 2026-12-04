/**
 * Sintetizador ligero basado en Web Audio API nativa (sin archivos de audio externos).
 * Incluye control de volumen maestro, silenciamiento y limitador temporal por evento
 * para evitar saturación en batallas con muchas unidades.
 */
export class SistemaAudio {
  constructor() {
    this.ctx = null;
    this.silenciado = false;
    this.ultimosTiempos = new Map();
    this._bufferRuido = null;

    // Desbloquear AudioContext en el primer gesto del usuario
    const desbloquear = () => {
      this._asegurarContexto();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      window.removeEventListener('pointerdown', desbloquear);
      window.removeEventListener('keydown', desbloquear);
    };
    window.addEventListener('pointerdown', desbloquear, { passive: true });
    window.addEventListener('keydown', desbloquear, { passive: true });
  }

  _asegurarContexto() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
    } catch {
      return null;
    }
    return this.ctx;
  }

  activarDesdeInteraccion() {
    const ctx = this._asegurarContexto();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  alternarSilencio() {
    this.silenciado = !this.silenciado;
    if (!this.silenciado) {
      this._asegurarContexto();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    return this.silenciado;
  }

  _puedeReproducir(clave, cooldownMs) {
    if (this.silenciado) return false;
    const ctx = this._asegurarContexto();
    if (!ctx || ctx.state === 'suspended') return false;

    const ahora = performance.now();
    const ultimo = this.ultimosTiempos.get(clave) || 0;
    if (ahora - ultimo < cooldownMs) return false;
    this.ultimosTiempos.set(clave, ahora);
    return true;
  }

  _obtenerBufferRuido(ctx) {
    if (this._bufferRuido) return this._bufferRuido;
    const duracion = 0.5;
    const longitud = Math.floor(ctx.sampleRate * duracion);
    const buffer = ctx.createBuffer(1, longitud, ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < longitud; i++) {
      datos[i] = Math.random() * 2 - 1;
    }
    this._bufferRuido = buffer;
    return buffer;
  }

  /**
   * Sonido corto de disparo / flecha / cañón / láser al atacar.
   */
  reproducirDisparo(tipo = 'normal') {
    const cooldown = tipo.includes('laser') ? 70 : 85;
    if (!this._puedeReproducir(`disparo-${tipo}`, cooldown)) return;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (tipo === 'laser_torre' || tipo === 'laser_mecha' || tipo === 'cibernetico') {
      // Láser futurista agudo descendente
      osc.type = 'sawtooth';
      const freqIni = tipo === 'laser_mecha' ? 980 : 1320;
      const freqFin = tipo === 'laser_mecha' ? 210 : 340;
      osc.frequency.setValueAtTime(freqIni, t);
      osc.frequency.exponentialRampToValueAtTime(freqFin, t + 0.13);

      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    } else if (tipo === 'tanque' || tipo === 'catapulta') {
      // Disparo pesado / cañonazo grave
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(tipo === 'tanque' ? 190 : 145, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.22);

      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    } else {
      // Disparo ligero / flecha / infantería
      osc.type = tipo === 'infanteria' || tipo === 'torreta' ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(tipo === 'flecha' ? 680 : 520, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.08);

      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  /**
   * Sonido grave de impacto / explosión al destruir una unidad o edificio.
   */
  reproducirExplosion(esGrande = false) {
    if (!this._puedeReproducir('explosion', 110)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = esGrande ? 0.45 : 0.26;

    // Capa de ruido filtrado pasa-bajos
    const ruido = ctx.createBufferSource();
    ruido.buffer = this._obtenerBufferRuido(ctx);

    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.setValueAtTime(esGrande ? 520 : 720, t);
    filtro.frequency.exponentialRampToValueAtTime(85, t + dur);

    const gainRuido = ctx.createGain();
    gainRuido.gain.setValueAtTime(esGrande ? 0.2 : 0.12, t);
    gainRuido.gain.exponentialRampToValueAtTime(0.001, t + dur);

    ruido.connect(filtro);
    filtro.connect(gainRuido);
    gainRuido.connect(ctx.destination);
    ruido.start(t);
    ruido.stop(t + dur);

    // Golpe subgrave
    const sub = ctx.createOscillator();
    const gainSub = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(esGrande ? 110 : 140, t);
    sub.frequency.exponentialRampToValueAtTime(32, t + dur);
    gainSub.gain.setValueAtTime(esGrande ? 0.18 : 0.1, t);
    gainSub.gain.exponentialRampToValueAtTime(0.001, t + dur);

    sub.connect(gainSub);
    gainSub.connect(ctx.destination);
    sub.start(t);
    sub.stop(t + dur);
  }

  /**
   * Golpe seco de hacha al talar árboles.
   */
  reproducirTala() {
    if (!this._puedeReproducir('tala', 320)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.075);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  /**
   * Efecto metálico suave al depositar recursos en el Centro Urbano.
   */
  reproducirDeposito(tipoRecurso = 'alimento') {
    if (!this._puedeReproducir('deposito', 180)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    const base = tipoRecurso === 'oro' ? 987.77 : tipoRecurso === 'hierro' ? 783.99 : 659.25;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.setValueAtTime(base * 1.25, t + 0.055);

    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /**
   * Efecto metálico limpio al completar una construcción.
   */
  reproducirConstruccion() {
    if (!this._puedeReproducir('construccion', 200)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const notas = [440, 554.37, 659.25];
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const inicio = t + i * 0.065;
      osc.frequency.setValueAtTime(freq, inicio);
      gain.gain.setValueAtTime(0.08, inicio);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + 0.25);
    });
  }

  /**
   * Acorde brillante de logro al completar una tecnología en el Centro de Investigación.
   */
  reproducirLogroTecnologia() {
    if (!this._puedeReproducir('tecnologia', 300)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const notas = [523.25, 659.25, 783.99, 1046.5];
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const inicio = t + i * 0.075;
      const dur = i === notas.length - 1 ? 0.48 : 0.24;
      osc.frequency.setValueAtTime(freq, inicio);
      gain.gain.setValueAtTime(0.001, inicio);
      gain.gain.linearRampToValueAtTime(0.09, inicio + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + dur + 0.02);
    });
  }

  /**
   * Sonido grave masivo + descarga orbital para el Bombardeo Orbital de Época III.
   */
  reproducirBombardeoOrbital() {
    if (!this._puedeReproducir('bombardeo_orbital', 500)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // 1. Descarga de haz láser orbital descendente
    const haz = ctx.createOscillator();
    const gainHaz = ctx.createGain();
    haz.type = 'sawtooth';
    haz.frequency.setValueAtTime(1150, t);
    haz.frequency.exponentialRampToValueAtTime(95, t + 0.55);
    gainHaz.gain.setValueAtTime(0.12, t);
    gainHaz.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    haz.connect(gainHaz);
    gainHaz.connect(ctx.destination);
    haz.start(t);
    haz.stop(t + 0.65);

    // 2. Impacto subgrave profundo (onda expansiva)
    const sub = ctx.createOscillator();
    const gainSub = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, t + 0.14);
    sub.frequency.exponentialRampToValueAtTime(24, t + 1.35);
    gainSub.gain.setValueAtTime(0.001, t);
    gainSub.gain.linearRampToValueAtTime(0.28, t + 0.18);
    gainSub.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    sub.connect(gainSub);
    gainSub.connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 1.42);

    // 3. Rugido de explosión filtrado pasa-bajos
    const ruido = ctx.createBufferSource();
    ruido.buffer = this._obtenerBufferRuido(ctx);
    ruido.loop = true;
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.setValueAtTime(860, t + 0.12);
    filtro.frequency.exponentialRampToValueAtTime(65, t + 1.35);

    const gainRuido = ctx.createGain();
    gainRuido.gain.setValueAtTime(0.001, t);
    gainRuido.gain.linearRampToValueAtTime(0.24, t + 0.16);
    gainRuido.gain.exponentialRampToValueAtTime(0.001, t + 1.38);

    ruido.connect(filtro);
    filtro.connect(gainRuido);
    gainRuido.connect(ctx.destination);
    ruido.start(t);
    ruido.stop(t + 1.4);
  }

  /**
   * Fanfarria / acorde épico ascendente al avanzar de Época.
   */
  reproducirFanfarriaEpoca(numeroEpoca = 2) {
    if (!this._puedeReproducir('epoca', 500)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const notas =
      numeroEpoca >= 3
        ? [293.66, 369.99, 440.0, 587.33, 739.99, 880.0] // D mayor brillante futurista
        : [261.63, 329.63, 392.0, 523.25, 659.25]; // C mayor épico

    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = numeroEpoca >= 3 ? 'sawtooth' : 'triangle';

      const filtro = ctx.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.setValueAtTime(numeroEpoca >= 3 ? 2200 : 1600, t);

      const inicio = t + i * 0.095;
      const dur = i === notas.length - 1 ? 0.65 : 0.34;
      osc.frequency.setValueAtTime(freq, inicio);

      gain.gain.setValueAtTime(0.001, inicio);
      gain.gain.linearRampToValueAtTime(0.085, inicio + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + dur);

      osc.connect(filtro);
      filtro.connect(gain);
      gain.connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + dur + 0.02);
    });
  }
}
