import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { fromCSV, toCSV } from '../src/csv'

const parse = (text: string, prompt = '') => fromCSV(text, '秋季计划.csv', prompt)
const read = (text: string) => Papa.parse<string[]>(text).data

test('CSV keeps BOM, escaped text, multilingual headers and date types through an export', () => {
  const text =
    '\uFEFFTitle,编号,Date,Notes\r\n"Alpha, ""B""",0012,2024-02-29,"一\r\n二"\r\n乙,0321,,\r\n'
  const { spec, data } = parse(text)
  assert.equal(spec.title, '秋季计划')
  assert.equal(spec.layout, 'cards')
  assert.deepEqual(
    spec.fields.map((f) => f.type),
    ['text', 'text', 'date', 'textarea'],
  )
  assert.deepEqual(spec.seed, [])
  assert.equal(data.rows.length, 2)
  assert.notEqual(data.rows[0].id, data.rows[1].id)
  const exported = toCSV(spec, data)
  assert.ok(exported.startsWith('\uFEFF'))
  assert.deepEqual(read(exported), read(text.trimEnd()))
  assert.deepEqual(
    parse(exported).data.rows.map((r) => r.values),
    data.rows.map((r) => r.values),
  )
})

test('CSV layout, title and theme follow user requirements without adding fields', () => {
  const text = '任务;状态;负责人\n发布;已完成;甲\n验收;进行中;乙'
  const board = parse(text)
  assert.equal(board.spec.layout, 'board')
  assert.deepEqual(board.spec.fields[1].options, ['已完成', '进行中'])
  const { spec } = parse(text, '改成蓝色卡片，命名为「工程站」')
  assert.equal(spec.title, '工程站')
  assert.equal(spec.color, '#285db7')
  assert.equal(spec.layout, 'cards')
  assert.equal(spec.fields.length, 3)
  assert.equal(parse(text, '清单 #124fab').spec.color, '#124fab')
  assert.equal(parse(text, '清单').spec.layout, 'list')
  assert.throws(() => parse('项目,状态\n验收,\n联调,待办', '看板'), /分组/)
})

test('ledger finds amount independently of source order and rejects ambiguous totals', () => {
  const raw =
    'Date,Qty,Amount,Item,Category\n2026-01-01,2,32.80,Train,Trip\n2026-01-02,3,-8.50,Refund,Trip'
  const { spec, data } = parse(raw)
  assert.equal(spec.layout, 'ledger')
  assert.equal(spec.fields[0].label, 'Item')
  assert.equal(spec.fields.find((f) => f.type === 'number')?.label, 'Amount')
  assert.deepEqual(read(toCSV(spec, data)), read(raw))
  for (const value of ['1e308', '-10000000000', '12.345', 'USD 12', '', 'NaN']) {
    assert.throws(() => parse('事项,金额\n车票,' + value), /第 1 条记录的金额/)
  }
  assert.throws(() => parse('事项,金额,收支\n车票,-15,收入'), /正数/)
})

test('CSV limits are checked before use and malformed inputs fail loudly', () => {
  for (const [input, reason] of [
    ['', /至少/],
    ['test\n', /至少/],
    ['a,a\n1,2', /表头/],
    ['a,\n1,2', /表头/],
    ['a,b\n1,2,3', /列数/],
    ['a,b\nA,"B', /引号/],
    ['a,b\n1,\uFFFD', /UTF-8/],
    ['a,b,c,d,e,f,g,h,i\n1,2,3,4,5,6,7,8,9', /8 列/],
    ['名称,值\n,4', /标题/],
    ['Name\n' + 'a'.repeat(1001), /单元格/],
    ['Name\n' + '一'.repeat(340000), /1 MB/],
    ['任务\n' + '跑步\n'.repeat(1001), /1000 条/],
  ] as const)
    assert.throws(() => parse(input), reason, input.slice(0, 50))
  assert.equal(parse('任务\n' + '跑步\n'.repeat(1000)).data.rows.length, 1000)
  assert.equal(parse('名称\t类型\nx\ta\ny\tb').spec.fields.length, 2)
})

test('CSV protects headers and cells against spreadsheet interpretation, preserving completion and check-in columns', () => {
  const { spec, data } = parse('名称,=1+1\n测试,普通内容')
  for (const src of [
    '=1+1',
    '+A5',
    '-A2',
    '@SUM(A1)',
    '\rtest',
    '\ttest',
    '  =42',
    '\n+2',
    '＝1+1',
    '  @1\ntext',
  ]) {
    data.rows[0].values.c1 = src
    const rows = read(toCSV(spec, data))
    assert.equal(rows[0][1], "'=1+1")
    assert.equal(rows[1][1], "'" + src)
  }
  data.rows[0].done = true
  data.rows[0].dates = ['2026-05-01', '2026-05-02']
  const [head, row] = read(toCSV(spec, data))
  assert.deepEqual(head.slice(2), ['已完成', '打卡日期'])
  assert.deepEqual(row.slice(2), ['是', '2026-05-01 | 2026-05-02'])
})

test('a valid amount stays editable when adjacent to an expense type or a date', () => {
  const { spec, data } = parse('Expense Type,Amount,Date\nFood, +20.5 ,2026-02-15')
  assert.equal(spec.fields[1].label, 'Amount')
  assert.equal(data.rows[0].values.c1, '20.5')
  assert.equal(parse('金额,日期\n12,2026-02-01').spec.fields[0].label, '日期')
})

test('ledger normalizes both values and select choices, including single-sided files', () => {
  for (const label of ['方向', '收支', ' 收支类型 ', '收入类型', '收支方向', '交易方向', '类型']) {
    const raw = '项目,金额,' + label + '\n工资,10000,收入 \n火车,120, 支出　'
    const { spec, data } = parse(raw)
    assert.equal(spec.layout, 'ledger')
    assert.deepEqual(spec.fields.find((f) => f.id === 'c2')?.options, ['支出', '收入'])
    assert.deepEqual(
      data.rows.map((r) => r.values.c2),
      ['收入', '支出'],
    )
  }
  for (const kind of ['支出', '收入']) {
    const { spec, data } = parse('收支,事项,金额\n ' + kind + ' ,薪资,300')
    assert.equal(spec.fields[0].label, '事项')
    assert.deepEqual(spec.fields.find((f) => f.id === 'c0')?.options, ['支出', '收入'])
    assert.equal(data.rows[0].values.c0, kind)
  }
  const english = parse('Item,Amount,Direction\nTicket,12, EXPENSE ')
  assert.deepEqual(english.spec.fields[2].options, ['Expense', 'Income'])
  assert.equal(english.data.rows[0].values.c2, 'Expense')
  assert.throws(() => parse('项目,金额,收支\n工资,10,收入\n火车,12, '), /第 2 条记录.*收支方向/)
  assert.throws(() => parse('项目,金额,方向\n工资,10,未知'), /收支方向/)
  assert.throws(() => parse('项目,金额,方向,收支\n工资,10,收入,支出'), /多个收支/)
  assert.throws(() => parse('项目,金额,收支\n工资,-12,支出'), /正数/)
})

test('an explicit CSV grouping wins over the status column and validates the requested column', () => {
  const text = '任务,状态,负责人\n划分任务,待办, 小花 \n预演,进行中,小丁'
  const { spec, data } = parse(text, '按负责人分组做个看板')
  assert.equal(spec.groupBy, 'c2')
  assert.equal(spec.fields[1].label, '负责人')
  assert.deepEqual(spec.fields[1].options, ['小花', '小丁'])
  assert.equal(data.rows[0].values.c2, '小花')
  assert.equal(parse(text, '按照「负责人」分组').spec.groupBy, 'c2')
  assert.equal(parse('名称,班级\nA,甲\nB,乙', '按班级分组').spec.layout, 'board')
  assert.equal(parse('Item,Status,Owner\nA,New,Fox', 'group by owner').spec.groupBy, 'c2')
  assert.equal(parse('事项,金额,商家\n书,9.99,A', '做个账本，按商家分组').spec.groupBy, 'c2')
  assert.throws(() => parse(text, '按渠道分组'), /找不到分组列.*渠道/)
  assert.throws(() => parse(text + '\n投放,待办, ', '按负责人分组'), /无法分组/)
  assert.throws(() => parse('项目,金额\n工资,10000', '账本按金额分组'), /金额列不能/)
  assert.throws(() => parse('项目\n工资', '按项目分组'), /记录名称/)
  assert.throws(
    () => parse('项目,渠道\n' + Array.from({ length: 9 }, (_, i) => 'A,' + i).join('\n'), '按渠道分组'),
    /最多 8 组/,
  )
})
