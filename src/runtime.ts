import type { Data, Field, Row, Spec } from './spec'
import { completedOption, statusField } from './status'

// Kept self-contained so preview and downloaded HTML run the same code.
export function run(spec: Spec, data: Data, save: (data: Data) => void): void {
  const root = document.getElementById('app')!
  const { fields, layout } = spec
  const title = fields[0]
  const choices = fields.filter((f) => f.type === 'select')
  // The lane may be a person or a priority. Only a status can mean “done”.
  const stage = statusField(spec)
  const money = layout === 'ledger' ? fields.find((f) => f.type === 'number') : undefined
  const isIncome = (s: string) => /^(收入|income)$/i.test(s)
  const direction = choices.find((f) => f.options?.some(isIncome))
  const group =
    choices.find((f) => f.id === spec.groupBy) ||
    (layout === 'board' ? stage : choices.find((f) => f !== direction)) ||
    choices[0]
  const quantity =
    layout === 'list' &&
    fields.find((f) => f.type === 'number' && /数量|库存|qty|quantity/i.test(f.id + f.label))
  const finished = completedOption(stage)
  const checklist = (layout === 'list' && !quantity) || layout === 'focus'
  const habit = layout === 'habit'
  const done = (r: Row) =>
    habit ? r.dates?.includes(day()) : stage && finished ? value(r, stage) === finished : r.done
  const paths = {
    plus: 'M12 5v14M5 12h14',
    edit: 'M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
    close: 'm6 6 12 12M6 18 18 6',
    check: 'm5 12 5 5L20 7',
    search: 'M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 5 6',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    list: 'm3 7 2 2 4-5M13 7h8M3 16l2 2 4-5M13 16h8',
    habit: 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18M8 15l3 3 5-6',
    board: 'M4 4v13M12 4v8M20 4v16',
    cards: 'M5 3h14v12l-6 6H5zM13 21v-6h6M9 8h6M9 12h2',
    ledger: 'M3 17 10 4l4 7 3-4 4 10ZM3 21h18',
    focus: 'M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 13l3-4M10 1h4m4 4 2-2',
  }
  function icon(name: keyof typeof paths) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', paths[name])
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    svg.append(path)
    return svg
  }
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
    const node = document.createElement(tag)
    node.className = cls
    node.textContent = text
    return node
  }
  function button(label: string, action: () => void, cls = '', glyph?: keyof typeof paths) {
    const b = el('button', cls, label)
    b.type = 'button'
    b.onclick = action
    if (glyph) b.prepend(icon(glyph))
    return b
  }
  function little(glyph: keyof typeof paths, label: string, action: () => void) {
    const b = button('', action, 'little', glyph)
    b.title = label
    b.setAttribute('aria-label', label)
    return b
  }
  function select(options: string[], label: string) {
    const s = el('select')
    s.setAttribute('aria-label', label)
    for (const option of options) s.add(new Option(option, option))
    return s
  }
  function day(offset = 0) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((x) => String(x).padStart(2, '0'))
      .join('-')
  }
  function value(r: Row, field: Field) {
    const v = r.values[field.id]
    // Switching an existing checklist to a board creates a new stage field.
    if (field === stage && !v && finished && r.done !== undefined)
      return r.done ? finished : field.options!.find((o) => o !== finished)!
    if (field.type === 'select' && !field.options?.includes(v)) return field.options?.[0] || ''
    return v || ''
  }
  function commit(change: Partial<Data>, redraw = true) {
    const next = { ...data, ...change }
    if (next.rows.length > 1000 || JSON.stringify(next).length > 1_000_000) {
      notice.textContent = '记录已满，请先释放空间，再保存。'
      return false
    }
    save(next)
    data = next
    notice.textContent = ''
    if (redraw) paint()
    return true
  }
  function update(row: Row | undefined, change: Partial<Row>) {
    const next: Row = { ...(row ?? { id: crypto.randomUUID(), values: {} }), ...change }
    if (stage && finished && next.values[stage.id]) next.done = next.values[stage.id] === finished
    return commit({
      rows: row ? data.rows.map((r) => (r === row ? next : r)) : [next, ...data.rows],
    })
  }
  function clearFilters() {
    search.value = filter.value = ''
  }

  // Native dialogs keep keyboard focus inside the editor, including in the iframe.
  function editor(row?: Row, lane?: string) {
    const modal = el('dialog')
    const form = el('form')
    const caption = el('h2', '', row ? '编辑记录' : '新增记录')
    modal.setAttribute('aria-label', caption.textContent!)
    const close = () => modal.close()
    caption.append(little('close', '关闭', close))
    form.append(caption)
    const inputs = fields.map((f, i) => {
      const label = el('label', '', f.label)
      const input =
        f.type === 'select'
          ? select(f.options!, f.label)
          : f.type === 'textarea'
            ? el('textarea')
            : el('input')
      if (input instanceof HTMLInputElement) {
        input.type = f.type
        if (f.type === 'number') {
          input.step = f === money ? '0.01' : 'any'
          if (f === money) {
            input.max = '9999999999.99'
            input.min = direction ? '0' : '-9999999999.99'
          }
        }
      }
      if (!(input instanceof HTMLSelectElement)) input.maxLength = 1000
      input.required = i === 0 || f === money
      if (row) input.value = f === money ? value(row, f).trim().replace(/^\+/, '') : value(row, f)
      else if (f === group && lane) input.value = lane
      else if (f.type === 'date' && layout === 'ledger') input.value = day()
      input.oninput = () => input.setCustomValidity('')
      label.append(input)
      form.append(label)
      return input
    })
    const initial = inputs.map((input) => input.value)
    const footer = el('footer')
    const error = el('small', 'error')
    error.role = 'alert'
    if (row) {
      const remove = button(
        '删除',
        () => {
          const confirm = button(
            '确认删除',
            () => {
              commit({ rows: data.rows.filter((r) => r !== row) })
              close()
            },
            'danger',
          )
          remove.replaceWith(confirm)
          confirm.focus()
        },
        'danger',
        'trash',
      )
      footer.append(remove)
    }
    // Sandboxed previews do not grant allow-forms. Validate directly, without
    // triggering navigation or depending on a native submit event.
    function submit() {
      if (!form.reportValidity()) return
      if (money) {
        const field = inputs[fields.indexOf(money)]
        if (!/^-?\d+(\.\d{1,2})?$/.test(field.value)) {
          field.setCustomValidity('请用普通数字填写金额，最多两位小数。')
          field.reportValidity()
          return
        }
      }
      if (!inputs[0].value.trim()) {
        inputs[0].setCustomValidity('请填写' + title.label)
        inputs[0].reportValidity()
        return
      }
      const values = { ...row?.values }
      fields.forEach((f, i) => {
        // Preserve untouched CSV cells verbatim, including whitespace.
        if (
          !row ||
          f.type === 'select' ||
          inputs[i].value !== initial[i] ||
          !Object.hasOwn(values, f.id)
        )
          values[f.id] = inputs[i].value.trim()
      })
      clearFilters()
      if (update(row, { values })) close()
      else error.textContent = notice.textContent
    }
    footer.append(button('取消', close), button('保存', submit, 'primary'))
    form.append(error, footer)
    form.onkeydown = (e) => {
      if (!e.isComposing && e.key === 'Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        submit()
      }
    }
    modal.onclose = () => modal.remove()
    modal.append(form)
    root.append(modal)
    modal.showModal()
    inputs[0].focus()
  }

  function checkin(row: Row, date: string) {
    const dates = row.dates || []
    update(row, {
      dates: dates.includes(date) ? dates.filter((d) => d !== date) : [...dates, date].slice(-3660),
    })
  }
  function streak(row: Row) {
    const dates = new Set(row.dates)
    // A streak from yesterday remains active until today ends.
    const start = dates.has(day()) ? 0 : 1
    let count = 0
    while (dates.has(day(-start - count))) count++
    return count
  }
  const cash = (cents: number) =>
    '¥' + (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  function amount(r: Row) {
    const n = Number(value(r, money!))
    return Number.isFinite(n) ? Math.round((Math.abs(n) + Number.EPSILON) * 100) : 0
  }
  const income = (r: Row) => (direction ? isIncome(value(r, direction)) : Number(value(r, money!)) < 0)

  function record(row: Row) {
    const name = value(row, title)
    const article = el('article', checklist && done(row) ? 'finished' : '')
    if (checklist) {
      const tick = little('check', done(row) ? '取消完成' : '标为完成', () => {
        if (stage && finished) {
          const status = done(row) ? stage.options!.find((o) => o !== finished)! : finished
          update(row, { values: { ...row.values, [stage.id]: status } })
        } else update(row, { done: !row.done })
      })
      tick.className = 'tick'
      tick.setAttribute('aria-pressed', String(!!done(row)))
      article.append(tick)
    }
    const info = el('div', 'info')
    info.append(button(name, () => editor(row), 'name'))
    const meta = el('div', 'meta')
    for (const f of fields.slice(1)) {
      if (f === money || (money && f === direction) || (layout === 'board' && f === group)) continue
      const v = value(row, f)
      if (!v) continue
      const tag = el('span', f.type, f.type === 'number' ? f.label + ' ' + v : v)
      tag.title = f.label + ' · ' + v
      meta.append(tag)
    }
    info.append(meta)
    article.append(info)
    if (money)
      article.append(
        el('strong', income(row) ? 'credit' : '', (income(row) ? '+' : '−') + cash(amount(row))),
      )
    if (habit) {
      meta.append(el('span', 'select', '连续 ' + streak(row) + ' 天'))
      const week = el('div', 'week')
      for (let i = -6; i <= 0; i++) {
        const date = day(i)
        const checked = row.dates?.includes(date) || false
        const tick = button(
          i ? String(Number(date.slice(-2))) : checked ? '已打卡' : '打卡',
          () => checkin(row, date),
          checked ? 'checked' : '',
        )
        tick.title = date
        tick.setAttribute('aria-pressed', String(checked))
        week.append(tick)
      }
      article.append(week)
    }
    if (layout === 'board') {
      const move = select(group.options!, '移动 ' + name)
      move.value = value(row, group)
      move.onchange = () => update(row, { values: { ...row.values, [group.id]: move.value } })
      article.append(move)
      article.draggable = true
      article.ondragstart = () => {
        dragged = row
      }
      article.ondragend = () => {
        dragged = undefined
      }
    }
    article.append(little('edit', '编辑', () => editor(row)))
    return article
  }

  let dragged: Row | undefined
  function drawBoard(rows: Row[]) {
    for (const option of group.options!) {
      if (filter.value && option !== filter.value) continue
      const lane = el('section')
      const cards = rows.filter((r) => value(r, group) === option)
      const heading = el('h3', '', option)
      heading.append(
        el('small', '', String(cards.length)),
        little('plus', '新增到' + option, () => editor(undefined, option)),
      )
      lane.append(heading, ...cards.map(record))
      lane.ondragover = (e) => {
        if (dragged) e.preventDefault()
      }
      lane.ondrop = (e) => {
        e.preventDefault()
        if (dragged) update(dragged, { values: { ...dragged.values, [group.id]: option } })
        dragged = undefined
      }
      if (!cards.length)
        lane.append(button('新增', () => editor(undefined, option), 'emptyLane', 'plus'))
      content.append(lane)
    }
  }

  function ledger(rows: Row[]) {
    const buckets = new Map<string, number>()
    let debit = 0
    let credit = 0
    for (const row of rows) {
      const cents = amount(row)
      if (income(row)) credit += cents
      else {
        debit += cents
        const label = group && group !== direction ? value(row, group) : value(row, title)
        buckets.set(label, (buckets.get(label) || 0) + cents)
      }
    }
    const total = el('div', 'totals')
    total.append(
      el('span', '', (filter.value || search.value ? '筛选' : '累计') + '支出'),
      el('b', '', cash(debit)),
      el('small', '', '收入 ' + cash(credit) + '　结余 ' + cash(credit - debit)),
    )
    summary.append(total)
    if (!debit) return
    const bars = el('div', 'bars')
    for (const [label, cents] of [...buckets].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
      const track = el('progress')
      track.max = debit
      track.value = cents
      bars.append(
        el('span', '', label),
        track,
        el('strong', '', Math.round((100 * cents) / debit) + '%'),
      )
    }
    summary.append(bars)
  }

  // Persist the wall-clock deadline, not a running interval or per-second writes.
  const duration = () => (data.minutes ?? 25) * 60
  const seconds = () =>
    data.endsAt
      ? Math.max(0, Math.ceil((data.endsAt - Date.now()) / 1000))
      : (data.remaining ?? duration())
  const clock = el('b')
  function setClock() {
    const s = seconds()
    clock.textContent = [Math.floor(s / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':')
  }
  function timer() {
    const minutes = el('input')
    minutes.type = 'number'
    minutes.min = '1'
    minutes.max = '120'
    minutes.value = String(duration() / 60)
    minutes.disabled = !!data.endsAt
    minutes.setAttribute('aria-label', '专注分钟数')
    minutes.onchange = () => {
      if (minutes.value && minutes.checkValidity()) {
        commit({ minutes: Number(minutes.value), remaining: undefined }, false)
        setClock()
      } else minutes.value = String(duration() / 60)
    }
    const controls = el('div', 'controls')
    controls.append(
      minutes,
      '分钟',
      button(
        data.endsAt ? '暂停' : data.remaining ? '继续' : '开始',
        () => {
          if (data.endsAt) commit({ remaining: seconds(), endsAt: undefined })
          else commit({ endsAt: Date.now() + seconds() * 1000, remaining: undefined })
        },
        'primary',
      ),
      button('重置', () => commit({ endsAt: undefined, remaining: undefined })),
    )
    setClock()
    summary.append(el('span', '', '已完成 ' + (data.sessions || 0) + ' 轮专注'), clock, controls)
  }

  const head = el('header')
  const mark = el('div', 'mark')
  mark.append(icon(layout))
  const heading = el('div')
  heading.append(el('h1', '', spec.title), el('p', '', spec.description))
  head.append(
    mark,
    heading,
    button('新增', () => editor(), 'primary', 'plus'),
  )
  const summary = el('div', 'summary')
  const toolbar = el('div', 'toolbar')
  const box = el('div', 'search')
  const search = el('input')
  search.type = 'search'
  search.placeholder = '搜索记录'
  search.setAttribute('aria-label', search.placeholder)
  search.maxLength = 100
  search.oninput = paint
  box.append(icon('search'), search)
  const filter = select(
    group?.options || (checklist ? ['未完成', '已完成'] : habit ? ['待打卡', '已打卡'] : []),
    '筛选',
  )
  filter.add(new Option('全部', ''), 0)
  filter.value = ''
  filter.onchange = paint
  const count = el('span', 'count')
  toolbar.append(count, box)
  if (filter.options.length > 1) toolbar.append(filter)
  const notice = el('small', 'error')
  notice.role = 'alert'
  const content = el('main')
  root.className = layout
  root.style.setProperty('--color', spec.color)
  root.replaceChildren(head, summary, toolbar, notice, content)

  function paint() {
    const query = search.value.trim().toLowerCase()
    const rows = data.rows.filter((r) => {
      if (
        filter.value &&
        (group ? value(r, group) !== filter.value : !!done(r) !== (filter.selectedIndex === 2))
      )
        return false
      return !query || fields.some((f) => value(r, f).toLowerCase().includes(query))
    })
    count.textContent = rows.length + ' 条记录'
    summary.replaceChildren()
    if (money) ledger(rows)
    else if (layout === 'focus') timer()
    else if (quantity) {
      const sum = rows.reduce((total, r) => total + Number(value(r, quantity)), 0)
      summary.append(
        el('span', '', quantity.label + '合计'),
        el('strong', '', sum.toLocaleString('zh-CN')),
      )
    } else if (habit || checklist) {
      const progress = el('progress')
      progress.max = Math.max(1, data.rows.length)
      progress.value = data.rows.filter(done).length
      summary.append(
        el('span', '', habit ? '今日打卡' : '完成进度'),
        progress,
        el('strong', '', progress.value + ' / ' + data.rows.length),
      )
    }
    content.replaceChildren()
    if (layout === 'board') drawBoard(rows)
    else if (rows.length) content.append(...rows.map(record))
    else {
      const empty = el('div', 'empty', data.rows.length ? '没有匹配的记录' : '这里还没有记录')
      empty.append(
        data.rows.length
          ? button('清除筛选', () => {
              clearFilters()
              paint()
            })
          : button('新增第一条', () => editor(), '', 'plus'),
      )
      content.append(empty)
    }
  }
  paint()
  if (layout === 'focus')
    setInterval(() => {
      if (data.endsAt && !seconds())
        commit({ sessions: (data.sessions || 0) + 1, endsAt: undefined, remaining: undefined })
      else setClock()
    }, 500)
  if (habit) {
    let today = day()
    setInterval(() => {
      if (today !== day()) {
        today = day()
        paint()
      }
    }, 30_000)
  }
}
