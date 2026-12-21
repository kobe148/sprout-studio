import { statusField, completedOption } from './status'
import Papa from 'papaparse'
import { z } from 'zod'
import { appearance } from './local'
import type { Data, Field, Spec } from './spec'
import { checkedData, validate, validateAmount } from './validate'

const stage = /状态|阶段|进度|status|stage|phase/i
const money = /金额|费用|花费|开销|消费额|实付|^支出$|amount|^(?:expense|cost|total cost)$/i
const category = /分类|类别|类型|优先级|收支|方向|category|type|priority|direction/i
const calendar = /日期|时间|截止|date|deadline/i
const numeric = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/
const date = z.iso.date()

function read(text: string) {
  if (new TextEncoder().encode(text).length > 1_000_000) throw new Error('CSV 文件不能超过 1 MB。')
  if (/[\0\uFFFD]/.test(text)) throw new Error('CSV 包含无法读取的字符，请另存为 UTF-8。')
  const result = Papa.parse<string[]>(text, {
    delimitersToGuess: [',', ';', '\t'],
    skipEmptyLines: true,
    preview: 1002,
  })
  // A single-column file has no delimiter. Papa defaults to comma in that case.
  const issue = result.errors.find((e) => e.code !== 'UndetectableDelimiter')
  if (issue) throw new Error('CSV 引号格式不正确，请检查第 ' + ((issue.row ?? 0) + 1) + ' 条记录。')
  const [header, ...records] = result.data
  if (!header || !records.length) throw new Error('CSV 应包含表头和至少一条记录。')
  if (header.length > 8) throw new Error('请保留 1 到 8 列。')
  if (records.length > 1000 || result.meta.truncated)
    throw new Error('最多导入 1000 条记录，请拆分文件。')
  const labels = header.map((v) => v.trim())
  if (
    labels.some((v) => !v || v.length > 20 || /[\r\n]/.test(v)) ||
    new Set(labels).size !== labels.length
  )
    throw new Error('表头不能重复或留空，每列名称限 20 个字符。')
  records.forEach((row, i) => {
    if (row.length !== labels.length) throw new Error('第 ' + (i + 1) + ' 条记录列数与表头不符。')
    if (row.some((v) => v.length > 1000))
      throw new Error('第 ' + (i + 1) + ' 条记录有单元格超过 1000 个字符。')
  })
  return { labels, records }
}

function requestedGroup(prompt: string, labels: string[]) {
  const match =
    prompt.match(
      /(?:按(?:照)?|根据)\s*([^，。；,;\n]+?)(?:来分组|进行分组|分组|分栏|做看板|建看板|制作看板)/,
    ) ?? prompt.match(/\bgroup(?:ed)? by\s+([^，。；,;\n]+)/i)
  if (!match) return -1
  const label = match[1]
    .trim()
    .replace(/^["“「【]|["”」】]$/g, '')
    .trim()
  const index = labels.findIndex((v) => v.toLowerCase() === label.toLowerCase())
  if (index < 0) throw new Error('找不到分组列「' + label + '」，请使用 CSV 中的列名。')
  return index
}

// Both options must exist even if this file only contains expenses or only income.
// Otherwise a blank or unknown direction could silently become the first choice.
function normalizeDirection(fields: Field[], records: string[][]) {
  let found = false
  for (const [index, field] of fields.entries()) {
    const name = field.label.replace(/\s+/g, '')
    const explicit =
      /^(?:(?:资金|收支|交易)?方向|收支(?:类型|类别)?|收入类型|收入\/?支出|收\/支|direction|income\/?expense|incometype)$/i.test(
        name,
      )
    const values = records.map((r) => r[index].trim())
    if (
      !explicit &&
      !(
        (category.test(name) || field.type === 'select') &&
        values.some((v) => /^(收入|支出|income|expense)$/i.test(v))
      )
    )
      continue
    if (found) throw new Error('账本存在多个收支方向列，请只保留一列。')
    found = true
    const options = values.every((v) => /^(income|expense)$/i.test(v))
      ? ['Expense', 'Income']
      : ['支出', '收入']
    for (const [i, value] of values.entries()) {
      if (!/^(收入|支出|income|expense)$/i.test(value))
        throw new Error(
          '第 ' + (i + 1) + ' 条记录的「' + field.label + '」收支方向不明确，请使用收入或支出。',
        )
      records[i][index] = options[/^(收入|income)$/i.test(value) ? 1 : 0]
    }
    fields[index] = { id: field.id, label: field.label, type: 'select', options }
  }
}

function infer(label: string, index: number, records: string[][], requested: boolean): Field {
  const base = { id: 'c' + index, label }
  const values = records.map((r) => r[index])
  const present = values.filter(Boolean)
  if (requested || stage.test(label) || category.test(label)) {
    const options = [...new Set(values.map((v) => v.trim()))]
    if (options.length <= 8 && options.every((o) => o && o.length <= 24 && !/[\n\r]/.test(o))) {
      if (options.length === 1) options.push(options[0] === '其他' ? '未分类' : '其他')
      records.forEach((row) => {
        row[index] = row[index].trim()
      })
      return { ...base, type: 'select', options }
    }
    if (requested)
      throw new Error('「' + label + '」无法分组，请填好每行分组，最多 8 组，每组限 24 字。')
  }
  if (present.length && present.every((v) => date.safeParse(v).success))
    return { ...base, type: 'date' }
  if (
    present.length &&
    !/编号|电话|手机|邮编|编码|phone|code|id$/i.test(label) &&
    present.every(
      (v) => numeric.test(v) && Number.isFinite(+v) && Math.abs(+v) <= Number.MAX_SAFE_INTEGER,
    )
  )
    return { ...base, type: 'number' }
  if (present.length && present.every((v) => /^https?:\/\/\S+$/i.test(v) && URL.canParse(v)))
    return { ...base, type: 'url' }
  if (
    /备注|内容|描述|notes?|description/i.test(label) ||
    present.some((v) => v.length > 80 || /[\r\n]/.test(v))
  )
    return { ...base, type: 'textarea' }
  return { ...base, type: 'text' }
}

function layoutFor(prompt: string, fields: Field[], grouped: boolean): Spec['layout'] {
  if (/看板|kanban|\bboard\b/i.test(prompt)) return 'board'
  if (/卡片|\bcards?\b/i.test(prompt)) return 'cards'
  if (/清单|列表|\blist\b/i.test(prompt)) return 'list'
  if (/账本|记账|账单|汇总花销|ledger|expenses?/i.test(prompt)) return 'ledger'
  if (fields.some((f) => stage.test(f.label) && f.type === 'select')) return 'board'
  if (fields.some((f) => money.test(f.label))) return 'ledger'
  if (grouped) return 'board'
  if (
    fields.some(
      (f) => f.type === 'url' || f.type === 'textarea' || /书名|片名|豆名|咖啡豆/.test(f.label),
    )
  )
    return 'cards'
  return 'list'
}

export function fromCSV(text: string, filename: string, prompt: string): { spec: Spec; data: Data } {
  const { labels, records } = read(text)
  const requested = requestedGroup(prompt, labels)
  const fields = labels.map((label, i) => infer(label, i, records, i === requested))
  const layout = layoutFor(prompt, fields, requested >= 0)
  if (layout === 'ledger') normalizeDirection(fields, records)
  // The runtime needs a text title. Keep original column indices as ids for re-export.
  const candidate = (f: Field, i: number) =>
    i !== requested && f.type !== 'select' && !money.test(f.label)
  const named = fields.findIndex(
    (f, i) =>
      candidate(f, i) &&
      /^(名称|项目|品名|标题|任务|事项|姓名|商品|书名|name|title|item|task|product)$/i.test(f.label),
  )
  const plain = fields.findIndex(
    (f, i) => candidate(f, i) && f.type === 'text' && !calendar.test(f.label),
  )
  // For a two-column category + amount file, use category as the record title.
  const fallback = fields.findIndex(
    (f, i) =>
      i !== requested &&
      !money.test(f.label) &&
      !stage.test(f.label) &&
      !f.options?.some((o) => /^(收入|income)$/i.test(o)),
  )
  const key = [named, plain, fields.findIndex(candidate), fallback].find((i) => i >= 0) ?? 0
  if (requested === key) throw new Error('分组列之外还需要一列记录名称。')
  if (layout === 'ledger' && fields[key].options?.some((o) => /^(收入|income)$/i.test(o)))
    throw new Error('账本需要在收支、分类和金额列之外提供记录名称。')
  const empty = records.findIndex((r) => !r[key].trim() || /[\r\n]/.test(r[key]))
  if (empty !== -1)
    throw new Error('第 ' + (empty + 1) + ' 条记录的「' + labels[key] + '」用作标题，不能留空或换行。')
  fields.splice(key, 1)
  fields.unshift({ id: 'c' + key, label: labels[key], type: 'text' })
  if (layout === 'ledger') {
    const amount =
      fields.find((f) => /金额|amount/i.test(f.label)) ??
      fields.find((f) => money.test(f.label)) ??
      fields.find((f) => f.type === 'number')
    if (!amount || amount === fields[0]) throw new Error('账本需要分别提供名称列和金额列。')
    if (amount.id === 'c' + requested) throw new Error('账本的金额列不能作为分组列。')
    fields.splice(fields.indexOf(amount), 1)
    fields.splice(1, 0, { id: amount.id, label: amount.label, type: 'number' })
  }
  if (layout === 'board') {
    const group =
      fields.find((f) => f.id === 'c' + requested) ??
      fields.find((f) => stage.test(f.label)) ??
      fields.find((f) => f.type === 'select')
    if (!group || group.type !== 'select')
      throw new Error('看板需要状态或分类列，请填好每行分组，最多 8 组，每组限 24 字。')
    fields.splice(fields.indexOf(group), 1)
    fields.splice(1, 0, group)
  }
  const style = appearance(prompt)
  const spec = validate({
    title:
      style.title ||
      filename
        .replace(/\.csv$/i, '')
        .trim()
        .slice(0, 48) ||
      '我的记录',
    description:
      requested >= 0
        ? '按「' + labels[requested] + '」分组，支持搜索与编辑。'
        : '按「' + labels[key] + '」管理记录，支持搜索与编辑。',
    ...(requested >= 0 ? { groupBy: 'c' + requested } : {}),
    layout,
    color: style.color || '#217458',
    fields,
    seed: [],
  })
  const amountId = layout === 'ledger' ? spec.fields[1].id : undefined
  const rows = records.map((record, index) => {
    const values = Object.fromEntries(record.map((value, col) => ['c' + col, value]))
    try {
      validateAmount(spec, values)
    } catch (error) {
      throw new Error(
        '第 ' + (index + 1) + ' 条记录的' + (error instanceof Error ? error.message : '金额格式错误。'),
      )
    }
    // Number inputs discard a leading plus sign or whitespace when editing.
    if (amountId) values[amountId] = values[amountId].trim().replace(/^\+/, '')
    return { id: crypto.randomUUID(), values }
  })
  return { spec, data: checkedData({ rows }) }
}

// Quote every cell. Escape formula prefixes even after leading whitespace.
// Negative decimal numbers remain numeric for spreadsheet totals.
function cell(value: string) {
  return /^(?:[\t\n\r]|[\s\u200B]*[=+@＝＋＠－-])/.test(value) && !numeric.test(value)
    ? "'" + value
    : value
}

export function toCSV(spec: Spec, data: Data): string {
  const position = (f: Field) => (/^c\d+$/.test(f.id) ? Number(f.id.slice(1)) : Infinity)
  const fields = [...spec.fields].sort((a, b) => position(a) - position(b))
  const header = fields.map((f) => f.label)
  const lines = data.rows.map((r) => fields.map((f) => r.values[f.id] ?? ''))
  function extra(label: string, values: string[]) {
    while (header.includes(label)) label += '*'
    header.push(label)
    lines.forEach((line, i) => line.push(values[i]))
  }
  if (!completedOption(statusField(spec)) && data.rows.some((r) => r.done !== undefined))
    extra(
      '已完成',
      data.rows.map((r) => (r.done ? '是' : '否')),
    )
  if (data.rows.some((r) => r.dates?.length))
    extra(
      '打卡日期',
      data.rows.map((r) => r.dates?.join(' | ') || ''),
    )
  return (
    '\uFEFF' +
    Papa.unparse(
      [header, ...lines].map((row) => row.map(cell)),
      { quotes: true },
    )
  )
}
