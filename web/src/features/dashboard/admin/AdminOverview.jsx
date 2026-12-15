import { ArrowUpRight, ClipboardCheck, CreditCard } from 'lucide-react'

export default function AdminOverview({ summary, open, onUsers }) {
  const counts = [
    ['注册用户', 'total_users', 'all'], ['近 7 天注册', 'recent_users', 'recent'],
    ['参与匹配', 'active_users', 'active'], ['暂停匹配', 'paused_users', 'paused'],
    ['已完成会费', 'paid_users', 'paid'], ['证件已通过', 'approved_cards', 'approved'],
    ['需重新提交', 'rejected_cards', 'rejected'], ['已停用', 'suspended_users', 'suspended'],
  ]
  return <div className="overview">
    <div className="overview-tasks">
      {[['queue', ClipboardCheck, '待审核学生证', 'pending_reviews'], ['payments', CreditCard, '待核款订单', 'pending_payments']].map(([tab, Icon, label, key]) =>
        <button type="button" key={tab} onClick={() => open(tab)}><Icon size={20} /><span>{label}</span><strong>{summary?.[key] ?? '—'}</strong><ArrowUpRight size={16} /></button>)}
    </div>
    <h3>用户概况</h3>
    <div className="admin-stats">
      {counts.map(([label, key, filter]) => <button key={key} type="button" onClick={() => onUsers(filter)}>
        <span>{label}<ArrowUpRight size={14} /></span><strong>{summary?.[key] ?? '—'}</strong>
      </button>)}
    </div>
    <h3>匹配动态</h3>
    <div className="admin-stats match-metrics">
      <div><span>近 7 天表达心意</span><strong>{summary?.recent_likes ?? '—'} 次</strong></div>
      <div><span>近 7 天双向心动</span><strong>{summary?.recent_pairs ?? '—'} 对</strong></div>
      <div><span>累计双向心动</span><strong>{summary?.mutual_pairs ?? '—'} 对</strong></div>
    </div>
  </div>
}
