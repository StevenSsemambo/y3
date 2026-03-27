import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, updateCommSkillScore } from '../ai/fluxEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const { impromptTopics, drills } = COMM_CURRICULUM.presentation_lab

const STRUCTURE_GUIDES = {
  PREP: { steps: ['Point — your position in one sentence', 'Reason — the main reason you hold it', 'Example — a specific story, fact, or case', 'Point — restate your position'], color: 'var(--amber)' },
  Carnegie: { steps: ['Incident — a vivid specific scene', 'Action — what happened or what you did', 'Benefit — what it meant, what changed'], color: 'var(--violet)' },
  '3-Act': { steps: ['Hook — grab attention immediately', 'Tension — the want + the obstacle', 'Resolution — what happened + the lesson'], color: 'var(--aqua)' },
  Hook: { steps: ['Choose your hook type (question / bold / stat / scene / claim)', 'Deliver the hook with full commitment', 'Follow immediately with your key message'], color: 'var(--jade)' },
  Pause: { steps: ['Speak normally', 'End EVERY sentence with a full 2-second pause', 'Notice how the pause changes the weight of your words'], color: 'var(--rose)' },
}

export default function PresentLab() {
  const [view, setView] = useState('home') // home | drill
  const [activeDrill, setActiveDrill] = useState(null)
  const [topic, setTopic] = useState(null)
  const [recording, setRecording] = useState(false)
  const [timer, setTimer] = useState(0)
  const [timerActive, setTimerActive] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [done, setDone] = useState(false)
  const [sessions, setSessions] = useState(0)
  const [fluxMsg, setFluxMsg] = useState('')
  const recRef = useRef(null)
  const timerRef = useRef(null)
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    const msgs = [
      "The goal of impromptu practice is not to be perfect — it's to build the reflex of reaching for structure under pressure.",
      "Every time you use PREP in a practice drill, the pathway from 'question asked' to 'structured answer' gets faster. That's what's being built here.",
      "Public speaking anxiety is overwhelmingly anticipatory — the lead-up is worse than the act. The more reps you get, the smaller the lead-up becomes.",
    ]
    setFluxMsg(msgs[Math.floor(Math.random() * msgs.length)])
  }, [])

  useEffect(() => {
    if (timerActive) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000)
    } else clearInterval(timerRef.current)
    return () => clearInterval(timerRef.current)
  }, [timerActive])

  const randomTopic = () => impromptTopics[Math.floor(Math.random() * impromptTopics.length)]

  const startDrill = (drill) => {
    const t = randomTopic()
    setActiveDrill(drill)
    setTopic(t)
    setDone(false)
    setTranscript('')
    setTimer(0)
    setTimerActive(false)
    setView('drill')
  }

  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return
    const rec = new SR()
    rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US'
    rec.onresult = (e) => setTranscript(Array.from(e.results).map(r => r[0].transcript).join(' '))
    rec.onerror = () => setRecording(false)
    rec.onend = () => setRecording(false)
    recRef.current = rec
    rec.start()
    setRecording(true)
    setTimerActive(true)
  }, [])

  const stopListening = useCallback(() => {
    recRef.current?.stop()
    setRecording(false)
    setTimerActive(false)
  }, [])

  const completeDrill = async () => {
    await addSession(`imprompt_${activeDrill.id}`, 82, { topic, duration: timer, structure: activeDrill.structure })
    await updateCommSkillScore('impromptu', 70 + Math.min(25, Math.round(timer / activeDrill.duration * 25)))
    await updateCommSkillScore('presentation', 70 + Math.round(Math.random() * 20))
    await markTodayStreak()
    await refreshProfile()
    setSessions(s => s + 1)
    setDone(true)
    const msg = timer >= activeDrill.duration * 0.8
      ? "You filled the time and used the structure. That's the whole drill. Each rep makes the next one faster to organise."
      : "Good attempt. The structure is the key — content comes easily when the architecture is ready. Try another topic."
    setFluxMsg(msg)
    triggerFlux(msg)
    fluxSay(msg)
  }

  const guide = activeDrill ? STRUCTURE_GUIDES[activeDrill.structure] : null
  const timerPct = activeDrill ? Math.min(100, (timer / activeDrill.duration) * 100) : 0
  const timerColor = timerPct < 60 ? 'var(--jade)' : timerPct < 90 ? 'var(--amber)' : 'var(--rose)'

  return (
    <div className="min-h-full pb-4">
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate(-1)}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white">Presentation Lab 🎯</h1>
          <p className="text-xs text-white/40">{sessions} drills completed this session</p>
        </div>
      </div>

      <div className="px-4 mb-4">
        <div className="card flex items-start gap-3">
          <div className="animate-flux-float flex-shrink-0"><Flux size={44} ageGroup={ag} mood="happy" /></div>
          <p className="text-white/80 text-sm leading-relaxed">{fluxMsg}</p>
        </div>
      </div>

      {view === 'home' ? (
        <div className="px-4 space-y-4 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Timed impromptu drills with structure guides. A random topic appears — you organise your thoughts using the given framework and speak for the target duration.
            </p>
          </div>

          {drills.map((drill, i) => {
            const c = STRUCTURE_GUIDES[drill.structure]?.color || 'var(--aqua)'
            return (
              <button key={drill.id} onClick={() => startDrill(drill)}
                className="w-full card-lg text-left hover:border-white/10 active:scale-98 transition-all space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 font-bold text-sm"
                    style={{ background:`${c.replace('var(','').replace(')','')}-20`.includes('-') ? `${c}20` : 'rgba(255,255,255,0.1)', color: c }}>
                    {drill.duration}s
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-semibold text-sm">{drill.title}</p>
                    <p className="text-white/50 text-xs mt-0.5">{drill.desc}</p>
                  </div>
                  <span className="pill text-xs px-2 py-1 rounded-lg" style={{ background:`rgba(255,255,255,0.08)`, color:'rgba(255,255,255,0.5)' }}>
                    {drill.structure}
                  </span>
                </div>
              </button>
            )
          })}

          {/* Topic preview */}
          <div className="glass rounded-2xl p-4 border border-amber/15">
            <p className="text-amber/70 text-xs font-semibold mb-2">Example topics</p>
            <div className="space-y-1.5">
              {impromptTopics.slice(0,4).map((t, i) => (
                <p key={i} className="text-white/50 text-xs">"{t}"</p>
              ))}
              <p className="text-white/30 text-xs">+{impromptTopics.length - 4} more...</p>
            </div>
          </div>
        </div>
      ) : (
        /* DRILL VIEW */
        <div className="px-4 space-y-4 animate-fade-in">
          <button onClick={() => { setView('home'); setActiveDrill(null); setRecording(false); setTimerActive(false) }}
            className="text-white/40 text-sm hover:text-white/70">← Back</button>

          {done ? (
            <div className="card-lg text-center space-y-4 py-8">
              <div className="text-4xl">🎯</div>
              <p className="text-white font-bold text-lg">Drill complete!</p>
              <p className="text-white/50 text-sm tabular-nums">{Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')} / {activeDrill.duration}s</p>
              <p className="text-white/70 text-sm leading-relaxed">{fluxMsg}</p>
              {transcript && (
                <div className="card text-left max-h-24 overflow-y-auto">
                  <p className="text-white/50 text-xs">{transcript}</p>
                </div>
              )}
              <div className="flex gap-3">
                <button onClick={() => { setView('home'); setDone(false) }}
                  className="flex-1 btn-ghost py-3 text-sm">Choose drill</button>
                <button onClick={() => { setTopic(randomTopic()); setDone(false); setTimer(0); setTranscript(''); setTimerActive(false) }}
                  className="flex-1 py-3 rounded-2xl font-semibold text-sm"
                  style={{ background: guide?.color || 'var(--amber)', color:'#05080f' }}>
                  New topic →
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Topic */}
              <div className="card-lg text-center space-y-2">
                <p className="text-white/40 text-xs uppercase tracking-wider">Your topic</p>
                <p className="text-white font-bold text-lg leading-tight">"{topic}"</p>
                <p className="text-white/40 text-xs">{activeDrill?.desc}</p>
                <button onClick={() => setTopic(randomTopic())} className="text-xs text-white/30 hover:text-white/60">
                  ↻ Different topic
                </button>
              </div>

              {/* Structure guide */}
              {guide && (
                <div className="card space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: guide.color }}>
                    {activeDrill.structure} structure
                  </p>
                  {guide.steps.map((step, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full flex items-center justify-center text-xs flex-shrink-0 mt-0.5 font-bold"
                        style={{ background:`${guide.color}20`, color: guide.color }}>{i+1}</span>
                      <p className="text-white/70 text-xs leading-relaxed">{step}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Timer */}
              <div className="prog-track">
                <div className="prog-fill" style={{ width:`${timerPct}%`, background: timerColor }} />
              </div>
              <div className="flex justify-between text-xs text-white/40 -mt-2 px-0.5">
                <span>{Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')}</span>
                <span>{activeDrill?.duration}s target</span>
              </div>

              {transcript && (
                <div className="card max-h-24 overflow-y-auto">
                  <p className="text-white/50 text-xs leading-relaxed">{transcript}</p>
                </div>
              )}

              <div className="flex gap-3">
                {!recording ? (
                  <button onClick={startListening}
                    className="flex-1 py-4 rounded-2xl font-bold text-sm"
                    style={{ background: guide?.color || 'var(--amber)', color:'#05080f' }}>
                    🎤 Start Speaking
                  </button>
                ) : (
                  <button onClick={stopListening}
                    className="flex-1 py-4 rounded-2xl font-bold text-sm animate-record"
                    style={{ background:'rgba(239,68,68,0.7)', color:'#fff' }}>
                    ⏹ Stop
                  </button>
                )}
                {timer > 0 && (
                  <button onClick={completeDrill}
                    className="py-4 px-5 rounded-2xl font-semibold text-sm text-[#05080f]"
                    style={{ background:'var(--jade)' }}>✓</button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
