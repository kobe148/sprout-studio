import type { Field, Spec } from './spec'

// A user can group a board by priority or owner without changing task completion.
export function statusField(spec: Spec): Field | undefined {
  const choices = spec.fields.filter((field) => field.type === 'select')
  return (
    choices.find((field) => /^(status|stage|phase)$/i.test(field.id)) ??
    choices.find((field) => /状态|进度|阶段|status|stage|phase/i.test(field.label + field.id))
  )
}

export function completedOption(field: Field | undefined): string | undefined {
  return field?.options?.find((value) => /^(已完成|完成|已签到|done|complete|completed)$/i.test(value))
}
