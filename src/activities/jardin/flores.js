// Hombro · Rotación interna · «La flor escondida» (recorrido A del jardín).
import characterUrl from './personaje-flores.glb?url'
import { createJardinActivity, cycleSecondsFor } from './activity.js'

export const cycleSeconds = cycleSecondsFor('A')
export const createActivity = createJardinActivity('A', characterUrl)
