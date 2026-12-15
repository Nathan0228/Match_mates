import { useCallback, useEffect, useState } from 'react'
import { SiteContext } from './lib/site'
import SiteHeader from './components/SiteHeader'
import SiteFooter from './components/SiteFooter'
import Toast from './components/Toast'
import AuthModal from './features/auth/AuthModal'
import LandingPage from './features/landing/LandingPage'
import Dashboard from './features/dashboard/Dashboard'
import { request } from './lib/api'
import useAutoRefresh from './hooks/useAutoRefresh'
import { preferredScrollBehavior } from './lib/motion'

export default function App() {
  const [site, setSite] = useState(null)
  const [siteError, setSiteError] = useState('')
  const loadSite = useCallback(async () => {
    try {
      const info = await request('/site')
      setSite(current => current && current.revision > info.revision ? current : info)
      setSiteError('')
    } catch (err) { setSiteError(err.message) }
  }, [])
  useAutoRefresh(loadSite, true, 120000)

  const [user, setUser] = useState(null)
  const [modal, setModal] = useState('')
  const [notice, setNotice] = useState('')
  const [settingsRequest, setSettingsRequest] = useState(0)
  const [navigationRequest, setNavigationRequest] = useState({ id: 0, target: '' })

  useEffect(() => { request('/me').then(data => setUser(data.user)).catch(() => {}) }, [])

  const refresh = useCallback(async () => {
    const data = await request('/me')
    setUser(data.user)
    return data.user
  }, [])

  const backgroundRefresh = useCallback(async () => {
    try { await refresh() }
    catch (err) { if (err.status === 401) setUser(null) }
  }, [refresh])

  useAutoRefresh(backgroundRefresh, Boolean(user))

  function onAuth(nextUser) {
    setUser(nextUser)
    setSettingsRequest(0)
    setNavigationRequest({ id: 0, target: '' })
    setModal('')
    window.scrollTo({ top: 0, behavior: preferredScrollBehavior() })
  }

  async function logout() {
    try { await request('/logout', { method: 'POST' }); setUser(null); setSettingsRequest(0); setNavigationRequest({ id: 0, target: '' }); setNotice('已退出登录') }
    catch (err) { setNotice(err.message) }
  }

  return <SiteContext.Provider value={{ site, setSite, siteError, loadSite }}>
    <SiteHeader user={user} onLogin={() => setModal('login')} onRegister={() => setModal('register')} onLogout={logout} onSettings={() => setSettingsRequest(value => value + 1)} onNotificationTarget={target => setNavigationRequest(current => ({ id: current.id + 1, target }))} />
    {site?.notice && <aside className="site-notice" aria-label="全站提示"><div className="wrap">{site.notice}</div></aside>}
    {user
      ? <Dashboard key={user.id} user={user} refresh={refresh} notify={setNotice} onLogout={logout} settingsRequest={settingsRequest} navigationRequest={navigationRequest} />
      : <LandingPage onJoin={() => setModal('register')} />}
    <SiteFooter contact={site?.contact} />
    {modal && <AuthModal mode={modal} setMode={setModal} onClose={() => setModal('')} onAuth={onAuth} />}
    <Toast message={notice} onClose={() => setNotice('')} />
  </SiteContext.Provider>
}
