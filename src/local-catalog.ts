import type { Field, Spec } from './spec'
import type { Intent } from './local-model'

export const field = (id: string, label: string, type: Field['type'] = 'text'): Field => ({
  id,
  label,
  type,
})
export const select = (id: string, label: string, options: string[]): Field => ({
  id,
  label,
  type: 'select',
  options,
})
export const status = () => select('status', '状态', ['待办', '进行中', '已完成'])
export const priority = () => select('priority', '优先级', ['高', '中', '低'])

function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

function app(
  title: string,
  description: string,
  layout: Spec['layout'],
  color: string,
  fields: Field[],
  examples: string[][],
): Spec {
  const seed = examples.map((row) => Object.fromEntries(fields.map((f, i) => [f.id, row[i]])))
  return { title, description, layout, color, fields, seed }
}

// Domain defaults. The planner can change the schema, labels and layout independently.
export function catalog(intent: Intent, prompt: string): Spec {
  const name = (label: string) => field('name', label)
  const date = field('day', '日期', 'date')
  const notes = field('notes', '备注', 'textarea')
  const score = field('score', '评分', 'number')
  switch (intent) {
    case 'tasks': {
      const board = /看板|迭代|项目|分组|kanban|board|project/i.test(prompt)
      if (!board)
        return app(
          '待办清单',
          '把今天的事一件件做完',
          'list',
          '#4358ba',
          [name('事项'), priority(), field('due', '截止日期', 'date')],
          [
            ['核对本周安排', '高', day()],
            ['整理相册', '低', day(2)],
            ['预约洗牙', '中', day(1)],
          ],
        )
      return app(
        /迭代/.test(prompt) ? '产品迭代看板' : '项目看板',
        '跟踪每个任务的负责人、优先级与进度',
        'board',
        '#4251bd',
        [name('任务'), status(), priority(), field('owner', '负责人')],
        [
          ['梳理退款流程', '待办', '中', '林溪'],
          ['优化手机端结账', '进行中', '高', 'Alex'],
          ['配置首单优惠', '已完成', '中', '安然'],
          ['核对埋点事件', '待办', '低', 'Alex'],
        ],
      )
    }
    case 'expense': {
      const trip = /旅|出游|出差|trip|travel/i.test(prompt)
      return app(
        trip ? '旅行账本' : '日常账本',
        trip ? '记下旅途中的每一笔开销' : '记录收入和支出，看看钱花在哪儿',
        'ledger',
        '#166757',
        [
          name('项目'),
          field('amount', '金额', 'number'),
          select(
            'category',
            '分类',
            trip ? ['交通', '住宿', '餐饮', '购物'] : ['餐饮', '交通', '购物', '居家', '其他'],
          ),
          date,
          select('direction', '收支', ['支出', '收入']),
        ],
        trip
          ? [
              ['高铁车票', '156.5', '交通', day(-2), '支出'],
              ['湖畔民宿', '320', '住宿', day(-1), '支出'],
              ['老街午餐', '72', '餐饮', day(), '支出'],
              ['手作明信片', '12', '购物', day(), '支出'],
            ]
          : [
              ['三明治', '16.5', '餐饮', day(), '支出'],
              ['地铁月票', '128', '交通', day(-1), '支出'],
              ['旧物转卖', '220', '其他', day(-2), '收入'],
            ],
      )
    }
    case 'habit':
      return app(
        '每日习惯',
        '记录每一次坚持',
        'habit',
        '#237154',
        [name('习惯'), field('goal', '目标')],
        [
          ['阅读', '睡前读 20 页'],
          ['运动', '快走 30 分钟'],
          ['早睡', '23 点前关灯'],
        ],
      )
    case 'coffee':
      return app(
        '手冲咖啡日志',
        '记录每支咖啡豆的风味和冲煮心得',
        'cards',
        '#904b30',
        [name('咖啡豆'), field('origin', '产地'), score, field('flavor', '风味', 'textarea')],
        [
          ['花魁 · 日晒', '埃塞俄比亚 · 古吉', '9', '莓果、茉莉花、蜂蜜，尾韵轻盈'],
          ['慧兰 · 水洗', '哥伦比亚 · 考卡河谷', '8.5', '红苹果、焦糖，口感圆润'],
          ['曼特宁 · 湿刨', '印度尼西亚 · 苏门答腊', '8', '黑巧克力、松木、烤榛子'],
        ],
      )
    case 'collection':
      if (/电影|影片|观影|片单|追剧|电视剧|movie|film|watch/i.test(prompt))
        return app(
          '私人片单',
          '留下每次观影的感受',
          'cards',
          '#6c4e9a',
          [
            name('片名'),
            field('director', '导演'),
            score,
            select('status', '状态', ['想看', '已看']),
            notes,
          ],
          [
            ['花样年华', '王家卫', '9', '已看', '楼梯间的光影'],
            ['海街日记', '是枝裕和', '8', '已看', '夏天的味道'],
            ['寻梦环游记', '李·昂克里奇', '', '想看', '周末家庭电影'],
          ],
        )
      if (/音乐|歌单|唱片|专辑|music|playlist/i.test(prompt))
        return app(
          '唱片收藏',
          '遇见值得重听的声音',
          'cards',
          '#9e3b58',
          [name('专辑'), field('artist', '音乐人'), score, notes],
          [
            ['范特西', '周杰伦', '9', '老唱片的温度'],
            ['蓝色大门', '原声带', '8', '夏日骑行'],
            ['Kind of Blue', 'Miles Davis', '9', '深夜爵士'],
          ],
        )
      if (/收藏夹|书签|bookmark/i.test(prompt))
        return app(
          '我的收藏夹',
          '保留值得重访的链接',
          'cards',
          '#28609a',
          [name('名称'), field('url', '网址', 'url'), notes],
          [
            ['MDN', 'https://developer.mozilla.org/', 'Web 手册'],
            ['NASA', 'https://www.nasa.gov/', '太空探索'],
            ['维基百科', 'https://www.wikipedia.org/', '百科全书'],
          ],
        )
      return app(
        '私人书架',
        '收集想读的书，记录读过的故事',
        'cards',
        '#8a4d35',
        [
          name('书名'),
          field('author', '作者'),
          select('status', '状态', ['想读', '在读', '读完']),
          score,
          notes,
        ],
        [
          ['小王子', '圣埃克苏佩里', '读完', '9', '关于爱与责任'],
          ['乡土中国', '费孝通', '在读', '', '读到差序格局'],
          ['长安的荔枝', '马伯庸', '想读', '', '下次借阅'],
        ],
      )
    case 'inventory':
      return app(
        '库存台账',
        '按品类核对存量与单价',
        'list',
        '#315784',
        [
          name('商品'),
          field('qty', '数量', 'number'),
          field('price', '单价', 'number'),
          select('category', '分类', ['耗材', '设备', '其他']),
        ],
        [
          ['热敏纸卷', '32', '3.5', '耗材'],
          ['扫码枪', '2', '120', '设备'],
          ['包装胶带', '8', '7', '耗材'],
        ],
      )
    case 'contacts':
      if (
        /联系人|通讯录|地址簿|contact|address book/i.test(prompt) &&
        !/看板|board|客户|crm/i.test(prompt)
      )
        return app(
          '通讯录',
          '整理常用联系人与联系方式',
          'list',
          '#3964ba',
          [name('姓名'), field('phone', '电话'), field('email', '邮箱'), notes],
          [
            ['林溪', '', 'lin@example.com', '邻居'],
            ['安然', '', 'an@example.com', '大学同学'],
            ['乔一', '', 'yi@example.com', '校友'],
          ],
        )
      return app(
        '客户跟进',
        '按阶段安排下一次联系',
        'board',
        '#3964ba',
        [
          name('客户'),
          select('status', '状态', ['待联系', '沟通中', '已签约']),
          field('contact', '联系人'),
          field('next', '跟进日期', 'date'),
          notes,
        ],
        [
          ['回音设计', '待联系', '安然', day(2), '发送方案'],
          ['五月咖啡', '沟通中', '小米', day(), '确认预算'],
          ['山谷工作室', '已签约', '阿浩', day(5), '预约培训'],
        ],
      )
    case 'timer':
      return app(
        '专注番茄钟',
        '选好下一件事，留一段专注时间',
        'focus',
        '#b64630',
        [name('任务')],
        [['阅读一章'], ['写下灵感'], ['整理书桌']],
      )
    case 'event':
      return app(
        '活动报名',
        '登记参与者并核实到场情况',
        'list',
        '#9c4460',
        [
          name('姓名'),
          field('email', '邮箱'),
          select('status', '状态', ['已报名', '已签到', '候补']),
          notes,
        ],
        [
          ['林溪', 'lin@example.com', '已报名', '素食'],
          ['安然', 'an@example.com', '已签到', '前排座位'],
          ['乔一', 'yi@example.com', '候补', '下午场'],
        ],
      )
    case 'notes':
      return app(
        '随手笔记',
        '留住想法与灵感',
        'cards',
        '#7f4d94',
        [name('标题'), field('body', '内容', 'textarea'), date],
        [
          ['周末计划', '沿着河边骑行，带上相机和水。', day()],
          ['灵感集', '做一份城市散步地图，标出安静的角落。', day(-1)],
          ['读书摘记', '先观察，再给问题命名。', day(-2)],
        ],
      )
    case 'table':
      return app(
        '数据表',
        '添加记录，随时查找和更新',
        'list',
        '#365e90',
        [name('名称'), date, notes],
        [
          ['春季计划', day(1), '核对时间安排'],
          ['周会', day(), '更新进度'],
          ['季度复盘', day(3), '准备材料'],
        ],
      )
  }
}
