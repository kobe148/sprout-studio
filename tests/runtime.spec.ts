import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { catalog } from '../src/local-catalog'
import type { Data } from '../src/spec'

const styles = readFileSync('src/runtime.css', 'utf8')
const scenarios = [
  'tasks',
  'priority',
  'expense',
  'signed',
  'habit',
  'timer',
  'coffee',
  'contacts',
  'inventory',
  'event',
  'table',
] as const
let script: string

test.beforeAll(async () => {
  const result = await build({
    entryPoints: ['src/runtime.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'Sprout',
    write: false,
    target: 'es2020',
  })
  script = result.outputFiles[0].text
})

test.use({ viewport: { width: 320, height: 660 } })

for (const intent of scenarios) {
  test('isolated generated app · ' + intent, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const spec = catalog(
      intent === 'priority' ? 'tasks' : intent === 'signed' ? 'expense' : intent,
      '看板',
    )
    if (intent === 'priority') spec.groupBy = 'priority'
    if (intent === 'signed') {
      spec.fields = spec.fields.filter((f) => f.id !== 'direction')
      spec.seed[2].amount = '-220'
    }
    // A valid generated field id may collide with HTMLFormElement.append.
    spec.fields[0].id = 'append'
    const rows = spec.seed.map(({ name, ...values }, i) => ({
      id: String(i),
      values: { ...values, append: name, hidden: 'old column' },
    }))
    // Keep the secure localhost origin for crypto.randomUUID, with no network I/O.
    await page.route('**/runtime-test', (route) =>
      route.fulfill({ contentType: 'text/html', body: '' }),
    )
    await page.goto('/runtime-test')
    await page.setContent(
      '<style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts"></iframe>',
    )
    await page.locator('iframe').evaluate(
      (frame: HTMLIFrameElement, html) => (frame.srcdoc = html),
      `<!doctype html><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
      <style>${styles}</style><div id="app"></div>
      <script>${script}
      Sprout.run(${JSON.stringify(spec)}, ${JSON.stringify({ rows })}, state => {
        document.body.dataset.count = state.rows.length
        document.body.dataset.state = JSON.stringify(state)
      })</script>`,
    )
    const frame = page.frameLocator('iframe')
    const button = (name: string) => frame.getByRole('button', { name, exact: true }).first()
    const body = frame.locator('body')
    const read = async (): Promise<Data> => JSON.parse((await body.getAttribute('data-state'))!)
    const records = frame.locator('article')
    await expect(records).toHaveCount(rows.length)
    expect(await body.evaluate((b) => b.scrollWidth - b.clientWidth)).toBe(0)

    if (intent === 'tasks') {
      await frame.locator('article select').first().selectOption('已完成')
      await expect(frame.locator('section').last().locator('article')).toHaveCount(2)
      expect((await read()).rows[0]).toMatchObject({ done: true, values: { status: '已完成' } })
    } else if (intent === 'priority') {
      const completed = frame.getByRole('combobox', { name: '移动 配置首单优惠' })
      await completed.selectOption('低')
      expect((await read()).rows[2]).toMatchObject({
        done: true,
        values: { status: '已完成', priority: '低', hidden: 'old column' },
      })
      await button('配置首单优惠').click()
      await frame.getByRole('combobox', { name: '状态' }).selectOption('进行中')
      await button('保存').click()
      expect((await read()).rows[2]).toMatchObject({
        done: false,
        values: { status: '进行中', priority: '低', hidden: 'old column' },
      })
      await button('新增到中').click()
      await frame.locator('dialog input').first().fill('P2')
      await button('保存').click()
      expect((await read()).rows[0]).toMatchObject({
        done: false,
        values: { status: '待办', priority: '中' },
      })
      await button('P2').click()
      await button('删除').click()
      await button('确认删除').click()
    } else if (intent === 'timer') {
      await frame.getByLabel('专注分钟数').fill('3')
      for (const label of ['开始', '暂停', '继续', '重置']) await button(label).click()
      await expect(frame.locator('.summary b')).toHaveText('03:00')
    } else if (intent === 'habit') {
      await button('打卡').click()
      await expect(records.first()).toContainText('连续 1 天')
      await records.first().locator('.week button').nth(5).click()
      await expect(records.first()).toContainText('连续 2 天')
    } else if (intent === 'event') {
      await button('标为完成').click()
      await expect(records.first()).toContainText('已签到')
      expect((await read()).rows[0]).toMatchObject({ done: true, values: { status: '已签到' } })
      await button('取消完成').click()
      expect((await read()).rows[0]).toMatchObject({ done: false, values: { status: '已报名' } })
    } else if (intent === 'inventory') {
      await expect(frame.locator('.summary')).toContainText('42')
    } else if (intent === 'table') {
      await button('标为完成').click()
      expect((await read()).rows[0]).toMatchObject({ done: true, values: { hidden: 'old column' } })
      await frame.getByRole('combobox', { name: '筛选' }).selectOption('已完成')
      await expect(records).toHaveCount(1)
      await frame.getByRole('combobox', { name: '筛选' }).selectOption('')
    }

    await button('新增').click()
    const title = frame.locator('dialog input').first()
    await title.fill('记录 #1')
    if (intent === 'expense' || intent === 'signed') {
      const amount = frame.locator('dialog input[type=number]')
      await amount.fill('23.501')
      await button('保存').click()
      await expect(title).toBeVisible()
      await amount.fill('-23.5')
      if (intent === 'expense') {
        await button('保存').click()
        await expect(title).toBeVisible()
        await amount.fill('23.5')
      }
    }
    await button('保存').click()
    await expect(body).toHaveAttribute('data-count', String(rows.length + 1))
    if (intent === 'expense') {
      await expect(frame.locator('.summary b')).toHaveText('¥168.00')
      expect((await read()).rows[0].values).toMatchObject({ direction: '支出', category: '餐饮' })
    }
    if (intent === 'signed') {
      await expect(frame.locator('.summary b')).toHaveText('¥144.50')
      await expect(frame.locator('.summary small')).toContainText('收入 ¥243.50')
    }
    expect(await body.evaluate((b) => b.scrollWidth - b.clientWidth)).toBe(0)

    await button('记录 #1').click()
    const literal = '<b>测试</b>'
    await title.fill(literal)
    await title.press('Enter')
    await frame.getByRole('searchbox').fill(literal)
    await expect(records).toHaveCount(1)
    await expect(records.locator('b')).toHaveCount(0)
    await button(literal).click()
    await button('删除').click()
    await button('确认删除').click()
    await expect(body).toHaveAttribute('data-count', String(rows.length))
    await frame.getByRole('searchbox').clear()
    await expect(records).toHaveCount(rows.length)
    expect(errors).toEqual([])
  })
}
