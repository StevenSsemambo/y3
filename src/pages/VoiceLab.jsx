import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak, getSetting, setSetting } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, getOfflineResponse, updateCommSkillScore } from '../ai/fluxEngine'
import { speak, ttsAvailable, stopSpeaking } from '../ai/voiceEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const lab = COMM_CURRICULUM.voice_lab

const MODULE_COLORS = {
  warmup:      'var(--aqua)',
  projection:  'var(--amber)',
  resonance:   'var(--violet)',
  articulation:'var(--rose)',
  variety:     'var(--jade)',
}

export default function VoiceLab() {
  const [activeModule, setActiveModule] = useState(null)
  const [exerciseIdx, setExerciseIdx] = useState(0)
  const [completed, setCompleted] = useState({})
  const [sessionDone, setSessionDone] = useState(false)
  const [fluxMsg, setFluxMsg] = useState('')
  const [timer, setTimer] = useState(0)
  const [timerActive, setTimerActive] = useState(false)
  const timerRef = useRef(null)
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    getSetting('voicelab_completed', {}).then(c => setCompleted(c || {}))
    const msgs = [
      "Your voice is a physical instrument. Today we train it like one.",
      "15 minutes of vocal training daily produces measurable change within 2 weeks. Let's begin.",
      "Every great speaker has a vocal warm-up ritual. Today you're building yours.",
    ]
    setFluxMsg(msgs[Math.floor(Math.random() * msgs.length)])
  }, [])

  useEffect(() => {
    if (timerActive) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [timerActive])

  const startModule = (mod) => {
    setActiveModule(mod)
    setExerciseIdx(0)
    setSessionDone(false)
    setTimer(0)
    setTimerActive(true)
  }

  const handleNext = async () => {
    const mod = activeModule
    if (exerciseIdx < mod.exercises.length - 1) {
      setExerciseIdx(i => i + 1)
    } else {
      // Module complete
      setTimerActive(false)
      const key = mod.id
      const updated = { ...completed, [key]: (completed[key] || 0) + 1 }
      setCompleted(updated)
      await setSetting('voicelab_completed', updated)
      await addSession(`voicelab_${key}`, 85, { module: key, duration: timer })
      await markTodayStreak()
      await updateCommSkillScore(key === 'warmup' ? 'vocal_warmup' : key === 'variety' ? 'vocal_variety' : key, 80 + Math.round(Math.random() * 15))
      await refreshProfile()
      setSessionDone(true)
      const msg = `${mod.title} complete. Your voice just got training it will remember. That's real physiology.`
      setFluxMsg(msg)
      fluxSay(msg)
      triggerFlux(msg)
    }
  }

  const speakInstruction = (text) => {
    if (ttsAvailable()) speak(text, { ageGroup: ag, rate: 0.85 })
  }

  const getModuleCompletion = (modId) => completed[modId] || 0
  const totalSessions = Object.values(completed).reduce((a, b) => a + b, 0)

  const activeEx = activeModule?.exercises?.[exerciseIdx]
  const color = activeModule ? MODULE_COLORS[activeModule.id] || 'var(--aqua)' : 'var(--aqua)'

  return (
    <div className="min-h-full pb-4">
      {/* Header */}
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => { stopSpeaking(); navigate(-1) }}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white truncate">Voice Lab 🎙️</h1>
          <p className="text-xs text-white/40">{totalSessions} training sessions completed</p>
        </div>
      </div>

      {/* Flux */}
      <div className="px-4 mb-4">
        <div className="card flex items-start gap-3">
          <div className="animate-flux-float flex-shrink-0">
            <Flux size={44} ageGroup={ag} mood="happy" />
          </div>
          <p className="text-white/80 text-sm leading-relaxed">{fluxMsg}</p>
        </div>
      </div>

      {/* Active module view */}
      {activeModule ? (
        <div className="px-4 space-y-4 animate-fade-in">
          {sessionDone ? (
            <div className="card-lg text-center space-y-4 py-8">
              <div className="text-4xl">🎤</div>
              <p className="text-white font-bold text-lg">{activeModule.title} complete!</p>
              <p className="text-white/60 text-sm">Duration: {Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')}</p>
              <p className="text-white/70 text-sm leading-relaxed">{fluxMsg}</p>
              <div className="flex gap-3">
                <button onClick={() => { setActiveModule(null); setSessionDone(false) }}
                  className="flex-1 btn-ghost py-3 text-sm">All modules</button>
                <button onClick={() => startModule(activeModule)}
                  className="flex-1 btn py-3 text-sm rounded-2xl font-semibold"
                  style={{ background: color, color: '#05080f' }}>Do again</button>
              </div>
            </div>
          ) : (
            <>
              {/* Module header */}
              <div className="flex items-center justify-between">
                <button onClick={() => { setActiveModule(null); setTimerActive(false) }}
                  className="text-white/40 text-sm hover:text-white/70">← Modules</button>
                <div className="flex items-center gap-2 text-white/40 text-xs">
                  <span className="animate-record" style={{ color }}>●</span>
                  <span>{Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')}</span>
                </div>
              </div>

              {/* Progress pills */}
              <div className="flex gap-1.5">
                {activeModule.exercises.map((_, i) => (
                  <div key={i} className="flex-1 h-1.5 rounded-full transition-all"
                    style={{ background: i < exerciseIdx ? color : i === exerciseIdx ? `${color}80` : 'rgba(255,255,255,0.1)' }} />
                ))}
              </div>

              {/* Exercise card */}
              <div className="card-lg space-y-4 animate-scale-in">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
                    style={{ background: `${color}20`, color }}>
                    {exerciseIdx + 1}
                  </span>
                  <h3 className="text-white font-semibold">{activeEx?.title}</h3>
                </div>
                <p className="text-white/75 text-sm leading-relaxed">{activeEx?.instruction}</p>

                {/* Tip */}
                <div className="glass rounded-xl p-3 border" style={{ borderColor:`${color}25`, background:`${color}08` }}>
                  <p className="text-xs font-semibold mb-0.5" style={{ color }}>Why this works</p>
                  <p className="text-white/60 text-xs leading-relaxed">{activeEx?.tip}</p>
                </div>

                <div className="flex gap-3">
                  <button onClick={() => speakInstruction(activeEx?.instruction)}
                    className="btn-ghost py-3 px-4 text-sm">🔊</button>
                  {exerciseIdx > 0 && (
                    <button onClick={() => setExerciseIdx(i => i - 1)}
                      className="btn-ghost py-3 px-4 text-sm">←</button>
                  )}
                  <button onClick={handleNext}
                    className="flex-1 btn py-3 text-sm rounded-2xl font-semibold"
                    style={{ background: color, color: '#05080f' }}>
                    {exerciseIdx < activeModule.exercises.length - 1 ? 'Next →' : '✓ Complete'}
                  </button>
                </div>
              </div>

              {/* All exercises mini-list */}
              <div className="space-y-1.5">
                {activeModule.exercises.map((ex, i) => (
                  <button key={i} onClick={() => setExerciseIdx(i)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 transition-all ${i === exerciseIdx ? 'glass' : 'hover:glass'}`}
                    style={i === exerciseIdx ? { borderColor:`${color}20`, border:'1px solid' } : {}}>
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs flex-shrink-0"
                      style={{ background: i < exerciseIdx ? `${color}30` : 'rgba(255,255,255,0.08)', color: i < exerciseIdx ? color : 'rgba(255,255,255,0.4)' }}>
                      {i < exerciseIdx ? '✓' : i + 1}
                    </span>
                    <p className={`text-xs ${i === exerciseIdx ? 'text-white' : 'text-white/40'}`}>{ex.title}</p>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Module list */
        <div className="px-4 space-y-3 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Your voice has four physical systems — respiration, phonation, resonance, and articulation. Each module trains one. Start with the warm-up daily, then cycle through the others.
            </p>
          </div>

          {lab.modules.map(mod => {
            const c = MODULE_COLORS[mod.id] || 'var(--aqua)'
            const sessions = getModuleCompletion(mod.id)
            return (
              <button key={mod.id} onClick={() => startModule(mod)}
                className="w-full card-lg text-left hover:border-white/10 active:scale-98 transition-all space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ background:`${c}15` }}>
                    <div className="w-4 h-4 rounded-full" style={{ background: c }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white font-semibold text-sm">{mod.title}</p>
                      {sessions > 0 && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full"
                          style={{ background:`${c}20`, color: c }}>{sessions}×</span>
                      )}
                    </div>
                    <p className="text-white/40 text-xs mt-0.5">{mod.duration} · {mod.exercises.length} exercises</p>
                  </div>
                  <span className="text-white/30 text-lg">→</span>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {mod.exercises.slice(0,3).map((ex, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 rounded-lg glass text-white/40 truncate" style={{ maxWidth:'130px' }}>
                      {ex.title}
                    </span>
                  ))}
                  {mod.exercises.length > 3 && (
                    <span className="text-xs px-2 py-0.5 rounded-lg glass text-white/30">+{mod.exercises.length-3}</span>
                  )}
                </div>
              </button>
            )
          })}

          {/* Science note */}
          <div className="glass rounded-2xl p-4 border border-aqua/15">
            <p className="text-aqua/70 text-xs font-semibold mb-1">The science</p>
            <p className="text-white/50 text-xs leading-relaxed">
              Voice training builds muscle memory in your articulators and strengthens the neural pathways between your brain's motor cortex and vocal system. 15 minutes daily for 3 weeks creates lasting change — the same mechanism as any physical skill.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
