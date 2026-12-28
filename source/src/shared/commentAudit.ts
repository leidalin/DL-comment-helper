/**
 * 评论内容审计：拦截 AI 把“字数限制、输入框、系统提示、无法操作”等
 * 页面/元信息写进评论正文，以及过短、过长、Markdown 残留等明显异常。
 */
export interface CommentAuditResult {
  clean: boolean
  issues: string[]
  ignored?: boolean
}

const META_LEAK_RULES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /用户(?:不让|要求|限制|说|提示|希望)|字数限制|字符限制|不超过\s*\d+\s*个?字|不能超过\s*\d+\s*个?字|超过\s*\d+\s*个?字|还能输入|剩余可输入|最多输入|限制\s*\d+\s*个?字/, label: '混入平台字数/输入限制说明' },
  { pattern: /输入框|发送按钮|提交按钮|发布按钮|评论区入口|操作按钮|页面提示|弹窗提示|滑块验证|验证码/, label: '混入页面控件或验证信息' },
  { pattern: /系统提示词?|system\s*prompt|作为(?:一个|一名)?\s*(?:AI|人工智能|语言模型)|我是\s*(?:一个|一名)?\s*(?:AI|人工智能|语言模型)|抱歉[，,]?\s*(?:我|无法|不能)|我无法(?:登录|评论|发布|输入|提交|操作)/i, label: '混入AI身份/系统提示/拒绝话术' },
  { pattern: /```|^\s*[#>*-]\s|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:/m, label: '混入Markdown或代码格式' },
]

export function auditCommentText(text: string | null | undefined): CommentAuditResult {
  const value = String(text || '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim()
  const issues: string[] = []
  // 空白记录不参与内容审计，不算异常也不算正常。
  if (!value) return { clean: true, issues: [], ignored: true }
  const length = Array.from(value).length
  if (length < 8) issues.push(`正文过短（${length} 字）`)
  if (length > 300) issues.push(`正文过长（${length} 字，疑似混入无关内容）`)
  for (const rule of META_LEAK_RULES) {
    if (rule.pattern.test(value)) issues.push(rule.label)
  }
  // 同一句里出现重复标点/换行截断、URL 裸露，通常是模型把页面内容带进来了。
  if (/https?:\/\/|www\./i.test(value)) issues.push('混入链接')
  if (/[\r\n]{2,}/.test(value)) issues.push('包含多段换行')
  return { clean: issues.length === 0, issues: [...new Set(issues)] }
}
