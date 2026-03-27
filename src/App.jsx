import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useApp } from './hooks/useAppContext'
import { getSetting } from './utils/db'

import BottomNav    from './components/shared/BottomNav'
import Notification from './components/shared/Notification'
import Flux         from './components/flux/Flux'
import DailyCheckIn, { useCheckIn } from './components/ui/DailyCheckIn'

import Splash        from './pages/Splash'
import Auth          from './pages/Auth'
import Onboarding    from './pages/Onboarding'
import Home          from './pages/Home'
import Adventure     from './pages/Adventure'
import Breathe       from './pages/Breathe'
import SpeakLab      from './pages/SpeakLab'
import BraveMissions from './pages/BraveMissions'
import TalkTales     from './pages/TalkTales'
import Journal       from './pages/Journal'
import FamilyMode    from './pages/FamilyMode'
import Progress      from './pages/Progress'
import Settings      from './pages/Settings'
import FluxChat      from './pages/FluxChat'
import CommAcademy   from './pages/CommAcademy'
import MindShift     from './pages/MindShift'
import StutterScore  from './pages/StutterScore'
import FluentPath    from './pages/FluentPath'
import NeuroBrain    from './pages/NeuroBrain'
import VoiceLab      from './pages/VoiceLab'
import FillerElim    from './pages/FillerElim'
import StoryStudio   from './pages/StoryStudio'
import PresentLab    from './pages/PresentLab'
import PresenceLab   from './pages/PresenceLab'
import ListeningLab  from './pages/ListeningLab'

function LoadingScreen() {
  return (
    <div className="page-scroll flex flex-col items-center justify-center min-h-screen gap-5"
         style={{ background: 'var(--ink)' }}>
      <div className="animate-flux-float">
        <Flux size={90} ageGroup="explorer" mood="happy" />
      </div>
      <div className="flex flex-col items-center gap-2">
        <div className="w-8 h-8 rounded-full border-2 animate-spin"
             style={{ borderColor:'rgba(34,211,238,0.2)', borderTopColor:'var(--aqua)' }}/>
        <p className="text-white/30 text-sm" style={{ fontFamily:'"Syne",sans-serif' }}>
          Loading YoSpeech…
        </p>
      </div>
    </div>
  )
}

function RequireProfile({ children }) {
  const { profile, loading } = useApp()
  const [onboarded, setOnboarded] = useState(null)

  useEffect(() => {
    getSetting('onboarded', false).then(v => setOnboarded(v))
  }, [])

  if (loading || onboarded === null) return <LoadingScreen />
  if (!onboarded || !profile) return <Navigate to="/auth" replace />
  return children
}

function HomeWrapper({ children }) {
  const shouldShow = useCheckIn()
  const { profile, setTodayMood } = useApp()
  const [dismissed, setDismissed] = useState(false)
  return (
    <>
      {children}
      {shouldShow && !dismissed && (
        <DailyCheckIn
          ageGroup={profile?.ageGroup || 'explorer'}
          onComplete={(mood) => { setTodayMood(mood?.id); setDismissed(true) }}
        />
      )}
    </>
  )
}

// Pages that hide the nav and use their own full-screen scroll
const FULLSCREEN_PATHS = ['/', '/auth', '/onboarding', '/flux-chat']

function PageContainer({ children }) {
  const location = useLocation()
  const isFullscreen = FULLSCREEN_PATHS.includes(location.pathname)

  if (isFullscreen) {
    return (
      <div style={{ position:'fixed', inset:0, overflowY:'auto', overflowX:'hidden',
        WebkitOverflowScrolling:'touch', zIndex:10 }}>
        {children}
      </div>
    )
  }

  return (
    <div className="page-scroll" style={{ zIndex:10 }}>
      {/* Aurora background */}
      <div style={{ position:'fixed', inset:0, pointerEvents:'none', zIndex:0,
        maxWidth:'480px', margin:'0 auto', overflow:'hidden' }}>
        <div style={{ position:'absolute', top:0, left:'33%', width:'18rem', height:'18rem',
          borderRadius:'50%', background:'radial-gradient(circle, rgba(34,211,238,0.05), transparent 70%)' }}/>
        <div style={{ position:'absolute', top:'33%', right:0, width:'14rem', height:'14rem',
          borderRadius:'50%', background:'radial-gradient(circle, rgba(167,139,250,0.04), transparent 70%)' }}/>
        <div style={{ position:'absolute', bottom:'25%', left:0, width:'12rem', height:'12rem',
          borderRadius:'50%', background:'radial-gradient(circle, rgba(251,191,36,0.03), transparent 70%)' }}/>
      </div>
      <div style={{ position:'relative', zIndex:1 }}>
        {children}
      </div>
    </div>
  )
}

export default function App() {
  return (
    <div style={{ position:'fixed', inset:0, maxWidth:'480px', margin:'0 auto',
      background:'var(--ink)', display:'flex', flexDirection:'column', overflow:'hidden' }}>

      <PageContainer>
        <Routes>
          <Route path="/"           element={<Splash />} />
          <Route path="/auth"       element={<Auth />} />
          <Route path="/onboarding" element={<Onboarding />} />

          <Route path="/home" element={
            <RequireProfile>
              <HomeWrapper><Home /></HomeWrapper>
            </RequireProfile>
          }/>

          <Route path="/adventure"    element={<RequireProfile><Adventure /></RequireProfile>} />
          <Route path="/comm"         element={<RequireProfile><CommAcademy /></RequireProfile>} />
          <Route path="/breathe"      element={<RequireProfile><Breathe /></RequireProfile>} />
          <Route path="/speaklab"     element={<RequireProfile><SpeakLab /></RequireProfile>} />
          <Route path="/brave"        element={<RequireProfile><BraveMissions /></RequireProfile>} />
          <Route path="/talktales"    element={<RequireProfile><TalkTales /></RequireProfile>} />
          <Route path="/journal"      element={<RequireProfile><Journal /></RequireProfile>} />
          <Route path="/family"       element={<RequireProfile><FamilyMode /></RequireProfile>} />
          <Route path="/progress"     element={<RequireProfile><Progress /></RequireProfile>} />
          <Route path="/settings"     element={<RequireProfile><Settings /></RequireProfile>} />
          <Route path="/flux-chat"    element={<RequireProfile><FluxChat /></RequireProfile>} />
          <Route path="/mindshift"    element={<RequireProfile><MindShift /></RequireProfile>} />
          <Route path="/stutterscore" element={<RequireProfile><StutterScore /></RequireProfile>} />
          <Route path="/fluentpath"   element={<RequireProfile><FluentPath /></RequireProfile>} />
          <Route path="/neurobrain"   element={<RequireProfile><NeuroBrain /></RequireProfile>} />
          <Route path="/voicelab"     element={<RequireProfile><VoiceLab /></RequireProfile>} />
          <Route path="/fillerelim"   element={<RequireProfile><FillerElim /></RequireProfile>} />
          <Route path="/storytelling" element={<RequireProfile><StoryStudio /></RequireProfile>} />
          <Route path="/presentlab"   element={<RequireProfile><PresentLab /></RequireProfile>} />
          <Route path="/presencelab"  element={<RequireProfile><PresenceLab /></RequireProfile>} />
          <Route path="/listeninglab" element={<RequireProfile><ListeningLab /></RequireProfile>} />
          <Route path="*"             element={<Navigate to="/" replace />} />
        </Routes>
      </PageContainer>

      <BottomNav />
      <Notification />
    </div>
  )
}
