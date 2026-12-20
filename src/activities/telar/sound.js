// Sonido del telar, sintetizado con WebAudio (sin archivos):
// - música de fondo suave durante la sesión: un vals lento de arpa en fa mayor (fa – re menor – si♭ –
//   do) con un colchón de cuerdas y, en el primer tiempo de cada compás, el golpecito muy bajo del pedal
//   del telar; baja sola cuando suena un efecto y casi desaparece en el descanso;
// - al anunciar cada pinza, el punteo del hilo de ese dedo (cada dedo tiene su nota: índice do, medio
//   mi, anular sol, meñique la, así la hilera suena como una frase que sube);
// - en el acercamiento, el roce de la lana (ruido filtrado que se desliza) mientras se forma el lazo;
// - si las yemas se tocan, un «pom» de fieltro muy suave (sin contacto, en rango parcial, no suena);
// - al abrir, el punto queda fijo: un toque de madera («Un punto más»); en el último dedo de la hilera,
//   el peine sube la hilera con un acorde de arpa («¡Una hilera más!»);
// - al final, el amanecer: un arpegio que sube y un acorde que brilla (4 s).
// El volumen es el de la aplicación y se puede silenciar de una vez.

export const FINGER_NOTES = { indice: 523.25, medio: 659.25, anular: 783.99, menique: 880.0 } // do5 mi5 sol5 la5

// Vals lento: 3 tiempos a 84 pulsos por minuto (≈ 2,1 s por compás). Cada acorde: [bajo, notas].
export const MUSIC = {
  bpm: 84,
  beatsPerBar: 3,
  chords: [
    [87.31, [174.61, 220.0, 261.63]], // fa
    [73.42, [146.83, 174.61, 220.0]], // re menor
    [116.54, [233.08, 293.66, 349.23]], // si♭
    [98.0, [196.0, 261.63, 329.63]], // do
  ],
  arp: [0, 1, 2, 1, 2, 1], // corcheas: arpa sobre las notas del acorde, una octava arriba
}
export const musicBarSeconds = (m = MUSIC) => (m.beatsPerBar * 60) / m.bpm
export const musicLoopSeconds = (m = MUSIC) => m.chords.length * musicBarSeconds(m)

// Amanecer final: [frecuencia, inicio, duración]. Termina en un acorde de fa que brilla.
export const SUNRISE = [
  [349.23, 0.0, 0.5],
  [440.0, 0.22, 0.5],
  [523.25, 0.44, 0.55],
  [698.46, 0.66, 0.6],
  [880.0, 0.9, 0.7],
  [1046.5, 1.16, 0.8],
  [698.46, 1.6, 2.4],
  [880.0, 1.6, 2.4],
  [1046.5, 1.6, 2.4],
  [1396.91, 1.75, 2.25],
]
export const SUNRISE_SECONDS = 4
export const sunriseDuration = () => Math.max(...SUNRISE.map(([, t, d]) => t + d))

export function createSound() {
  let ctx = null
  let master = null
  let sfx = null
  let music = null
  let volume = 0.6
  let muted = false
  let bg = null
  let resting = false
  let noiseBuffer = null
  let finale = null
  const MUSIC_LEVEL = 0.5

  function ensure() {
    if (!ctx) {
      const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null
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
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      let seed = 3
      for (let i = 0; i < data.length; i++) {
        seed = (seed * 16807) % 2147483647
        data[i] = (seed / 2147483647) * 2 - 1
      }
    }
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  }

  // Cuerda punteada (arpa o hilo): dos armónicos con caída exponencial y un brillo inicial filtrado.
  function pluck(freq, start, { gain = 0.2, decay = 1.2, out = sfx, bright = 2600, pan = 0 } = {}) {
    const g = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(bright, start)
    lp.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.5), start + decay * 0.6)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, start + decay)
    const nodes = []
    for (const [mult, type, level] of [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]]) {
      const o = ctx.createOscillator()
      const og = ctx.createGain()
      o.type = type
      o.frequency.value = freq * mult
      og.gain.value = level
      o.connect(og).connect(lp)
      o.start(start)
      o.stop(start + decay + 0.05)
      nodes.push(o)
    }
    let tail = lp.connect(g)
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      tail = g.connect(p)
    }
    tail.connect(out)
    return nodes
  }
  function pad(freq, start, dur, gain, out) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    o.type = 'sawtooth'
    o.frequency.value = freq
    o.detune.value = (Math.random() - 0.5) * 8
    lp.type = 'lowpass'
    lp.frequency.value = 700
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + 0.9)
    g.gain.setValueAtTime(gain, start + Math.max(0.9, dur - 0.8))
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    o.connect(lp).connect(g).connect(out)
    o.start(start)
    o.stop(start + dur + 0.05)
  }
  // Ruido filtrado (lana que roza, madera que golpea).
  function noise(start, dur, { gain = 0.1, type = 'bandpass', from = 800, to = 2400, q = 1.2, out = sfx } = {}) {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(from, start)
    f.frequency.exponentialRampToValueAtTime(to, start + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.08, dur * 0.3))
    g.gain.setValueAtTime(gain, start + dur * 0.6)
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    src.connect(f).connect(g).connect(out)
    src.start(start, Math.random() * 0.5)
    src.stop(start + dur + 0.05)
  }
  // Toque de madera: un golpe corto, hueco y cálido.
  function wood(start, { gain = 0.22, freq = 820, out = sfx } = {}) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(freq * 1.25, start)
    o.frequency.exponentialRampToValueAtTime(freq, start + 0.02)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(gain, start + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14)
    o.connect(g).connect(out)
    o.start(start)
    o.stop(start + 0.16)
    noise(start, 0.03, { gain: gain * 0.4, type: 'highpass', from: 2500, to: 3000, q: 0.7, out })
  }

  function scheduleBar(t, bar) {
    const [bass, chord] = MUSIC.chords[bar % MUSIC.chords.length]
    const barLen = musicBarSeconds()
    const beat = barLen / MUSIC.beatsPerBar
    pluck(bass, t, { gain: 0.07, decay: barLen * 0.95, out: bg.out, bright: 500 })
    for (const f of chord) pad(f, t, barLen + 0.7, 0.012, bg.out)
    const eighth = barLen / MUSIC.arp.length
    MUSIC.arp.forEach((k, i) => pluck(chord[k] * 2, t + i * eighth, { gain: i === 0 ? 0.045 : 0.03, decay: 1.4, out: bg.out, pan: -0.25 + (i % 3) * 0.25 }))
    // Pedal del telar: un golpecito de madera muy bajo en el primer tiempo.
    wood(t + 0.001, { gain: 0.018, freq: 300, out: bg.out })
    void beat
  }
  function pump() {
    if (!bg) return
    const ahead = ctx.currentTime + 1.2
    while (bg.nextBar < ahead) {
      scheduleBar(bg.nextBar, bg.bar)
      bg.bar += 1
      bg.nextBar += musicBarSeconds()
    }
  }
  function musicTarget() {
    return resting ? MUSIC_LEVEL * 0.45 : MUSIC_LEVEL
  }
  function duck(seconds, depth = 0.45) {
    if (!music || !bg) return
    const t = ctx.currentTime
    music.gain.cancelScheduledValues(t)
    music.gain.setValueAtTime(music.gain.value, t)
    music.gain.linearRampToValueAtTime(musicTarget() * depth, t + 0.06)
    music.gain.setValueAtTime(musicTarget() * depth, t + seconds)
    music.gain.linearRampToValueAtTime(musicTarget(), t + seconds + 0.5)
  }
  const ready = () => !muted && ensure()

  return {
    get volume() {
      return volume
    },
    get muted() {
      return muted
    },
    get musicPlaying() {
      return !!bg
    },
    get audioState() {
      return ctx ? ctx.state : null
    },
    // Desbloqueo con el primer toque (Safari y celulares no dejan sonar sin un gesto).
    unlock() {
      if (!ensure()) return
      const b = ctx.createBuffer(1, 1, ctx.sampleRate)
      const s = ctx.createBufferSource()
      s.buffer = b
      s.connect(ctx.destination)
      s.start()
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, Number(v) || 0))
      if (master) master.gain.value = muted ? 0 : volume
    },
    setMuted(on) {
      muted = !!on
      if (master) master.gain.value = muted ? 0 : volume
    },
    // Anuncio de la pinza: el hilo del dedo suena una vez.
    announce(finger) {
      if (!ready()) return
      const t = ctx.currentTime + 0.01
      pluck(FINGER_NOTES[finger] ?? 523.25, t, { gain: 0.16, decay: 1.1 })
      duck(0.5, 0.6)
    },
    // Roce de la lana mientras se forma el lazo (dura lo que el acercamiento a la velocidad elegida).
    swish(seconds = 0.7) {
      if (!ready()) return
      const t = ctx.currentTime + 0.01
      noise(t, Math.max(0.2, seconds), { gain: 0.05, from: 600, to: 2200, q: 1.6 })
    },
    // Las yemas se tocan (solo en contacto): un «pom» de fieltro.
    touch() {
      if (!ready()) return
      const t = ctx.currentTime + 0.005
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(240, t)
      o.frequency.exponentialRampToValueAtTime(170, t + 0.12)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      o.connect(g).connect(sfx)
      o.start(t)
      o.stop(t + 0.2)
    },
    // El punto queda fijo.
    point() {
      if (!ready()) return
      const t = ctx.currentTime + 0.01
      wood(t)
      duck(0.4, 0.6)
    },
    // Hilera completa: toque de madera del peine y un acorde de arpa que sube.
    row(index = 0) {
      if (!ready()) return
      const t = ctx.currentTime + 0.01
      wood(t, { gain: 0.2, freq: 620 })
      const chord = index % 2 === 0 ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 698.46, 880.0, 1174.66]
      chord.forEach((f, i) => pluck(f, t + 0.08 + i * 0.07, { gain: 0.12, decay: 1.6, pan: -0.3 + i * 0.2 }))
      duck(1.2, 0.4)
    },
    startMusic() {
      if (!ensure()) return false
      if (bg) return true
      const out = ctx.createGain()
      const t = ctx.currentTime
      out.gain.setValueAtTime(0.0001, t)
      out.gain.exponentialRampToValueAtTime(1, t + 2)
      out.connect(music)
      bg = { out, bar: 0, nextBar: t + 0.1, timer: null }
      music.gain.cancelScheduledValues(t)
      music.gain.setValueAtTime(musicTarget(), t)
      pump()
      bg.timer = setInterval(pump, 250)
      return true
    },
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
    // En el descanso la música queda bajita.
    setResting(on) {
      resting = !!on
      if (!music || !ctx) return
      const t = ctx.currentTime
      music.gain.cancelScheduledValues(t)
      music.gain.setValueAtTime(music.gain.value, t)
      music.gain.linearRampToValueAtTime(musicTarget(), t + 0.8)
    },
    // Amanecer final (4 s). Devuelve una promesa que se resuelve al terminar o al cortarlo.
    sunrise() {
      if (!ready()) return Promise.resolve(false)
      this.stopFinale()
      this.stopMusic(0.6)
      const t0 = ctx.currentTime + 0.05
      const nodes = SUNRISE.flatMap(([f, t, d]) => pluck(f, t0 + t, { gain: t >= 1.6 ? 0.08 : 0.13, decay: d, bright: 3400 }))
      noise(t0 + 1.55, 2.2, { gain: 0.025, type: 'highpass', from: 5000, to: 7000, q: 0.5 })
      let done
      const finished = new Promise((r) => (done = r))
      const timer = setTimeout(() => {
        finale = null
        done(true)
      }, SUNRISE_SECONDS * 1000 + 100)
      finale = {
        stop() {
          clearTimeout(timer)
          for (const n of nodes) {
            try {
              n.stop()
            } catch {
              /* ya terminó */
            }
          }
          finale = null
          done(false)
        },
      }
      return finished
    },
    stopFinale() {
      if (finale) finale.stop()
    },
    dispose() {
      this.stopFinale()
      if (bg) clearInterval(bg.timer)
      bg = null
      if (ctx) ctx.close()
      ctx = null
    },
  }
}
