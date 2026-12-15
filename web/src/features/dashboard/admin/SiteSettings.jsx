import { useContext, useState } from 'react'
import { defaultIntroduction, SiteContext } from '../../../lib/site'
import { request } from '../../../lib/api'

export default function SiteSettings({ notify }) {
  const { site, setSite, siteError, loadSite } = useContext(SiteContext)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const form = draft || site

  async function save(event) {
    event.preventDefault()
    if (busy || !draft) return
    setBusy(true)
    setError('')
    try {
      const next = await request('/admin/site', { method: 'PUT', body: JSON.stringify(draft) })
      setSite(next)
      setDraft(null)
      notify('网站信息已更新')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  function field(key) {
    return { value: form[key], disabled: busy, onChange: event => setDraft({ ...form, [key]: event.target.value }) }
  }

  return <>
    <div className="admin-announcements__intro"><div><h3>网站信息</h3><p>保存后对所有访客公开。清空介绍可恢复默认文案，清空提示或邮箱可隐藏对应内容。</p></div></div>
    {(error || siteError) && <div className="form-error" role="alert">{error || siteError}</div>}
    {!form ? <button type="button" className="under-btn" onClick={loadSite}>重新加载</button> :
      <form className="admin-announcement-form" onSubmit={save}>
        <label>首页介绍 · {form.introduction.length} / 120<textarea {...field('introduction')} placeholder={defaultIntroduction} maxLength={120} /></label>
        <label>全站提示 · {form.notice.length} / 160<textarea {...field('notice')} maxLength={160} placeholder="例如审核时间变更" /></label>
        <label>页脚联系邮箱<input {...field('contact')} type="email" maxLength={254} /></label>
        <div className="admin-announcement-form__foot">
          <button type="button" disabled={busy} onClick={() => { setDraft(null); setError(''); void loadSite() }}>重新载入</button>
          <button type="submit" disabled={busy || !draft}>{busy ? '保存中…' : '保存并公开'}</button>
        </div>
      </form>}
  </>
}
