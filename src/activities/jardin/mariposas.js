// Hombro · Rotación externa · «El vuelo de las alas» (recorrido B del jardín).
import characterUrl from './personaje-mariposas.glb?url'
import { createJardinActivity, cycleSecondsFor } from './activity.js'

export const cycleSeconds = cycleSecondsFor('B')
export const createActivity = createJardinActivity('B', characterUrl)
