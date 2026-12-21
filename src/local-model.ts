// Short intent examples, separate from the evaluation prompts. Fit in memory, no network.
const examples = {
  tasks:
    '任务|待办清单|待办事项|今日任务|项目看板|看板|工作计划|分配任务|项目进度|需求排期|采购清单|购物清单|日程安排|每日计划|旅行清单|' +
    'todo|to do list|kanban board|project tracker|task manager|shopping list|day planner',
  expense:
    '个人记账|记账本|记帐|账单|开销|消费|旅行花费|家庭账本|账目明细|记录开销|日常消费|支出分类|每月预算|收支|收入支出|开支|花销|花费统计|流水账|报销|' +
    'expense|budget|budget planner|spending|personal finance|income tracker|money management',
  habit:
    '习惯|打卡|每日签到|跑步记录|坚持运动|喝水提醒|早睡早起|健身日志|连续天数|每天锻炼|自律养成|' +
    'habit tracker|daily check in|workout log|streaks|exercise tracker',
  collection:
    '书单|阅读清单|读书记录|书架|藏书管理|图书|电影|影片评分|观影记录|片单|追剧|电视剧|影音收藏|音乐收藏|唱片|专辑|歌单|收藏夹|书签|' +
    'book|book shelf|library|reading list|movie tracker|film collection|watchlist|music playlist|bookmarks',
  inventory:
    '库存|商品管理|仓库|仓储|进销存|物料管理|出入库|盘点|存货|资产台账|补货|货品管理|' +
    'inventory|stock level|warehouse|product catalog|restock|sku',
  contacts:
    '客户|地址簿|客户线索|客户跟进|销售线索|人脉|联系人|通讯录|商机管理|潜客|销售漏斗|跟单|' +
    'crm|customer|client tracker|sales pipeline|address book|contact list|leads',
  timer:
    '番茄钟|番茄工作法|专注倒计时|专注时长|倒计时|计时器|学习计时|正计时|' +
    'pomodoro|countdown|focus timer|study timer',
  event:
    '活动报名|报名表|报名|活动签到|预约登记|预约表|参会人员|参与者名单|嘉宾名单|出席人数|' +
    'book appointment|event registration|rsvp|event signup|guest list|appointment booking|attendee',
  notes:
    '便签|笔记|日记|记事本|随手记|备忘录|日志|灵感收集|知识库|摘录|日记本|随笔|心得记录|' +
    'notes|diary|journal|memo|notebook|sticky note|idea bank',
  coffee:
    '手冲|咖啡豆|咖啡记录|咖啡日志|冲煮记录|咖啡风味|' +
    'coffee beans|coffee journal|pour over|brew log',
  table:
    '数据表|表格|电子表格|表单|登记簿|档案管理|信息表|字段定义|台账|记录表|登记表|字段|' +
    'spreadsheet|data table|database|custom form|custom fields',
}

export type Intent = keyof typeof examples

const common = new Set(
  (
    '个人 每天 今天 日常 旅行 每月 统计 管理 工作 记录 分类 数据 应用 我的 ' +
    'tracker tracking list manager log app daily personal custom day weekly in to over product bank do check'
  ).split(' '),
)

function terms(text: string) {
  const tokens = new Set<string>()
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(to[- ]do|check[- ]in)\b/g, (pair) => pair.replace(/[- ]/, ''))
  for (const word of normalized.match(/[a-z]+|[\p{Script=Han}]+/gu) ?? []) {
    if (/^[a-z]/.test(word)) tokens.add(word.length > 3 ? word.replace(/s$/, '') : word)
    else {
      for (const size of [2, 3]) {
        for (let i = 0; i <= word.length - size; i++) tokens.add(word.slice(i, i + size))
      }
    }
  }
  for (const key of common) tokens.delete(key)
  return tokens
}

// A small TF-IDF nearest-neighbor classifier. Three strongest examples per intent vote.
function train() {
  const docs = (Object.keys(examples) as Intent[]).flatMap((intent) =>
    examples[intent].split('|').map((text) => ({ intent, tokens: terms(text) })),
  )
  const counts = new Map<string, number>()
  for (const { tokens } of docs) for (const key of tokens) counts.set(key, (counts.get(key) ?? 0) + 1)
  const weights = new Map([...counts].map(([key, n]) => [key, Math.log(1 + docs.length / n) ** 2]))
  function length(tokens: Set<string>) {
    let total = 0
    for (const key of tokens) total += weights.get(key) ?? 0
    return Math.sqrt(total)
  }
  return { docs: docs.map((doc) => ({ ...doc, norm: length(doc.tokens) })), weights, length }
}

const model = train()
export function classify(text: string): Intent | undefined {
  const input = terms(text)
  const norm = model.length(input)
  if (!norm) return
  const groups = new Map<Intent, number[]>()
  for (const { intent, tokens, norm: n } of model.docs) {
    let dot = 0
    for (const key of tokens) if (input.has(key)) dot += model.weights.get(key) ?? 0
    if (!dot) continue
    const scores = groups.get(intent) ?? []
    scores.push(dot / (n * norm))
    groups.set(intent, scores)
  }
  const ranked = [...groups]
    .map(([intent, scores]) => {
      const [a, b = 0, c = 0] = scores.sort((x, y) => y - x)
      // Generic table/form tokens carry less weight than a specific domain.
      const score = a + 0.4 * b + 0.2 * c
      return { intent, score: intent === 'table' ? score * 0.84 : score }
    })
    .sort((a, b) => b.score - a.score)
  const [first, second] = ranked
  if (first && first.score >= 0.4 && (!second || first.score - second.score > 0.04)) return first.intent
}
