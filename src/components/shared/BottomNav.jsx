import { useLocation, useNavigate } from 'react-router-dom'

const NAV = [
  { path: '/home',      icon: '🏠', label: 'Home' },
  { path: '/adventure', icon: '🗺️', label: 'Explore' },
  { path: '/flux-chat', icon: '💧', label: 'Flux', special: true },
  { path: '/progress',  icon: '🌌', label: 'Stars' },
  { path: '/settings',  icon: '⚙️', label: 'You' },
]

const ADVENTURE_PATHS = [
  '/adventure','/comm','/brave','/speaklab','/breathe',
  '/talktales','/journal','/family','/fluentpath',
  '/mindshift','/stutterscore','/neurobrain',
  '/voicelab','/fillerelim','/storytelling',
  '/presentationlab','/presencelab','/listeninglab',
]

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()

  const HIDDEN = ['/onboarding', '/flux-chat', '/', '/auth', '/splash']
  if (HIDDEN.includes(location.pathname)) return null

  const isActive = (item) => {
    if (location.pathname === item.path) return true
    if (item.path === '/adventure' && ADVENTURE_PATHS.includes(location.pathname)) return true
    return false
  }

  return (
    <nav className="bottom-nav">
      <div className="nav-inner">
        {NAV.map(item => {
          const active = isActive(item)
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={item.special
                ? `nav-center-btn ${active ? 'active' : ''}`
                : `nav-pill ${active ? 'active' : ''}`}
              aria-label={item.label}
            >
              {item.special ? (
                <span className="nav-icon">{item.icon}</span>
              ) : (
                <>
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  {active && <span className="nav-dot" />}
                </>
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
