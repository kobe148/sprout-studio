import { localPlan } from './local'
import { fromCSV } from './csv'
import { latest, type Project, type Version } from './project'
import { validate, checkedData } from './validate'
import type { Data, Spec } from './spec'
import gallery from './gallery.json'
import { ideas } from './prompts'

export const layouts = {
  list: '清单',
  cards: '卡片',
  board: '看板',
  ledger: '账本',
  habit: '打卡',
  focus: '专注钟',
}
export const cloudAvailable = import.meta.env?.VITE_ENABLE_CLOUD === 'true'
export type Task = { prompt: string; file?: File; sample?: number; cloud?: boolean; qwen?: boolean }
export type Result = { version: Version; data?: Data }
function protectBranches(p: Project, spec: Spec) {
  const current = latest(p).spec
  const reserved = new Set(p.versions.flatMap((v) => v.spec.fields.map((f) => f.id)))
  for (const f of spec.fields) {
    if (!current.fields.some((old) => old.id === f.id) && reserved.has(f.id)) {
      const taken = new Set([...reserved, ...spec.fields.map((col) => col.id)])
      let i = taken.size
      while (taken.has('added' + i)) i++
      if (spec.groupBy === f.id) spec.groupBy = 'added' + i
      f.id = 'added' + i
    }
  }
}

export async function plan(
  task: Task,
  signal: AbortSignal,
  project?: Project,
  progress: (s: string) => void = () => {},
): Promise<Result> {
  const prior = project ? { ...latest(project).spec, seed: [] } : undefined
  let prompt = task.prompt.trim()
  let model = '本地意图模型'
  let spec: Spec
  let data: Data | undefined
  if (task.file) {
    if (task.file.size > 1_000_000) throw new Error('请选择 1 MB 以内的 CSV 文件。')
    const result = fromCSV(await task.file.text(), task.file.name, prompt)
    spec = result.spec
    data = checkedData(result.data)
    model = 'CSV 字段推断'
    prompt = [task.file.name, prompt].filter(Boolean).join(' · ')
  } else if (task.sample !== undefined) {
    spec = validate(gallery[task.sample])
    prompt = ideas[task.sample].prompt
    model = 'Codex 预生成示例'
  } else if (task.qwen && !project) {
    model = 'Qwen3 0.6B · WebGPU'
    progress('正在准备本地模型…')
    const { qwenPlan } = await import('./qwen')
    signal.throwIfAborted()
    spec = validate(
      await qwenPlan(
        prompt,
        undefined,
        AbortSignal.any([signal, AbortSignal.timeout(180000)]),
        progress,
      ),
    )
  } else if (task.cloud) {
    if (project?.versions[0].model === 'CSV 字段推断') throw new Error('表格项目仅支持本地模型。')
    const response = await fetch('./api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, prior }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    })
    if (!response.headers.get('Content-Type')?.includes('application/json'))
      throw new Error('推理服务暂不可用，请改用本地模型。')
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || '生成失败，请稍后重试')
    model = result.model + (result.attempts > 1 ? ' · 已修复' : '')
    spec = validate(result.spec, prior)
  } else spec = validate(localPlan(prompt, prior), prior)
  signal.throwIfAborted()
  if (project) protectBranches(project, spec)
  return { version: { spec, prompt, model, timestamp: Date.now() }, data }
}
