export const values = ['真诚沟通', '尊重边界', '共同成长', '稳定陪伴', '独立空间', '热爱生活', '互相支持', '未来规划']

export const paces = [
  { value: 'slow', label: '先聊天，慢慢了解' },
  { value: 'balanced', label: '边聊边约见面' },
  { value: 'soon', label: '希望较快见面' },
]

export const contacts = [
  { value: 'frequent', label: '喜欢日常分享' },
  { value: 'deep', label: '偏爱定期深入聊' },
  { value: 'flexible', label: '有空再聊也自在' },
]

export const rhythms = [
  { value: 'early', label: '早睡早起' },
  { value: 'flexible', label: '比较弹性' },
  { value: 'late', label: '夜间活跃' },
]

export const intents = [
  { value: 'friends', label: '结交朋友' },
  { value: 'dating', label: '认真恋爱' },
  { value: 'open', label: '顺其自然' },
]

export const availability = ['工作日白天', '工作日晚上', '周末白天', '周末晚上']
export const intentLabel = value => intents.find(item => item.value === value)?.label
