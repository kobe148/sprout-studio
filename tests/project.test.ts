import { test } from 'node:test'
import assert from 'node:assert/strict'
import { append, createProject, restored } from '../src/project'
import { localPlan } from '../src/local'
import { validate, checkedData } from '../src/validate'
import examples from '../src/gallery.json'
import { plan } from '../src/agent'

test('all offline gallery examples meet the same contract', () => {
  for (const e of examples) validate(e)
})
test('amount cannot change meaning or invalidate historic views', () => {
  const spec = validate(localPlan('做个旅行记账本'))
  const v = { spec, prompt: '旅行记账本', timestamp: 5, model: 'test' }
  const changed = append(createProject(v), { ...v, spec: { ...spec, layout: 'cards' } })
  for (const amount of ['', '1e308', '-2', '3.141']) {
    changed.data.rows[0].values.amount = amount
    assert.throws(() => restored(changed, 0), /金额无效/)
  }
  const fields = [...spec.fields]
  fields.splice(1, 0, { id: 'qty', label: '数量', type: 'number' })
  assert.throws(() => validate({ ...spec, fields }, spec), /金额列/)
})
test('invalid shape, group and option keys rejected', () => {
  const spec = localPlan('做个产品看板')
  assert.throws(() => validate({ ...spec, groupBy: 'name' }))
  assert.throws(() => validate({ ...spec, color: 'red;' }))
  assert.throws(() => validate({ ...spec, fields: [{ id: 'constructor', type: 'text', label: 'a' }] }))
  assert.throws(() => checkedData({ rows: Array(1001).fill({ id: '1', values: {} }) }))
})
test('a CSV revision cannot be sent to cloud models', async () => {
  const p = createProject({
    spec: validate(examples[0]),
    model: 'CSV 字段推断',
    prompt: 'data.csv',
    timestamp: 1,
  })
  await assert.rejects(
    plan({ prompt: '改成蓝色', cloud: true }, new AbortController().signal, p),
    /本地模型/,
  )
})

test('board edits respect explicit grouping without changing the schema', async () => {
  const { fromCSV, toCSV } = await import('../src/csv')
  const { spec } = fromCSV(
    '项目,负责人,部门,日期,金额,客户,地址,联系电话\n筹备,小花,市场,2026-12-01,37,海边书店,西街,123',
    '项目.csv',
    '按负责人分组做看板',
  )
  const next = validate(localPlan('改成蓝色', spec), spec)
  assert.equal(next.fields.length, 8)
  assert.equal(next.groupBy, 'c1')
  assert.equal(localPlan('按优先级分组的项目看板').groupBy, 'priority')
  const board = validate(examples[2])
  const p = createProject({ spec: board, prompt: '', timestamp: 1, model: 'test' })
  p.data.rows[0].done = false
  assert.ok(!toCSV(board, p.data).split('\n')[0].includes('已完成'))
})
