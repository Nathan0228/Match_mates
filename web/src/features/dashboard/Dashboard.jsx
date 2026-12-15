import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { CreditCard, Heart, PencilLine, ShieldCheck, Sparkles } from 'lucide-react'
import { request } from '../../lib/api'
import { preferredScrollBehavior } from '../../lib/motion'
import useAutoRefresh from '../../hooks/useAutoRefresh'
import Onboarding from './Onboarding'
import Discovery from './Discovery'

const CandidateDetail = lazy(() => import('./CandidateDetail'))
const Matches = lazy(() => import('./Matches'))
const ProfileEditor = lazy(() => import('./ProfileEditor'))
const AdminReviews = lazy(() => import('./AdminReviews'))
const PaymentCenter = lazy(() => import('./payment/PaymentCenter'))
const SettingsPage = lazy(() => import('./SettingsPage'))

function NavIcon({ icon: Icon, active, animationId }) {
  return <span className="dash-nav-icon" aria-hidden="true">
    <Icon className="dash-nav-icon-outline" size={19} />
    <Icon className="dash-nav-icon-fill" size={19} fill="currentColor" key={active ? animationId : 'inactive'} />
  </span>
}

export default function Dashboard({ user, refresh, notify, onLogout, settingsRequest = 0, navigationRequest = { id: 0, target: '' } }) {
  const [tab, setTab] = useState(() => user.is_admin ? 'admin' : 'discover')
  const [selectedCandidateId, setSelectedCandidateId] = useState(null)
  const [likingId, setLikingId] = useState(null)
  const [filters, setFilters] = useState({ page: 1 })
  const [results, setResults] = useState(null)
  const socialRequest = useRef(0)
  const [socialRevision, setSocialRevision] = useState(0)
  const query = new URLSearchParams(filters).toString()
  const candidates = results?.query === query ? results.candidates : []
  const [matches, setMatches] = useState([])
  const [error, setError] = useState('')
  const [navAnimationId, setNavAnimationId] = useState(0)
  const lastSettingsRequest = useRef(settingsRequest)
  const lastNavigationRequest = useRef(navigationRequest.id)
  const returnTab = useRef(user.is_admin ? 'admin' : 'discover')
  const [adminViewRequest, setAdminViewRequest] = useState({ id: 0, view: 'overview' })
  const active = user.status === 'active'

  useEffect(() => {
    if (lastSettingsRequest.current === settingsRequest) return
    lastSettingsRequest.current = settingsRequest
    setSelectedCandidateId(null)
    setTab(current => {
      if (current !== 'settings') returnTab.current = current
      return 'settings'
    })
    window.requestAnimationFrame(() => document.querySelector('.dash-content')?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' }))
  }, [settingsRequest])

  useEffect(() => {
    if (lastNavigationRequest.current === navigationRequest.id) return
    lastNavigationRequest.current = navigationRequest.id
    const target = navigationRequest.target
    setSelectedCandidateId(null)
    if (user.is_admin && (target === 'admin:queue' || target === 'admin:payments')) {
      setAdminViewRequest({ id: navigationRequest.id, view: target.slice(6) })
      setTab('admin')
    } else if (['discover', 'matches', 'profile', 'payment'].includes(target)) {
      setTab(target)
    }
    window.requestAnimationFrame(() => document.querySelector('.dash-content')?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' }))
  }, [navigationRequest, user.is_admin])

  const refreshSocial = useCallback(async () => {
    const id = ++socialRequest.current
    try {
      const [candidateData, matchData] = await Promise.all([
        tab === 'discover' ? request(`/candidates?${query}`) : null,
        request('/matches'),
      ])
      if (id !== socialRequest.current) return
      if (candidateData) setResults({ ...candidateData, query })
      setMatches(matchData.matches || [])
      setError('')
    } catch (err) {
      if (id === socialRequest.current) {
        setError(err.message)
        setResults(null)
        setMatches([])
      }
    }
  }, [query, tab, socialRevision])

  useAutoRefresh(refreshSocial, active && (tab === 'discover' || tab === 'matches'))

  function changeFilters(next) {
    setFilters(next)
    setError('')
    if (next.page !== filters.page) viewCandidate(null)
  }

  async function refreshAfterUpdate() {
    const nextUser = await refresh()
    setSocialRevision(value => value + 1)
    if (nextUser.status !== 'active') setMatches([])
    return nextUser
  }

  async function like(id) {
    setError('')
    setLikingId(id)
    try {
      const result = await request(`/likes/${id}`, { method: 'POST' })
      socialRequest.current++
      setResults(current => current && { ...current, candidates: current.candidates.map(person => person.id === id ? { ...person, liked: true } : person) })
      if (filters.scope === 'new') setSelectedCandidateId(current => current === id ? null : current)
      setSocialRevision(value => value + 1)
      if (result.mutual) {
        notify('你们互相表达了想认识！邮箱已解锁')
      } else notify('心意已送达，等待对方回应')
    } catch (err) { setError(err.message) } finally { setLikingId(null) }
  }

  function openTab(nextTab) {
    setSelectedCandidateId(null)
    setTab(nextTab)
    setNavAnimationId(id => id + 1)
    if (nextTab === 'discover' && !active) {
      window.scrollTo({ top: 0, behavior: preferredScrollBehavior() })
    } else if (window.matchMedia('(max-width: 700px)').matches) {
      window.requestAnimationFrame(() => document.querySelector('.dash-content')?.scrollIntoView({
        behavior: preferredScrollBehavior(),
        block: 'start',
      }))
    }
  }

  function viewCandidate(id) {
    setSelectedCandidateId(id)
    window.requestAnimationFrame(() => document.querySelector('.dash-content')?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' }))
  }

  return (
    <main className="dashboard" id="dashboard">
      <div className="wrap">
        {!active && tab !== 'admin' && <Onboarding user={user} refresh={refreshAfterUpdate} notify={notify} onProfile={() => openTab('profile')} onPayment={() => openTab('payment')} />}
        <div className="dashboard-grid">
          <nav className="dash-side" aria-label="主要功能" style={{ '--tab-count': user.is_admin ? 5 : 4 }}>
            <button type="button" aria-label="发现同频" className={tab === 'discover' ? 'selected' : ''} aria-current={tab === 'discover' ? 'page' : undefined} onClick={() => openTab('discover')}><NavIcon icon={Sparkles} active={tab === 'discover'} animationId={navAnimationId} /><span className="nav-label-full">发现同频</span><span className="nav-label-mobile">发现</span></button>
            <button type="button" aria-label="双向心动" className={tab === 'matches' ? 'selected' : ''} aria-current={tab === 'matches' ? 'page' : undefined} onClick={() => openTab('matches')}><NavIcon icon={Heart} active={tab === 'matches'} animationId={navAnimationId} /><span className="nav-label-full">双向心动</span><span className="nav-label-mobile">心动</span></button>
            <button type="button" aria-label="我的介绍" className={tab === 'profile' || tab === 'settings' ? 'selected' : ''} aria-current={tab === 'profile' || tab === 'settings' ? 'page' : undefined} onClick={() => openTab('profile')}><NavIcon icon={PencilLine} active={tab === 'profile' || tab === 'settings'} animationId={navAnimationId} /><span className="nav-label-full">我的介绍</span><span className="nav-label-mobile">资料</span></button>
            <button type="button" aria-label={user.paid ? '会费记录' : '办理会费'} className={tab === 'payment' ? 'selected' : ''} aria-current={tab === 'payment' ? 'page' : undefined} onClick={() => openTab('payment')}><NavIcon icon={CreditCard} active={tab === 'payment'} animationId={navAnimationId} /><span className="nav-label-full">{user.paid ? '会费记录' : '办理会费'}</span><span className="nav-label-mobile">会费</span></button>
            {user.is_admin && <button type="button" aria-label="管理中心" className={tab === 'admin' ? 'selected' : ''} aria-current={tab === 'admin' ? 'page' : undefined} onClick={() => openTab('admin')}><NavIcon icon={ShieldCheck} active={tab === 'admin'} animationId={navAnimationId} /><span className="nav-label-full">管理中心</span><span className="nav-label-mobile">管理</span></button>}
          </nav>
          <div className="dash-content">
            {error && <div className="form-error" role="alert">{error}</div>}
            <Suspense fallback={<div className="dash-loading" role="status">内容加载中…</div>}>
            {tab === 'discover' && (selectedCandidateId && active && user.matching_enabled !== false
              ? <CandidateDetail user={user} person={candidates.find(person => person.id === selectedCandidateId)} match={matches.find(person => person.id === selectedCandidateId)} onBack={() => setSelectedCandidateId(null)} onLike={like} liking={likingId === selectedCandidateId} />
              : <Discovery user={user} filters={filters} onChange={changeFilters} results={results?.query === query ? results : null} error={error} onRetry={refreshSocial} active={active} matchingEnabled={user.matching_enabled !== false} candidates={candidates} onView={viewCandidate} onProfile={() => openTab('profile')} onSettings={() => { returnTab.current = 'discover'; openTab('settings') }} />)}
            {tab === 'matches' && <Matches matches={matches} onDiscover={() => openTab('discover')} />}
            {tab === 'profile' && <ProfileEditor user={user} refresh={refreshAfterUpdate} notify={notify} />}
            {tab === 'payment' && <PaymentCenter user={user} refresh={refreshAfterUpdate} notify={notify} />}
            {tab === 'admin' && user.is_admin && <AdminReviews notify={notify} viewRequest={adminViewRequest} />}
            {tab === 'settings' && <SettingsPage user={user} refresh={refreshAfterUpdate} notify={notify} onBack={() => openTab(returnTab.current)} onProfile={() => openTab('profile')} onPayment={() => openTab('payment')} onLogout={onLogout} />}
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  )
}
