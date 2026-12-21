/// <reference types="@webgpu/types" />
import type { MLCEngine } from '@mlc-ai/web-llm'
import { z } from 'zod'
import { appearance, inferField, localPlan } from './local'
import { field, status } from './local-catalog'
import type { Spec } from './spec'
import { validate } from './validate'

const model = 'Qwen3-0.6B-q4f16_1-MLC'
const layouts = ['list', 'cards', 'board', 'ledger', 'habit', 'focus', 'unsupported'] as const
const design = z.strictObject({
  title: z.string().trim().min(1).max(48),
  layout: z.enum(layouts),
  fields: z.array(z.string().trim().min(1).max(64)).min(1).max(6),
})
const schema = JSON.stringify({
  type: 'object',
  properties: {
    title: { type: 'string' },
    layout: { type: 'string', enum: layouts },
    fields: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 6 },
  },
  required: ['title', 'layout', 'fields'],
  additionalProperties: false,
})
const system =
  '你是应用设计师。根据用户需求只输出JSON。title简短的应用中文名，layout只选list清单、cards卡片、board看板、ledger账本、habit打卡、focus番茄钟，不支持的需求选unsupported。fields是适合表单录入的中文字段名数组，每个2到6字，首列是标题，后面是其他信息。不要输出数据、解释。例如管理花卉：{"title":"花园日志","layout":"cards","fields":["植物名","浇水日期","生长笔记"]}'

// Only the small design is generative. Keep field types and executable code deterministic.
function materialize(prompt: string, content: string): Spec {
  let plan: z.infer<typeof design>
  try {
    plan = design.parse(JSON.parse(content.replace(/^\s*<think>\s*<\/think>\s*/, '')))
  } catch {
    throw new Error('Qwen 未返回有效设计。请简短描述用途和要记录的字段，或选用本地意图模型。')
  }
  if (
    plan.layout === 'unsupported' ||
    /落地页|登录页|购物网站|天气预报|游戏|\blanding page\b/i.test(prompt)
  )
    throw new Error('Qwen 目前只生成单人数据工具。请描述希望记录和管理的内容。')
  const style = appearance(prompt)
  const title = style.title || plan.title
  const labels = [
    ...new Set(plan.fields.map((label) => label.split(/[：:（(]/)[0].trim()).filter(Boolean)),
  ]
  if (!labels.length || labels.some((label) => label.length > 20 || /[<>\r\n]/.test(label)))
    throw new Error('Qwen 返回了无效字段名，请在需求中列出简短的字段名。')

  // A tiny model sometimes predicts a list for a travel budget. The first number
  // in a ledger must always mean money, never the quantity, rating or distance.
  if (plan.layout === 'ledger' || /记账|账本|账单|收支|花销|开支|\bledger\b/i.test(prompt)) {
    const base = localPlan(/旅行|出游|自驾|travel/i.test(prompt) ? '旅行记账本' : '日常记账本')
    for (const label of labels) {
      if (base.fields.length === 8) break
      if (prompt.includes(label) && !/项目|日期|收支|金额|费用|花销|支出|收入|分类|类别/.test(label))
        base.fields.push(inferField(label, 'f' + base.fields.length))
    }
    return validate({ ...base, title, color: style.color || base.color, seed: [] })
  }
  let layout = plan.layout
  if (/看板|\bkanban\b/i.test(prompt)) layout = 'board'
  else if (/番茄钟|\bpomodoro\b/i.test(prompt)) layout = 'focus'
  else if (/习惯打卡|每日打卡/.test(prompt)) layout = 'habit'
  else if (/卡片/.test(prompt)) layout = 'cards'
  else if (/列表|清单/.test(prompt)) layout = 'list'

  const fields = labels.map((label, i) => (i ? inferField(label, 'f' + i) : field('name', label)))
  if (
    layout === 'board' &&
    !fields.some((f) => f.type === 'select' && /状态|进度|阶段|status|stage/i.test(f.label))
  ) {
    fields.push(status())
  }
  return validate({
    title,
    layout,
    fields,
    color: style.color || '#287457',
    seed: [],
    description: '按「' + labels[0] + '」管理记录，支持新增、搜索与编辑。',
  })
}

let engine: MLCEngine | undefined
let busy = false
let idle: ReturnType<typeof setTimeout> | undefined

async function release() {
  const previous = engine
  engine = undefined
  await previous?.unload().catch(() => {})
}

/** Called only after explicit selection. The JS bundle and weights are loaded on demand. */
export async function qwenPlan(
  prompt: string,
  prior: Spec | undefined,
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<Spec> {
  signal.throwIfAborted()
  if (prior) {
    progress('本地意图模型正在更新已有设计…')
    return validate(localPlan(prompt, prior), prior)
  }
  if (!prompt.trim() || prompt.length > 1200) throw new Error('请输入 1 到 1200 个字符的需求。')
  if (busy) throw new Error('Qwen 正在完成上一项操作，请稍后重试。')
  busy = true
  clearTimeout(idle)
  let loading = !engine
  const cancel = () => {
    if (loading) void engine?.unload().catch(() => {})
    else void engine?.interruptGenerate().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  let output = ''
  try {
    if (!engine) {
      progress('正在检查 WebGPU…')
      const adapter = await navigator.gpu?.requestAdapter()
      if (!adapter?.features.has('shader-f16'))
        throw new Error('此设备未启用 WebGPU 或不支持半精度计算，请选择本地意图模型。')
      signal.throwIfAborted()
      progress('正在加载 WebLLM…')
      const { MLCEngine } = await import('@mlc-ai/web-llm')
      signal.throwIfAborted()
      engine = new MLCEngine({
        logLevel: 'WARN',
        initProgressCallback: ({ text, progress: ratio }) => {
          const label = text.startsWith('Fetching')
            ? '下载模型参数'
            : text.includes('shader')
              ? '准备 GPU'
              : '加载模型'
          if (!signal.aborted) progress(label + ' · ' + Math.round(ratio * 100) + '%')
        },
      })
      await engine.reload(model, { context_window_size: 2048 })
      signal.throwIfAborted()
      engine.setInitProgressCallback(undefined)
      loading = false
    }
    progress('Qwen 正在设计布局和字段…')
    const result = await engine.chat.completions.create({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt + ' /no_think' },
      ],
      temperature: 0,
      max_tokens: 192,
      extra_body: { enable_thinking: false },
      response_format: { type: 'json_object', schema },
    })
    signal.throwIfAborted()
    output = result.choices[0].message.content || ''
  } catch (error) {
    await release()
    signal.throwIfAborted()
    if (error instanceof Error && error.message.startsWith('此设备')) throw error
    throw new Error(
      loading
        ? '无法加载 Qwen，请检查模型下载网络、浏览器存储和显存，或选择本地意图模型。'
        : 'Qwen 推理失败，请缩短需求或选择本地意图模型。',
    )
  } finally {
    signal.removeEventListener('abort', cancel)
    busy = false
    if (engine)
      idle = setTimeout(async () => {
        busy = true
        try {
          await release()
        } finally {
          busy = false
        }
      }, 90_000)
  }
  progress('校验应用结构…')
  return materialize(prompt, output)
}
