// Cómo se muestra cada ejercicio. Un ejercicio con «activity» usa una actividad 3D
// (src/activities/<carpeta>/); si no, se reproduce «videoSrc».
// speedRates se aplica una sola vez: al video (playbackRate) o al reloj de la actividad.
// activity.cycleSeconds: lo que dura una vuelta a velocidad media (el mismo valor que exporta la
// actividad; lo usa el formulario para avisar si entran las preguntas de estimulación cognitiva).
const speedRates = Object.freeze({
  lenta: 0.75,
  media: 1,
  rápida: 1.25,
})
// La vuelta de las desviaciones de muñeca es la más corta (1,6 s a velocidad media): con ×0,75
// quedaba en 2,1 s y no se sentía lenta. En «lenta» va a la mitad (3,2 s por vuelta).
const wristDeviationSpeedRates = Object.freeze({ ...speedRates, lenta: 0.5 })

export const exerciseAnimations = {
  'hombro-elevacion-hacia-adelante': {
    name: 'Elevación hacia adelante de hombros',
    videoSrc: '/videos/ejercicios/elevacion-hacia-adelante-hombros.mp4',
    speedRates,
    activity: {
      load: () => import('./activities/valle/index.js'),
      cycleSeconds: 4.5,
      title: 'El valle de los globos',
      intro: 'Hoy vamos a llenar el cielo de globos',
      intervalPrompt: 'Dejá los brazos a los costados',
      completeTitle: '¡Mirá cómo quedó el valle!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Despegó!',
      rewardText: (count) => `${count} ${count === 1 ? 'globo' : 'globos'} en vuelo`,
    },
  },
  'hombro-elevacion-laterales': {
    name: 'Elevación hacia los laterales de hombros',
    speedRates,
    activity: {
      load: () => import('./activities/puente/index.js'),
      cycleSeconds: 6.5,
      title: 'El puente de colores',
      intro: 'El zorro quiere volver a casa. ¿Le armamos un puente?',
      intervalPrompt: 'Dejá los brazos a los costados',
      completeTitle: '¡El zorro llegó a casa!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Un tramo más!',
      rewardText: (count) => `${count} ${count === 1 ? 'tramo pintado' : 'tramos pintados'}`,
    },
  },
  'hombro-rotacion-interna': {
    name: 'Rotación interna de hombros',
    speedRates,
    activity: {
      load: () => import('./activities/jardin/flores.js'),
      cycleSeconds: 4.5,
      title: 'El jardín de las mariposas · La flor escondida',
      intervalPrompt: 'Dejá los brazos a los costados',
      completeTitle: '¡Mirá cómo quedó tu jardín!',
      endedTitle: 'Guardamos tu jardín. Podés descansar',
      rewardToast: '¡Se abrió una flor!',
      rewardText: (count) => `${count} ${count === 1 ? 'flor abierta' : 'flores abiertas'}`,
    },
  },
  'hombro-rotacion-externa': {
    name: 'Rotación externa de hombros',
    speedRates,
    activity: {
      load: () => import('./activities/jardin/mariposas.js'),
      cycleSeconds: 5,
      title: 'El jardín de las mariposas · El vuelo de las alas',
      intervalPrompt: 'Dejá los brazos a los costados',
      completeTitle: '¡Mirá cómo quedó tu jardín!',
      endedTitle: 'Guardamos tu jardín. Podés descansar',
      rewardToast: '¡Llegó una mariposa!',
      rewardText: (count) => `${count} ${count === 1 ? 'mariposa' : 'mariposas'}`,
    },
  },
  'hombro-extension': {
    name: 'Extensión de hombros',
    speedRates,
    activity: {
      load: () => import('./activities/muelle/index.js'),
      cycleSeconds: 3.4,
      title: 'El muelle de las luciérnagas',
      intervalPrompt: 'Dejá los brazos a los costados',
      completeTitle: '¡El camino está iluminado!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Se encendió un farol!',
      rewardText: (count) => `${count} ${count === 1 ? 'farol encendido' : 'faroles encendidos'}`,
    },
  },
  'mano-puños': {
    name: 'Puños',
    speedRates,
    activity: {
      load: () => import('./activities/faroles/index.js'),
      cycleSeconds: 4,
      title: 'La noche de los faroles',
      intro: 'Cae la noche sobre el lago. ¿Encendemos los faroles?',
      intervalPrompt: 'Cerrá la mano suavemente',
      completeTitle: '¡El lago se llenó de luces!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Una luz más!',
      rewardText: (count) => `${count} ${count === 1 ? 'farol encendido' : 'faroles encendidos'}`,
    },
  },
  'antebrazo-pronosupinacion': {
    name: 'Pronosupinación',
    speedRates,
    activity: {
      load: () => import('./activities/bahia/index.js'),
      cycleSeconds: 2.5,
      title: 'La bahía de los delfines',
      intro: 'Un delfín busca a su grupo. ¿Lo acompañamos por la bahía?',
      intervalPrompt: 'Empezá con la palma hacia abajo',
      completeTitle: '¡El delfín encontró a su grupo!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Una boya más!',
      rewardText: (count) => `${count} ${count === 1 ? 'boya alcanzada' : 'boyas alcanzadas'}`,
    },
  },
  'muneca-desviaciones': {
    name: 'Desviaciones',
    speedRates: wristDeviationSpeedRates,
    activity: {
      load: () => import('./activities/bufanda/index.js'),
      cycleSeconds: 1.6,
      title: 'La bufanda del zorro',
      intro: 'Empezó a nevar. ¿Le tejemos una bufanda al zorro?',
      intervalPrompt: 'Empezá del lado del pulgar',
      completeTitle: '¡Listo para salir a la nieve!',
      endedTitle: 'Guardamos lo que tejimos. Podés descansar',
      rewardToast: '¡Una franja más!',
      rewardText: (count) => `${count} ${count === 1 ? 'franja tejida' : 'franjas tejidas'}`,
    },
  },
  'codo-flexoextension': {
    name: 'Flexoextensión',
    speedRates,
    activity: {
      load: () => import('./activities/coro/index.js'),
      cycleSeconds: 3.2,
      title: 'El coro del amanecer',
      intro: 'Ya sale el sol. ¿Hacemos cantar al bosque?',
      intervalPrompt: 'Dejá el brazo al costado',
      completeTitle: '¡El bosque ya canta!',
      endedTitle: 'Guardamos tu recorrido. Podés descansar',
      rewardToast: '¡Una nota más!',
      rewardText: (count) => `${count} ${count === 1 ? 'nota' : 'notas'} en el coro`,
      // Con sonido: canto del pájaro en cada nota, música suave de fondo y botón para silenciar.
      sound: true,
    },
  },
  'mano-prensiones': {
    name: 'Prensiones',
    speedRates,
    activity: {
      load: () => import('./activities/telar/index.js'),
      cycleSeconds: 8,
      title: 'El telar del sol',
      intro: '¿Tejemos un amanecer punto por punto?',
      intervalPrompt: 'Dejá la mano suelta',
      completeTitle: '¡Salió el sol en tu tapiz!',
      endedTitle: 'Guardamos tu tejido. Podés descansar',
      rewardToast: '¡Una hilera más!',
      rewardText: (count) => `${count} ${count === 1 ? 'hilera tejida' : 'hileras tejidas'}`,
      // Con sonido: la nota de cada dedo, el telar, un vals suave de fondo y botón para silenciar.
      sound: true,
    },
  },
}
