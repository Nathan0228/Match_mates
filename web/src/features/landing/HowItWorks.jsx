import { Heart, Mail, Sparkles } from 'lucide-react'
import Reveal from '../../components/Reveal'

const steps = [
  { number: '01', title: '验证校园邮箱', text: '使用 @mails.ucas.ac.cn 邮箱注册并验证。', icon: Mail, doodle: '✉' },
  { number: '02', title: '认真介绍自己', text: '填写资料，完成 9.90 元会费和学生证审核后参与匹配。', icon: Sparkles, doodle: '✺' },
  { number: '03', title: '从双向心动开始', text: '双方都选择「想认识」后，才会交换校园邮箱。', icon: Heart, doodle: '♡' },
]

export default function HowItWorks() {
  return (
    <section className="intro-section" id="how">
      <div className="wrap">
        <Reveal className="section-top">
          <div><h2>从认识自己，<br />到遇见<em>合适的人。</em></h2></div>

        </Reveal>
        <div className="step-grid">
          {steps.map((Step, index) => <Reveal className="step-card" delay={index * 75} key={Step.number}>
            <div className="step-head"><span>{Step.number}</span><Step.icon size={22} strokeWidth={1.6} /></div>
            <div className="step-doodle"><span className={`doodle doodle-${Step.number}`}>{Step.doodle}</span></div>
            <h3>{Step.title}</h3><p>{Step.text}</p>
          </Reveal>)}
        </div>
      </div>
    </section>
  )
}
