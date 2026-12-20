# Cómo integrar la actividad 3D de un ejercicio nuevo

Esta guía sale de integrar el valle (elevación hacia adelante), el jardín (rotación interna y externa), el muelle (extensión), el puente de colores (elevación hacia los laterales), la noche de los faroles (puños), la bahía de los delfines (pronosupinación), la bufanda del zorro (desviaciones de la muñeca), el coro del amanecer (flexoextensión del codo) y el telar del sol (prensiones). Seguila igual para el próximo ejercicio.

## La regla principal

**`ExercisePlayer` es el único que maneja la sesión.** Cuenta vueltas, mide intervalos y descansos, decide el final y guarda (con `src/exercisePlayback.js`).

La actividad no cuenta, no espera y no guarda. Hace solo esto:

- dibuja **una** vuelta;
- avisa cuando termina el regreso completo;
- muestra la recompensa que le indican.

Del prototipo no se trae nada de esto: la pantalla de inicio, los usuarios, los registros, la navegación propia, el bucle de rutina (`routine.js`, `guide-loop.js`), los paneles de terapeuta ni el sonido. Las únicas excepciones son el sonido del coro del amanecer y del telar del sol, que se pidieron para esos ejercicios: la actividad lo sintetiza y `ExercisePlayer` le avisa cuándo suena (ver `setSound`).

## 1. Copiar la actividad

Creá `src/activities/<actividad>/` y copiá ahí, del prototipo:

- la escena (`scene.js`);
- el personaje (`character.js`);
- las poses y los tiempos (`clips.js` y `poses.js`, o `gesture.js`);
- `reference-data.js`;
- el `.glb`.

Después ajustá esto:

- **Imports.** Cambiá `../vendor/three.module.min.js` por `three`, y `../vendor/addons/loaders/GLTFLoader.js` por `three/addons/loaders/GLTFLoader.js`. Para `motion.js` y `easing.js`, usá los de `src/activities/shared/` si son iguales. Comparalos con `diff` antes de reutilizarlos.
- **Personaje.** Pasá la URL del personaje por parámetro, con `createStage(canvas, { characterUrl })`. En el `index.js`, importá el modelo con `import characterUrl from './personaje.glb?url'`.
- **Liberar recursos.** Agregá `dispose()` a la escena. Tiene que quitar el `resize` de `window` y llamar a `disposeThree(scene, renderer)` de `../shared/disposeThree.js`. Si el modelo termina de cargar después de salir, liberalo con `disposeObject`.
- **Grupos que se rearman.** Si la escena rearma grupos (flores, faroles, globos), liberá lo anterior con `disposeObject` antes de borrarlo.
- **Lógica pura aparte.** Lo que no usa Three.js (tiempos, rangos, consignas) va en archivos que no importen el `.glb`, así se puede probar con `node --test`.

## 2. Escribir el adaptador

Creá `src/activities/<actividad>/index.js` con dos exportaciones: `cycleSeconds` y `createActivity(canvas, { reducedMotion })`.

`createActivity` devuelve un objeto con estos campos:

| Campo | Qué hace |
|---|---|
| `stage` | La escena. Necesita `update(dt, args)` y `dispose()`. |
| `ready` | Promesa que se cumple cuando el personaje está listo. |
| `cycleSeconds` | Duración de una vuelta a velocidad 1×. |
| `frameAt(t)` | Devuelve `{ args, prompt, level }` para el instante `t` de la vuelta. `level` va de 0 (reposo) a 1 (final del recorrido). `prompt` no se muestra al paciente: las consignas cambiaban varias veces por vuelta y no se llegaban a leer. |
| `restFrame()` | Los `args` de la pose de reposo. |
| `relaxFrame(level, elapsed)` | Los `args` para volver al reposo si se interrumpe la vuelta. |
| `prepare({ totalCycles })` | Arma una recompensa por vuelta asignada. Solo se llama en una sesión real. |
| `reward(index)` | Muestra la recompensa número `index`. Se llama una vez por vuelta contada. |
| `setReducedMotion(v)`, `resize()` | Se pasan directo a la escena. |
| `setSound({ active, muted })` | (Opcional, solo si la entrada tiene `sound: true`.) `active`: la sesión corre, también en intervalos y descansos, sin pausa y sin terminar. `muted`: el paciente silenció el sonido con el botón del reproductor. La actividad libera el audio en `stage.dispose()`. |

Usá como modelo:

- `valle/index.js`: el caso más simple.
- `puente/index.js`: igual al valle; la recompensa (un tramo del puente por vuelta) pasa a barra continua con más de 12 vueltas.
- `faroles/index.js`: una sola mano en lugar del personaje; un farol por vuelta (si no entran, un farol grande y una tira de luces). Lo que no usa Three.js está en `lantern-fill.js`, `clips.js` y `hand.js`.
- `bahia/index.js`: un antebrazo que gira; una boya por vuelta (con muchas, se ven solo las próximas). En la vista previa el delfín no avanza: `prepare` activa el avance. Lo que no usa Three.js está en `dolphin-state.js`, `clips.js` y `arm.js`.
- `bufanda/index.js`: una mano vista desde arriba que va del lado del pulgar al del meñique, con el antebrazo quieto; una franja de bufanda por vuelta y, con la última, el zorro se la pone (`celebrate`). La mano de apoyo de la escena se carga solo si se pide. Lo que no usa Three.js está en `thread-state.js`, `clips.js` y `arm.js`.
- `coro/index.js`: el personaje entero de perfil estricto (cámara fija del lado del codo); un pájaro en una rama suma una nota por vuelta y, con la última, todas cantan juntas. Es la única con sonido: canto en cada nota, música suave de fondo y la melodía completa al final (`melody.js`). Lo que no usa Three.js está en `bird-state.js`, `clips.js`, `sweep.js` y `melody.js`.
- `telar/index.js`: un primer plano de la mano; una vuelta es una hilera (el pulgar con el índice, el medio, el anular y el meñique) y el telar fija un punto por pinza y sube una hilera por vuelta contada; con la última sale el sol en el tapiz. Con sonido (`sound.js`): la nota de cada dedo, el telar, un vals de fondo y el amanecer final. Lo que no usa Three.js está en `row.js`, `clips.js` y `hand.js`.
- `jardin/activity.js`: un escenario compartido por dos ejercicios, con un adaptador por bloque.
- `muelle/index.js`: una actividad de generación anterior, que mueve los huesos cuadro a cuadro.

## 3. Registrar el ejercicio

En `src/exerciseAnimations.js`, agregá la entrada con el **mismo id** que tiene el ejercicio en `shared/exercises.js`:

```js
'<id-del-ejercicio>': {
  name: 'Nombre visible del ejercicio',
  speedRates,
  activity: {
    load: () => import('./activities/<actividad>/index.js'),
    title: 'Nombre de la actividad',
    intervalPrompt: 'Dejá los brazos a los costados',
    completeTitle: '¡Mirá cómo quedó …!',
    endedTitle: 'Guardamos tu recorrido. Podés descansar',
    rewardToast: '¡…!',
    rewardText: (count) => `${count} ${count === 1 ? '…' : '…'}`,
  },
},
```

Con eso ya funcionan la vista previa de la terapeuta, el reproductor del paciente y el progreso. Si la actividad tiene sonido, agregá `sound: true` a `activity`: el reproductor muestra el botón «Silenciar» y llama a `setSound` (la vista previa queda en silencio). No hace falta tocar `App.jsx` ni el servidor.

## 4. Cómo llega la configuración

La terapeuta asigna el ejercicio y define repeticiones, series, velocidad, intervalo y descanso. El paciente recibe esos valores en `configuration`.

- Los ritmos están en `speedRates` (lenta ×0,75, media ×1, rápida ×1,25). Un ejercicio con una vuelta muy corta puede tener los suyos: Desviaciones usa lenta ×0,5, porque su vuelta dura 1,6 s.
- `ExercisePlayer` aplica la velocidad **una sola vez**, al reloj del motor (`guideDriver.js`). La actividad no tiene que multiplicar por la velocidad.
- Los intervalos y descansos corren en segundos reales en `ExercisePlayer`. La actividad no los ve.

La amplitud y la permanencia de los prototipos **no** existen en el plan de Rehabita. Las actividades usan los valores de referencia de cada video. Para hacerlas configurables:

1. Agregá columnas a `plan_exercises`, en `server/db.js` y en una migración de Supabase nueva.
2. Validalas en `isValidExerciseConfiguration`.
3. Mostralas en `ExerciseConfigurationModal`.
4. Pasalas a `createActivity`.

## 5. Pruebas para repetir

1. `npm test`, `npm run lint` y `npm run build`.
2. En `src/activities/activities.test.js`, sumá la vuelta nueva: tiene que empezar y terminar en reposo, durar lo que dura el video de referencia y llegar al final del recorrido.
3. En el navegador, con una base de desarrollo aparte:

   ```sh
   DATABASE_PATH=.data/integracion-dev.sqlite npm run dev
   ```

   Usá siempre datos ficticios. Después probá:

   - **Vista previa** de la terapeuta: anima en bucle y no crea sesión. En la pestaña de red no aparece ningún `POST /api/patient/exercise-sessions`.
   - **2 series × 3 repeticiones, velocidad lenta, intervalo 2 s, descanso 15 s:** 6 vueltas, 6 recompensas y 1 descanso, sin descanso al final. La duración es S·R·T/v + S·(R−1)·I + (S−1)·D.
   - **1 × 1:** termina en el primer regreso.
   - **Otra velocidad:** cambia la duración, no el conteo.
   - **Pausar a mitad de vuelta:** no suma, y al retomar la vuelta empieza de nuevo. Pasar a segundo plano pausa solo.
   - **Salir antes:** se guardan las vueltas terminadas, no la que quedó a medias. Reabrir empieza en 0.
   - **Respuesta del paciente:** «Hice una parte» con un número distinto del que mostró la guía. La terapeuta ve los dos y la revisión queda pendiente hasta que la guarda. Recargar no cambia nada.
   - **Pantallas:** en celular (375 px), tablet (768 px) y escritorio, las consignas y los botones quedan debajo de la escena y no tapan brazos ni manos.
   - **Personaje:** se ve desde el ángulo que muestra el movimiento. Por ejemplo, el jardín A se ve de espaldas porque las manos van a la espalda.

## Actividades integradas

| Ejercicio (id) | Actividad | Carpeta |
|---|---|---|
| `hombro-elevacion-hacia-adelante` | El valle de los globos | `valle/` |
| `hombro-elevacion-laterales` | El puente de colores | `puente/` |
| `hombro-rotacion-interna` | El jardín · La flor escondida | `jardin/` (flores) |
| `hombro-rotacion-externa` | El jardín · El vuelo de las alas | `jardin/` (mariposas) |
| `hombro-extension` | El muelle de las luciérnagas | `muelle/` |
| `mano-puños` | La noche de los faroles | `faroles/` |
| `antebrazo-pronosupinacion` | La bahía de los delfines | `bahia/` |
| `muneca-desviaciones` | La bufanda del zorro | `bufanda/` |
| `codo-flexoextension` | El coro del amanecer | `coro/` |
| `mano-prensiones` | El telar del sol | `telar/` |

El cielo del puente queda fijo en «amanecer»: el plan de Rehabita no tiene ese dato, igual que la amplitud y la permanencia. Por lo mismo, los faroles muestran siempre la mano derecha, el recorrido completo, la permanencia del video (1,3 s) y el color ámbar, y la bahía muestra siempre el antebrazo derecho, el recorrido completo (palma abajo → palma arriba) y la permanencia de la ficha (0,7 s). La bufanda muestra siempre la muñeca derecha, el antebrazo apoyado (sin mano de apoyo), el recorrido de la ficha (15° hacia el pulgar y 25° hacia el meñique), la permanencia de la ficha (0,3 s) y la lana mostaza y roja. Como `ExercisePlayer` no le avisa a la actividad cuándo empieza el descanso entre series, el zorro no se prueba la bufanda en ese momento, como sí hace en el prototipo. El coro muestra siempre el codo derecho, el recorrido base de la ficha (de 10° a 140° de flexión) y la permanencia de la ficha (0,8 s); la melodía final suena sola con la última nota (en el prototipo se ofrecía después de guardar) y se corta con «Silenciar» o al salir. El telar muestra siempre la mano derecha, los cuatro dedos en orden (índice, medio, anular y meñique), el contacto completo y la permanencia de la ficha (0,5 s): una vuelta es una hilera de 8 s a 1×. El plan de Rehabita no tiene dedos ni rangos por pareja, así que la lista de dedos, los rangos parciales y las dos manos del prototipo no están.
