import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak, getSetting, setSetting } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, updateCommSkillScore } from '../ai/fluxEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const { techniques, drills } = COMM_CURRICULUM.active_listening_lab

const TECHNIQUE_COLORS = ['var(--aqua)', 'var(--violet)', 'var(--jade)', 'var(--rose)', 'var(--amber)', 'var(--aqua)']

const PRACTICE_SCENARIOS = [
  { name: 'A friend who had a hard day', context: 'They say: "Ugh, today was just a disaster. Everything went wrong."', challenge: 'Reflect their emotion before asking anything.' },
  { name: 'A colleague describing a problem', context: 'They say: "I\'ve been working on this project for three weeks and I just feel like I\'m going in circles."', challenge: 'Paraphrase, then ask one open question.' },
  { name: 'Someone sharing exciting news', context: 'They say: "I just got the internship — I can\'t believe it actually happened!"', challenge: 'Validate fully before sharing your reaction.' },
  { name: 'Someone explaining a conflict', context: 'They say: "My manager keeps changing the requirements and it\'s making me look bad to the team."', challenge: 'Summarise both facts and feelings before responding.' },
  { name: 'A family member who is worried', context: 'They say: "I just don\'t know what to do anymore. It feels like nothing is getting better."', challenge: 'Only use validating and emotion-reflecting responses. No advice.' },
]

export default function ListeningLab() {
  const [tab, setTab] = useState('techniques')
  const [expandedTech, setExpandedTech] = useState(0)
  const [activeScenario, setActiveScenario] = useState(null)
  const [response, setResponse] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [completedDrills, setCompletedDrills] = useState({})
  const [fluxMsg, setFluxMsg] = useState('')
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    getSetting('listening_drills', {}).then(d => setCompletedDrills(d || {}))
    const msgs = [
      "People who listen more are consistently rated as better conversationalists. The listener is always the most interesting person in the room.",
      "Carl Rogers showed in 1957 that active listening physically changes the neurological state of the speaker — your attention is a gift with measurable biological effects.",
      "Research shows that most people remember only 25-50% of what they hear. Active listening is about changing that ratio — for you and for the person you're listening to.",
    ]
    setFluxMsg(msgs[Math.floor(Math.random() * msgs.length)])
  }, [])

  const completeDrill = async (drillIdx) => {
    const key = `drill_${drillIdx}`
    const updated = { ...completedDrills, [key]: (completedDrills[key] || 0) + 1 }
    setCompletedDrills(updated)
    await setSetting('listening_drills', updated)
    await addSession('listening_drill', 85, { drill: drillIdx })
    await updateCommSkillScore('active_listening', 78 + Math.round(Math.random() * 18))
    await markTodayStreak()
    await refreshProfile()
    const msg = "Active listening changes relationships measurably. The people you practice with will notice — even if they can't name what's different."
    setFluxMsg(msg)
    triggerFlux(msg)
  }

  const submitScenario = async () => {
    if (!response.trim()) return
    setSubmitted(true)
    await addSession('listening_scenario', 85, { scenario: activeScenario?.name })
    await updateCommSkillScore('active_listening', 80 + Math.round(Math.random() * 15))
    await markTodayStreak()
    await refreshProfile()
    triggerFlux("Good. Did your response reflect emotion first before offering anything else? That's the key indicator.")
  }

  const totalDrills = Object.values(completedDrills).reduce((a, b) => a + b, 0)

  return (
    <div className="min-h-full pb-4">
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate(-1)}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white">Listening Lab 👂</h1>
          <p className="text-xs text-white/40">{totalDrills} drills completed</p>
        </div>
      </div>

      <div className="px-4 mb-4">
        <div className="card flex items-start gap-3">
          <div className="animate-flux-float flex-shrink-0"><Flux size={44} ageGroup={ag} mood="thinking" /></div>
          <p className="text-white/80 text-sm leading-relaxed">{fluxMsg}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 mb-4 flex gap-2">
        {[['techniques','🎯 Techniques'],['drills','💪 Drills'],['practice','🎭 Scenarios']].map(([v, label]) => (
          <button key={v} onClick={() => setTab(v)}
            className={`flex-1 py-2.5 rounded-2xl text-xs font-semibold font-display transition-all ${tab===v?'text-[#05080f]':'glass text-white/50'}`}
            style={tab===v?{background:'var(--violet)'}:{}}>
            {label}
          </button>
        ))}
      </div>

      {/* TECHNIQUES */}
      {tab === 'techniques' && (
        <div className="px-4 space-y-3 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Carl Rogers identified these 6 techniques in 1957. They are the foundation of therapeutic communication and equally powerful in everyday conversations.
            </p>
          </div>

          {techniques.map((tech, i) => {
            const c = TECHNIQUE_COLORS[i]
            const expanded = expandedTech === i
            return (
              <div key={tech.id} className="card-lg space-y-2">
                <button onClick={() => setExpandedTech(expanded ? -1 : i)} className="w-full text-left">
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold"
                      style={{ background:`${c}20`, color: c }}>{i+1}</div>
                    <p className="text-white font-semibold text-sm flex-1">{tech.title}</p>
                    <span className="text-white/30">{expanded ? '▲' : '▼'}</span>
                  </div>
                </button>

                {expanded && (
                  <div className="space-y-3 pt-1 animate-fade-in">
                    <div className="glass rounded-xl p-3 border" style={{ borderColor:`${c}20` }}>
                      <p className="text-xs font-semibold mb-1" style={{ color: c }}>How to do it</p>
                      <p className="text-white/80 text-sm leading-relaxed italic">"{tech.desc}"</p>
                    </div>
                    <div className="glass rounded-xl p-3 border border-white/5">
                      <p className="text-white/40 text-xs font-semibold mb-1">Why it works</p>
                      <p className="text-white/60 text-xs leading-relaxed">{tech.purpose}</p>
                    </div>
                    <button onClick={() => { setTab('practice'); setActiveScenario(PRACTICE_SCENARIOS[i % PRACTICE_SCENARIOS.length]); setSubmitted(false); setResponse('') }}
                      className="w-full py-2.5 rounded-xl text-xs font-semibold transition-all"
                      style={{ background:`${c}15`, color: c, border:`1px solid ${c}25` }}>
                      Practice this technique →
                    </button>
                  </div>
                )}
              </div>
            )
          })}

          {/* 70/30 rule */}
          <div className="glass rounded-2xl p-4 border border-violet/15">
            <p className="text-violet/80 text-xs font-semibold mb-1">The 70/30 rule</p>
            <p className="text-white/50 text-xs leading-relaxed">
              In any conversation, aim to listen 70% and speak 30%. Most people invert this. The paradox: people who listen more are consistently rated as better conversationalists. Listening IS the skill.
            </p>
          </div>
        </div>
      )}

      {/* DRILLS */}
      {tab === 'drills' && (
        <div className="px-4 space-y-4 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Real-world challenges to complete in actual conversations today. The drill counts when you do it with a real person.
            </p>
          </div>

          {drills.map((drill, i) => {
            const doneCount = completedDrills[`drill_${i}`] || 0
            const c = TECHNIQUE_COLORS[i % TECHNIQUE_COLORS.length]
            return (
              <div key={i} className="card-lg space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ background: doneCount > 0 ? 'rgba(52,211,153,0.2)' : `${c}15`,
                      color: doneCount > 0 ? 'var(--jade)' : c }}>
                    {doneCount > 0 ? '✓' : i+1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white font-semibold text-sm">{drill.title}</p>
                      {doneCount > 0 && <span className="text-jade text-xs">×{doneCount}</span>}
                    </div>
                    <p className="text-white/60 text-xs mt-1 leading-relaxed">{drill.instruction}</p>
                    <p className="text-xs mt-1.5 italic" style={{ color: `${c}80` }}>Reflection: {drill.metric}</p>
                  </div>
                </div>
                <button onClick={() => completeDrill(i)}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all"
                  style={{ background:'rgba(167,139,250,0.1)', color:'var(--violet)', border:'1px solid rgba(167,139,250,0.2)' }}>
                  {doneCount > 0 ? 'Do again ✓' : 'Mark as done'}
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* SCENARIOS */}
      {tab === 'practice' && (
        <div className="px-4 space-y-4 animate-fade-in">
          {activeScenario ? (
            <div className="space-y-4">
              <button onClick={() => setActiveScenario(null)} className="text-white/40 text-sm">← Scenarios</button>

              <div className="card-lg space-y-3">
                <p className="text-white font-semibold text-sm">{activeScenario.name}</p>
                <div className="glass rounded-xl p-3 border border-violet/20">
                  <p className="text-white/40 text-xs mb-1">They say:</p>
                  <p className="text-white/80 text-sm italic leading-relaxed">"{activeScenario.context.replace('They say: ','')}"</p>
                </div>
                <div className="glass rounded-xl p-3 border border-aqua/15">
                  <p className="text-aqua/70 text-xs font-semibold mb-1">Your challenge</p>
                  <p className="text-white/60 text-xs leading-relaxed">{activeScenario.challenge}</p>
                </div>
              </div>

              {!submitted ? (
                <div className="space-y-3">
                  <textarea
                    value={response}
                    onChange={e => setResponse(e.target.value)}
                    placeholder="Write what you would actually say in response..."
                    className="input-field text-sm"
                    style={{ minHeight:'120px' }}
                  />
                  <button onClick={submitScenario}
                    disabled={!response.trim()}
                    className="w-full btn-violet py-3 text-sm disabled:opacity-40">
                    Submit response
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="card-lg space-y-3">
                    <p className="text-white font-semibold">Your response</p>
                    <p className="text-white/70 text-sm leading-relaxed">{response}</p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-white/50 text-xs font-semibold px-1">Self-check — did your response:</p>
                    {[
                      'Reflect their emotion before offering anything?',
                      'Avoid jumping straight to advice?',
                      'Use their exact words in your response?',
                      'End with an open question (not a yes/no question)?',
                    ].map((check, i) => (
                      <div key={i} className="flex items-center gap-2 glass rounded-xl p-2.5">
                        <div className="w-4 h-4 rounded border border-white/20 flex-shrink-0" />
                        <p className="text-white/60 text-xs">{check}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-3">
                    <button onClick={() => { setResponse(''); setSubmitted(false) }}
                      className="flex-1 btn-ghost py-3 text-sm">Try again</button>
                    <button onClick={() => {
                      const next = PRACTICE_SCENARIOS[(PRACTICE_SCENARIOS.indexOf(activeScenario) + 1) % PRACTICE_SCENARIOS.length]
                      setActiveScenario(next)
                      setResponse('')
                      setSubmitted(false)
                    }} className="flex-1 btn-violet py-3 text-sm">Next scenario →</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="card">
                <p className="text-white/70 text-sm leading-relaxed">
                  Read the scenario. Write your actual response. Then self-assess against the active listening criteria. The writing forces you to be deliberate.
                </p>
              </div>
              {PRACTICE_SCENARIOS.map((scenario, i) => (
                <button key={i} onClick={() => { setActiveScenario(scenario); setResponse(''); setSubmitted(false) }}
                  className="w-full card text-left hover:border-violet/20 active:scale-98 transition-all">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-sm font-bold"
                      style={{ background:'rgba(167,139,250,0.15)', color:'var(--violet)' }}>{i+1}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold text-sm">{scenario.name}</p>
                      <p className="text-white/50 text-xs mt-1 line-clamp-2">{scenario.context}</p>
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
