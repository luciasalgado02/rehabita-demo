// Lógica pura de las actividades integradas (sin navegador ni WebGL).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as valle from './valle/clips.js'
import * as jardin from './jardin/clips.js'
import * as puente from './puente/clips.js'
import * as faroles from './faroles/clips.js'
import { lanternFill } from './faroles/lantern-fill.js'
import { createRig, poseAt, clearances, tipToPalm } from './faroles/hand.js'
import * as bahia from './bahia/clips.js'
import { dolphinState } from './bahia/dolphin-state.js'
import * as arm from './bahia/arm.js'
import { computeFraming, bayLayout } from './bahia/framing.js'
import * as bufanda from './bufanda/clips.js'
import { threadState } from './bufanda/thread-state.js'
import * as wrist from './bufanda/arm.js'
import * as scarfFraming from './bufanda/framing.js'
import * as coro from './coro/clips.js'
import { birdState } from './coro/bird-state.js'
import * as elbow from './coro/rig.js'
import { sweepTimeFor } from './coro/sweep.js'
import * as chorusFraming from './coro/framing.js'
import { MELODY, MUSIC, chirpNoteFor, songFor } from './coro/melody.js'
import * as telar from './telar/row.js'
import { pinchAt as telarPinchAt, promptFor as telarPrompt, PINCHES as TELAR_PINCHES } from './telar/clips.js'
import { FINGER_NOTES, MUSIC as TELAR_MUSIC } from './telar/sound.js'
import * as loomFraming from './telar/framing.js'
import { applyClipPose, createSkeleton, waypoints as puenteWaypoints } from './puente/poses.js'
import { waypoints } from './jardin/poses.js'
import * as gesture from './muelle/gesture.js'
import { lanternLevels, lanternRangesFor } from './muelle/lanterns.js'
import { exerciseAnimations } from '../exerciseAnimations.js'
import { exerciseCategories } from '../../shared/exercises.js'

test('each activity cycle starts and ends at rest, with the durations of the reference videos', () => {
  const cases = [
    ['valle F', valle.cycleDuration(valle.timingFor('F')), (t) => valle.progressAt('F', t).s, 4.5],
    ['jardín A', jardin.cycleDuration(jardin.timingFor('A')), (t) => jardin.progressAt('A', t).s, 4.5],
    ['jardín B', jardin.cycleDuration(jardin.timingFor('B')), (t) => jardin.progressAt('B', t).s, 5],
    ['muelle', gesture.cycleDuration(gesture.REFERENCE_TIMING), (t) => gesture.poseAt(t).level, 3.4],
    ['puente L', puente.cycleDuration(puente.timingFor('L')), (t) => puente.progressAt('L', t).s, 6.5],
    ['faroles P', faroles.cycleDuration(faroles.timingFor('P')), (t) => faroles.progressAt('P', t).s, 4],
    ['bahía D', bahia.cycleDuration(bahia.timingFor('D')), (t) => bahia.progressAt('D', t).shape, 2.5],
    ['bufanda M', bufanda.cycleDuration(bufanda.timingFor('M')), (t) => bufanda.progressAt('M', t).shape, 1.6],
    ['coro C', coro.cycleDuration(coro.timingFor('C')), (t) => coro.progressAt('C', t).shape, 3.2],
    ['telar (una hilera)', telar.cycleSeconds, (t) => telar.rowFrame(t).level, 8],
  ]
  for (const [name, T, levelAt, expected] of cases) {
    assert.ok(Math.abs(T - expected) < 1e-9, `${name}: ${T}`)
    assert.ok(levelAt(0) < 1e-6, `${name} empieza en reposo`)
    assert.ok(levelAt(T) < 1e-6, `${name} termina en reposo`)
    assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => levelAt((T * i) / 49))) > 0.9, `${name} llega al final del recorrido`)
  }
})

test('the garden keeps its two routes apart: flowers (internal rotation) and butterflies (external rotation)', () => {
  assert.deepEqual(jardin.BLOCK_ORDER, ['A', 'B'])
  assert.equal(jardin.CLIPS.A.clipName, 'A_Espalda')
  assert.equal(jardin.CLIPS.B.clipName, 'B_Cabeza')
  assert.equal(jardin.promptAt('A', 'out', 0.9), 'Llevá las manos hacia tu espalda')
  assert.equal(jardin.promptAt('B', 'out', 0.1), 'Abrí los brazos por los lados')
  assert.equal(jardin.promptAt('B', 'out', 0.9), 'Acercá las manos detrás de la cabeza')
  // A lleva las manos a la espalda (debajo de los hombros); B, detrás de la cabeza.
  for (const side of [1, -1]) {
    assert.ok(waypoints('A', side).at(-1).W.y < 1.1)
    assert.ok(waypoints('B', side).at(-1).W.y > 1.5)
  }
  assert.throws(() => waypoints('C', 1))
})

test('muelle lanterns: one per cycle, grouped into stretches when there are many', () => {
  assert.deepEqual(lanternRangesFor(4), [[0, 1], [1, 2], [2, 3], [3, 4]])
  const many = lanternRangesFor(40)
  assert.equal(many.length, 16)
  assert.equal(many[0][0], 0)
  assert.equal(many.at(-1)[1], 40)
  assert.deepEqual(lanternLevels(lanternRangesFor(4), 2), [1, 1, 0, 0])
  assert.ok(lanternLevels(many, 40).every((level) => level === 1))
  assert.ok(lanternLevels(many, 1)[0] > 0 && lanternLevels(many, 1)[0] < 1)
})

test('every registered activity points to an exercise in the catalog and has its texts', () => {
  const catalog = new Set(exerciseCategories.flatMap(({ items }) => items.map(({ id }) => id)))
  const withActivity = Object.entries(exerciseAnimations).filter(([, animation]) => animation.activity)
  assert.deepEqual(withActivity.map(([id]) => id).sort(), [
    'antebrazo-pronosupinacion',
    'codo-flexoextension',
    'hombro-elevacion-hacia-adelante',
    'hombro-elevacion-laterales',
    'hombro-extension',
    'hombro-rotacion-externa',
    'hombro-rotacion-interna',
    'mano-prensiones',
    'mano-puños',
    'muneca-desviaciones',
  ])
  // La duración de la vuelta del registro (la usa el aviso de preguntas) es la de cada actividad.
  const cycles = {
    'hombro-elevacion-hacia-adelante': valle.cycleDuration(valle.timingFor('F')),
    'hombro-elevacion-laterales': puente.cycleDuration(puente.timingFor('L')),
    'hombro-rotacion-interna': jardin.cycleDuration(jardin.timingFor('A')),
    'hombro-rotacion-externa': jardin.cycleDuration(jardin.timingFor('B')),
    'hombro-extension': gesture.cycleDuration(gesture.REFERENCE_TIMING),
    'mano-puños': faroles.cycleDuration(faroles.timingFor('P')),
    'antebrazo-pronosupinacion': bahia.cycleDuration(bahia.timingFor('D')),
    'muneca-desviaciones': bufanda.cycleDuration(bufanda.timingFor('M')),
    'codo-flexoextension': coro.cycleDuration(coro.timingFor('C')),
    'mano-prensiones': telar.cycleSeconds,
  }
  for (const [id, { activity, speedRates }] of withActivity) {
    assert.ok(Math.abs(activity.cycleSeconds - cycles[id]) < 1e-9, `${id}: vuelta ${activity.cycleSeconds} s`)
    assert.ok(catalog.has(id), id)
    assert.equal(typeof activity.load, 'function')
    for (const key of ['title', 'intervalPrompt', 'completeTitle', 'endedTitle', 'rewardToast']) assert.ok(activity[key], `${id}.${key}`)
    assert.match(activity.rewardText(1), /^1 /)
    const lenta = id === 'muneca-desviaciones' ? 0.5 : 0.75
    assert.deepEqual(speedRates, { lenta, media: 1, rápida: 1.25 }, id)
  }
})

test('the bridge raises both arms out to the sides, with its own route and prompts', () => {
  assert.deepEqual(puente.BLOCK_ORDER, ['L'])
  assert.equal(puente.CLIPS.L.clipName, 'ElevacionLateral')
  assert.equal(puente.promptAt('L', 'out', 0.5), 'Abrí los brazos por los lados y subí hasta donde acordaste')
  assert.equal(puente.promptAt('L', 'back', 0.5), 'Bajá despacio por los lados')
  // Permanencia 0: la vuelta dura 5,2 s y no pide sostener.
  assert.ok(Math.abs(puente.cycleDuration(puente.timingFor('L', { hold: 0 })) - 5.2) < 1e-9)
  // La horizontal llega cerca de 1,2 s al subir; arriba las manos quedan a los lados de la cabeza.
  const timing = puente.timingFor('L')
  const horizontal = Array.from({ length: 231 }, (_, i) => i / 100).find((t) => puente.progressAt('L', t, { timing }).s >= 0.5)
  assert.ok(Math.abs(horizontal - 1.2) < 0.15, `horizontal a ${horizontal} s`)
  const top = applyClipPose(createSkeleton(), 'L', 1)
  for (const K of ['L', 'R']) assert.ok(top[K].flexDeg > 4 && top[K].flexDeg < 15, `codo ${K} ${top[K].flexDeg}`)
  assert.ok(puenteWaypoints('L', 1).at(-1).W.y > 1.5, 'arriba, a los lados de la cabeza')
  assert.throws(() => puenteWaypoints('F', 1))
})

test('the lanterns: one hand opens from a soft fist and closes again, and the lantern follows the cycle', () => {
  assert.deepEqual(faroles.BLOCK_ORDER, ['P'])
  assert.equal(faroles.CLIPS.P.clipName, 'PunoAbrirCerrar')
  assert.equal(faroles.promptAt('P', 'out'), 'Abrí la mano')
  assert.equal(faroles.promptAt('P', 'hold'), 'Dejala abierta un momento')
  assert.equal(faroles.promptAt('P', 'back'), 'Volvé a cerrar sin apretar')
  // T = 2,70 + H: 4 s con la permanencia del video y 2,7 s sin permanencia.
  assert.ok(Math.abs(faroles.cycleDuration(faroles.timingFor('P', { hold: 0 })) - 2.7) < 1e-9)
  // El farol: plegado en el puño, se despliega con los dedos, abierto y apagado con la mano abierta,
  // y su reflejo crece durante el cierre.
  const timing = faroles.timingFor('P')
  assert.deepEqual(lanternFill(0.3, timing), { unfold: 0, reflection: 0 })
  assert.ok(lanternFill(0.9, timing).unfold > 0 && lanternFill(0.9, timing).unfold < 1)
  assert.deepEqual(lanternFill(1.5, timing), { unfold: 1, reflection: 0 })
  assert.ok(lanternFill(3.9, timing).reflection > 0.99)
  // La mano: huesos de largo constante, los dedos no se cruzan, el pulgar queda libre y las yemas
  // no se meten en la palma en toda la vuelta.
  const rig = createRig()
  for (let i = 0; i <= 50; i++) {
    const w = poseAt(rig, i / 50)
    for (const b of rig.bones) assert.ok(Math.abs(w[b.name].head.distanceTo(w[b.name].tail) - b.length) < 1e-9)
    const c = clearances(rig, w)
    assert.ok(c.fingers > -0.0003 && c.thumb > 0.0005, `apertura ${i / 50}`)
    for (const v of Object.values(tipToPalm(rig, w))) assert.ok(v > 0)
  }
})

test('the bay: one forearm turns palm down, palm up and back, and the dolphin follows the cycle', () => {
  assert.deepEqual(bahia.BLOCK_ORDER, ['D'])
  assert.equal(bahia.CLIPS.D.clipName, 'Pronosupinacion')
  assert.equal(bahia.promptAt('D', 'out'), 'Girá la palma hacia arriba')
  assert.equal(bahia.promptAt('D', 'hold'), 'Quedate ahí un momento')
  assert.equal(bahia.promptAt('D', 'back'), 'Volvé con la palma hacia abajo')
  // T = 1,80 + H: 2,5 s con la permanencia de la ficha y 1,8 s sin permanencia.
  assert.ok(Math.abs(bahia.cycleDuration(bahia.timingFor('D', { hold: 0 })) - 1.8) < 1e-9)
  // De canto (90°, pulgar arriba) a los 0,5 s y a los 1,8 s; palma arriba en la permanencia.
  const timing = bahia.timingFor('D')
  assert.ok(Math.abs(bahia.progressAt('D', 0.5, { timing }).theta - 90) < 1e-6)
  assert.ok(Math.abs(bahia.progressAt('D', 1.8, { timing }).theta - 90) < 1e-6)
  assert.equal(bahia.progressAt('D', 1.1, { timing }).theta, 180)
  assert.deepEqual(bahia.waypoints({ pronation: 0, supination: 180 }), [0, 90, 180, 90, 0])
  // El delfín: aleta al inicio, asoma con la supinación, flota con la palma arriba y nada hasta la
  // boya con la pronación (en la vista previa no avanza).
  assert.deepEqual(dolphinState(0.1, timing), { surf: 0, travel: 0 })
  assert.ok(dolphinState(0.5, timing).surf > 0.4 && dolphinState(0.5, timing).rising)
  assert.deepEqual(dolphinState(1.1, timing), { surf: 1, travel: 0 })
  assert.ok(dolphinState(2.49, timing).travel > 0.99)
  assert.equal(dolphinState(2.49, timing, { travel: false }).travel, 0)
  // El antebrazo: el codo no se mueve, la muñeca queda alineada y la mano no se deforma.
  const rig = arm.createRig()
  const base = arm.poseAt(rig, 0).antebrazo.head
  for (let th = 0; th <= 180; th += 15) {
    const w = arm.poseAt(rig, th)
    assert.ok(w.antebrazo.head.distanceTo(base) < 1e-9)
    assert.ok(arm.wristBend(w) < 0.01)
    const c = arm.clearances(rig, w)
    assert.ok(c.fingers > 0.0005 && c.thumb > 0.01, `giro ${th}°`)
  }
  assert.ok(arm.thumbDirection(arm.poseAt(rig, 90)).z > 0.3, 'pulgar arriba de canto')
  // La bahía queda por encima del antebrazo en celular, tablet y escritorio.
  for (const [width, height] of [[375, 420], [768, 560], [1280, 640]]) {
    const f = computeFraming({ width, height, insets: { top: 8, bottom: 8 } })
    const b = bayLayout(f, { total: 6 })
    assert.ok(f.handRect.minX >= -1 && f.handRect.maxX <= 1 && f.handRect.maxY <= 1, `${width}×${height}`)
    assert.ok(b.band.y0 > f.rangeRect.maxY, `${width}×${height}`)
  }
})

test('the scarf: one hand goes from the thumb side to the pinky side and back, and the thread follows the cycle', () => {
  assert.deepEqual(bufanda.BLOCK_ORDER, ['M'])
  assert.equal(bufanda.CLIPS.M.clipName, 'DesviacionesMuneca')
  assert.equal(bufanda.promptAt('M', 'out'), 'Mové la mano hacia el meñique')
  assert.equal(bufanda.promptAt('M', 'hold'), 'Quedate ahí un momento')
  assert.equal(bufanda.promptAt('M', 'back'), 'Volvé hacia el pulgar')
  // T = 1,30 + H: 1,6 s con la permanencia de la ficha y 1,3 s sin permanencia.
  assert.ok(Math.abs(bufanda.cycleDuration(bufanda.timingFor('M', { hold: 0 })) - 1.3) < 1e-9)
  // Recorrido de la ficha: 15° hacia el pulgar y 25° hacia el meñique; el meñique en la permanencia.
  const timing = bufanda.timingFor('M')
  assert.deepEqual(bufanda.waypoints(), [-15, 25, -15])
  assert.equal(bufanda.progressAt('M', 0.1, { timing }).deviation, -15)
  assert.equal(bufanda.progressAt('M', 0.75, { timing }).deviation, 25)
  assert.equal(bufanda.startDeviation(bufanda.normalizeRange()), -15)
  // El hilo: quieto al inicio, cruza la fila en la ida, espera en la permanencia y vuelve.
  assert.equal(threadState(0.1, timing).lay, 0)
  assert.ok(threadState(0.4, timing).lay > 0.3)
  assert.equal(threadState(0.75, timing).lay, 1)
  assert.ok(threadState(1.59, timing).lay < 0.01)
  // La mano: el antebrazo no se mueve, la palma sigue abajo y la desviación pedida es la lograda.
  const rig = wrist.createRig()
  const elbow = wrist.poseAt(rig, 0).antebrazo.head
  for (let d = -25; d <= 40; d += 5) {
    const w = wrist.poseAt(rig, d)
    assert.ok(w.antebrazo.head.distanceTo(elbow) < 1e-9)
    assert.ok(Math.abs(wrist.handDeviation(w) - d) < 0.5, `desviación ${d}°`)
    assert.ok(Math.abs(wrist.handLift(w)) < 0.2, `sin levantar la mano a ${d}°`)
    const c = wrist.clearances(rig, w)
    assert.ok(c.fingers > 0.0005 && c.thumb > 0.01, `desviación ${d}°`)
  }
  // El rincón del zorro queda fuera de la mano en celular, tablet y escritorio.
  for (const [width, height] of [[375, 420], [768, 560], [1280, 640]]) {
    const f = scarfFraming.computeFraming({ width, height, insets: { top: 8, bottom: 8 } })
    const l = scarfFraming.forestLayout(f, { total: 6 })
    const r = f.rangeRect
    assert.ok(r.minX >= -1 && r.maxX <= 1 && r.maxY <= 1, `${width}×${height}`)
    const apart = l.scarf.y0 > r.maxY || l.scarf.x0 > r.maxX || l.scarf.x1 < r.minX
    assert.ok(apart, `${width}×${height}: la bufanda no toca la mano`)
  }
  assert.equal(scarfFraming.firstRow(20, 12, 15), 4)
})

test('the chorus: the elbow bends to the shoulder in strict profile, and the bird follows the cycle', () => {
  assert.deepEqual(coro.BLOCK_ORDER, ['C'])
  assert.equal(coro.CLIPS.C.clipName, 'FlexoextensionCodo')
  assert.equal(coro.promptAt('C', 'out'), 'Doblá el codo')
  assert.equal(coro.promptAt('C', 'hold'), 'Quedate ahí un momento')
  assert.equal(coro.promptAt('C', 'back'), 'Bajá la mano despacio')
  // T = 2,40 + H: 3,2 s con la permanencia de la ficha y 2,4 s sin permanencia.
  assert.ok(Math.abs(coro.cycleDuration(coro.timingFor('C', { hold: 0 })) - 2.4) < 1e-9)
  // Recorrido base: de 10° (brazo al costado) a 140° (mano cerca del hombro); antebrazo horizontal
  // (90°) a 0,67 s en la ida y a 2,53 s en el regreso.
  const timing = coro.timingFor('C')
  const range = coro.normalizeRange()
  assert.deepEqual(coro.waypoints(range), [10, 140, 10])
  assert.equal(coro.progressAt('C', 0.1, { timing, range }).theta, 10)
  assert.equal(coro.progressAt('C', 1.6, { timing, range }).theta, 140)
  assert.ok(Math.abs(coro.progressAt('C', 0.67, { timing, range }).theta - 90) < 3)
  assert.ok(Math.abs(coro.progressAt('C', 2.53, { timing, range }).theta - 90) < 3)
  // El pájaro: quieto al inicio, levanta la cabeza en la flexión, listo en la pausa y baja al final.
  assert.deepEqual(birdState(0.1, timing), { lift: 0, ready: 0 })
  assert.ok(birdState(0.7, timing).lift > 0.3)
  assert.deepEqual(birdState(1.6, timing), { lift: 1, ready: 1 })
  assert.ok(birdState(3.19, timing).lift < 0.01)
  // El codo: el largo de los huesos no cambia y la flexión pedida es la lograda.
  for (let theta = 5; theta <= 145; theta += 10) {
    const sk = elbow.createSkeleton()
    elbow.applyElbowPose(sk, theta, 'R')
    const p = elbow.armPoints(sk, 'R')
    assert.ok(Math.abs(p.shoulder.distanceTo(p.elbow) - elbow.UPPER_ARM) < 1e-6, `brazo a ${theta}°`)
    assert.ok(Math.abs(p.elbow.distanceTo(p.wrist) - elbow.FOREARM) < 1e-6, `antebrazo a ${theta}°`)
    assert.ok(sweepTimeFor(theta) >= 0 && sweepTimeFor(theta) <= 2.8)
  }
  // Cámara de perfil: el cuerpo entero entra y la rama no toca la figura en celular, tablet y escritorio.
  for (const [width, height] of [[375, 420], [768, 560], [1280, 640]]) {
    const f = chorusFraming.computeFraming({ width, height, side: 'derecha', insets: { top: 8, bottom: 8 } })
    assert.ok(f.check.inside, `${width}×${height}: cuerpo entero`)
    assert.equal(f.check.cornerHits, 0, `${width}×${height}: la rama no toca la figura`)
  }
  // Sonido: el canto de cada nota termina en la nota de la melodía; todo en do mayor.
  assert.equal(MELODY.length, 8)
  assert.equal(songFor(3).at(-1)[0], chirpNoteFor(3))
  const pc = (f) => ((Math.round(12 * Math.log2(f / 261.63)) % 12) + 12) % 12
  const notes = [...MUSIC.chords.flatMap(([bass, ch]) => [bass, ...ch]), ...MELODY.map(([f]) => f)]
  for (const f of notes) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(pc(f)), `${f} Hz`)
})

test('the loom: one row per cycle, thumb to index, middle, ring and little finger, one point per pinch', () => {
  // Una hilera = 4 pinzas de 1,5 + H s con H = 0,5 s: 8 s; un punto al terminar cada apertura.
  assert.ok(Math.abs(telar.PINCH_SECONDS - 2) < 1e-9)
  assert.deepEqual([0.1, 1.9, 2.1, 4.1, 6.1, 7.99, 8].map((t) => telar.rowFrame(t).points), [0, 0, 1, 2, 3, 3, 4])
  assert.deepEqual([0.5, 2.5, 4.5, 6.5].map((t) => telar.rowFrame(t).finger), ['indice', 'medio', 'anular', 'menique'])
  // Yemas juntas en la permanencia de cada pareja y reposo entre una y otra.
  for (const slot of [0, 1, 2, 3]) {
    assert.ok(telar.rowFrame(slot * 2 + 1.2).level > 0.999, `pareja ${slot + 1}: contacto`)
    assert.ok(telar.rowFrame(slot * 2 + 0.01).level < 1e-6, `pareja ${slot + 1}: arranca en reposo`)
  }
  assert.equal(telarPinchAt(1.2).phase, 'hold')
  assert.equal(telarPrompt('anular', 'hold'), 'Formá una O suave')
  assert.equal(telarPrompt('anular', 'open'), 'Separá las yemas')
  // Cada pareja tiene su clip y su hilo; su nota está en fa mayor, como el vals de fondo.
  assert.deepEqual(Object.values(TELAR_PINCHES).map((p) => p.clipName), ['PinzaIndice', 'PinzaMedio', 'PinzaAnular', 'PinzaMenique'])
  const pc = (f) => ((Math.round(12 * Math.log2(f / 261.63)) % 12) + 12) % 12
  const notes = [...Object.values(FINGER_NOTES), ...TELAR_MUSIC.chords.flatMap(([bass, ch]) => [bass, ...ch])]
  for (const f of notes) assert.ok([0, 2, 4, 5, 7, 9, 10].includes(pc(f)), `${f} Hz`)
  // El telar no toca la palma ni las yemas en celular, tablet y escritorio.
  for (const [width, height] of [[375, 420], [768, 560], [1280, 640]]) {
    const f = loomFraming.computeFraming({ width, height, side: 'derecha', insets: { top: 8, bottom: 8 } })
    assert.ok(!loomFraming.overlaps(f.loom, f.padsRect), `${width}×${height}: yemas libres`)
    assert.ok(!loomFraming.overlaps(f.loom, f.palmRect), `${width}×${height}: palma libre`)
  }
})
