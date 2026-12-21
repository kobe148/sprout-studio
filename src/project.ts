import { statusField, completedOption } from './status'
import { checkedData, validateAmount } from './validate'
import type { Spec, Data } from './spec'

export type Version = { spec: Spec; prompt: string; model: string; timestamp: number }
export type Project = {
  id: string
  revision: number
  versions: Version[]
  data: Data
  updated: number
}
export function latest(p: Project) {
  return p.versions.at(-1)!
}
export function createProject(version: Version, data?: Data): Project {
  return {
    id: crypto.randomUUID(),
    revision: 1,
    updated: Date.now(),
    versions: [version],
    data: data ?? { rows: version.spec.seed.map((values) => ({ id: crypto.randomUUID(), values })) },
  }
}
export function append(p: Project, version: Version): Project {
  const spec = version.spec
  const stage = statusField(spec)
  const done = completedOption(stage)
  const old = statusField(latest(p).spec)
  const oldDone = completedOption(old)
  const rows = p.data.rows.map((row, i) => {
    const values = { ...row.values }
    try {
      validateAmount(spec, values)
    } catch {
      throw new Error('「' + values[spec.fields[0].id] + '」金额无效，请先修正后再切换到账本。')
    }
    let complete = row.done
    if (old && oldDone) complete = values[old.id] === oldDone
    for (const f of spec.fields) {
      if (!f.options) continue
      if (values[f.id] && !f.options.includes(values[f.id]))
        throw new Error('第 ' + (i + 1) + ' 条的「' + f.label + '」不符合目标版本选项，请先修改记录。')
      if (!values[f.id]) values[f.id] = f.options[0]
    }
    if (stage && done && complete !== undefined) {
      if (complete) values[stage.id] = done
      else if (values[stage.id] === done) values[stage.id] = stage.options!.find((v) => v !== done)!
    }
    return { ...row, done: complete, values }
  })
  return {
    ...p,
    data: checkedData({ ...p.data, rows }),
    versions: [...p.versions, version],
    updated: Date.now(),
    revision: p.revision + 1,
  }
}

// Data belongs to the project. Restoring a design never replaces records.
export function restored(p: Project, index: number) {
  return append(p, {
    spec: p.versions[index].spec,
    prompt: '恢复到 v' + (index + 1),
    model: '版本恢复',
    timestamp: Date.now(),
  })
}

let pending: Promise<IDBDatabase> | undefined
function db() {
  return (pending ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('sprout-studio', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(new Error('浏览器未允许本地存储，请检查隐私设置。'))
  }))
}
export async function projects(): Promise<Project[]> {
  const database = await db()
  return new Promise((resolve, reject) => {
    const request = database.transaction('projects').objectStore('projects').getAll()
    request.onsuccess = () =>
      resolve((request.result as Project[]).sort((a, b) => b.updated - a.updated))
    request.onerror = () => reject(new Error('读取项目失败，请刷新重试。'))
  })
}

export async function persist(next: Project, remove = false) {
  const database = await db()
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('projects', 'readwrite')
    const store = tx.objectStore('projects')
    const current = store.get(next.id)
    current.onsuccess = () => {
      if ((current.result?.revision ?? 0) !== next.revision - (remove ? 0 : 1)) {
        tx.abort()
        reject(new Error('其他页面已修改本项目。未覆盖新数据，请刷新后重试。'))
        return
      }
      if (remove) store.delete(next.id)
      else store.put(next)
    }
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(new Error('未写入本地存储，请检查可用空间。'))
  })
}
