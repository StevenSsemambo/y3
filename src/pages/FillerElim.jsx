import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { addSession, markTodayStreak, getSetting, setSetting } from '../utils/db'
import { useApp } from '../hooks/useAppContext'
import { COMM_CURRICULUM, updateCommSkillScore, getOfflineResponse } from '../ai/fluxEngine'
import Flux from '../components/flux/Flux'
import useFluxVoice from '../hooks/useFluxVoice'

const { fillerWords, exercises } = COMM_CURRICULUM.filler_eliminator

const FILLER_REGEX = new RegExp(`\\b(${[
  'um','uh','er','ah','like','you know','basically','literally','actually',
  'right','okay so','kind of','sort of','i mean','so','yeah so',
].join('|')})\\b`, 'gi')

function detectFillers(text) {
  const matches = text.match(FILLER_REGEX) || []
  return matches.map(m => m.toLowerCase())
}

function FillerBadge({ word, count }) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass border border-rose/20">
      <span className="text-rose/80 text-xs font-semibold">"{word}"</span>
      <span className="text-white/40 text-xs">×{count}</span>
    </div>
  )
}

export default function FillerElim() {
  const [view, setView] = useState('home') // home | detect | exercise | results
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [fillerCounts, setFillerCounts] = useState({})
  const [totalFillers, setTotalFillers] = useState(0)
  const [wordCount, setWordCount] = useState(0)
  const [timer, setTimer] = useState(0)
  const [timerActive, setTimerActive] = useState(false)
  const [history, setHistory] = useState([])
  const [activeExercise, setActiveExercise] = useState(null)
  const [fluxMsg, setFluxMsg] = useState('')
  const recRef = useRef(null)
  const timerRef = useRef(null)
  const navigate = useNavigate()
  const { profile, refreshProfile, triggerFlux } = useApp()
  const { fluxSay } = useFluxVoice()
  const ag = profile?.ageGroup || 'explorer'

  useEffect(() => {
    getSetting('filler_history', []).then(h => setHistory(Array.isArray(h) ? h : []))
    setFluxMsg("The average speaker uses 1 filler every 11 words. Research shows that awareness alone reduces this by 20% within a week. Let's find your baseline.")
  }, [])

  useEffect(() => {
    if (timerActive) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000)
    } else clearInterval(timerRef.current)
    return () => clearInterval(timerRef.current)
  }, [timerActive])

  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return
    const rec = new SR()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-US'
    let fullTranscript = ''
    rec.onresult = (e) => {
      const text = Array.from(e.results).map(r => r[0].transcript).join(' ')
      fullTranscript = text
      setTranscript(text)
      const found = detectFillers(text)
      const counts = {}
      found.forEach(f => { counts[f] = (counts[f] || 0) + 1 })
      setFillerCounts(counts)
      setTotalFillers(found.length)
      setWordCount(text.split(/\s+/).filter(Boolean).length)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
    setTimerActive(true)
  }, [])

  const stopListening = useCallback(async () => {
    recRef.current?.stop()
    setListening(false)
    setTimerActive(false)
    if (wordCount > 0) {
      const rate = totalFillers / wordCount
      const entry = { date: new Date().toISOString(), fillerRate: rate, totalFillers, wordCount, timer }
      const existing = await getSetting('filler_history', [])
      const updated = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 30)
      await setSetting('filler_history', updated)
      setHistory(updated)
      const score = Math.max(0, 100 - totalFillers * 8)
      await updateCommSkillScore('filler_words', score)
      await addSession('filler_detect', score, { rate, totalFillers, wordCount })
      await markTodayStreak()
      await refreshProfile()
      const msg = totalFillers === 0
        ? "Zero fillers detected! That's exceptional. The pause-replace technique is working."
        : totalFillers <= 3
        ? `Only ${totalFillers} filler${totalFillers>1?'s':''} in ${wordCount} words. That's a strong filler rate. Your awareness is clearly working.`
        : `${totalFillers} fillers in ${wordCount} words. Your baseline is set. Now you know exactly what to target.`
      setFluxMsg(msg)
      triggerFlux(msg)
      setView('results')
    }
  }, [wordCount, totalFillers, timer, refreshProfile, triggerFlux])

  const fillerRate = wordCount > 0 ? ((totalFillers / wordCount) * 100).toFixed(1) : '0.0'
  const bestRate = history.length ? Math.min(...history.map(h => h.fillerRate * 100)).toFixed(1) : null
  const avgRate = history.length ? (history.reduce((s,h) => s + h.fillerRate * 100, 0) / history.length).toFixed(1) : null

  return (
    <div className="min-h-full pb-4">
      <div className="px-4 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate(-1)}
          className="w-9 h-9 glass rounded-xl flex items-center justify-center text-white/60 flex-shrink-0">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold font-display text-white">Filler Eliminator 🚫</h1>
          <p className="text-xs text-white/40">Real-time filler word detection</p>
        </div>
      </div>

      <div className="px-4 mb-4">
        <div className="card flex items-start gap-3">
          <div className="animate-flux-float flex-shrink-0">
            <Flux size={44} ageGroup={ag} mood="thinking" />
          </div>
          <p className="text-white/80 text-sm leading-relaxed">{fluxMsg}</p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="px-4 mb-4 flex gap-2">
        {['home','detect','results'].map(v => (
          <button key={v} onClick={() => { if (v !== 'detect' || !listening) setView(v) }}
            className={`flex-1 py-2.5 rounded-2xl text-xs font-semibold font-display transition-all ${view===v ? 'text-[#05080f]' : 'glass text-white/50'}`}
            style={view===v ? { background:'var(--rose)' } : {}}>
            {v === 'home' ? '📚 Learn' : v === 'detect' ? '🎤 Detect' : '📊 Progress'}
          </button>
        ))}
      </div>

      {/* HOME — exercises and science */}
      {view === 'home' && (
        <div className="px-4 space-y-4 animate-fade-in">
          {/* Filler word list */}
          <div className="card-lg">
            <p className="text-white/70 text-sm font-semibold mb-3">Common fillers we track</p>
            <div className="flex flex-wrap gap-2">
              {fillerWords.map(w => (
                <span key={w} className="px-2.5 py-1 rounded-lg glass text-rose/70 text-xs border border-rose/15">"{w}"</span>
              ))}
            </div>
          </div>

          {/* Exercises */}
          {exercises.map((ex, i) => (
            <button key={i} onClick={() => { setActiveExercise(ex); setView('detect') }}
              className="w-full card text-left hover:border-rose/20 active:scale-98 transition-all">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-sm"
                  style={{ background:'rgba(251,113,133,0.15)', color:'var(--rose)' }}>
                  {i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-semibold text-sm">{ex.title}</p>
                  <p className="text-white/50 text-xs mt-1 leading-relaxed">{ex.instruction.slice(0,80)}...</p>
                </div>
                <span className="text-white/30">→</span>
              </div>
            </button>
          ))}

          {/* Science */}
          <div className="glass rounded-2xl p-4 border border-rose/15">
            <p className="text-rose/70 text-xs font-semibold mb-1">The credibility cost</p>
            <p className="text-white/50 text-xs leading-relaxed">
              Research shows speakers with high filler rates are rated as less knowledgeable, less confident, and less prepared — regardless of content quality. A silent pause (replacing the filler) is interpreted as thoughtfulness. The filler is interpreted as disorganisation. Same pause, completely different perception.
            </p>
          </div>
        </div>
      )}

      {/* DETECT — live filler detection */}
      {view === 'detect' && (
        <div className="px-4 space-y-4 animate-fade-in">
          {activeExercise && (
            <div className="card-lg space-y-2">
              <p className="text-white font-semibold text-sm">{activeExercise.title}</p>
              <p className="text-white/60 text-sm leading-relaxed">{activeExercise.instruction}</p>
              <p className="text-rose/60 text-xs italic">{activeExercise.tip}</p>
            </div>
          )}

          {/* Live stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className="card text-center">
              <p className="text-rose font-bold text-2xl">{totalFillers}</p>
              <p className="text-white/40 text-xs">Fillers</p>
            </div>
            <div className="card text-center">
              <p className="text-white font-bold text-2xl">{wordCount}</p>
              <p className="text-white/40 text-xs">Words</p>
            </div>
            <div className="card text-center">
              <p className={`font-bold text-2xl ${parseFloat(fillerRate) < 2 ? 'text-jade' : parseFloat(fillerRate) < 5 ? 'text-amber' : 'text-rose'}`}>
                {fillerRate}%
              </p>
              <p className="text-white/40 text-xs">Filler rate</p>
            </div>
          </div>

          {/* Detected fillers */}
          {Object.keys(fillerCounts).length > 0 && (
            <div className="card space-y-2">
              <p className="text-white/50 text-xs font-semibold">Detected</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(fillerCounts).map(([word, count]) => (
                  <FillerBadge key={word} word={word} count={count} />
                ))}
              </div>
            </div>
          )}

          {/* Transcript */}
          {transcript && (
            <div className="card max-h-32 overflow-y-auto">
              <p className="text-white/50 text-xs leading-relaxed">{transcript}</p>
            </div>
          )}

          {/* Timer */}
          {listening && (
            <div className="text-center">
              <p className="text-white/40 text-xs tabular-nums">
                {Math.floor(timer/60)}:{String(timer%60).padStart(2,'0')} recording
              </p>
            </div>
          )}

          {/* Controls */}
          <div className="flex gap-3">
            {!listening ? (
              <button onClick={startListening}
                className="flex-1 py-4 rounded-2xl font-bold text-sm transition-all"
                style={{ background:'var(--rose)', color:'#fff' }}>
                🎤 Start Recording
              </button>
            ) : (
              <button onClick={stopListening}
                className="flex-1 py-4 rounded-2xl font-bold text-sm animate-record"
                style={{ background:'rgba(239,68,68,0.8)', color:'#fff' }}>
                ⏹ Stop & Analyse
              </button>
            )}
          </div>

          {!window.SpeechRecognition && !window.webkitSpeechRecognition && (
            <div className="card border border-amber/20">
              <p className="text-amber/80 text-sm">Speech recognition not available in this browser. Try Chrome or Safari on iOS.</p>
            </div>
          )}
        </div>
      )}

      {/* RESULTS — progress over time */}
      {view === 'results' && (
        <div className="px-4 space-y-4 animate-fade-in">
          {history.length === 0 ? (
            <div className="card text-center py-10">
              <div className="text-3xl mb-3">📊</div>
              <p className="text-white/50 text-sm">Complete your first detection session to see your progress here.</p>
              <button onClick={() => setView('detect')} className="mt-4 btn-ghost py-2.5 px-6 text-sm">Start detecting</button>
            </div>
          ) : (
            <>
              {/* Summary stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="card text-center">
                  <p className="text-jade font-bold text-xl">{bestRate}%</p>
                  <p className="text-white/40 text-xs">Best rate</p>
                </div>
                <div className="card text-center">
                  <p className="text-aqua font-bold text-xl">{avgRate}%</p>
                  <p className="text-white/40 text-xs">Average</p>
                </div>
                <div className="card text-center">
                  <p className="text-white font-bold text-xl">{history.length}</p>
                  <p className="text-white/40 text-xs">Sessions</p>
                </div>
              </div>

              {/* Trend mini-chart */}
              {history.length >= 2 && (
                <div className="card-lg">
                  <p className="text-white/60 text-sm font-semibold mb-3">Filler rate trend (last {Math.min(history.length, 10)})</p>
                  <div className="flex items-end gap-1.5 h-16">
                    {[...history].reverse().slice(0,10).map((entry, i) => {
                      const rate = entry.fillerRate * 100
                      const h = Math.min(100, Math.max(5, rate * 8))
                      return (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <div className="w-full rounded-t-sm transition-all"
                            style={{ height:`${h}%`, background: rate < 2 ? 'var(--jade)' : rate < 5 ? 'var(--amber)' : 'var(--rose)', opacity: 0.8 }} />
                          <p className="text-white/30 text-xs tabular-nums">{rate.toFixed(1)}</p>
                        </div>
                      )
                    })}
                  </div>
                  {history.length >= 3 && (() => {
                    const recent = history.slice(0,3).map(h => h.fillerRate)
                    const improving = recent[0] < recent[2]
                    return (
                      <p className={`text-xs mt-2 font-semibold ${improving ? 'text-jade' : 'text-amber'}`}>
                        {improving ? '↓ Improving' : '→ Maintaining'} over last 3 sessions
                      </p>
                    )
                  })()}
                </div>
              )}

              {/* Session history */}
              {history.slice(0, 8).map((entry, i) => (
                <div key={i} className="card flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-white/50 text-xs">
                      {new Date(entry.date).toLocaleDateString('en-GB', { day:'numeric', month:'short' })}
                    </p>
                    <p className="text-white/70 text-sm">{entry.totalFillers} fillers in {entry.wordCount} words</p>
                  </div>
                  <span className={`font-bold text-lg ${entry.fillerRate*100 < 2 ? 'text-jade' : entry.fillerRate*100 < 5 ? 'text-amber' : 'text-rose'}`}>
                    {(entry.fillerRate * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
