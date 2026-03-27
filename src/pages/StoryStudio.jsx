import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, updateCommSkillScore, getOfflineResponse } from '../ai/fluxEngine'
import { speak, stopSpeaking, ttsAvailable } from '../ai/voiceEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const { frameworks, hookTypes, drills } = COMM_CURRICULUM.storytelling_studio

const FRAMEWORK_COLORS = {
  carnegie:  'var(--violet)',
  three_act: 'var(--aqua)',
  star:      'var(--amber)',
  prep:      'var(--jade)',
}

export default function StoryStudio() {
  const [tab, setTab] = useState('frameworks') // frameworks | hooks | drills
  const [activeDrill, setActiveDrill] = useState(null)
  const [recording, setRecording] = useState(false)
  const [timer, setTimer] = useState(0)
  const [timerMax, setTimerMax] = useState(60)
  const [timerActive, setTimerActive] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [drillDone, setDrillDone] = useState(false)
  const [expandedFramework, setExpandedFramework] = useState(null)
  const [expandedHook, setExpandedHook] = useState(null)
  const [fluxMsg, setFluxMsg] = useState('')
  const recRef = useRef(null)
  const timerRef = useRef(null)
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    const msgs = [
      "Stories are remembered 22 times longer than facts. Every drill here is building your most powerful communication skill.",
      "The Carnegie formula has been taught to over 8 million people worldwide. It works because it matches how human memory stores experience.",
      "Every great communicator has 5–10 stories they know cold. Today you start building yours.",
    ]
    setFluxMsg(msgs[Math.floor(Math.random() * msgs.length)])
  }, [])

  useEffect(() => {
    if (timerActive) {
      timerRef.current = setInterval(() => {
        setTimer(t => {
          if (t >= timerMax) {
            clearInterval(timerRef.current)
            setTimerActive(false)
            stopListening()
            return timerMax
          }
          return t + 1
        })
      }, 1000)
    } else clearInterval(timerRef.current)
    return () => clearInterval(timerRef.current)
  }, [timerActive, timerMax])

  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return
    const rec = new SR()
    rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US'
    rec.onresult = (e) => {
      setTranscript(Array.from(e.results).map(r => r[0].transcript).join(' '))
    }
    rec.onerror = () => setRecording(false)
    rec.onend = () => setRecording(false)
    recRef.current = rec
    rec.start()
    setRecording(true)
    setTimerActive(true)
    setTimer(0)
  }, [])

  const stopListening = useCallback(async () => {
    recRef.current?.stop()
    setRecording(false)
    setTimerActive(false)
  }, [])

  const completeDrill = async () => {
    await addSession('story_drill', 85, { drill: activeDrill?.title, duration: timer })
    await updateCommSkillScore('storytelling', 75 + Math.round(Math.random() * 20))
    await markTodayStreak()
    await refreshProfile()
    setDrillDone(true)
    const msg = "You just practised the most powerful communication skill there is. Every story you tell, even in practice, is building the neural pathway for confident storytelling."
    setFluxMsg(msg)
    fluxSay(msg)
    triggerFlux(msg)
  }

  const startDrill = (drill) => {
    const durationMap = { '30-second story': 30, '60-second story': 60, "Show don't tell": 45, 'The callback': 60, 'Hook drill — all five types': 90 }
    const dur = durationMap[drill.title] || 60
    setTimerMax(dur)
    setActiveDrill(drill)
    setDrillDone(false)
    setTranscript('')
    setTimer(0)
    setTimerActive(false)
    setTab('drills')
  }

  const timerPct = timerMax > 0 ? (timer / timerMax) * 100 : 0
  const timerColor = timerPct < 60 ? 'var(--jade)' : timerPct < 85 ? 'var(--amber)' : 'var(--rose)'

  return (
    <div className="min-h-full pb-4">
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => { stopSpeaking(); navigate(-1) }}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white">Storytelling Studio 📖</h1>
          <p className="text-xs text-white/40">Frameworks · Hooks · Timed drills</p>
        </div>
      </div>

      <div className="px-4 mb-4">
        <div className="card flex items-start gap-3">
          <div className="animate-flux-float flex-shrink-0"><Flux size={44} ageGroup={ag} mood="happy" /></div>
          <p className="text-white/80 text-sm leading-relaxed">{fluxMsg}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 mb-4 flex gap-2">
        {[['frameworks','🗂️ Frameworks'],['hooks','🪝 Hooks'],['drills','⏱️ Drills']].map(([v, label]) => (
          <button key={v} onClick={() => setTab(v)}
            className={`flex-1 py-2.5 rounded-2xl text-xs font-semibold font-display transition-all ${tab===v?'text-[#05080f]':'glass text-white/50'}`}
            style={tab===v?{background:'var(--violet)'}:{}}>
            {label}
          </button>
        ))}
      </div>

      {/* FRAMEWORKS */}
      {tab === 'frameworks' && (
        <div className="px-4 space-y-3 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Every powerful communicator uses one of these four structures. Master all four and you can organise your thoughts under any condition — planned speech or impromptu moment.
            </p>
          </div>

          {frameworks.map(fw => {
            const c = FRAMEWORK_COLORS[fw.id] || 'var(--violet)'
            const expanded = expandedFramework === fw.id
            return (
              <div key={fw.id} className="card-lg space-y-3">
                <button onClick={() => setExpandedFramework(expanded ? null : fw.id)}
                  className="w-full text-left">
                  <div className="flex items-center gap-3">
                    <div className="flex gap-1.5">
                      {fw.steps.map((s, i) => (
                        <span key={i} className="px-2 py-1 rounded-lg text-xs font-semibold"
                          style={{ background:`${c}20`, color: c }}>{s}</span>
                      ))}
                    </div>
                    <span className="text-white/30 ml-auto">{expanded ? '▲' : '▼'}</span>
                  </div>
                  <p className="text-white font-semibold mt-2">{fw.title}</p>
                  <p className="text-white/40 text-xs mt-0.5">{fw.desc}</p>
                </button>

                {expanded && (
                  <div className="space-y-3 pt-1 animate-fade-in">
                    <div className="flex gap-2">
                      {fw.steps.map((step, i) => (
                        <div key={i} className="flex-1 glass rounded-xl p-3 text-center">
                          <p className="font-bold text-sm" style={{ color: c }}>{step}</p>
                          <p className="text-white/40 text-xs mt-1">
                            {fw.id === 'carnegie'
                              ? ['A vivid scene','What happened','The takeaway'][i]
                              : fw.id === 'three_act'
                              ? ['Create curiosity','Build stakes','Pay it off'][i]
                              : fw.id === 'star'
                              ? ['The context','Your role','What you did','What happened'][i]
                              : ['Your stance','The reason','A real example','Restate stance'][i]}
                          </p>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => { setActiveDrill({ title: `${fw.title} practice`, instruction: `Tell a real story using the ${fw.title} structure. One memory, applied to this exact framework. Go.`, metric: 'Each step clearly present.' }); setTab('drills'); setTimerMax(60); setTimer(0); setDrillDone(false); setTranscript('') }}
                      className="w-full py-2.5 rounded-xl text-xs font-semibold transition-all"
                      style={{ background:`${c}20`, color: c }}>
                      Practice this framework →
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* HOOKS */}
      {tab === 'hooks' && (
        <div className="px-4 space-y-3 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Your first sentence determines whether your audience mentally stays or leaves. These are the 5 hook types that research shows work — for any audience, any topic.
            </p>
          </div>

          {hookTypes.map((hook, i) => {
            const expanded = expandedHook === hook.id
            return (
              <div key={hook.id} className="card-lg space-y-2">
                <button onClick={() => setExpandedHook(expanded ? null : hook.id)}
                  className="w-full text-left">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white font-semibold text-sm">{hook.title}</p>
                      <p className="text-white/40 text-xs mt-0.5">{hook.when.slice(0, 50)}...</p>
                    </div>
                    <span className="text-white/30">{expanded ? '▲' : '▼'}</span>
                  </div>
                </button>

                {expanded && (
                  <div className="space-y-3 animate-fade-in pt-1">
                    <div className="glass rounded-xl p-3 border border-violet/20">
                      <p className="text-white/40 text-xs mb-1">Example</p>
                      <p className="text-violet/90 text-sm italic leading-relaxed">"{hook.example}"</p>
                    </div>
                    <p className="text-white/50 text-xs leading-relaxed">{hook.when}</p>
                    <button onClick={() => { setActiveDrill({ title: `${hook.title} hook`, instruction: `Write and say your own "${hook.title}" hook for any topic you care about. It should create immediate curiosity. Go.`, metric: 'Does it create genuine curiosity?' }); setTab('drills'); setTimerMax(30); setTimer(0); setDrillDone(false); setTranscript('') }}
                      className="w-full py-2.5 rounded-xl text-xs font-semibold text-violet/80"
                      style={{ background:'rgba(167,139,250,0.1)', border:'1px solid rgba(167,139,250,0.2)' }}>
                      Practise this hook type →
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* DRILLS */}
      {tab === 'drills' && (
        <div className="px-4 space-y-4 animate-fade-in">
          {activeDrill ? (
            drillDone ? (
              <div className="card-lg text-center space-y-4 py-8">
                <div className="text-4xl">📖</div>
                <p className="text-white font-bold text-lg">Story drill complete!</p>
                <p className="text-white/70 text-sm leading-relaxed">{fluxMsg}</p>
                <div className="flex gap-3">
                  <button onClick={() => { setActiveDrill(null); setDrillDone(false) }}
                    className="flex-1 btn-ghost py-3 text-sm">All drills</button>
                  <button onClick={() => { setDrillDone(false); setTimer(0); setTranscript('') }}
                    className="flex-1 py-3 rounded-2xl font-semibold text-sm"
                    style={{ background:'var(--violet)', color:'#fff' }}>Again</button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <button onClick={() => setActiveDrill(null)} className="text-white/40 text-sm">← Back</button>
                  <span className="text-white/40 text-xs">{Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')} / {Math.floor(timerMax/60)}:{String(timerMax%60).padStart(2,'0')}</span>
                </div>

                {/* Timer ring */}
                <div className="flex justify-center">
                  <div className="relative w-24 h-24">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
                      <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="5"/>
                      <circle cx="40" cy="40" r="34" fill="none" stroke={timerColor}
                        strokeWidth="5" strokeLinecap="round"
                        strokeDasharray={`${2*Math.PI*34}`}
                        strokeDashoffset={`${2*Math.PI*34*(1-timerPct/100)}`}
                        style={{ transition:'stroke-dashoffset 0.5s, stroke 0.5s' }}/>
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="font-bold text-lg text-white">{timerMax - timer}s</span>
                    </div>
                  </div>
                </div>

                <div className="card-lg space-y-3">
                  <p className="text-white font-semibold">{activeDrill.title}</p>
                  <p className="text-white/70 text-sm leading-relaxed">{activeDrill.instruction}</p>
                  <p className="text-violet/60 text-xs italic">{activeDrill.metric}</p>
                </div>

                {transcript && (
                  <div className="card max-h-32 overflow-y-auto">
                    <p className="text-white/50 text-xs leading-relaxed">{transcript}</p>
                  </div>
                )}

                {/* Progress bar */}
                <div className="prog-track">
                  <div className="prog-fill" style={{ width:`${timerPct}%`, background: timerColor }} />
                </div>

                <div className="flex gap-3">
                  {!recording ? (
                    <button onClick={startListening}
                      className="flex-1 py-4 rounded-2xl font-bold text-sm"
                      style={{ background:'var(--violet)', color:'#fff' }}>
                      🎤 Start Speaking
                    </button>
                  ) : (
                    <button onClick={stopListening}
                      className="flex-1 py-4 rounded-2xl font-bold text-sm animate-record"
                      style={{ background:'rgba(239,68,68,0.7)', color:'#fff' }}>
                      ⏹ Stop
                    </button>
                  )}
                  {(timer > 0 || transcript) && (
                    <button onClick={completeDrill}
                      className="btn-jade py-4 px-5 text-sm">✓ Done</button>
                  )}
                </div>
              </div>
            )
          ) : (
            <>
              <div className="card">
                <p className="text-white/70 text-sm">Timed speaking drills. Record yourself, meet the target, move on. Repetition is the mechanism.</p>
              </div>
              {drills.map((drill, i) => (
                <button key={i} onClick={() => startDrill(drill)}
                  className="w-full card text-left hover:border-violet/20 active:scale-98 transition-all">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-sm font-bold"
                      style={{ background:'rgba(167,139,250,0.15)', color:'var(--violet)' }}>
                      {i+1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold text-sm">{drill.title}</p>
                      <p className="text-white/50 text-xs mt-1">{drill.instruction.slice(0,70)}...</p>
                      <p className="text-violet/50 text-xs mt-1 italic">Target: {drill.metric}</p>
                    </div>
                    <span className="text-white/30">→</span>
                  </div>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
