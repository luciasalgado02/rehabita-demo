import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Pause, Play, Square, Volume2, VolumeX } from 'lucide-react'
import { apiRequest } from './api'
import { closeActivityInterval, getActivityMilliseconds } from './exerciseActivity'
import {
  advanceExercisePlayback,
  advanceExerciseWait,
  createExercisePlaybackState,
  shouldSetPlaybackPaused,
} from './exercisePlayback'
import { exerciseAnimations } from './exerciseAnimations'
import {
  advanceCognitiveQuestionTimer,
  COGNITIVE_QUESTION_DURATION_SECONDS,
  createCognitiveQuestionSchedule,
  selectCognitiveQuestions,
} from '../shared/cognitive-stimulation'

// La escena 3D (Three.js y el personaje) se descarga solo al abrir un ejercicio que la usa.
const ActivityStage = lazy(() => import('./activities/ActivityStage'))
const WAIT_TICK_MILLISECONDS = 100
const REWARD_TOAST_MILLISECONDS = 1500
// Las actividades con sonido recuerdan, en este equipo, si el paciente lo silenció.
const SOUND_MUTED_KEY = 'rehabita:activity-sound-muted'
function readSoundMuted() {
  try {
    return window.localStorage.getItem(SOUND_MUTED_KEY) === '1'
  } catch {
    return false
  }
}
function saveSoundMuted(muted) {
  try {
    window.localStorage.setItem(SOUND_MUTED_KEY, muted ? '1' : '0')
  } catch {
    // Sin almacenamiento: vale solo para esta sesión.
  }
}

export default function ExercisePlayer({ exercise, configuration, preview = false, onBack, onFinish }) {
  const animation = exerciseAnimations[exercise.id]
  const activity = animation.activity
  const isSession = Boolean(configuration) && !preview
  const speedRate = animation.speedRates[configuration?.speed] || 1
  const [progress, setProgress] = useState(createExercisePlaybackState)
  const [isPaused, setIsPaused] = useState(false)
  const [playbackError, setPlaybackError] = useState('')
  const [sessionId, setSessionId] = useState(null)
  const [isSessionLoading, setIsSessionLoading] = useState(isSession)
  const [, setIsVideoPlaying] = useState(false)
  const [cognitiveQuestion, setCognitiveQuestion] = useState(null)
  const [isQuestionDismissing, setIsQuestionDismissing] = useState(false)
  const [isActivityReady, setIsActivityReady] = useState(false)
  const [rewardToast, setRewardToast] = useState(null)
  const [endedEarly, setEndedEarly] = useState(false)
  const [isSoundMuted, setIsSoundMuted] = useState(readSoundMuted)
  const videoRef = useRef(null)
  const videoEndedRef = useRef(false)
  const progressRef = useRef(progress)
  const isPausedRef = useRef(isPaused)
  const completedCycleKeysRef = useRef(new Set())
  const sessionIdRef = useRef(null)
  const accumulatedActivityRef = useRef(0)
  const playbackStartedAtRef = useRef(null)
  const sessionWriteQueueRef = useRef(Promise.resolve())
  const sessionCreationPromiseRef = useRef(null)
  const sessionEffectIdRef = useRef(0)
  const persistProgressRef = useRef(null)
  const mountedRef = useRef(true)
  const cognitiveScheduleRef = useRef(null)
  const cognitiveNextIndexRef = useRef(0)
  const cognitiveQuestionRef = useRef(null)
  // Segundos que la terapeuta eligió para cada pregunta de este ejercicio (30 s si no hay dato).
  const cognitiveQuestionSeconds = configuration?.cognitiveStimulation?.questionSeconds || COGNITIVE_QUESTION_DURATION_SECONDS
  const cognitiveQuestionRemainingRef = useRef(cognitiveQuestionSeconds * 1000)
  const cognitiveQuestionIdRef = useRef(0)
  const cognitiveQuestionDismissalRef = useRef(null)
  const rewardToastTimerRef = useRef(null)
  const isCognitiveQuestionVisible = !isPaused && !endedEarly &&
    (progress.phase === 'playing' || progress.phase === 'interval' || progress.phase === 'rest')

  useEffect(() => {
    isPausedRef.current = isPaused
  }, [isPaused])

  const persistProgress = useCallback((state = progressRef.current, ended = false, closePlayback = false) => {
    const currentTime = performance.now()
    if (closePlayback) {
      const closedInterval = closeActivityInterval(
        accumulatedActivityRef.current,
        playbackStartedAtRef.current,
        currentTime
      )
      accumulatedActivityRef.current = closedInterval.accumulatedMilliseconds
      playbackStartedAtRef.current = closedInterval.playbackStartedAt
    }
    const activeMilliseconds = getActivityMilliseconds(
      accumulatedActivityRef.current,
      playbackStartedAtRef.current,
      currentTime
    )
    const completed = state.phase === 'complete'
    const request = {
      completedRepetitions: state.completedRepetitions,
      completedSeries: Math.floor(state.completedRepetitions / configuration.repetitions),
      activeSeconds: Math.floor(activeMilliseconds / 1000),
      completed,
      ended: ended || completed,
    }
    const id = sessionIdRef.current
    if (!id) return Promise.resolve()

    const save = sessionWriteQueueRef.current.catch(() => {}).then(() =>
      apiRequest(`/api/patient/exercise-sessions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: request,
      })
    )
    sessionWriteQueueRef.current = save
    save.catch((requestError) => {
      if (mountedRef.current) setPlaybackError(requestError.message)
    })
    return save
  }, [configuration])

  useEffect(() => {
    persistProgressRef.current = persistProgress
  }, [persistProgress])

  useEffect(() => {
    mountedRef.current = true
    if (!isSession) return undefined

    let active = true
    const effectId = ++sessionEffectIdRef.current
    sessionCreationPromiseRef.current ||= apiRequest('/api/patient/exercise-sessions', {
      method: 'POST',
      body: { exerciseId: exercise.id },
    }).then(({ session }) => session)
    sessionCreationPromiseRef.current
      .then((session) => {
        if (!active) {
          if (sessionEffectIdRef.current === effectId) {
            return apiRequest(`/api/patient/exercise-sessions/${encodeURIComponent(session.id)}`, {
              method: 'PATCH',
              body: {
                completedRepetitions: 0,
                completedSeries: 0,
                activeSeconds: 0,
                completed: false,
                ended: true,
              },
            })
          }
          return undefined
        }
        sessionIdRef.current = session.id
        setSessionId(session.id)
        setIsSessionLoading(false)
        return undefined
      })
      .catch((requestError) => {
        if (active) {
          setPlaybackError(requestError.message)
          setIsPaused(true)
          setIsSessionLoading(false)
        }
      })
    return () => { active = false }
  }, [isSession, exercise.id])

  useEffect(() => {
    if (activity || !isSession || !sessionId) return undefined
    if (progress.phase !== 'playing' || isPaused) return undefined
    const video = videoRef.current
    if (!video) return undefined
    video.playbackRate = speedRate
    const playRequest = video.play()
    playRequest?.catch(() => {
      setPlaybackError('No se pudo iniciar el video. Presioná Reanudar para volver a intentar.')
      setIsPaused(true)
    })
    return undefined
  }, [activity, isSession, isPaused, progress.phase, progress.repetition, progress.series, sessionId, speedRate])

  // Descansos entre series e intervalos entre repeticiones: segundos reales, solo sin pausa.
  useEffect(() => {
    if ((progress.phase !== 'rest' && progress.phase !== 'interval') || isPaused) return undefined
    let lastTick = performance.now()
    const timerId = window.setInterval(() => {
      const now = performance.now()
      const previous = progressRef.current
      const next = advanceExerciseWait(previous, (now - lastTick) / 1000)
      lastTick = now
      progressRef.current = next
      if (next.phase !== previous.phase || Math.ceil(next.remainingSeconds) !== Math.ceil(previous.remainingSeconds)) {
        setProgress(next)
      }
    }, WAIT_TICK_MILLISECONDS)
    return () => window.clearInterval(timerId)
  }, [isPaused, progress.phase])

  useEffect(() => {
    if (!sessionId || !isSession || progress.phase !== 'playing' || isPaused) return undefined
    const timerId = window.setInterval(() => {
      if (playbackStartedAtRef.current !== null) {
        void persistProgressRef.current?.().catch(() => {})
      }
    }, 3000)
    return () => window.clearInterval(timerId)
  }, [isSession, isPaused, progress.phase, sessionId])

  useEffect(() => {
    // La pregunta queda a la vista sin cortes (también en los intervalos y el descanso) y su tiempo
    // corre mientras se ve; en la pausa se oculta y conserva lo que le falta.
    if (!cognitiveQuestion || isQuestionDismissing || !isCognitiveQuestionVisible) return undefined
    let lastTick = performance.now()
    const timerId = window.setInterval(() => {
      const now = performance.now()
      cognitiveQuestionRemainingRef.current = advanceCognitiveQuestionTimer(
        cognitiveQuestionRemainingRef.current,
        now - lastTick,
        true
      )
      lastTick = now
      if (cognitiveQuestionRemainingRef.current <= 0) {
        setIsQuestionDismissing(true)
        window.clearInterval(timerId)
        cognitiveQuestionDismissalRef.current = window.setTimeout(() => {
          cognitiveQuestionRef.current = null
          cognitiveQuestionDismissalRef.current = null
          setCognitiveQuestion(null)
          setIsQuestionDismissing(false)
        }, 220)
      }
    }, 100)
    return () => window.clearInterval(timerId)
  }, [cognitiveQuestion, isCognitiveQuestionVisible, isQuestionDismissing])

  useEffect(() => () => {
    mountedRef.current = false
    if (cognitiveQuestionDismissalRef.current !== null) {
      window.clearTimeout(cognitiveQuestionDismissalRef.current)
    }
    if (rewardToastTimerRef.current !== null) window.clearTimeout(rewardToastTimerRef.current)
    if (videoRef.current) videoRef.current.pause()
    if (sessionIdRef.current) {
      void persistProgressRef.current?.(progressRef.current, true, true).catch(() => {})
    }
  }, [])

  const pause = useCallback(() => {
    if (progressRef.current.phase === 'playing') videoRef.current?.pause()
    if (activity && !isPausedRef.current && sessionIdRef.current) {
      void persistProgressRef.current?.(progressRef.current, false, true).catch(() => {})
    }
    setIsPaused(true)
  }, [activity])

  // Una pestaña o aplicación en segundo plano no avanza la guía ni suma progreso.
  useEffect(() => {
    if (!isSession) return undefined
    const handleVisibilityChange = () => {
      if (document.hidden && progressRef.current.phase !== 'complete') pause()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [isSession, pause])

  const resume = () => {
    setPlaybackError('')
    setIsPaused(false)
  }

  const exitExercise = async () => {
    videoRef.current?.pause()
    try {
      await persistProgress(progressRef.current, true, true)
      onBack()
    } catch {
      return
    }
  }

  const finishExercise = async () => {
    videoRef.current?.pause()
    const finished = progressRef.current.phase === 'complete' || endedEarly
    try {
      await persistProgress(progressRef.current, true, true)
      // Salir antes: se conservan las vueltas terminadas y se ofrece la pregunta final.
      if (!finished && sessionIdRef.current) {
        setEndedEarly(true)
        setIsPaused(false)
        return
      }
      onFinish()
    } catch {
      return
    }
  }

  const submitPatientReport = async (answer, repetitions) => {
    await sessionWriteQueueRef.current.catch(() => {})
    await apiRequest(`/api/patient/exercise-sessions/${encodeURIComponent(sessionIdRef.current)}/report`, {
      method: 'PUT',
      body: repetitions === null ? { answer } : { answer, repetitions },
    })
  }

  const handleVideoPlay = () => {
    videoEndedRef.current = false
    if (playbackStartedAtRef.current === null) playbackStartedAtRef.current = performance.now()
  }

  const handleVideoPlaying = () => {
    handleVideoPlay()
    setIsVideoPlaying(true)
  }

  const handleVideoPause = (event) => {
    setIsVideoPlaying(false)
    if (!shouldSetPlaybackPaused(progressRef.current, event.currentTarget.ended)) return
    setIsPaused(true)
    void persistProgressRef.current?.(progressRef.current, false, true).catch(() => {})
  }

  const handleVideoWaiting = () => {
    setIsVideoPlaying(false)
    if (progressRef.current.phase !== 'playing') return
    void persistProgressRef.current?.(progressRef.current, false, true).catch(() => {})
  }

  // Tiempo de actividad de la guía 3D: igual que con el video, solo mientras se mueve.
  const handleActivityPlayingChange = (isPlaying) => {
    setIsVideoPlaying(isPlaying)
    if (isPlaying) {
      if (playbackStartedAtRef.current === null) playbackStartedAtRef.current = performance.now()
      return
    }
    const closedInterval = closeActivityInterval(
      accumulatedActivityRef.current,
      playbackStartedAtRef.current,
      performance.now()
    )
    accumulatedActivityRef.current = closedInterval.accumulatedMilliseconds
    playbackStartedAtRef.current = closedInterval.playbackStartedAt
  }

  // Tanda de preguntas de este ejercicio: la cantidad que eligió la terapeuta, en momentos al azar
  // repartidos entre las repeticiones y sin repetir preguntas. Se arma una vez por entrada al ejercicio.
  const initializeCognitiveSchedule = (cycleSeconds) => {
    const cognitive = configuration?.cognitiveStimulation
    if (!cognitive?.enabled || cognitiveScheduleRef.current !== null) return
    const repetitionSeconds = Number.isFinite(cycleSeconds) && cycleSeconds > 0 ? cycleSeconds / speedRate : 0
    const moments = createCognitiveQuestionSchedule(configuration, cognitive.questionCount, Math.random, repetitionSeconds, cognitiveQuestionSeconds)
    const questions = selectCognitiveQuestions(moments.length)
    cognitiveScheduleRef.current = moments.map((completedRepetitions, index) => ({
      completedRepetitions,
      question: questions[index],
    }))
    cognitiveNextIndexRef.current = 0
  }

  const showRewardToast = () => {
    if (!activity?.rewardToast) return
    if (rewardToastTimerRef.current !== null) window.clearTimeout(rewardToastTimerRef.current)
    setRewardToast({ id: Date.now(), text: activity.rewardToast })
    rewardToastTimerRef.current = window.setTimeout(() => {
      rewardToastTimerRef.current = null
      setRewardToast(null)
    }, REWARD_TOAST_MILLISECONDS)
  }

  // Fin del regreso completo de una vuelta (video «ended» o aviso de la actividad 3D).
  // Cada serie y repetición se cuenta una sola vez, aunque el aviso llegue repetido.
  const completeCycle = () => {
    const current = progressRef.current
    if (current.phase !== 'playing' || endedEarly) return
    const cycleKey = `${current.series}-${current.repetition}`
    if (completedCycleKeysRef.current.has(cycleKey)) return
    completedCycleKeysRef.current.add(cycleKey)
    setIsVideoPlaying(false)
    const next = advanceExercisePlayback(current, configuration)
    progressRef.current = next
    setProgress(next)
    showRewardToast()
    if (next.phase === 'complete') {
      if (cognitiveQuestionDismissalRef.current !== null) {
        window.clearTimeout(cognitiveQuestionDismissalRef.current)
        cognitiveQuestionDismissalRef.current = null
      }
      cognitiveQuestionRef.current = null
      setCognitiveQuestion(null)
      setIsQuestionDismissing(false)
    } else {
      // Una pregunta por vez: si la anterior sigue a la vista, la siguiente espera al próximo cambio
      // de repetición.
      const scheduledPrompt = cognitiveScheduleRef.current?.[cognitiveNextIndexRef.current]
      if (scheduledPrompt && scheduledPrompt.completedRepetitions <= next.completedRepetitions &&
        !cognitiveQuestionRef.current) {
        cognitiveNextIndexRef.current += 1
        if (cognitiveQuestionDismissalRef.current !== null) {
          window.clearTimeout(cognitiveQuestionDismissalRef.current)
          cognitiveQuestionDismissalRef.current = null
        }
        const question = { id: ++cognitiveQuestionIdRef.current, text: scheduledPrompt.question }
        cognitiveQuestionRef.current = question
        cognitiveQuestionRemainingRef.current = cognitiveQuestionSeconds * 1000
        setCognitiveQuestion(question)
        setIsQuestionDismissing(false)
      }
    }
    void persistProgressRef.current?.(next, next.phase === 'complete', true).catch(() => {})
  }

  const handleVideoEnded = () => {
    if (videoEndedRef.current || progressRef.current.phase !== 'playing') return
    videoEndedRef.current = true
    completeCycle()
  }

  const handleActivityError = (message) => {
    setPlaybackError(message)
    setIsPaused(true)
  }

  if (!isSession) {
    const message = preview
      ? 'Vista previa: no crea una sesión ni modifica el historial del paciente.'
      : 'Este ejercicio todavía no tiene parámetros configurados por tu terapeuta.'
    return (
      <div className="exercise-detail-view">
        <button type="button" className="guest-back" onClick={onBack}>← {preview ? 'Volver a la planificación' : 'Volver a categorías'}</button>
        <section className="exercise-detail-card exercise-player-card">
          <p className="eyebrow">{preview ? 'VISTA PREVIA' : 'EJERCICIO'}</p>
          <h1>{animation.name}</h1>
          {activity && <p className="exercise-activity-title">{activity.title}</p>}
          <p className="exercise-detail-message">{message}</p>
          {activity ? (
            <>
              <div className="exercise-player-video-wrap exercise-activity-wrap">
                <Suspense fallback={<p className="exercise-activity-loading" role="status">Cargando la animación…</p>}>
                  <ActivityStage
                    load={activity.load}
                    mode="preview"
                    running={isActivityReady && !isPaused}
                    speedRate={speedRate}
                    ariaLabel={`Vista previa de ${animation.name}: ${activity.title}`}
                    onReady={() => setIsActivityReady(true)}
                    onError={handleActivityError}
                  />
                </Suspense>
              </div>
              <p className={isActivityReady && !isPaused ? 'exercise-activity-prompt is-idle' : 'exercise-activity-prompt'} aria-live="polite">
                {!isActivityReady ? 'Preparando la animación…' : isPaused ? 'Vista previa en pausa' : ' '}
              </p>
              <div className="exercise-player-actions">
                <button type="button" className="primary-button" onClick={() => setIsPaused((value) => !value)} disabled={!isActivityReady}>
                  {isPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                  {isPaused ? 'Reanudar' : 'Pausar'}
                </button>
              </div>
            </>
          ) : (
            <div className="exercise-preview-wrap">
              <video
                className="exercise-preview-video"
                src={animation.videoSrc}
                controls
                playsInline
                preload="metadata"
                aria-label={`Vista previa de ${animation.name}`}
                onError={() => setPlaybackError('No se pudo cargar el video. Verificá que el archivo MP4 esté en public/videos/ejercicios/.')}
              />
            </div>
          )}
          {playbackError && <p className="form-message error-message" role="alert">{playbackError}</p>}
        </section>
      </div>
    )
  }

  const totalRepetitions = configuration.repetitions * configuration.series
  const progressPercent = Math.round(progress.completedRepetitions / totalRepetitions * 100)
  const isFinished = progress.phase === 'complete' || endedEarly
  const isWaiting = progress.phase === 'rest' || progress.phase === 'interval'
  const waitSeconds = Math.ceil(progress.remainingSeconds)
  const activityRunning = isActivityReady && Boolean(sessionId) && progress.phase === 'playing' && !isPaused && !endedEarly
  // La música de fondo sigue la sesión (también en intervalos y descansos) y se apaga en pausa y al final.
  const activitySound = activity?.sound
    ? { active: isActivityReady && Boolean(sessionId) && !isPaused && !isFinished, muted: isSoundMuted }
    : null
  const toggleSound = () => {
    setIsSoundMuted((value) => {
      saveSoundMuted(!value)
      return !value
    })
  }
  const activityStatus = !isActivityReady
    ? 'Preparando la animación…'
    : progress.phase === 'complete'
      ? activity?.completeTitle
      : endedEarly
        ? activity?.endedTitle
        : isPaused
          ? 'Descansá. Retomá cuando quieras'
          : progress.phase === 'rest'
            ? `Descansá un momento · La serie ${progress.series + 1} de ${configuration.series} empieza sola en ${waitSeconds} s`
            : progress.phase === 'interval'
              ? `${activity?.intervalPrompt} · La próxima repetición empieza en ${waitSeconds} s`
              : ''

  return (
    <div className="exercise-detail-view exercise-player-view">
      <button type="button" className="guest-back" onClick={exitExercise}>← Volver a categorías</button>
      <section className="exercise-detail-card exercise-player-card" aria-labelledby="exercise-player-title">
        <p className="eyebrow">EJERCICIO ASIGNADO</p>
        <h1 id="exercise-player-title">{animation.name}</h1>
        {activity && <p className="exercise-activity-title">{activity.title}</p>}
        {activity ? (
          <>
            <div className="exercise-player-video-wrap exercise-activity-wrap">
              <Suspense fallback={<p className="exercise-activity-loading" role="status">Cargando la animación…</p>}>
                <ActivityStage
                  load={activity.load}
                  mode="session"
                  cycleKey={`${progress.series}-${progress.repetition}`}
                  running={activityRunning}
                  speedRate={speedRate}
                  totalCycles={totalRepetitions}
                  sound={activitySound}
                  ariaLabel={`${animation.name}: ${activity.title}`}
                  onReady={({ cycleSeconds }) => {
                    initializeCognitiveSchedule(cycleSeconds)
                    setIsActivityReady(true)
                  }}
                  onPlayingChange={handleActivityPlayingChange}
                  onCycleComplete={completeCycle}
                  onError={handleActivityError}
                />
              </Suspense>
              {rewardToast && <p key={rewardToast.id} className="exercise-reward-toast" role="status">{rewardToast.text}</p>}
            </div>
            {/* Durante el movimiento no se muestran consignas: cambiaban varias veces por vuelta y no se
                llegaban a leer. Solo quedan los avisos lentos (intervalo, descanso, pausa y final). */}
            <p className={`exercise-activity-prompt${isWaiting || isPaused ? ' is-waiting' : ''}${activityStatus ? '' : ' is-idle'}`} aria-live="polite">
              {activityStatus || ' '}
            </p>
          </>
        ) : (
          <div className="exercise-player-video-wrap">
            {isWaiting && (
              <div className="exercise-rest-overlay" role="status" aria-live="polite">
                <p>{progress.phase === 'rest' ? 'Descanso entre series' : 'Próxima repetición'}</p>
                <strong>{waitSeconds}</strong>
                <span>segundos</span>
              </div>
            )}
            {progress.phase === 'complete' ? (
              <div className="exercise-complete-state" role="status">
                <CheckCircle2 aria-hidden="true" />
                <h2>¡Ejercicio completado!</h2>
                <p>Completaste las {configuration.series} series.</p>
              </div>
            ) : (
              <video
                key={`${progress.series}-${progress.repetition}`}
                ref={videoRef}
                className={progress.phase === 'rest' ? 'exercise-player-video is-resting' : 'exercise-player-video'}
                src={animation.videoSrc}
                muted
                playsInline
                preload="auto"
                onLoadedMetadata={(event) => initializeCognitiveSchedule(event.currentTarget.duration)}
                onPlay={handleVideoPlay}
                onPlaying={handleVideoPlaying}
                onPause={handleVideoPause}
                onWaiting={handleVideoWaiting}
                onEnded={handleVideoEnded}
                onError={() => {
                  setPlaybackError('No se pudo cargar el video. Verificá que el archivo MP4 esté en public/videos/ejercicios/.')
                  setIsPaused(true)
                }}
                aria-label={`Video de ${animation.name}`}
              />
            )}
          </div>
        )}

        {cognitiveQuestion && isCognitiveQuestionVisible && (
          <aside
            className={`cognitive-question-card${isQuestionDismissing ? ' is-dismissing' : ''}`}
            role="status"
            aria-live="polite"
          >
            <p>Un momento para pensar</p>
            <strong key={cognitiveQuestion.id}>{cognitiveQuestion.text}</strong>
            <span>Podés responder en voz alta.</span>
          </aside>
        )}

        <div className="exercise-player-progress">
          <div className="exercise-player-counters" aria-live="polite">
            <strong>Serie {progress.series} de {configuration.series}</strong>
            <strong>Repetición {progress.repetition} de {configuration.repetitions}</strong>
            {activity?.rewardText && <strong>{activity.rewardText(progress.completedRepetitions)}</strong>}
          </div>
          <div
            className="exercise-progress-track"
            role="progressbar"
            aria-label="Progreso del ejercicio"
            aria-valuemin="0"
            aria-valuemax={totalRepetitions}
            aria-valuenow={progress.completedRepetitions}
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <p>{progress.completedRepetitions} de {totalRepetitions} repeticiones completadas</p>
        </div>

        {playbackError && <p className="form-message error-message" role="alert">{playbackError}</p>}
        {isFinished && sessionId && (
          <PatientReportCard maxRepetitions={totalRepetitions} onSubmit={submitPatientReport} />
        )}
        <div className="exercise-player-actions">
          {activity?.sound && (
            <button
              type="button"
              className="exercise-sound-button"
              onClick={toggleSound}
              aria-pressed={isSoundMuted}
              aria-label={isSoundMuted ? 'Activar el sonido' : 'Silenciar el sonido'}
            >
              {isSoundMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              {isSoundMuted ? 'Activar sonido' : 'Silenciar'}
            </button>
          )}
          {!isFinished && (
            <button type="button" className="primary-button" onClick={isPaused ? resume : pause} disabled={!sessionId}>
              {isPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
              {isPaused ? 'Reanudar' : 'Pausar'}
            </button>
          )}
          <button type="button" className="exercise-finish-button" onClick={finishExercise} disabled={isSessionLoading}>
            <Square aria-hidden="true" />
            {isFinished ? 'Volver a mis ejercicios' : 'Finalizar ejercicio'}
          </button>
        </div>
        {isSessionLoading && <p className="exercise-session-status" role="status">Preparando el registro de la sesión…</p>}
        <aside className="guest-note exercise-safety-notice" aria-label="Aviso de seguridad">
          <div>
            <span aria-hidden="true">!</span>
            <strong>Si un movimiento resulta incómodo</strong>
            <p>Detené el ejercicio y descansá. No fuerces el cuerpo ni continúes si sentís dolor, mareo o falta de aire.</p>
            <p>Para retomar, esperá a sentirte bien y hacé el movimiento más despacio. Si la molestia continúa, hablá con tu terapeuta.</p>
          </div>
        </aside>
      </section>
    </div>
  )
}

// Pregunta opcional al terminar. Se guarda aparte de lo que mostró la guía: la terapeuta
// ve los dos valores y decide después.
function PatientReportCard({ maxRepetitions, onSubmit }) {
  const [status, setStatus] = useState('idle')
  const [count, setCount] = useState('')
  const [error, setError] = useState('')

  const send = async (answer, repetitions = null) => {
    setError('')
    setStatus('sending')
    try {
      await onSubmit(answer, repetitions)
      setStatus(answer === 'omitido' ? 'skipped' : 'sent')
    } catch (requestError) {
      setError(requestError.message)
      setStatus(answer === 'parte' ? 'parte' : 'idle')
    }
  }

  if (status === 'skipped') {
    return <p className="patient-report-thanks" role="status">Listo. Podés volver a tus ejercicios cuando quieras.</p>
  }
  if (status === 'sent') {
    return <p className="patient-report-thanks" role="status">Gracias. Tu terapeuta va a ver tu respuesta.</p>
  }
  const sending = status === 'sending'
  return (
    <section className="patient-report-card" aria-labelledby="patient-report-title">
      <h2 id="patient-report-title">¿Pudiste hacer el ejercicio?</h2>
      <p>Es opcional. Tu respuesta se guarda aparte de lo que mostró la guía.</p>
      <div className="patient-report-options">
        <button type="button" onClick={() => send('todo')} disabled={sending}>Sí, todo</button>
        <button type="button" onClick={() => setStatus('parte')} disabled={sending} aria-pressed={status === 'parte'}>Hice una parte</button>
        <button type="button" onClick={() => send('nada')} disabled={sending}>No lo hice</button>
        <button type="button" onClick={() => send('omitido')} disabled={sending}>Omitir</button>
      </div>
      {status === 'parte' && (
        <form
          className="patient-report-count"
          onSubmit={(event) => {
            event.preventDefault()
            send('parte', count === '' ? null : Number(count))
          }}
        >
          <label>
            ¿Cuántas repeticiones hiciste? (si querés contarlo)
            <input
              type="number"
              min="0"
              max={maxRepetitions}
              step="1"
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
          </label>
          <button type="submit" className="primary-button">Enviar</button>
        </form>
      )}
      {error && <p className="form-message error-message" role="alert">{error}</p>}
    </section>
  )
}
