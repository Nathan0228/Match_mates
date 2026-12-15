import { useEffect } from 'react'

export default function useAutoRefresh(refresh, enabled = true, intervalMs = 30000) {

  useEffect(() => {
    if (!enabled) return
    let mounted = true
    let running = false
    const run = async () => {
      if (!mounted || document.visibilityState === 'hidden' || running) return
      running = true
      try { await refresh() } finally { running = false }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') void run() }
    void run()
    const timer = window.setInterval(run, intervalMs)
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      mounted = false
      window.clearInterval(timer)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, enabled, intervalMs])
}
