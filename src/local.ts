import { catalog, field, priority, select, status } from './local-catalog'
import { classify } from './local-model'
import type { Field, Spec } from './spec'

const palette: [RegExp, string][] = [
  [/青色|青绿|teal/i, '#107370'],
  [/绿色|薄荷绿|森林绿|墨绿|green/i, '#237154'],
  [/紫色|薰衣草|紫罗兰|purple|violet/i, '#7441ad'],
  [/蓝色|深蓝|天蓝|靛蓝|blue/i, '#285db7'],
  [/棕色|咖啡色|褐色|brown/i, '#904b30'],
  [/粉色|粉红|樱花粉|pink/i, '#ac3a6e'],
  [/红色|珊瑚红|\bred\b/i, '#b32e37'],
  [/黄色|橙色|橘色|orange|yellow/i, '#a84b0c'],
  [/黑色|灰色|black|grey|gray/i, '#303640'],
]

function unquote(text: string) {
  return text
    .trim()
    .replace(/^["“‘「『《]|["”’」』》]$/g, '')
    .trim()
}

function splitList(text: string) {
  return text
    .split(/[,、/&]|(?:以及|还有|和|与|及)|\band\b/i)
    .map(unquote)
    .filter(Boolean)
}

function titleOf(prompt: string) {
  const match = prompt.match(
    /(?:标题|名字|名称)(?:改成|改为|修改为|换成|为|叫|是|:)|(?:改名|取名|起名|命名)(?:为|叫)?|名为|叫做?|\b(?:named|called|rename(?: it)? to)\s+/i,
  )
  if (!match) return
  const rest = prompt.slice(match.index! + match[0].length).trim()
  const quoted = rest.match(/^["“‘「『《]([^"”’」』》]+)["”’」』》]/)
  const name = quoted
    ? quoted[1]
    : rest.split(/[,。;!?\n]|的(?:应用|网站|工具|软件|清单|表格|看板|app)|并(?:且)?|\band\b/i)[0]
  if (name.length > 48) throw new Error('请把应用名称缩短到 48 个字符以内。')
  return name.trim()
}

export function inferField(label: string, id: string): Field {
  if (/^(状态|进度|阶段|status|stage)$/i.test(label)) return { ...status(), label, id }
  if (/^(优先级|priority)$/i.test(label)) return { ...priority(), label, id }
  if (/^(分类|类别|类型|category)$/i.test(label)) return select(id, label, ['工作', '生活', '其他'])
  if (/日期|时间|截止|生日|到期|date|deadline/i.test(label)) return field(id, label, 'date')
  if (
    /价格|单价|费用|分数|数量|温度|金额|开销|评分|人数|克数|页码|里程|用时|时长|公里|体重|水温|克数|用量|重量|粉量|水量|库存|次数|年龄|里程|成本|预算|price|qty|quantity|amount|score|rating|weight/i.test(
      label,
    )
  )
    return field(id, label, 'number')
  if (/链接|网址|url|link/i.test(label)) return field(id, label, 'url')
  if (/备注|详情|描述|介绍|感想|感受|内容|心得|notes?|description/i.test(label))
    return field(id, label, 'textarea')
  return field(id, label)
}

function addField(spec: Spec, label: string) {
  const aliases: Record<string, string> = {
    'due date': '截止日期',
    'due dates': '截止日期',
    截止日: '截止日期',
    priority: '优先级',
    'priority levels': '优先级',
    owner: '负责人',
    status: '状态',
    category: '分类',
    amount: '金额',
    date: '日期',
    notes: '备注',
    rating: '评分',
    label: '名称',
  }
  if (
    spec.fields.some(
      (f) =>
        f.label === label || f.label === aliases[label.toLowerCase()] || f.options?.includes(label),
    )
  )
    return
  if (spec.layout === 'ledger' && /^(收入支出|支出收入|收支)$/.test(label)) return
  if (label.length > 20) throw new Error('字段名最多 20 个字符，可按“增加日期、备注字段”的格式重试。')
  if (spec.fields.length >= 8) throw new Error('一个应用最多有 8 个字段，请精简后再试。')
  let n = spec.fields.length
  while (spec.fields.some((f) => f.id === 'field' + n)) n++
  spec.fields.push(inferField(label, 'field' + n))
}

function requestedFields(prompt: string, editing: boolean) {
  const labels = new Set<string>()
  // A comma can separate fields or start a new instruction.
  const clauses = prompt.split(
    /[。;!?\n]|并且?|同时|,(?=\s*(?:用|要|按|支持|带|设置|包含|包括|字段|改|换|另|再|有|需要|增加|添加|新增|加|记录|统计|自动|显示|展示|可以|最好|不要|\b(?:add|make|use|with|change)\b))/i,
  )
  for (const clause of clauses) {
    const raw = clause.trim()
    const text = raw
      .replace(/^支持(?=.+[、,和])/, '包含')
      .replace(/^(?:请|帮我|给它|再|希望|可以|需要|支持|能|还|也|要)+/, '')
    const match = text.match(
      /(?:新增|添加|增加|加[上入]?|补充|包含|包括|字段(?:有|是|为|:)?|带有|要有|^有|^记录|表记录|能记录|\b(?:add|include|fields?:|with)\s+)\s*(.+)/i,
    )
    if (!match || /字段(?:改成|改为|重命名为)/.test(text)) continue
    if (!editing && /^add (?:a|an) .*?(?:tracker|app|manager)/i.test(text)) continue
    if (!/字段|列|field/i.test(text) && /编辑|删除|标记|管理|标为|勾选/.test(match[1])) continue
    const items = splitList(match[1])
    if (!editing && items.length === 1 && /^记录/.test(text) && !/字段|列/.test(text)) continue
    for (const item of items) {
      if (
        /筛选|排序|按钮|增删|拖动|总结|汇总|管理|展示|创建|导入|工作法|支持|记录工具|复选框|导出|搜索|提醒|功能|图表|统计|登录|模式|页面|看板|列表|卡片|颜色|风格|主题|\b(?:filter|search|sort|button)\b/i.test(
          item,
        )
      )
        continue
      const name = item.replace(
        /^(?:一个|个|一列|一项|一组|几个|以下|这些|可选的?|新的?|名为|叫做?|字段|:|\b(?:a|an|new|the|another|column|field)\b|\s)+/gi,
        '',
      )
      const label = unquote(
        name.replace(
          /(?:等|的|这几个|这几项|字段|属性|一列|列|栏位|输入框|\bfields?\b|\bcolumns?\b|\s)+$/gi,
          '',
        ),
      )
      const clean = label.replace(/的(?:网页|应用|工具|功能|软件|页面)$/, '')
      if (clean) labels.add(clean)
    }
  }
  return [...labels]
}

function configureGroups(spec: Spec, prompt: string) {
  const request =
    prompt.match(/按(?:照)?(.+?)(?:分类|分组|分栏)/) ??
    prompt.match(/(?:分类|阶段|状态|分组)(?:有|为|分为|设为|改为|:)([^。;\n]+)/)
  if (!request) return
  const options = [...new Set(splitList(request[1]))]
  if (options.length < 2) return
  if (options.length > 8 || options.some((o) => o.length > 24))
    throw new Error('请设置 2 到 8 个分组，每组最多 24 个字符。')
  const group = spec.fields.find(
    (f) => f.type === 'select' && /状态|stage|status|分类|category/i.test(f.label),
  )
  if (!group?.options) return
  const previous = group.options
  for (const row of spec.seed) {
    const i = previous.indexOf(row[group.id])
    if (i >= 0) row[group.id] = options[i % options.length]
  }
  group.options = options
}

/** A local intent model chooses the domain, deterministic edits preserve row keys. */
export function localPlan(input: string, prior?: Spec): Spec {
  const prompt = input.normalize('NFKC').trim()
  if (!prompt || prompt.length > 1200) throw new Error('请输入 1 到 1200 个字符的需求。')
  const fields = requestedFields(prompt, !!prior)
  let app: Spec
  let titlePrompt = prompt
  if (prior) {
    app = structuredClone(prior)
    if (/删除|去掉|移除|清空|取消|\b(?:remove|delete|clear)\b/i.test(prompt))
      throw new Error('本地模型不会删除已有数据或字段。可以为字段改名，或恢复之前的版本。')
    for (const f of app.fields) {
      const key = ['标题', '名字', '名称'].includes(f.label) ? f.label + '字段' : f.label
      const rename = ['改成', '改为', '重命名为'].find((verb) => prompt.includes(key + verb))
      if (!rename) continue
      const label = unquote(prompt.split(key + rename)[1].split(/[,。;!?\n]|并/)[0])
      if (!label || label.length > 20 || app.fields.some((other) => other.label === label))
        throw new Error('请用未重复、20 个字符以内的新字段名。')
      f.label = label
      titlePrompt = titlePrompt.replace(key + rename, '')
    }
  } else {
    const subject = prompt.split(/[,。;!?\n]/)[0]
    const topic = subject.replace(/看板|\b(?:board|kanban)\b/gi, '')
    let intent =
      classify(topic) ?? classify(subject) ?? (fields.length >= 2 ? 'table' : classify(prompt))
    if (
      intent === 'collection' &&
      fields.length &&
      !/书|电影|片|剧|观影|唱片|歌单|音乐|专辑|收藏夹|bookmark|book|music|movie|watch|film/i.test(
        subject,
      )
    )
      intent = 'table'
    if (
      !intent ||
      /游戏|登录页|商品首页|落地页|天气预报|购票系统|烹饪指南|\b(?:landing page|streaming service)\b/i.test(
        subject,
      )
    )
      throw new Error(
        '本地模型还没理解这个应用。试试任务看板、记账、习惯、番茄钟，或写明“数据表，字段为名称、日期、备注”。',
      )
    if (fields.length >= 2 && /预约/.test(subject) && !/报名/.test(subject)) intent = 'table'
    app = catalog(intent, prompt)
    if (intent === 'table' && fields.length) {
      app.fields = [field('name', inferField(fields[0], 'name').type === 'text' ? fields[0] : '名称')]
      app.seed = []
      const subjectName = subject
        .replace(/^(?:请|帮我|给我|做|生成|创建|个|一个|简单的|我想)+/, '')
        .replace(/(?:系统|工具|数据表|表格|网页|应用|软件)$/, '')
      if (
        subjectName.length >= 2 &&
        subjectName.length <= 12 &&
        !/[“”「」]|能记录|叫做|名为/.test(subjectName)
      )
        app.title = subjectName.replace(/^记录/, '') + '记录'
    }
    if (intent === 'habit' && fields.length && /记录/.test(prompt) && !/字段/.test(prompt)) {
      if (fields.length > 8) throw new Error('初始习惯最多 8 项，生成后还可以继续添加。')
      app.seed = fields.splice(0).map((name) => app.seed.find((row) => row.name === name) || { name })
    }
    if (/无需示例|不要示例|不含示例|空白|空数据|no (sample|example)/i.test(prompt)) app.seed = []
  }
  const title = /字段,?(?:名为|叫)/.test(titlePrompt) ? undefined : titleOf(titlePrompt)
  if (title) app.title = title
  const color =
    prompt.match(/#[0-9a-f]{6}\b/i)?.[0] ?? palette.find(([pattern]) => pattern.test(prompt))?.[1]
  if (color) app.color = color

  // Keep specialized behavior when the first request also describes visual styling.
  if (prior || !['habit', 'focus', 'ledger'].includes(app.layout)) {
    if (/看板|\b(?:kanban|board)\b/i.test(prompt)) app.layout = 'board'
    else if (/卡片|\bcards?\b/i.test(prompt)) app.layout = 'cards'
    else if (/列表|\blist (?:view|layout)\b/i.test(prompt)) app.layout = 'list'
  }

  for (const label of fields) addField(app, label)
  const by = prompt.match(/按(?:照)?([^、,。]{1,20}?)分(?:组|栏)/)?.[1]
  const column = app.fields.find((f) => f.label === by)
  if (column) {
    if (column.type !== 'select') throw new Error('请用带选项的字段分组，如状态、优先级或分类。')
    app.groupBy = column.id
  }
  if (
    app.layout === 'board' &&
    prior?.layout !== 'board' &&
    !app.groupBy &&
    !app.fields.some((f) => f.type === 'select' && /状态|进度|阶段|status|stage/i.test(f.label))
  )
    addField(app, '状态')
  if (!prior) configureGroups(app, prompt)
  if (prior && JSON.stringify(prior) === JSON.stringify(app))
    throw new Error(
      '没有识别出新的改动。试试“增加备注字段”、“换成蓝色”、“改成看板”或“改名为旅行日志”。',
    )
  return app
}

export function appearance(input: string) {
  const prompt = input.normalize('NFKC').trim()
  return {
    title: titleOf(prompt),
    color:
      prompt.match(/#[0-9a-f]{6}\b/i)?.[0] ?? palette.find(([pattern]) => pattern.test(prompt))?.[1],
  }
}
