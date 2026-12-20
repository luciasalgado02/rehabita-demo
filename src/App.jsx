import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, ChartNoAxesColumnIncreasing, ClipboardList, Clock3, ContactRound, Eye, EyeOff, HeartPulse, History, LogOut, MapPin, MessageSquare, Search, UserRoundPlus, UsersRound, X } from 'lucide-react'
import { canGuestAccessExercise } from './exerciseAccess'
import { apiRequest, getCsrfToken } from './api'
import ExerciseCategories from './ExerciseCategories'
import ExercisePlayer from './ExercisePlayer'
import DatePicker from './DatePicker'
import { exerciseAnimations } from './exerciseAnimations'
import TherapistAgenda from './TherapistAgenda'
import SessionReview from './SessionReview'
import { formatConfigurationSummary } from './exerciseConfigurationSummary'
import { exerciseCategories } from '../shared/exercises'
import {
  COGNITIVE_QUESTION_COUNT_LIMITS,
  COGNITIVE_QUESTION_DURATION_SECONDS,
  COGNITIVE_QUESTION_SECONDS_LIMITS,
  DEFAULT_COGNITIVE_QUESTION_COUNT,
  getCognitiveQuestionCountProblem,
  getCognitiveQuestionTimeWarning,
} from '../shared/cognitive-stimulation'
import {
  hasUnsavedAccessibilityChanges,
  loadAccessibilitySettings,
  saveAccessibilitySettings,
} from './accessibilitySettings'
import './App.css'

function App() {
  const [activeView, setActiveView] = useState('inicio')
  const [selectedExercise, setSelectedExercise] = useState(null)
  const [openCategory, setOpenCategory] = useState(null)
  const [authenticatedUser, setAuthenticatedUser] = useState(null)
  const [showProfile, setShowProfile] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const [savedAccessibilitySettings, setSavedAccessibilitySettings] = useState(() =>
    loadAccessibilitySettings(window.localStorage)
  )
  const [accessibilitySettings, setAccessibilitySettings] = useState(savedAccessibilitySettings)
  const { fontSize, darkMode, highContrast } = accessibilitySettings

  useEffect(() => {
    apiRequest('/api/auth/me')
      .then(({ user }) => {
        if (user) {
          setAuthenticatedUser(user)
          setActiveView(user.role)
        }
      })
      .catch(() => {})
  }, [])

  const goTo = (view) => {
    setActiveView(view)
    setShowProfile(false)
    setShowLogin(false)
  }

  const openExercise = (exercise) => {
    if (!canGuestAccessExercise(exercise?.id)) {
      return
    }

    setSelectedExercise(exercise)
    setActiveView('ejercicio')
  }

  const handleAuthenticated = (user) => {
    setAuthenticatedUser(user)
    setActiveView(user.role)
    setShowLogin(false)
  }

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' })
    setAuthenticatedUser(null)
    setActiveView('inicio')
    setShowLogin(false)
  }

  const saveSettings = (settings) => {
    saveAccessibilitySettings(settings, window.localStorage)
    setSavedAccessibilitySettings(settings)
    setAccessibilitySettings(settings)
    setShowProfile(false)
  }

  const discardSettings = () => {
    setAccessibilitySettings(savedAccessibilitySettings)
    setShowProfile(false)
  }

  const openSettings = () => {
    setAccessibilitySettings(savedAccessibilitySettings)
    setShowProfile(true)
  }

  if (activeView === 'ejercicio') {
    if (!canGuestAccessExercise(selectedExercise?.id)) {
      return <main className={`home-shell font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}><GuestModesView onBack={() => goTo('inicio')} onStart={openExercise} onLogin={() => setShowLogin(true)} openCategory={openCategory} setOpenCategory={setOpenCategory} /></main>
    }

    const exercisePlayer = exerciseAnimations[selectedExercise.id]
      ? <ExercisePlayer exercise={selectedExercise} configuration={null} onBack={() => goTo('modos')} onFinish={() => goTo('modos')} />
      : <ExerciseDetailView exercise={selectedExercise} onBack={() => goTo('modos')} />

    return <main className={`maintenance-shell font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}>{exercisePlayer}</main>
  }

  if (activeView === 'therapist' && authenticatedUser?.role === 'therapist') {
    return <main className={`workspace-shell font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}><TherapistWorkspace onLogout={handleLogout} /></main>
  }

  if (activeView === 'patient' && authenticatedUser?.role === 'patient') {
    return <main className={`workspace-shell font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}><PatientWorkspace user={authenticatedUser} onLogout={handleLogout} /></main>
  }

  if (activeView === 'contacto') {
    return <main className={`home-shell font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}><ContactView onBack={() => goTo('inicio')} /></main>
  }

  return (
    <main className={`${activeView === 'inicio' || activeView === 'modos' ? 'home-shell' : 'app-shell'} font-${fontSize}${darkMode ? ' dark-mode' : ''}${highContrast ? ' high-contrast' : ''}`}>
      {activeView === 'inicio' ? <HomeView onPlay={() => goTo('modos')} onLogin={() => setShowLogin(true)} onSettings={openSettings} onHelp={() => setShowHelp(true)} onAbout={() => setShowAbout(true)} onContact={() => goTo('contacto')} /> : activeView === 'modos' ? <GuestModesView onBack={() => goTo('inicio')} onStart={openExercise} onLogin={() => setShowLogin(true)} openCategory={openCategory} setOpenCategory={setOpenCategory} /> : <>
        <aside className="sidebar">
          <div className="brand-mark" aria-label="ReHabita"><span className="brand-symbol"><HeartPulse aria-hidden="true" /></span><span>ReHabita</span></div>
          <div className="profile-chip"><div className="avatar-small">LS</div><div><strong>Lucía</strong><span>Paciente</span></div></div>
          <nav className="main-nav" aria-label="Navegación principal">
            <button className={activeView === 'modos' ? 'nav-item active' : 'nav-item'} onClick={() => goTo('modos')}><span>⌂</span> Jugar</button>
            <button className={activeView === 'progreso' ? 'nav-item active' : 'nav-item'} onClick={() => goTo('progreso')}><span>↗</span> Mi progreso</button>
          </nav>
          <div className="sidebar-bottom"><button className="nav-item" onClick={openSettings}><span>⚙</span> Configuración</button><button className="help-link" onClick={() => setShowHelp(true)}><span>?</span> ¿Necesitás ayuda?</button></div>
        </aside>
        <section className="content-area">
          <header className="topbar"><div className="breadcrumb"><span className="status-dot"></span> Práctica de hoy <span>/</span> {activeView === 'modos' ? 'Jugar' : activeView === 'ejercicio' ? 'Ejercicio' : 'Mi progreso'}</div><button className="therapist-button" onClick={openSettings}><span>●</span> Modo terapeuta <b>›</b></button></header>
          <ProgressView />
        </section>
      </>}
      {showProfile && <SettingsModal settings={savedAccessibilitySettings} onClose={() => setShowProfile(false)} onPreview={setAccessibilitySettings} onSave={saveSettings} onDiscard={discardSettings} />}
      {showLogin && <LoginModal onClose={() => setShowLogin(false)} onAuthenticated={handleAuthenticated} />}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
    </main>
  )
}

function HomeView({ onPlay, onLogin, onSettings, onHelp, onAbout, onContact }) {
  return <section className="reference-home">
    <div className="home-blob blob-top"></div><div className="home-blob blob-bottom"></div>
    <button className="corner-action settings-action" type="button" onClick={onSettings}><span>⚙</span><small>Configuración</small></button>
    <button className="corner-action help-action" type="button" onClick={onHelp}><span>?</span><small>Ayuda</small></button>
    <div className="home-brand"><h1>ReHabita</h1><p>Ejercicios que te acompañan <span>♡</span></p></div>
    <div className="home-main"><div className="home-actions"><button className="home-card play-card" onClick={onPlay}><span className="home-card-icon">▶</span><strong>JUGAR COMO INVITADO</strong><small>Comenzar ejercicios</small></button><button className="home-card login-card" onClick={onLogin}><span className="home-card-icon login-icon">●</span><strong>INICIAR SESIÓN</strong><small>Guardar mis avances</small></button></div></div>
    <div className="guided-strip"><span className="bulb">●</span><div><strong>Movimientos guiados</strong><small>A tu ritmo, según tus necesidades</small></div><HeartPulse className="guided-heart-icon" aria-hidden="true" /></div>
    <div className="home-footer">
      <div className="current-profile guest-status"><span>●</span><small>Estás usando ReHabita</small><strong>como invitado</strong><p>Iniciá sesión para guardar tus avances.</p></div>
      <div className="home-footer-actions">
        <button className="about-button" onClick={onAbout}>¿Qué es ReHabita?</button>
        <button className="about-button contact-button" onClick={onContact}><ContactRound aria-hidden="true" /> Contacto</button>
      </div>
    </div>
  </section>
}

function ContactView({ onBack }) {
  return (
    <section className="contact-page">
      <button type="button" className="contact-back" onClick={onBack}>Volver al inicio</button>
      <div className="contact-content">
        <h1>¡Hola! Soy Lucía Salgado.</h1>
        <p>Estudiante de Desarrollo de Software y la creadora de Rehabita, un proyecto que fue parte de mi formación académica y que busca convertirse en una herramienta de rehabilitación pensada para acompañar a profesionales y pacientes durante la realización de ejercicios. Este proyecto es el resultado de mucho aprendizaje, dedicación y ganas de crear algo que pueda ser útil.</p>
        <h2>¿Te gustaría utilizar Rehabita en tus terapias?</h2>
        <p>Si sos profesional y te interesa incorporar Rehabita como herramienta de apoyo en tus terapias, o simplemente querés saber más sobre el proyecto, ¡podés contactarme!</p>
        <a className="contact-email" href="mailto:luciasalgado2@outlook.com">📩 luciasalgado2@outlook.com</a>
      </div>
    </section>
  )
}

function GuestModesView({ onBack, onStart, onLogin, openCategory, setOpenCategory }) {
  return (
    <section className="guest-modes-page">
      <button className="guest-back" onClick={onBack}>← Volver al inicio</button>
      <div className="guest-heading">
        <p className="eyebrow">PRÁCTICA DE INVITADO</p>
        <h1>Lista de categorías y ejercicios.</h1>
        <p className="guest-intro">Estás jugando como invitado. Tenés acceso limitado a los ejercicios disponibles</p>
      </div>

      <ExerciseCategories
        mode="guest"
        openCategory={openCategory}
        setOpenCategory={setOpenCategory}
        onSelectExercise={onStart}
      />

      <section className="guest-note">
        <div>
          <span>✦</span>
          <strong>¿Querés hacer más ejercicios?</strong>
          <p>Registrate como paciente para desbloquear todos los movimientos y guardar tus avances.</p>
        </div>
        <button className="primary-button" onClick={onLogin}>Iniciar sesión <span>→</span></button>
      </section>
    </section>
  )
}

function ExerciseDetailView({ exercise, onBack }) {
  const name = exercise?.name || 'Ejercicio'

  return <div className="exercise-detail-view"><button className="guest-back" onClick={onBack}>← Volver a categorías</button><div className="exercise-detail-card"><p className="eyebrow">EJERCICIO</p><h1>{name}</h1><div className="maintenance-status"><span>Estado</span><strong>Ejercicio en mantenimiento</strong></div><p className="exercise-detail-message">Estamos trabajando en esta funcionalidad. La demostración del movimiento estará disponible próximamente.</p><div className="exercise-demo-placeholder"><div className="demo-placeholder-icon">◌</div><p>Demostración del movimiento próximamente disponible</p></div><button className="primary-button" onClick={onBack}>Volver a la lista <span>→</span></button></div></div>
}

function ProgressView() { return <div className="page-content compact-page"><p className="eyebrow">MI PROGRESO</p><h1>Mi progreso <span>↗</span></h1><p className="intro">Cada práctica cuenta. Mirá todo lo que ya lograste.</p><div className="progress-summary"><div><span className="eyebrow">ESTE MES</span><strong>14</strong><span>sesiones completadas</span></div><div className="progress-bar-wrap"><div className="progress-label"><span>Meta del mes</span><b>70%</b></div><div className="progress-bar"><span></span></div><small>6 sesiones para alcanzar tu meta</small></div></div><div className="achievement"><span>✦</span><div><strong>¡Vas muy bien!</strong><p>Completaste ejercicios durante 3 semanas seguidas.</p></div></div></div> }

function SettingsModal({ settings, onClose, onPreview, onSave, onDiscard }) {
  const [draft, setDraft] = useState(() => ({ ...settings }))
  const [showSaveConfirmation, setShowSaveConfirmation] = useState(false)
  const hasChanges = hasUnsavedAccessibilityChanges(settings, draft)

  const updateDraft = (changes) => {
    const nextDraft = { ...draft, ...changes }
    setDraft(nextDraft)
    onPreview(nextDraft)
  }

  const requestClose = useCallback(() => {
    if (hasChanges) {
      setShowSaveConfirmation(true)
      return
    }
    onClose()
  }, [hasChanges, onClose])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return
      if (showSaveConfirmation) {
        setShowSaveConfirmation(false)
      } else {
        requestClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasChanges, requestClose, showSaveConfirmation])

  return (
    <div className="modal-backdrop" onClick={(event) => {
      if (event.target === event.currentTarget) requestClose()
    }}>
      <section
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="accessibility-settings-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="close-button" onClick={requestClose} aria-label="Cerrar configuración">×</button>
        <p className="eyebrow">ACCESIBILIDAD</p>
        <h2 id="accessibility-settings-title">Configuración</h2>
        <p>Personalizá la interfaz para que sea más cómoda.</p>
        <fieldset className="settings-group">
          <legend>Tamaño de letra</legend>
          <div className="font-options">
            <button type="button" className={draft.fontSize === 'normal' ? 'font-option active' : 'font-option'} onClick={() => updateDraft({ fontSize: 'normal' })}>Normal</button>
            <button type="button" className={draft.fontSize === 'large' ? 'font-option active' : 'font-option'} onClick={() => updateDraft({ fontSize: 'large' })}>Grande</button>
            <button type="button" className={draft.fontSize === 'extra-large' ? 'font-option active' : 'font-option'} onClick={() => updateDraft({ fontSize: 'extra-large' })}>Muy grande</button>
          </div>
        </fieldset>
        <label className="setting-toggle">
          <span><strong>Modo oscuro</strong><small>Reduce el brillo de la pantalla</small></span>
          <input type="checkbox" checked={draft.darkMode} onChange={(event) => updateDraft({ darkMode: event.target.checked })} />
        </label>
        <label className="setting-toggle">
          <span><strong>Alto contraste</strong><small>Mejora la lectura de textos y controles</small></span>
          <input type="checkbox" checked={draft.highContrast} onChange={(event) => updateDraft({ highContrast: event.target.checked })} />
        </label>
        <button type="button" className="primary-button settings-save" onClick={() => onSave(draft)}>Guardar ajustes</button>
      </section>
      {showSaveConfirmation && (
        <div className="modal-backdrop accessibility-confirmation-backdrop">
          <section
            className="accessibility-confirmation"
            role="dialog"
            aria-modal="true"
            aria-labelledby="accessibility-confirmation-title"
            aria-describedby="accessibility-confirmation-message"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="close-button"
              aria-label="Volver a configuración"
              onClick={() => setShowSaveConfirmation(false)}
            >×</button>
            <h2 id="accessibility-confirmation-title">¿Querés guardar los cambios?</h2>
            <p id="accessibility-confirmation-message">Tenés modificaciones de accesibilidad sin guardar. ¿Qué querés hacer antes de salir?</p>
            <div className="accessibility-confirmation-actions">
              <button type="button" className="primary-button" onClick={() => onSave(draft)}>Guardar cambios</button>
              <button type="button" className="delete-cancel-button" onClick={onDiscard}>Descartar cambios</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function HelpModal({ onClose }) { return <div className="modal-backdrop" onClick={onClose}><section className="help-modal" onClick={(event) => event.stopPropagation()}><button className="close-button" onClick={onClose}>×</button><p className="eyebrow">AYUDA</p><h2>Estamos para ayudarte</h2><p className="help-intro">Usá estas indicaciones cuando tengas una duda durante el juego.</p><section className="help-section"><h3>Si un movimiento resulta incómodo</h3><p>Detené el ejercicio y descansá. No fuerces el cuerpo ni continúes si sentís dolor, mareo o falta de aire.</p><p>Para retomar, esperá a sentirte bien y hacé el movimiento más despacio. Si la molestia continúa, hablá con tu terapeuta.</p></section><section className="therapist-contact"><p className="eyebrow">CONTACTO DEL TERAPEUTA</p><h3>Adriana Boffelli</h3><a href="tel:+5492245477996">+54 9 2245 47-7996</a><address>Dolores, Buenos Aires<br />Calle Mar del Plata 47</address></section><button className="primary-button help-close" onClick={onClose}>Entendido</button></section></div> }

function AboutModal({ onClose }) {
  return <div className="modal-backdrop" onClick={onClose}><section className="about-modal" onClick={(event) => event.stopPropagation()}><button className="close-button" onClick={onClose}>×</button><p className="eyebrow">SOBRE REHABITA</p><h2>Una herramienta para acompañarte</h2><p className="about-intro">ReHabita es una herramienta digital de apoyo para realizar ejercicios de rehabilitación de los miembros superiores.</p><div className="about-points"><section><span>✦</span><div><h3>Un complemento para tu terapia</h3><p>Te acompaña a realizar las actividades indicadas por un profesional especializado en la rehabilitación de miembros superiores. Usala siguiendo sus indicaciones.</p></div></section><section><span>→</span><div><h3>No reemplaza la atención profesional</h3><p>ReHabita no reemplaza la evaluación, el seguimiento ni el tratamiento de un profesional.</p></div></section><section><span>●</span><div><h3>¿Cómo empezar?</h3><p>Podés probar algunos ejercicios como invitado. Si iniciás sesión como paciente, vas a poder guardar tus avances y acceder a más opciones.</p></div></section></div><button className="primary-button about-close" onClick={onClose}>Entendido</button></section></div>
}

function PasswordVisibilityToggle({ isVisible, onToggle }) {
  return (
    <button
      type="button"
      className="password-visibility-toggle"
      aria-label={isVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      aria-pressed={isVisible}
      onClick={onToggle}
    >
      {isVisible
        ? <EyeOff size={18} aria-hidden="true" />
        : <Eye size={18} aria-hidden="true" />}
    </button>
  )
}

function LoginModal({ onClose, onAuthenticated }) {
  const [role, setRole] = useState('paciente')
  const [dni, setDni] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [csrfToken, setCsrfToken] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getCsrfToken()
      .then(setCsrfToken)
      .catch(() => setError('No se pudo conectar con el servicio. Intentá nuevamente.'))
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!dni.trim() || !password) {
      setError('Completá el DNI y la contraseña.')
      return
    }
    if (!/^\d{7,8}$/.test(dni)) {
      setError('Ingresá un DNI válido de 7 u 8 dígitos.')
      return
    }

    setIsLoading(true)
    try {
      const { user } = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { dni, password, role: role === 'paciente' ? 'patient' : 'therapist' },
        csrfToken,
      })
      onAuthenticated(user)
    } catch (requestError) {
      setError(requestError.message || 'No se pudo iniciar sesión. Intentá nuevamente.')
    } finally {
      setIsLoading(false)
      setPassword('')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="login-modal" onClick={(event) => event.stopPropagation()}>
        <button className="close-button" onClick={onClose} aria-label="Cerrar">×</button>
        <p className="eyebrow">ACCESO A REHABITA</p>
        <h2>Iniciar sesión</h2>
        <p className="login-intro">Ingresá para guardar tu progreso y continuar tus ejercicios.</p>
        <div className="role-tabs" role="group" aria-label="Tipo de cuenta">
          <button type="button" className={role === 'paciente' ? 'role-tab active' : 'role-tab'} onClick={() => { setRole('paciente'); setError('') }} aria-pressed={role === 'paciente'}>Paciente</button>
          <button type="button" className={role === 'terapeuta' ? 'role-tab active therapist-tab' : 'role-tab therapist-tab'} onClick={() => { setRole('terapeuta'); setError('') }} aria-pressed={role === 'terapeuta'}>Terapeuta</button>
        </div>
        <form onSubmit={submit} noValidate>
          <label>DNI<input type="text" inputMode="numeric" autoComplete="username" value={dni} onChange={(event) => setDni(event.target.value)} placeholder="Ingresá tu DNI" aria-describedby={error ? 'login-error' : undefined} required /></label>
          <label htmlFor="login-password">Contraseña</label>
          <div className="password-input-wrap">
            <input
              id="login-password"
              type={isPasswordVisible ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Ingresá tu contraseña"
              required
            />
            <PasswordVisibilityToggle
              isVisible={isPasswordVisible}
              onToggle={() => setIsPasswordVisible((visible) => !visible)}
            />
          </div>
          {error && <p className="form-message error-message" id="login-error" role="alert">{error}</p>}
          <button className="primary-button login-button" type="submit" disabled={isLoading || !csrfToken}>{isLoading ? 'Verificando…' : `Ingresar como ${role}`} {!isLoading && <span>→</span>}</button>
        </form>
        <button className="guest-button" onClick={onClose}>Continuar como invitado</button>
      </section>
    </div>
  )
}

function TherapistWorkspace({ onLogout }) {
  const [patients, setPatients] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [patientListMessage, setPatientListMessage] = useState('')
  const [form, setForm] = useState({ firstName: '', lastName: '', dni: '', password: '', birthDate: '' })
  const [activeSection, setActiveSection] = useState(null)
  const [selectedPatient, setSelectedPatient] = useState(null)
  const [planPatientId, setPlanPatientId] = useState('')
  const [deleteConfirmationPatient, setDeleteConfirmationPatient] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const planPatientIdRef = useRef(planPatientId)
  const [patientSearch, setPatientSearch] = useState('')
  const [patientListSearch, setPatientListSearch] = useState('')
  const [progressSearch, setProgressSearch] = useState('')
  const [progressPatientId, setProgressPatientId] = useState('')
  const [patientProgress, setPatientProgress] = useState(null)
  const [isProgressLoading, setIsProgressLoading] = useState(false)
  const [exerciseIds, setExerciseIds] = useState([])
  const [exerciseConfigurations, setExerciseConfigurations] = useState({})
  const [configuringExercise, setConfiguringExercise] = useState(null)
  const [planLoadedFor, setPlanLoadedFor] = useState(null)
  const [planVersions, setPlanVersions] = useState([])
  const [planBaseVersion, setPlanBaseVersion] = useState(null)
  const [planFlow, setPlanFlow] = useState('choose')
  const [planSaveMessage, setPlanSaveMessage] = useState('')
  const [openCategory, setOpenCategory] = useState(null)
  const [previewExercise, setPreviewExercise] = useState(null)

  const selectPlanPatientId = (patientId) => {
    planPatientIdRef.current = patientId
    setPlanPatientId(patientId)
  }

  const loadPatients = async () => {
    try {
      const result = await apiRequest('/api/therapist/patients')
      setPatients(result.patients)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    apiRequest('/api/therapist/patients')
      .then(({ patients: result }) => {
        if (active) {
          setPatients(result)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (activeSection !== 'planning' || !planPatientId) return undefined
    let active = true
    apiRequest(`/api/therapist/patients/${encodeURIComponent(planPatientId)}/plans`)
      .then((result) => {
        if (active) {
          setPlanVersions(result.versions)
          setPlanBaseVersion(result.currentVersion)
          setPlanFlow('choose')
          setPlanLoadedFor(planPatientId)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message)
          setPlanLoadedFor(planPatientId)
          if (requestError.status === 404) {
            selectPlanPatientId('')
          }
        }
      })
    return () => { active = false }
  }, [activeSection, planPatientId])

  useEffect(() => {
    if (activeSection !== 'progress' || !progressPatientId) return undefined
    let active = true
    apiRequest(`/api/therapist/patients/${encodeURIComponent(progressPatientId)}/progress`)
      .then((result) => {
        if (active) {
          setPatientProgress(result)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsProgressLoading(false)
      })
    return () => { active = false }
  }, [activeSection, progressPatientId])

  const openPatient = async (patient) => {
    setError('')
    setSelectedPatient(patient)
    try {
      const { patient: details } = await apiRequest(`/api/therapist/patients/${encodeURIComponent(patient.id)}`)
      setSelectedPatient(details)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const openPlan = (patient) => {
    selectPlanPatientId(patient.id)
    setSelectedPatient(patient)
    setActiveSection('planning')
    setExerciseIds([])
    setExerciseConfigurations({})
    setPlanVersions([])
    setPlanBaseVersion(null)
    setPlanFlow('choose')
    setPlanSaveMessage('')
    setConfiguringExercise(null)
    setPlanLoadedFor(null)
    setError('')
    setOpenCategory(null)
    setPatientSearch('')
  }

  const createPatient = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSaving(true)
    try {
      await apiRequest('/api/therapist/patients', {
        method: 'POST',
        body: { ...form, birthDate: form.birthDate || null },
      })
      setForm({ firstName: '', lastName: '', dni: '', password: '', birthDate: '' })
      setMessage('Cuenta y ficha de paciente creadas.')
      await loadPatients()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const toggleExercise = async (exercise) => {
    if (isSaving || !planPatientId) return
    const previousIds = exerciseIds
    const nextIds = previousIds.includes(exercise.id)
      ? previousIds.filter((id) => id !== exercise.id)
      : [...previousIds, exercise.id]
    setExerciseIds(nextIds)
    setPlanSaveMessage('')
    setError('')
    if (previousIds.includes(exercise.id)) {
      setExerciseConfigurations((current) => {
        const next = { ...current }
        delete next[exercise.id]
        return next
      })
    }
  }

  const saveExerciseConfiguration = async (configuration) => {
    if (!configuringExercise || !exerciseIds.includes(configuringExercise.id)) return
    const exercise = configuringExercise
    setExerciseConfigurations((current) => ({ ...current, [exercise.id]: configuration }))
    setPlanSaveMessage('')
    setConfiguringExercise(null)
  }

  const startPlanDraft = (restorePrevious) => {
    const previousPlan = planVersions[0]
    if (restorePrevious && !previousPlan?.exercises.length) return
    setExerciseIds(restorePrevious ? previousPlan.exercises.map(({ exerciseId }) => exerciseId) : [])
    setExerciseConfigurations(restorePrevious
      ? Object.fromEntries(previousPlan.exercises
        .filter(({ configuration }) => configuration)
        .map(({ exerciseId, configuration }) => [exerciseId, configuration]))
      : {})
    setConfiguringExercise(null)
    setOpenCategory(null)
    setPlanFlow('editor')
    setPlanSaveMessage('')
    setError('')
  }

  const discardPlanDraft = () => {
    setExerciseIds([])
    setExerciseConfigurations({})
    setConfiguringExercise(null)
    setOpenCategory(null)
    setPlanFlow('choose')
    setPlanSaveMessage('')
    setError('')
  }

  const saveNewPlan = async () => {
    if (!planPatientId || isSaving) return
    setIsSaving(true)
    setError('')
    setPlanSaveMessage('')
    try {
      const { plan } = await apiRequest(
        `/api/therapist/patients/${encodeURIComponent(planPatientId)}/plans`,
        {
          method: 'POST',
          body: {
            baseVersion: planBaseVersion,
            exercises: exerciseIds.map((exerciseId) => ({
              exerciseId,
              configuration: exerciseConfigurations[exerciseId] || null,
            })),
          },
        }
      )
      setPlanVersions((current) => [plan, ...current])
      setPlanBaseVersion(plan.version)
      setPatients((current) => current.map((patient) =>
        patient.id === planPatientId ? { ...patient, hasPlan: plan.exercises.length > 0 } : patient
      ))
      setExerciseIds([])
      setExerciseConfigurations({})
      setPlanFlow('choose')
      setPlanSaveMessage(`Se guardó la planificación versión ${plan.version}.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const deletePatient = async () => {
    if (!deleteConfirmationPatient || isDeleting) return
    const patient = deleteConfirmationPatient
    setIsDeleting(true)
    setError('')
    try {
      await apiRequest(`/api/therapist/patients/${encodeURIComponent(patient.id)}`, { method: 'DELETE' })
      setPatients((current) => current.filter(({ id }) => id !== patient.id))
      setSelectedPatient(null)
      if (planPatientIdRef.current === patient.id) {
        selectPlanPatientId('')
        setExerciseIds([])
        setExerciseConfigurations({})
        setPlanLoadedFor(null)
      }
      setActiveSection('patients')
      setPatientListMessage(`${patient.firstName} ${patient.lastName} y su historial fueron eliminados permanentemente.`)
      setDeleteConfirmationPatient(null)
    } catch (requestError) {
      setError(requestError.message)
      setDeleteConfirmationPatient(null)
    } finally {
      setIsDeleting(false)
    }
  }

  const logout = async () => {
    try {
      await onLogout()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const selectedPatientRecord = patients.find((patient) => patient.id === planPatientId) ||
    (selectedPatient?.id === planPatientId ? selectedPatient : null)
  const isPlanLoading = activeSection === 'planning' && Boolean(planPatientId) && planLoadedFor !== planPatientId
  const filteredPatients = patients.filter((patient) =>
    `${patient.firstName} ${patient.lastName}`.toLocaleLowerCase().includes(patientSearch.trim().toLocaleLowerCase())
  )
  const filteredRegisteredPatients = patients.filter((patient) =>
    `${patient.firstName} ${patient.lastName}`.toLocaleLowerCase().includes(patientListSearch.trim().toLocaleLowerCase())
  )
  const filteredProgressPatients = patients.filter((patient) =>
    `${patient.firstName} ${patient.lastName}`.toLocaleLowerCase().includes(progressSearch.trim().toLocaleLowerCase())
  )

  return (
    <section className="therapist-layout">
      <aside className="therapist-sidebar">
        <div className="brand-mark" aria-label="ReHabita"><span className="brand-symbol"><HeartPulse aria-hidden="true" /></span><span>ReHabita</span></div>
        <nav className="therapist-nav" aria-label="Secciones del terapeuta">
          <button type="button" className={activeSection === 'patients' ? 'nav-item active' : 'nav-item'} onClick={() => { setActiveSection('patients'); setSelectedPatient(null); setError('') }}>
            <UsersRound aria-hidden="true" /> Pacientes
          </button>
          <button type="button" className={activeSection === 'new-patient' ? 'nav-item active' : 'nav-item'} onClick={() => { setActiveSection('new-patient'); setError(''); setMessage('') }}>
            <UserRoundPlus aria-hidden="true" /> Nuevo paciente
          </button>
          <button type="button" className={activeSection === 'planning' ? 'nav-item active' : 'nav-item'} onClick={() => { selectPlanPatientId(''); setExerciseIds([]); setExerciseConfigurations({}); setConfiguringExercise(null); setPlanLoadedFor(null); setActiveSection('planning'); setError('') }}>
            <ClipboardList aria-hidden="true" /> Planificación
          </button>
          <button type="button" className={activeSection === 'agenda' ? 'nav-item active' : 'nav-item'} onClick={() => { setActiveSection('agenda'); setError('') }}>
            <CalendarDays aria-hidden="true" /> Agenda
          </button>
          <button type="button" className={activeSection === 'progress' ? 'nav-item active' : 'nav-item'} onClick={() => { setActiveSection('progress'); setProgressPatientId(''); setPatientProgress(null); setProgressSearch(''); setIsProgressLoading(false); setError('') }}>
            <ChartNoAxesColumnIncreasing aria-hidden="true" /> Progreso
          </button>
        </nav>
        <button type="button" className="therapist-logout" onClick={logout}><LogOut aria-hidden="true" /> Cerrar sesión</button>
      </aside>

      <main className="therapist-main">
        {!activeSection ? (
          <div className="therapist-watermark" aria-hidden="true">REHABITA</div>
        ) : (
          <div className={`therapist-section${activeSection === 'agenda' ? ' therapist-agenda-section' : ''}`} key={`${activeSection}-${activeSection === 'planning' ? planPatientId || 'list' : selectedPatient?.id || ''}`}>
            {activeSection === 'patients' && (
              <>
                <p className="eyebrow">ESPACIO DE TRABAJO</p>
                {selectedPatient ? (
                  <section className="workspace-card patient-detail-card">
                    <button type="button" className="guest-back" onClick={() => { setSelectedPatient(null); setError('') }}>← Volver a pacientes</button>
                    {error && <p className="form-message error-message" role="alert">{error}</p>}
                    <p className="eyebrow">DATOS DEL PACIENTE</p>
                    <h1>{selectedPatient.firstName} {selectedPatient.lastName}</h1>
                    <dl className="patient-details">
                      <div><dt>Nombre y apellido</dt><dd>{selectedPatient.firstName} {selectedPatient.lastName}</dd></div>
                      {selectedPatient.dni && <div><dt>DNI</dt><dd>{selectedPatient.dni}</dd></div>}
                      {selectedPatient.age !== null && selectedPatient.age !== undefined && <div><dt>Edad</dt><dd>{selectedPatient.age} años</dd></div>}
                      {selectedPatient.birthDate && <div><dt>Fecha de nacimiento</dt><dd>{selectedPatient.birthDate}</dd></div>}
                    </dl>
                    <button type="button" className="primary-button create-plan-button" onClick={() => openPlan(selectedPatient)}>Crear plan <span>→</span></button>
                    <button
                      type="button"
                      className="patient-delete-button"
                      onClick={() => setDeleteConfirmationPatient(selectedPatient)}
                      disabled={isDeleting}
                    >
                      Eliminar paciente
                    </button>
                  </section>
                ) : (
                  <>
                    <h1>Pacientes</h1>
                    {error && <p className="form-message error-message" role="alert">{error}</p>}
                    {patientListMessage && <p className="form-message success-message" role="status">{patientListMessage}</p>}
                    <section className="workspace-card">
                      <h2>Pacientes registrados</h2>
                      {isLoading ? <p>Cargando pacientes…</p> : patients.length ? (
                        <>
                          <label className="patient-search">
                            <Search aria-hidden="true" />
                            <span className="sr-only">Buscar paciente registrado por nombre o apellido</span>
                            <input
                              type="search"
                              placeholder="Buscar paciente por nombre o apellido..."
                              value={patientListSearch}
                              onChange={(event) => setPatientListSearch(event.target.value)}
                            />
                          </label>
                          {filteredRegisteredPatients.length ? (
                            <ul className="patient-list patient-list-scroll">
                              {filteredRegisteredPatients.map((patient) => (
                                <li key={patient.id}>
                                  <button type="button" className="patient-list-button" onClick={() => openPatient(patient)}>
                                    <span><strong>{patient.firstName} {patient.lastName}</strong>{patient.age !== null && <small>{patient.age} años</small>}</span>
                                    <span aria-hidden="true">›</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="no-patient-results" role="status">No se encontraron pacientes</p>
                          )}
                        </>
                      ) : <p>Aún no hay pacientes registrados.</p>}
                    </section>
                  </>
                )}
              </>
            )}

            {activeSection === 'new-patient' && (
              <>
                <p className="eyebrow">ESPACIO DE TRABAJO</p>
                <h1>Nuevo paciente</h1>
                {error && <p className="form-message error-message" role="alert">{error}</p>}
                {message && (
                  <div className="patient-created-message" role="status">
                    <p>{message}</p>
                    <button type="button" onClick={() => { setActiveSection('patients'); setSelectedPatient(null) }}>Ir a Pacientes</button>
                  </div>
                )}
                <PatientCreationForm form={form} setForm={setForm} isSaving={isSaving} onSubmit={createPatient} />
              </>
            )}

            {activeSection === 'planning' && (
              <>
                {planPatientId ? (
                  !selectedPatientRecord ? (
                    <p role="status">El paciente ya no está disponible. Volvé a la lista para elegir otro.</p>
                  ) : isPlanLoading ? (
                    <p role="status">Cargando planificaciones…</p>
                  ) : planFlow === 'choose' ? (
                    <div className="planning-detail-screen">
                      <button
                        type="button"
                        className="guest-back planning-back"
                        onClick={() => {
                          selectPlanPatientId('')
                          setPlanVersions([])
                          setPlanBaseVersion(null)
                          setPlanFlow('choose')
                          setPlanSaveMessage('')
                          setError('')
                        }}
                      >
                        ← Volver a pacientes
                      </button>
                      <p className="eyebrow">PLANIFICACIÓN DEL PACIENTE</p>
                      <h1>{selectedPatientRecord.firstName} {selectedPatientRecord.lastName}</h1>
                      {planSaveMessage && <p className="form-message success-message" role="status">{planSaveMessage}</p>}
                      {error && <p className="form-message error-message" role="alert">{error}</p>}
                      <div className="planning-start-options">
                        <article className="workspace-card planning-start-card">
                          <History aria-hidden="true" />
                          <h2>Recuperar planificación anterior</h2>
                          <p>
                            {planVersions[0]?.exercises.length
                              ? `Usar la versión ${planVersions[0].version} como punto de partida. La planificación vigente no se modificará hasta guardar una nueva versión.`
                              : 'Todavía no hay una planificación anterior con ejercicios para recuperar.'}
                          </p>
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => startPlanDraft(true)}
                            disabled={!planVersions[0]?.exercises.length}
                          >
                            Recuperar planificación
                          </button>
                        </article>
                        <article className="workspace-card planning-start-card">
                          <ClipboardList aria-hidden="true" />
                          <h2>Comenzar desde cero</h2>
                          <p>Crear una planificación nueva sin cargar ejercicios ni parámetros anteriores.</p>
                          <button type="button" className="primary-button" onClick={() => startPlanDraft(false)}>
                            Comenzar desde cero
                          </button>
                        </article>
                      </div>
                      {planVersions.length > 0 && (
                        <button
                          type="button"
                          className="text-action planning-history-link"
                          onClick={() => { setPlanFlow('history'); setPlanSaveMessage(''); setError('') }}
                        >
                          Consultar historial de planificaciones ({planVersions.length})
                        </button>
                      )}
                    </div>
                  ) : planFlow === 'history' ? (
                    <div className="planning-detail-screen">
                      <button type="button" className="guest-back planning-back" onClick={() => setPlanFlow('choose')}>
                        ← Volver a opciones
                      </button>
                      <p className="eyebrow">HISTORIAL</p>
                      <h1>Planificaciones de {selectedPatientRecord.firstName} {selectedPatientRecord.lastName}</h1>
                      <p className="planning-history-note">Las versiones anteriores se conservan para consulta y no se pueden editar.</p>
                      <div className="planning-history-list">
                        {planVersions.map((version, index) => (
                          <article className="workspace-card planning-version-card" key={version.id}>
                            <div className="planning-version-heading">
                              <h2>Versión {version.version}</h2>
                              {index === 0 && <span className="plan-status has-plan">Vigente</span>}
                            </div>
                            <p>{formatPlanCreatedAt(version.createdAt)}</p>
                            {version.exercises.length > 0 ? (
                              <ul>
                                {version.exercises.map(({ exerciseId, configuration }) => {
                                  const exercise = exerciseCategories.flatMap((category) => category.items)
                                    .find((item) => item.id === exerciseId)
                                  if (!exercise) return null
                                  return (
                                    <li key={exerciseId}>
                                      <strong>{exerciseAnimations[exerciseId]?.name || exercise.name}</strong>
                                      <span>{configuration
                                        ? formatConfigurationSummary(configuration)
                                        : 'Sin configuración de parámetros'}</span>
                                    </li>
                                  )
                                })}
                              </ul>
                            ) : <p>Esta versión no contiene ejercicios asignados.</p>}
                          </article>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="planning-detail-screen">
                      <button type="button" className="guest-back planning-back" onClick={discardPlanDraft} disabled={isSaving}>
                        ← Cancelar y descartar borrador
                      </button>
                      <p className="eyebrow">BORRADOR DE PLANIFICACIÓN</p>
                      <h1>{selectedPatientRecord.firstName} {selectedPatientRecord.lastName}</h1>
                      <div className="planning-draft-actions">
                        <span>Los cambios todavía no se guardaron. La planificación vigente sigue disponible para el paciente.</span>
                        <div>
                          <button type="button" className="delete-cancel-button" onClick={discardPlanDraft} disabled={isSaving}>
                            Descartar
                          </button>
                          <button type="button" className="primary-button" onClick={saveNewPlan} disabled={isSaving}>
                            {isSaving ? 'Guardando…' : 'Guardar nueva planificación'}
                          </button>
                        </div>
                      </div>
                      {error && <p className="form-message error-message" role="alert">{error}</p>}
                      <ExerciseCategories
                        mode="selection"
                        openCategory={openCategory}
                        setOpenCategory={setOpenCategory}
                        selectedExerciseIds={exerciseIds}
                        exerciseConfigurations={exerciseConfigurations}
                        onToggleExercise={toggleExercise}
                        onConfigureExercise={setConfiguringExercise}
                        onPreviewExercise={setPreviewExercise}
                        disabled={isSaving}
                      />
                    </div>
                  )
                ) : (
                  <div className="planning-list-screen">
                    <p className="eyebrow">PLANIFICACIÓN</p>
                    <h1>Planificación</h1>
                    <label className="patient-search">
                      <Search aria-hidden="true" />
                      <span className="sr-only">Buscar paciente por nombre o apellido</span>
                      <input
                        type="search"
                        placeholder="Buscar paciente por nombre o apellido..."
                        value={patientSearch}
                        onChange={(event) => setPatientSearch(event.target.value)}
                      />
                    </label>
                    {error && <p className="form-message error-message" role="alert">{error}</p>}
                    {isLoading ? <p role="status">Cargando pacientes…</p> : patients.length === 0 ? (
                      <div className="planning-empty">
                        <p>Aún no hay pacientes registrados.</p>
                        <button type="button" className="text-action" onClick={() => { setActiveSection('new-patient'); setError('') }}>Ir a Nuevo paciente</button>
                      </div>
                    ) : (
                      <ul className="planning-patient-list" aria-label="Seleccionar paciente">
                        {filteredPatients.map((patient) => (
                          <li key={patient.id}>
                            <button
                              type="button"
                              className={planPatientId === patient.id ? 'planning-patient-option selected' : 'planning-patient-option'}
                              onClick={() => {
                                selectPlanPatientId(patient.id)
                                setExerciseIds([])
                                setExerciseConfigurations({})
                                setPlanVersions([])
                                setPlanBaseVersion(null)
                                setPlanFlow('choose')
                                setPlanSaveMessage('')
                                setConfiguringExercise(null)
                                setPlanLoadedFor(null)
                                setOpenCategory(null)
                                setError('')
                              }}
                              aria-pressed={planPatientId === patient.id}
                            >
                              <span><strong>{patient.firstName} {patient.lastName}</strong>{patient.age !== null && <small>{patient.age} años</small>}</span>
                              <span className={patient.hasPlan ? 'plan-status has-plan' : 'plan-status missing-plan'}>
                                {patient.hasPlan ? 'Planificado' : 'Falta planificación'}
                              </span>
                            </button>
                          </li>
                        ))}
                        {filteredPatients.length === 0 && <li className="no-patient-results">No se encontraron pacientes</li>}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}

            {activeSection === 'agenda' && (
              <TherapistAgenda patients={patients} isLoadingPatients={isLoading} />
            )}

            {activeSection === 'progress' && (
              <>
                <p className="eyebrow">SEGUIMIENTO</p>
                <h1>Progreso de pacientes</h1>
                {error && <p className="form-message error-message" role="alert">{error}</p>}
                {progressPatientId ? (
                  <section className="workspace-card therapist-progress-detail">
                    <button
                      type="button"
                      className="guest-back"
                      onClick={() => { setProgressPatientId(''); setPatientProgress(null); setIsProgressLoading(false); setError('') }}
                    >
                      ← Volver a pacientes
                    </button>
                    {isProgressLoading ? <p role="status">Cargando el progreso…</p> : patientProgress && (
                      <>
                        <h2>{patientProgress.patient.firstName} {patientProgress.patient.lastName}</h2>
                        <div className="exercise-progress-list">
                          {patientProgress.exerciseIds.map((exerciseId) => {
                            const exercise = exerciseCategories.flatMap((category) => category.items).find((item) => item.id === exerciseId)
                            if (!exercise) return null
                            const sessions = patientProgress.sessions.filter((session) => session.exerciseId === exerciseId)
                            const totalActiveSeconds = sessions.reduce((total, session) => total + session.activeSeconds, 0)
                            return (
                              <article key={exerciseId} className="exercise-progress-card">
                                <h3>{exerciseAnimations[exerciseId]?.name || exercise.name}</h3>
                                {sessions.length ? (
                                  <>
                                    {sessions.length > 1 && <p className="exercise-progress-total">Tiempo total acumulado: {formatActivityDuration(totalActiveSeconds)}</p>}
                                    <ul>
                                      {sessions.map((session) => (
                                        <li key={session.id}>
                                          <strong>{formatExerciseSessionDate(session.activityDate)}</strong>
                                          <span>Repeticiones que mostró la guía: {session.completedRepetitions} de {session.configuredRepetitions * session.configuredSeries}.</span>
                                          <span>Series completadas: {session.completedSeries} de {session.configuredSeries}.</span>
                                          <span>Tiempo de actividad: {formatActivityDuration(session.activeSeconds)}.</span>
                                          <SessionReview
                                            patientId={patientProgress.patient.id}
                                            session={session}
                                            onReviewSaved={(sessionId, review) => setPatientProgress((current) => ({
                                              ...current,
                                              sessions: current.sessions.map((item) => item.id === sessionId
                                                ? { ...item, reviews: [review, ...item.reviews] }
                                                : item),
                                            }))}
                                          />
                                        </li>
                                      ))}
                                    </ul>
                                  </>
                                ) : <p className="exercise-progress-empty">Todavía no hay registros de este ejercicio.</p>}
                              </article>
                            )
                          })}
                          {patientProgress.exerciseIds.length === 0 && <p>Este paciente todavía no tiene ejercicios asignados.</p>}
                        </div>
                      </>
                    )}
                  </section>
                ) : (
                  <section className="workspace-card">
                    <label className="patient-search">
                      <Search aria-hidden="true" />
                      <span className="sr-only">Buscar paciente por nombre o apellido</span>
                      <input
                        type="search"
                        placeholder="Buscar paciente por nombre o apellido..."
                        value={progressSearch}
                        onChange={(event) => setProgressSearch(event.target.value)}
                      />
                    </label>
                    {isLoading ? <p role="status">Cargando pacientes…</p> : filteredProgressPatients.length ? (
                      <ul className="patient-list patient-list-scroll">
                        {filteredProgressPatients.map((patient) => (
                          <li key={patient.id}>
                            <button
                              type="button"
                              className="patient-list-button"
                              onClick={() => { setProgressPatientId(patient.id); setPatientProgress(null); setIsProgressLoading(true); setError('') }}
                            >
                              <span><strong>{patient.firstName} {patient.lastName}</strong></span>
                              <span aria-hidden="true">›</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="no-patient-results" role="status">No se encontraron pacientes</p>}
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </main>
      {deleteConfirmationPatient && (
        <DeletePatientModal
          patient={deleteConfirmationPatient}
          isDeleting={isDeleting}
          onCancel={() => { if (!isDeleting) setDeleteConfirmationPatient(null) }}
          onConfirm={deletePatient}
        />
      )}
      {previewExercise && (
        <div className="modal-backdrop therapist-preview-backdrop">
          <div className="therapist-preview-modal" role="dialog" aria-modal="true" aria-label={`Vista previa de ${previewExercise.name}`}>
            <ExercisePlayer
              exercise={previewExercise}
              configuration={exerciseConfigurations[previewExercise.id] || null}
              preview
              onBack={() => setPreviewExercise(null)}
              onFinish={() => setPreviewExercise(null)}
            />
          </div>
        </div>
      )}
      {configuringExercise && (
        <ExerciseConfigurationModal
          exercise={configuringExercise}
          configuration={exerciseConfigurations[configuringExercise.id] || null}
          isSaving={isSaving}
          onCancel={() => { if (!isSaving) setConfiguringExercise(null) }}
          onSave={saveExerciseConfiguration}
        />
      )}
    </section>
  )
}

function DeletePatientModal({ patient, isDeleting, onCancel, onConfirm }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isDeleting) onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDeleting, onCancel])

  return (
    <div className="modal-backdrop delete-patient-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isDeleting) onCancel()
    }}>
      <section
        className="delete-confirmation"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-patient-title"
        aria-describedby="delete-patient-message"
      >
        <p className="eyebrow">CONFIRMAR ELIMINACIÓN</p>
        <h2 id="delete-patient-title">Eliminar paciente</h2>
        <p id="delete-patient-message">
          ¿Confirmás que querés eliminar permanentemente a {patient.firstName} {patient.lastName} y todo su historial clínico? Esta acción no se puede deshacer.
        </p>
        {isDeleting && <p role="status">Eliminando paciente…</p>}
        <div className="delete-confirmation-actions">
          <button type="button" className="delete-confirm-button" onClick={onConfirm} disabled={isDeleting}>
            {isDeleting ? 'Eliminando…' : 'Sí, eliminar'}
          </button>
          <button type="button" className="delete-cancel-button" onClick={onCancel} disabled={isDeleting} autoFocus>
            Cancelar
          </button>
        </div>
      </section>
    </div>
  )
}

function ExerciseConfigurationModal({ exercise, configuration, isSaving, onCancel, onSave }) {
  const [form, setForm] = useState(() => ({
    repetitions: configuration?.repetitions?.toString() || '',
    series: configuration?.series?.toString() || '',
    speed: configuration?.speed || '',
    restSeconds: configuration?.restSeconds?.toString() || '',
    intervalSeconds: configuration?.intervalSeconds?.toString() || '0',
    cognitiveEnabled: configuration?.cognitiveStimulation?.enabled === true,
    cognitiveQuestionCount: String(configuration?.cognitiveStimulation?.questionCount ?? DEFAULT_COGNITIVE_QUESTION_COUNT),
    cognitiveQuestionSeconds: String(configuration?.cognitiveStimulation?.questionSeconds ?? COGNITIVE_QUESTION_DURATION_SECONDS),
  }))
  const [error, setError] = useState('')
  // Aviso si el ejercicio dura poco para leer todas las preguntas (con los segundos elegidos). Solo para los
  // ejercicios con actividad 3D, que tienen una vuelta de duración conocida; no impide guardar.
  const animation = exerciseAnimations[exercise.id]
  const cycleSeconds = animation?.activity?.cycleSeconds
  const speedRate = animation?.speedRates?.[form.speed] ?? 1
  const cognitiveTimeWarning = form.cognitiveEnabled && cycleSeconds
    ? getCognitiveQuestionTimeWarning({
      repetitions: Number(form.repetitions),
      series: Number(form.series),
      intervalSeconds: Number(form.intervalSeconds || 0),
      restSeconds: Number(form.restSeconds || 0),
    }, cycleSeconds / speedRate, Number(form.cognitiveQuestionCount), Number(form.cognitiveQuestionSeconds))
    : null

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSaving) onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSaving, onCancel])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const repetitions = Number(form.repetitions)
    const series = Number(form.series)
    const questionCount = Number(form.cognitiveQuestionCount)
    const questionSeconds = Number(form.cognitiveQuestionSeconds)
    const validSeconds = Number.isInteger(questionSeconds) && questionSeconds >= COGNITIVE_QUESTION_SECONDS_LIMITS.min &&
      questionSeconds <= COGNITIVE_QUESTION_SECONDS_LIMITS.max
    if (form.cognitiveEnabled) {
      const problem = getCognitiveQuestionCountProblem({ repetitions, series }, questionCount) ||
        (validSeconds ? null : `Elegí entre ${COGNITIVE_QUESTION_SECONDS_LIMITS.min} y ${COGNITIVE_QUESTION_SECONDS_LIMITS.max} segundos por pregunta.`)
      if (problem) {
        setError(problem)
        return
      }
    }
    try {
      await onSave({
        repetitions,
        series,
        speed: form.speed,
        restSeconds: Number(form.restSeconds),
        intervalSeconds: Number(form.intervalSeconds || 0),
        cognitiveStimulation: {
          enabled: form.cognitiveEnabled,
          questionCount: Number.isInteger(questionCount) && questionCount >= COGNITIVE_QUESTION_COUNT_LIMITS.min &&
            questionCount <= COGNITIVE_QUESTION_COUNT_LIMITS.max
            ? questionCount
            : DEFAULT_COGNITIVE_QUESTION_COUNT,
          questionSeconds: validSeconds ? questionSeconds : COGNITIVE_QUESTION_DURATION_SECONDS,
        },
      })
    } catch (requestError) {
      setError(requestError.message || 'No se pudo guardar la configuración.')
    }
  }

  return (
    <div
      className="modal-backdrop exercise-configuration-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSaving) onCancel()
      }}
    >
      <section
        className="exercise-configuration-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-configuration-title"
        aria-describedby="exercise-configuration-name"
      >
        <button type="button" className="exercise-configuration-close" onClick={onCancel} disabled={isSaving} aria-label="Cancelar y cerrar">
          <X aria-hidden="true" />
        </button>
        <p className="eyebrow">PLANIFICACIÓN DEL EJERCICIO</p>
        <h2 id="exercise-configuration-title">Configurar ejercicio</h2>
        <p className="exercise-configuration-name" id="exercise-configuration-name">{exercise.name}</p>
        <form className="exercise-configuration-form" onSubmit={submit}>
          <label>
            Repeticiones
            <input
              type="number"
              min="1"
              max="1000"
              step="1"
              required
              autoFocus
              value={form.repetitions}
              onChange={(event) => setForm((current) => ({ ...current, repetitions: event.target.value }))}
            />
          </label>
          <label>
            Series
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={form.series}
              onChange={(event) => setForm((current) => ({ ...current, series: event.target.value }))}
            />
          </label>
          <label>
            Velocidad
            <select
              required
              value={form.speed}
              onChange={(event) => setForm((current) => ({ ...current, speed: event.target.value }))}
            >
              <option value="" disabled>Seleccioná una velocidad</option>
              <option value="lenta">Lenta</option>
              <option value="media">Media</option>
              <option value="rápida">Rápida</option>
            </select>
          </label>
          <label>
            Intervalo entre repeticiones (segundos)
            <input
              type="number"
              min="0"
              max="60"
              step="0.5"
              required
              value={form.intervalSeconds}
              onChange={(event) => setForm((current) => ({ ...current, intervalSeconds: event.target.value }))}
            />
          </label>
          <label>
            Descanso entre series (segundos)
            <input
              type="number"
              min="0"
              max="3600"
              step="1"
              required
              value={form.restSeconds}
              onChange={(event) => setForm((current) => ({ ...current, restSeconds: event.target.value }))}
            />
          </label>
          <fieldset className="exercise-cognitive-section">
            <legend>Estimulación cognitiva</legend>
            <label className="exercise-cognitive-toggle">
              <input
                type="checkbox"
                checked={form.cognitiveEnabled}
                onChange={(event) => setForm((current) => ({ ...current, cognitiveEnabled: event.target.checked }))}
              />
              Activar preguntas durante este ejercicio
            </label>
            <label className="exercise-cognitive-count">
              Cantidad de preguntas
              <input
                type="number"
                min={COGNITIVE_QUESTION_COUNT_LIMITS.min}
                max={COGNITIVE_QUESTION_COUNT_LIMITS.max}
                step="1"
                required={form.cognitiveEnabled}
                disabled={!form.cognitiveEnabled}
                value={form.cognitiveQuestionCount}
                onChange={(event) => setForm((current) => ({ ...current, cognitiveQuestionCount: event.target.value }))}
              />
            </label>
            <label className="exercise-cognitive-count">
              Segundos en pantalla por pregunta
              <input
                type="number"
                min={COGNITIVE_QUESTION_SECONDS_LIMITS.min}
                max={COGNITIVE_QUESTION_SECONDS_LIMITS.max}
                step="1"
                required={form.cognitiveEnabled}
                disabled={!form.cognitiveEnabled}
                value={form.cognitiveQuestionSeconds}
                onChange={(event) => setForm((current) => ({ ...current, cognitiveQuestionSeconds: event.target.value }))}
              />
            </label>
            {cognitiveTimeWarning && <p className="exercise-cognitive-warning" role="status">{cognitiveTimeWarning}</p>}
          </fieldset>
          {error && <p className="form-message error-message" role="alert">{error}</p>}
          <div className="exercise-configuration-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving ? 'Guardando…' : 'Guardar en borrador'}
            </button>
            <button type="button" className="delete-cancel-button" onClick={onCancel} disabled={isSaving}>Cancelar</button>
          </div>
        </form>
      </section>
    </div>
  )
}

function PatientCreationForm({ form, setForm, isSaving, onSubmit }) {
  const updateForm = (field) => (event) => setForm({ ...form, [field]: event.target.value })
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  return (
    <section className="workspace-card">
      <h2>Crear cuenta de paciente</h2>
      <form className="patient-form" onSubmit={onSubmit}>
        <label>Nombre<input required maxLength={100} value={form.firstName} onChange={updateForm('firstName')} /></label>
        <label>Apellido<input required maxLength={100} value={form.lastName} onChange={updateForm('lastName')} /></label>
        <label>DNI<input required inputMode="numeric" pattern="[0-9]{7,8}" maxLength={8} value={form.dni} onChange={updateForm('dni')} /></label>
        <div className="patient-form-date-field">
          <label htmlFor="patient-birth-date">Fecha de nacimiento (opcional)</label>
          <DatePicker
            id="patient-birth-date"
            label="Fecha de nacimiento"
            value={form.birthDate}
            clearable
            onChange={(birthDate) => setForm((current) => ({ ...current, birthDate }))}
          />
        </div>
        <div className="patient-password-field">
          <label htmlFor="new-patient-password">Contraseña inicial</label>
          <div className="password-input-wrap">
            <input
              id="new-patient-password"
              required
              type={isPasswordVisible ? 'text' : 'password'}
              minLength={5}
              maxLength={12}
              autoComplete="new-password"
              aria-describedby="new-patient-password-help"
              value={form.password}
              onChange={updateForm('password')}
            />
            <PasswordVisibilityToggle
              isVisible={isPasswordVisible}
              onToggle={() => setIsPasswordVisible((visible) => !visible)}
            />
          </div>
          <small className="patient-password-help" id="new-patient-password-help">
            La contraseña inicial debe tener entre 5 y 12 caracteres. Podés combinar letras, números y signos. Compartila con el paciente de forma segura.
          </small>
        </div>
        <button className="primary-button" disabled={isSaving}>{isSaving ? 'Creando…' : 'Crear paciente'} <span>→</span></button>
      </form>
    </section>
  )
}

function PatientWorkspace({ user, onLogout }) {
  const [patient, setPatient] = useState(null)
  const [exerciseIds, setExerciseIds] = useState([])
  const [exerciseConfigurations, setExerciseConfigurations] = useState({})
  const [completedExerciseIds, setCompletedExerciseIds] = useState([])
  const [upcomingAppointment, setUpcomingAppointment] = useState(null)
  const [appointmentError, setAppointmentError] = useState('')
  const [selectedExercise, setSelectedExercise] = useState(null)
  const [openCategory, setOpenCategory] = useState(null)
  const [error, setError] = useState('')
  const appointmentRequestId = useRef(0)

  const refreshCompletedExercises = async () => {
    try {
      const { completedExerciseIds: result } = await apiRequest('/api/patient/exercise-progress/today')
      setCompletedExerciseIds(result)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  useEffect(() => {
    apiRequest('/api/patient/me')
      .then(({ patient: record }) => setPatient(record))
      .catch((requestError) => setError(requestError.message))
  }, [])

  useEffect(() => {
    apiRequest('/api/patient/exercises')
      .then(({ exerciseIds: result, configurations }) => {
        setExerciseIds(result)
        setExerciseConfigurations(Object.fromEntries(
          (configurations || []).map((configuration) => [configuration.exerciseId, configuration])
        ))
      })
      .catch((requestError) => setError(requestError.message))
  }, [])

  useEffect(() => {
    let active = true
    apiRequest('/api/patient/exercise-progress/today')
      .then(({ completedExerciseIds: result }) => {
        if (active) setCompletedExerciseIds(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const loadUpcomingAppointment = async () => {
      const requestId = ++appointmentRequestId.current
      try {
        const { appointment } = await apiRequest('/api/patient/appointments/upcoming')
        if (appointmentRequestId.current === requestId) {
          setUpcomingAppointment(appointment)
          setAppointmentError('')
        }
      } catch (requestError) {
        if (appointmentRequestId.current === requestId) setAppointmentError(requestError.message)
      }
    }
    const handleFocus = () => { void loadUpcomingAppointment() }
    void loadUpcomingAppointment()
    const intervalId = window.setInterval(loadUpcomingAppointment, 30_000)
    window.addEventListener('focus', handleFocus)
    return () => {
      appointmentRequestId.current += 1
      window.clearInterval(intervalId)
      window.removeEventListener('focus', handleFocus)
    }
  }, [])

  const openAssignedExercise = async (exercise) => {
    setError('')
    try {
      const result = await apiRequest(`/api/patient/exercises/${encodeURIComponent(exercise.id)}`)
      setSelectedExercise(result)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const logout = async () => {
    try {
      await onLogout()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const returnToExerciseList = async () => {
    await refreshCompletedExercises()
    setSelectedExercise(null)
  }

  if (selectedExercise) {
    return (
      <section className="patient-exercise-view">
        {exerciseAnimations[selectedExercise.exercise.id] ? (
          <ExercisePlayer
            exercise={selectedExercise.exercise}
            configuration={selectedExercise.configuration}
            onBack={returnToExerciseList}
            onFinish={returnToExerciseList}
          />
        ) : (
          <ExerciseDetailView exercise={selectedExercise.exercise} onBack={returnToExerciseList} />
        )}
      </section>
    )
  }

  return (
    <section className="workspace-page patient-workspace">
      <header className="workspace-header"><div className="brand-mark" aria-label="ReHabita"><span className="brand-symbol"><HeartPulse aria-hidden="true" /></span><span>ReHabita</span></div><button className="guest-back" onClick={logout}>Cerrar sesión</button></header>
      <div className="workspace-content">
        <p className="eyebrow">ESPACIO DEL PACIENTE</p>
        <h1>{patient ? `Hola, ${patient.firstName}` : `Hola, ${user.displayName}`}</h1>
        {error && <p className="form-message error-message" role="alert">{error}</p>}
        {appointmentError && <p className="form-message error-message" role="alert">{appointmentError}</p>}
        {upcomingAppointment && (
          <div className={upcomingAppointment.observations?.trim() ? 'patient-appointment-cards has-message' : 'patient-appointment-cards'}>
            <section className="patient-upcoming-appointment" aria-labelledby="upcoming-appointment-title">
              <div className="patient-appointment-icon"><CalendarDays aria-hidden="true" /></div>
              <div className="patient-appointment-content">
                <p className="eyebrow">PRÓXIMA CITA</p>
                <h2 id="upcoming-appointment-title">{formatPatientAppointmentDate(upcomingAppointment.date)}</h2>
                <p className="patient-appointment-time"><Clock3 aria-hidden="true" /> {upcomingAppointment.startTime}–{upcomingAppointment.endTime}</p>
                <p className="patient-appointment-location"><MapPin aria-hidden="true" /> <span>Dolores, Buenos Aires<br />Calle Mar del Plata 47</span></p>
              </div>
            </section>
            {upcomingAppointment.observations?.trim() && (
              <section className="patient-appointment-message" aria-labelledby="patient-appointment-message-title">
                <div className="patient-appointment-icon"><MessageSquare aria-hidden="true" /></div>
                <div className="patient-appointment-message-content">
                  <h2 id="patient-appointment-message-title">Un mensaje para vos</h2>
                  <p>{upcomingAppointment.observations}</p>
                </div>
              </section>
            )}
          </div>
        )}
        <section className="workspace-card">
          <h2>Lista de categorías y ejercicios</h2>
          {exerciseIds.length ? (
            <ExerciseCategories
              mode="patient"
              openCategory={openCategory}
              setOpenCategory={setOpenCategory}
              selectedExerciseIds={exerciseIds}
              exerciseConfigurations={exerciseConfigurations}
              completedExerciseIds={completedExerciseIds}
              onSelectExercise={openAssignedExercise}
            />
          ) : <p>Tu terapeuta todavía no asignó ejercicios.</p>}
        </section>
      </div>
    </section>
  )
}

function formatActivityDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  const minuteLabel = minutes === 1 ? 'minuto' : 'minutos'
  const secondLabel = remainingSeconds === 1 ? 'segundo' : 'segundos'
  if (!minutes) return `${remainingSeconds} ${secondLabel}`
  if (!remainingSeconds) return `${minutes} ${minuteLabel}`
  return `${minutes} ${minuteLabel} y ${remainingSeconds} ${secondLabel}`
}

function formatExerciseSessionDate(value) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    dateStyle: 'long',
  }).format(new Date(`${value}T12:00:00Z`))
}

function formatPlanCreatedAt(value) {
  const timestamp = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`)
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(timestamp)
}

function formatPatientAppointmentDate(value) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00Z`))
}

export default App
