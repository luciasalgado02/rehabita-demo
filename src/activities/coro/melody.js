// Sonido del coro, sintetizado con WebAudio (sin archivos):
// - el canto del pájaro en cada nota ganada: un trino rápido que termina en la nota de la secuencia
//   (nota 1, 2, … 8, 1, …), así a lo largo de la sesión se arma la melodía;
// - una música de fondo suave durante la sesión (acordes y una cajita de música en do mayor, con
//   pajaritos lejanos de vez en cuando), que baja sola cuando canta el pájaro;
// - la melodía final de 8 notas y 4,5 s (opcional, fuera del reloj de la sesión, después de guardar).
// El volumen es el de la aplicación (independiente del volumen del sistema) y se puede silenciar.
// La ficha mencionaba un archivo WAV y un JSON de la melodía que no vinieron con el pedido: esta
// melodía es propia y se reemplaza editando MELODY.

// [frecuencia en Hz, inicio en s, duración en s]. Suma 4,5 s con la cola de la última nota.
export const MELODY = [
  [659.25, 0.0, 0.38], // mi5
  [783.99, 0.45, 0.38], // sol5
  [880.0, 0.9, 0.38], // la5
  [783.99, 1.35, 0.38], // sol5
  [1046.5, 1.8, 0.6], // do6
  [880.0, 2.55, 0.38], // la5
  [987.77, 3.0, 0.38], // si5
  [1046.5, 3.45, 1.05], // do6 (larga)
]
export const MELODY_SECONDS = 4.5

// Música de fondo: do – la menor – fa – sol, a 66 pulsos por minuto, compás de 4 (≈ 14,5 s por vuelta
// de acordes). Cada acorde: [bajo, notas del acorde]. La cajita toca las notas del acorde una octava
// arriba, con el patrón ARP (índices del acorde, null = silencio) en corcheas.
export const MUSIC = {
  bpm: 66,
  beatsPerBar: 4,
  chords: [
    [130.81, [261.63, 329.63, 392.0]], // do
    [110.0, [220.0, 261.63, 329.63]], // la menor
    [87.31, [174.61, 220.0, 261.63]], // fa
    [98.0, [196.0, 246.94, 293.66]], // sol
  ],
  arp: [0, null, 1, 2, null, 1, 2, null],
}
export function musicBarSeconds(music = MUSIC) {
  return (music.beatsPerBar * 60) / music.bpm
}
export function musicLoopSeconds(music = MUSIC) {
  return music.chords.length * musicBarSeconds(music)
}

export function melodyDuration(notes = MELODY) {
  return Math.max(...notes.map(([, t, d]) => t + d))
}
// Nota de la secuencia que corresponde a la vuelta n (0 = la primera).
export function chirpNoteFor(index) {
  return MELODY[((index % MELODY.length) + MELODY.length) % MELODY.length][0]
}
// Canto de la nota n: tres piquitos rápidos que suben hacia la nota y la nota sostenida.
// [frecuencia, inicio, duración, glide] (glide < 1: entra desde abajo; > 1: desde arriba).
export function songFor(index) {
  const f = chirpNoteFor(index)
  return [
    [f * 1.5, 0.0, 0.07, 0.7],
    [f * 1.5, 0.09, 0.07, 0.7],
    [f * 1.68, 0.18, 0.08, 0.72],
    [f, 0.3, 0.42, 1.12],
  ]
}
export const SONG_SECONDS = 0.72

export function createMelody() {
  let ctx = null
  let master = null
  let sfx = null
  let music = null // bus de la música (se baja cuando canta el pájaro)
  let volume = 0.6
  let muted = false
  let playing = null // { stop, endsAt }
  let bg = null // { out, timer, nextBar, bar, nextBird }
  let unlockArmed = false
  const MUSIC_LEVEL = 0.55

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = muted ? 0 : volume
      master.connect(ctx.destination)
      sfx = ctx.createGain()
      sfx.connect(master)
      music = ctx.createGain()
      music.gain.value = MUSIC_LEVEL
      music.connect(master)
    }
    if (ctx.state === 'suspended') {
      ctx.resume()
      // Algunos navegadores (Safari) solo dejan sonar después de un toque o una tecla.
      if (!unlockArmed) {
        unlockArmed = true
        const unlock = () => {
          unlockArmed = false
          if (ctx && ctx.state === 'suspended') ctx.resume()
        }
        document.addEventListener('pointerdown', unlock, { once: true, capture: true })
        document.addEventListener('keydown', unlock, { once: true, capture: true })
      }
    }
    return ctx
  }

  // Tono de pájaro: seno con un leve vibrato y un portamento corto de entrada.
  function tone(freq, start, dur, { gain = 0.32, glide = 1.06, out = sfx, pan = 0 } = {}) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const vib = ctx.createOscillator()
    const vibGain = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(freq * glide, start)
    o.frequency.exponentialRampToValueAtTime(freq, start + Math.min(0.06, dur * 0.3))
    vib.frequency.value = 6.5
    vibGain.gain.value = freq * 0.008
    vib.connect(vibGain).connect(o.frequency)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, dur * 0.25))
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    let tail = g
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      tail = g.connect(p)
    }
    o.connect(g)
    tail.connect(out)
    o.start(start)
    vib.start(start)
    o.stop(start + dur + 0.05)
    vib.stop(start + dur + 0.05)
    return [o, vib]
  }

  // Nota suave de la música: triángulo filtrado, con ataque y caída lentos.
  function soft(freq, start, dur, gain, { type = 'triangle', attack = 0.6, cutoff = 1400 } = {}) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    o.type = type
    o.frequency.value = freq
    lp.type = 'lowpass'
    lp.frequency.value = cutoff
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + attack)
    g.gain.setValueAtTime(gain, start + Math.max(attack, dur - 0.9))
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    o.connect(lp).connect(g).connect(bg.out)
    o.start(start)
    o.stop(start + dur + 0.05)
  }
  // Cajita de música: ataque corto y caída larga.
  function pluck(freq, start, gain) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, start + 1.1)
    o.connect(g).connect(bg.out)
    o.start(start)
    o.stop(start + 1.15)
  }
  function scheduleBar(t, bar) {
    const [bass, chord] = MUSIC.chords[bar % MUSIC.chords.length]
    const barLen = musicBarSeconds()
    soft(bass, t, barLen + 0.6, 0.07, { type: 'sine', attack: 0.4, cutoff: 600 })
    for (const f of chord) soft(f, t, barLen + 0.8, 0.028, { attack: 0.9, cutoff: 1100 })
    const eighth = barLen / MUSIC.arp.length
    MUSIC.arp.forEach((k, i) => {
      if (k == null) return
      pluck(chord[k] * 2, t + i * eighth, 0.035)
    })
  }
  // Pajarito lejano: dos o tres piquitos muy bajos, a un costado.
  function distantBird(t) {
    const base = [1568, 1760, 2093, 2349][Math.floor(Math.random() * 4)]
    const n = 2 + Math.floor(Math.random() * 2)
    const pan = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.4)
    for (let i = 0; i < n; i++) tone(base * (1 + 0.06 * i), t + i * 0.11, 0.07, { gain: 0.03, glide: 0.75, out: bg.out, pan })
  }
  function pump() {
    if (!bg) return
    const ahead = ctx.currentTime + 1.2
    while (bg.nextBar < ahead) {
      scheduleBar(bg.nextBar, bg.bar)
      bg.bar += 1
      bg.nextBar += musicBarSeconds()
    }
    if (bg.birds && bg.nextBird < ahead) {
      distantBird(bg.nextBird)
      bg.nextBird += 6 + Math.random() * 7
    }
  }
  // Baja la música un momento para que se oiga el canto (y vuelve sola).
  function duck(seconds) {
    if (!music) return
    const t = ctx.currentTime
    music.gain.cancelScheduledValues(t)
    music.gain.setValueAtTime(music.gain.value, t)
    music.gain.linearRampToValueAtTime(MUSIC_LEVEL * 0.35, t + 0.08)
    music.gain.setValueAtTime(MUSIC_LEVEL * 0.35, t + seconds)
    music.gain.linearRampToValueAtTime(MUSIC_LEVEL, t + seconds + 0.6)
  }

  return {
    get volume() {
      return volume
    },
    get muted() {
      return muted
    },
    get playing() {
      return !!playing && ctx && ctx.currentTime < playing.endsAt
    },
    get musicPlaying() {
      return !!bg
    },
    // Estado del audio del navegador ('running' cuando se oye; null si todavía no se creó).
    get audioState() {
      return ctx ? ctx.state : null
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, Number(v) || 0))
      if (master) master.gain.value = muted ? 0 : volume
    },
    setMuted(on) {
      muted = !!on
      if (master) master.gain.value = muted ? 0 : volume
    },
    // Canto del pájaro en la nota ganada.
    chirp(index) {
      if (muted || !ensure()) return
      const t = ctx.currentTime + 0.01
      for (const [f, s, d, glide] of songFor(index)) tone(f, t + s, d, { gain: s < 0.3 ? 0.14 : 0.26, glide })
      if (bg) duck(SONG_SECONDS)
    },
    // Música de fondo de la sesión (con fundido de entrada). birds: pajaritos lejanos de vez en cuando.
    startMusic({ birds = true } = {}) {
      if (!ensure()) return false
      if (bg) return true
      const out = ctx.createGain()
      const t = ctx.currentTime
      out.gain.setValueAtTime(0.0001, t)
      out.gain.exponentialRampToValueAtTime(1, t + 2)
      out.connect(music)
      bg = { out, bar: 0, nextBar: t + 0.1, nextBird: t + 4 + Math.random() * 4, birds, timer: null }
      pump()
      bg.timer = setInterval(pump, 250)
      return true
    },
    // Fundido de salida y corte (pausa, final o salida).
    stopMusic(fade = 1.2) {
      if (!bg) return
      const { out, timer } = bg
      bg = null
      clearInterval(timer)
      const t = ctx.currentTime
      out.gain.cancelScheduledValues(t)
      out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t)
      out.gain.exponentialRampToValueAtTime(0.0001, t + fade)
      setTimeout(() => out.disconnect(), (fade + 1.5) * 1000)
    },
    // Melodía final completa. Devuelve una promesa que se resuelve al terminar o al saltearla.
    play() {
      if (!ensure()) return Promise.resolve(false)
      this.stop()
      this.stopMusic(0.4)
      const t0 = ctx.currentTime + 0.05
      const nodes = MELODY.flatMap(([f, t, d]) => tone(f, t0 + t, d))
      let done
      const finished = new Promise((r) => (done = r))
      const timer = setTimeout(() => {
        playing = null
        done(true)
      }, MELODY_SECONDS * 1000 + 100)
      playing = {
        endsAt: t0 + MELODY_SECONDS,
        stop() {
          clearTimeout(timer)
          for (const n of nodes) {
            try {
              n.stop()
            } catch {
              /* ya terminó */
            }
          }
          playing = null
          done(false)
        },
      }
      return finished
    },
    stop() {
      if (playing) playing.stop()
    },
    // Al salir del ejercicio: corta todo y libera el audio del navegador.
    dispose() {
      this.stop()
      if (bg) {
        clearInterval(bg.timer)
        bg = null
      }
      if (ctx) ctx.close().catch(() => {})
      ctx = null
    },
  }
}
