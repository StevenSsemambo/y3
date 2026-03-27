import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak, getSetting, setSetting } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, updateCommSkillScore } from '../ai/fluxEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const { scienceCards, drills } = COMM_CURRICULUM.body_language_lab

export default function PresenceLab() {
  const [tab, setTab] = useState('science')
  const [expandedCard, setExpandedCard] = useState(0)
  const [completedDrills, setCompletedDrills] = useState({})
  const [fluxMsg, setFluxMsg] = useState('')
  const [celebrating, setCelebrating] = useState(null)
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    getSetting('presence_drills', {}).then(d => setCompletedDrills(d || {}))
    const msgs = [
      "55% of communication impact is nonverbal. You were already communicating before you said a word. Today we make that work for you.",
      "Research: viewers watching TED talks on mute rated speakers almost identically to those watching with sound. Your body IS your message.",
      "Presence isn't confidence performing — it's body awareness producing the right signals while you focus on your audience.",
    ]
    setFluxMsg(msgs[Math.floor(Math.random() * msgs.length)])
  }, [])

  const completeDrill = async (drillIdx) => {
    const key = `drill_${drillIdx}`
    const updated = { ...completedDrills, [key]: (completedDrills[key] || 0) + 1 }
    setCompletedDrills(updated)
    await setSetting('presence_drills', updated)
    await addSession('presence_drill', 85, { drill: drillIdx })
    await updateCommSkillScore('body_language', 75 + Math.round(Math.random() * 20))
    await markTodayStreak()
    await refreshProfile()
    setCelebrating(drillIdx)
    const msg = "You just practiced body language awareness. Unlike verbal skills, nonverbal habits change through physical repetition, not just knowledge. Keep practising."
    setFluxMsg(msg)
    triggerFlux(msg)
    setTimeout(() => setCelebrating(null), 2500)
  }

  const totalCompleted = Object.values(completedDrills).reduce((a, b) => a + b, 0)

  return (
    <div className="min-h-full pb-4">
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate(-1)}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white">Presence Lab 👁️</h1>
          <p className="text-xs text-white/40">{totalCompleted} drills completed</p>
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
        {[['science','🔬 Science'],['drills','💪 Drills']].map(([v, label]) => (
          <button key={v} onClick={() => setTab(v)}
            className={`flex-1 py-2.5 rounded-2xl text-xs font-semibold font-display transition-all ${tab===v?'text-[#05080f]':'glass text-white/50'}`}
            style={tab===v?{background:'var(--jade)'}:{}}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'science' && (
        <div className="px-4 space-y-3 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              These findings come from peer-reviewed research on nonverbal communication. Each card ends with one specific, actionable change.
            </p>
          </div>

          {scienceCards.map((card, i) => {
            const expanded = expandedCard === i
            return (
              <div key={i} className="card-lg space-y-2">
                <button onClick={() => setExpandedCard(expanded ? -1 : i)} className="w-full text-left">
                  <div className="flex items-center justify-between">
                    <p className="text-white font-semibold text-sm pr-3">{card.title}</p>
                    <span className="text-white/30 flex-shrink-0">{expanded ? '▲' : '▼'}</span>
                  </div>
                </button>

                {expanded && (
                  <div className="space-y-3 animate-fade-in pt-1">
                    <p className="text-white/70 text-sm leading-relaxed">{card.body}</p>
                    <div className="glass rounded-xl p-3 border border-jade/20"
                      style={{ background:'rgba(52,211,153,0.05)' }}>
                      <p className="text-jade/80 text-xs font-semibold mb-1">Your action</p>
                      <p className="text-white/70 text-xs leading-relaxed">{card.action}</p>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {/* The Mehrabian stat */}
          <div className="card-lg space-y-3">
            <p className="text-white font-semibold text-sm">The 55-38-7 rule</p>
            {[
              { label: 'Body language', pct: 55, color: 'var(--jade)' },
              { label: 'Vocal tone', pct: 38, color: 'var(--aqua)' },
              { label: 'Words', pct: 7, color: 'var(--violet)' },
            ].map(item => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-white/60">{item.label}</span>
                  <span className="font-semibold" style={{ color: item.color }}>{item.pct}%</span>
                </div>
                <div className="prog-track">
                  <div className="prog-fill" style={{ width:`${item.pct}%`, background: item.color }} />
                </div>
              </div>
            ))}
            <p className="text-white/40 text-xs leading-relaxed">
              Mehrabian's research on emotional communication. Words carry only 7% of the feeling — your face, posture, and voice carry the rest.
            </p>
          </div>
        </div>
      )}

      {tab === 'drills' && (
        <div className="px-4 space-y-4 animate-fade-in">
          <div className="card">
            <p className="text-white/70 text-sm leading-relaxed">
              Body language changes through physical practice, not knowledge alone. Do each drill in real-life situations and check it off. The rep is what counts.
            </p>
          </div>

          {drills.map((drill, i) => {
            const doneCount = completedDrills[`drill_${i}`] || 0
            const isCelebrating = celebrating === i
            return (
              <div key={i} className={`card-lg space-y-3 transition-all ${isCelebrating ? 'border-jade/40' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-sm font-bold transition-all ${doneCount > 0 ? '' : ''}`}
                    style={{ background: doneCount > 0 ? 'rgba(52,211,153,0.2)' : 'rgba(255,255,255,0.06)',
                      color: doneCount > 0 ? 'var(--jade)' : 'rgba(255,255,255,0.4)' }}>
                    {doneCount > 0 ? '✓' : i+1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white font-semibold text-sm">{drill.title}</p>
                      {doneCount > 0 && <span className="text-jade text-xs">×{doneCount}</span>}
                    </div>
                    <p className="text-white/60 text-xs mt-1 leading-relaxed">{drill.instruction}</p>
                    <p className="text-jade/50 text-xs mt-1 italic">Target: {drill.metric}</p>
                  </div>
                </div>

                {isCelebrating ? (
                  <div className="text-center py-2">
                    <p className="text-jade text-sm font-semibold">✓ Logged!</p>
                  </div>
                ) : (
                  <button onClick={() => completeDrill(i)}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all"
                    style={{ background:'rgba(52,211,153,0.12)', color:'var(--jade)',
                      border:'1px solid rgba(52,211,153,0.2)' }}>
                    {doneCount > 0 ? 'Do again ✓' : 'Mark as done'}
                  </button>
                )}
              </div>
            )
          })}

          {/* Power posture ritual */}
          <div className="card-lg space-y-3" style={{ borderColor:'rgba(251,191,36,0.2)' }}>
            <div className="flex items-center gap-2">
              <span className="text-amber text-lg">⚡</span>
              <p className="text-white font-semibold text-sm">Pre-talk power ritual (2 minutes)</p>
            </div>
            {[
              'Stand with feet shoulder-width apart',
              'Straighten your spine — imagine a string pulling the crown of your head up',
              'Roll shoulders back and down — chest naturally opens',
              'Let arms hang naturally at your sides, slightly away from the body',
              'Breathe deeply for 2 minutes in this position',
              'Then go speak — your chemistry has changed',
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="text-amber text-xs mt-0.5 flex-shrink-0">→</span>
                <p className="text-white/70 text-xs leading-relaxed">{step}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
