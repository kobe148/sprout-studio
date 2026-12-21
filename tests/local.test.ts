import assert from 'node:assert/strict'
import test from 'node:test'
import { localPlan } from '../src/local'
import { classify, type Intent } from '../src/local-model'
import { ideas } from '../src/prompts'
import { validate } from '../src/validate'

// Separate from the training examples and home page prompts. These exercise both languages.
const evaluation: [Intent, string, string][] = [
  ['tasks', '请列出本周待办的事，做完就勾掉', 'plan my next project with tasks'],
  ['expense', '想算一算上个月的总开支', 'track expenses for our road trip'],
  ['habit', '坚持写字 21 天，每天打卡', 'monitor my gym habits'],
  ['collection', '帮我存一份值得重看的电影目录', 'keep a log of books I read'],
  ['inventory', '仓库里剩多少东西需要盘点', 'keep an inventory of spare parts'],
  ['contacts', '整理我们团队的销售线索', 'keep track of new clients'],
  ['timer', '我想用番茄钟来复习英语', 'start a Pomodoro session for writing'],
  ['event', '收集周日读书会的报名信息', 'RSVP for our summer party'],
  ['notes', '我想用便签记下每天的想法', 'keep notes for each lecture'],
  ['coffee', '留存每次手冲的温度和水粉比', 'save all my favourite coffee recipes'],
  ['table', '录入花园观察数据表', 'a spreadsheet of our monthly results'],
]

test('local model routes independent Chinese and English requests and admits uncertainty', () => {
  for (const [intent, zh, en] of evaluation) {
    for (const prompt of [zh, en]) {
      assert.equal(classify(prompt), intent, prompt)
      validate(localPlan(prompt))
    }
  }
  for (const prompt of [
    '预测今年的天气',
    '捉迷藏小游戏',
    '一个超级棒的应用',
    'hello world',
    'build a landing page',
    'tracker',
  ]) {
    assert.equal(classify(prompt), undefined, prompt)
    assert.throws(() => localPlan(prompt), /本地模型/)
  }
})

test('all suggested applications generate coherent fields and editable examples', () => {
  const [coffee, ledger, board, habit] = ideas.map((idea) => validate(localPlan(idea.prompt)))
  assert.deepEqual(
    [coffee, ledger, board, habit].map((spec) => spec.layout),
    ['cards', 'ledger', 'board', 'habit'],
  )
  for (const spec of [coffee, ledger, board, habit])
    assert.ok(spec.seed.length >= 3 && spec.seed.length <= 5)
  assert.deepEqual(
    coffee.fields.map((f) => f.label),
    ['咖啡豆', '产地', '评分', '风味'],
  )
  assert.deepEqual(ledger.fields.find((f) => f.id === 'category')?.options, [
    '交通',
    '住宿',
    '餐饮',
    '购物',
  ])
  assert.deepEqual(board.fields.find((f) => f.id === 'status')?.options, ['待办', '进行中', '已完成'])
  assert.deepEqual(
    habit.seed.map((row) => row.name),
    ['阅读', '运动', '早睡'],
  )
})

test('custom structure beyond the catalog, with inferred types and no misleading sample data', () => {
  const spec = validate(
    localPlan('做张名为「爱宠健康」的数据表，字段为宠物名、体重、体检日期、病历链接和备注，用紫色卡片'),
  )
  assert.equal(spec.title, '爱宠健康')
  assert.equal(spec.color, '#7441ad')
  assert.equal(spec.layout, 'cards')
  assert.deepEqual(
    spec.fields.map((f) => f.type),
    ['text', 'number', 'date', 'url', 'textarea'],
  )
  assert.deepEqual(spec.seed, [])
  const customBoard = validate(localPlan('创建看板，按计划中、设计中、评审、归档分组'))
  assert.deepEqual(customBoard.fields.find((f) => f.id === 'status')?.options, [
    '计划中',
    '设计中',
    '评审',
    '归档',
  ])
  assert.deepEqual(localPlan('帮我建一个空白的记账本').seed, [])
})

test('edits are reversible and preserve original keys, field types and examples', () => {
  const spec = validate(localPlan('记录手冲咖啡'))
  const original = structuredClone(spec)
  const changed = validate(
    localPlan('改名为山谷咖啡，把产地改为庄园，改成看板，增加水温和日期字段，改成蓝色', spec),
    spec,
  )
  assert.deepEqual(spec, original)
  assert.equal(changed.title, '山谷咖啡')
  assert.equal(changed.layout, 'board')
  assert.equal(changed.color, '#285db7')
  assert.equal(changed.fields.find((f) => f.id === 'origin')?.label, '庄园')
  assert.deepEqual(
    changed.fields.slice(4).map((f) => f.type),
    ['number', 'date', 'select'],
  )
  assert.deepEqual(changed.seed, [])
  assert.throws(() => localPlan('增加新的评分字段', changed), /没有识别/)
  assert.throws(() => localPlan('删除所有记录', changed), /不会删除/)
  assert.throws(() => localPlan('把庄园改为咖啡豆', changed), /未重复/)
  assert.throws(() => localPlan('增加粉量和备注', changed), /最多有 8 个/)
  assert.throws(() => localPlan('x'.repeat(1201)), /1200/)
})

test('verbs and unsupported requests must not turn into fields or unrelated applications', () => {
  const task = validate(localPlan('个人待办清单，支持添加待办、编辑、删除和标记完成'))
  assert.deepEqual(
    task.fields.map((f) => f.label),
    ['事项', '优先级', '截止日期'],
  )
  const changed = validate(localPlan('加入备注字段，再加个链接字段', task), task)
  assert.deepEqual(
    changed.fields.slice(3).map((f) => f.type),
    ['textarea', 'url'],
  )
  for (const prompt of ['请做一个漂亮的个人网站', 'Do something cool', 'I want to check the weather']) {
    assert.throws(() => localPlan(prompt), /本地模型/)
  }
  const note = validate(localPlan('我的随手笔记'))
  const renamed = validate(localPlan('应用标题改为周末思考，把标题字段改为主题', note), note)
  assert.equal(renamed.title, '周末思考')
  assert.equal(renamed.fields[0].label, '主题')
})
