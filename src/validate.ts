import { z } from 'zod'
import type { Spec, Data } from './spec'

const label = (n: number) => z.string().trim().min(1).max(n)
const fieldID = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,31}$/)
  .refine((id) => !Object.hasOwn(Object.prototype, id))
const values = z.record(fieldID, z.string().max(1000))
const field = z.strictObject({
  id: fieldID,
  label: label(20),
  type: z.enum(['text', 'textarea', 'number', 'date', 'select', 'url']),
  options: z.array(label(24)).min(2).max(8).optional(),
})
const schema = z.strictObject({
  title: label(48),
  description: label(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  layout: z.enum(['list', 'board', 'cards', 'habit', 'ledger', 'focus']),
  groupBy: fieldID.optional(),
  fields: z.array(field).min(1).max(8),
  seed: z.array(values).max(8),
})

export function validate(input: unknown, prior?: Spec): Spec {
  const result = schema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new Error('应用格式不正确，检查 ' + issue.path.join('.') + ' ' + issue.message)
  }
  const spec = result.data
  const { fields, layout } = spec
  if (fields[0].type !== 'text') throw new Error('第一个字段应为文本标题')
  if (
    new Set(fields.map((f) => f.id)).size !== fields.length ||
    new Set(fields.map((f) => f.label)).size !== fields.length
  )
    throw new Error('字段名或 ID 重复')
  for (const f of fields) {
    if (
      (f.type === 'select') !== !!f.options ||
      (f.options && new Set(f.options).size !== f.options.length)
    )
      throw new Error('仅选择字段需要选项，选项不能重复')
  }
  if (spec.groupBy && !fields.some((f) => f.id === spec.groupBy && f.type === 'select'))
    throw new Error('分组列需要是选择字段')
  if (
    prior?.layout === 'ledger' &&
    layout === 'ledger' &&
    prior.fields.find((f) => f.type === 'number')?.id !== fields.find((f) => f.type === 'number')?.id
  )
    throw new Error('不能改变账本的金额列')
  if (layout === 'board' && !fields.some((f) => f.type === 'select'))
    throw new Error('看板需要选择字段作为分组')
  if (layout === 'ledger' && !fields.some((f) => f.type === 'number'))
    throw new Error('账本需要数字金额')
  for (const row of spec.seed) {
    validateAmount(spec, row)
    if (!row[fields[0].id]?.trim()) throw new Error('示例缺少标题')
    for (const [key, v] of Object.entries(row)) {
      const f = fields.find((x) => x.id === key)
      if (
        !f ||
        (v &&
          ((f.options && !f.options.includes(v)) ||
            (f.type === 'number' && !Number.isFinite(Number(v))) ||
            (f.type === 'date' && !z.iso.date().safeParse(v).success)))
      )
        throw new Error('示例值与字段不符 ' + key)
    }
  }
  if (prior) {
    for (const old of prior.fields) {
      const next = fields.find((f) => f.id === old.id)
      if (!next || old.type !== next.type || old.options?.some((o) => !next.options?.includes(o)))
        throw new Error('请保留原字段类型和选项，以免丢失已有记录')
    }
    if (prior.fields[0].id !== fields[0].id) throw new Error('请保留首列标题')
    spec.seed = []
  }
  return spec
}

const dataSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        id: label(80),
        values,
        done: z.boolean().optional(),
        dates: z.array(z.iso.date()).max(3660).optional(),
      }),
    )
    .max(1000),
  minutes: z.number().min(1).max(120).optional(),
  endsAt: z.number().nonnegative().optional(),
  remaining: z.number().nonnegative().optional(),
  sessions: z.number().int().nonnegative().optional(),
})
export function checkedData(input: unknown): Data {
  const data = dataSchema.safeParse(input)
  if (!data.success || JSON.stringify(data.data).length > 1_000_000)
    throw new Error('保存失败，记录格式错误或超过容量（1000 条或 100 万字符）')
  return data.data
}

export function validateAmount(spec: Spec, row: Record<string, string>) {
  if (spec.layout !== 'ledger') return
  const key = spec.fields.find((f) => f.type === 'number')!.id
  const value = row[key]?.trim()
  const split = spec.fields.some((f) => f.options?.some((o) => /^(收入|income)$/i.test(o)))
  if (
    !value ||
    !/^[-+]?\d+(\.\d{1,2})?$/.test(value) ||
    Math.abs(+value) > 9999999999.99 ||
    (split && Number(value) < 0)
  )
    throw new Error('金额需在百亿以内，最多两位小数。有收支类别时请用正数。')
}
