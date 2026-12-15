import { ArrowUpRight, Sparkles } from 'lucide-react'
import Avatar from '../../components/Avatar'
import EmptyState from '../../components/EmptyState'
import Reveal from '../../components/Reveal'
import { intentLabel } from '../../data/preferences'

export default function Discovery({ user, active, matchingEnabled, filters, results, candidates, error, onChange, onRetry, onView, onProfile, onSettings }) {
  if (!active) return <EmptyState title="完成入驻后即可查看推荐" text="请先完成上方的入驻步骤。" />
  if (!matchingEnabled) return <EmptyState title="匹配已暂停" text="暂停期间不再互相推荐，已有的双向心动仍可查看。" onClick={onSettings} button="前往设置" />

  const options = [
    ['interest', '共同兴趣', true],
    ['campus', '同校区', user.campus],
    ['intent', '目标相同', user.preferences?.intent],
    ['time', '空闲时间重合', user.preferences?.available?.length],
  ]
  const filtered = filters.scope || options.some(([key]) => filters[key])
  const pages = results ? Math.ceil(results.total / results.page_size) : 0
  const reset = () => onChange({ page: 1 })
  function toggle(key) {
    const next = { ...filters, page: 1 }
    if (next[key]) delete next[key]
    else next[key] = 1
    onChange(next)
  }

  return <>
    <h2>发现同频的人</h2>
    <p className="dash-description">按资料契合度推荐，分数仅供参考。</p>
    <div className="discovery-tools">
      <div className="discovery-top">
        <div className="scope-switch" role="group" aria-label="心意状态">
          {[['', '全部'], ['new', '未表达'], ['sent', '已表达']].map(([scope, label]) =>
            <button type="button" key={scope} aria-pressed={(filters.scope || '') === scope} onClick={() => onChange({ ...filters, scope, page: 1 })}>{label}</button>)}
        </div>
        <small aria-live="polite">{results ? `共 ${results.total} 人` : error ? '' : '加载中…'}</small>
      </div>
      <div className="interest-list" role="group" aria-label="筛选推荐">
        {options.map(([key, label, enabled]) => <button type="button" key={key} disabled={!enabled && !filters[key]} aria-pressed={Boolean(filters[key])} className={filters[key] ? 'picked' : ''} onClick={() => toggle(key)}>{label}</button>)}
        {filtered && <button className="clear-filters" type="button" onClick={reset}>重置</button>}
      </div>
      {options.some(([, , enabled]) => !enabled) && <button type="button" className="fill-preferences" onClick={onProfile}>补充校区、目标和空闲时间，启用更多筛选 →</button>}
    </div>
    {!results ? error && <button type="button" className="under-btn" onClick={onRetry}>重新加载</button>
      : candidates.length ? <div className="candidate-grid">{candidates.map((person, index) => <Reveal className="candidate-card" delay={Math.min(index % 4, 3) * 55} key={person.id}>
        <div className="candidate-top"><Avatar person={person} /><span className="score"><Sparkles size={13} />资料契合 {Math.round(person.score * 100)} 分</span></div>
        <h3>{person.nickname}</h3><small>{[person.major, person.campus, intentLabel(person.preferences?.intent), person.preferences?.mbti].filter(Boolean).join(' · ') || '国科大学生'}</small>
        <p className="candidate-excerpt">{person.intro || '这个人还在认真填写介绍。'}</p>
        {person.reasons?.length > 0 && <div className="match-reasons">{person.reasons.slice(0, 2).map(reason => <span key={reason}>{reason}</span>)}</div>}
        <div className="tag-row">{(person.hobbies || []).slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}{person.hobbies?.length > 3 && <span>+{person.hobbies.length - 3}</span>}</div>
        <button className="candidate-view" type="button" onClick={() => onView(person.id)}>{person.liked ? '已表达心意 · 查看资料' : '查看完整资料'} <ArrowUpRight size={16} /></button>
      </Reveal>)}</div>
      : filtered ? <EmptyState title="没有符合这些条件的同学" text="放宽筛选条件，看看其他推荐。" onClick={reset} button="查看全部" />
      : <EmptyState title="暂时没有匹配的同学" text="有新的同学加入后再来看看。" onClick={onProfile} button="完善我的介绍" />}
    {pages > 1 && <div className="admin-user-pagination">
      <button type="button" disabled={results.page <= 1} onClick={() => onChange({ ...filters, page: results.page - 1 })}>上一页</button>
      <span>{results.page} / {pages}</span>
      <button type="button" disabled={results.page >= pages} onClick={() => onChange({ ...filters, page: results.page + 1 })}>下一页</button>
    </div>}
  </>
}
