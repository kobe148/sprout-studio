import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  FolderOpen,
  Trash2,
  Plus,
  History,
  ChevronsRight,
  Check,
  CloudOff,
} from 'lucide-react'
import { Bud, Meadow, Artwork } from './Art'
import { Composer } from './Composer'
import { Workspace } from './Workspace'
import { ideas } from './prompts'
import { layouts, plan, type Task } from './agent'
import { createProject, latest, append, projects, persist, restored, type Project } from './project'
import { checkedData } from './validate'
import './style.css'

import { Modal } from './Modal'
function App() {
  const [items, setItems] = useState<Project[]>([])
  const [id, setId] = useState(location.hash.slice(1))
  const [error, setError] = useState('')
  const [failure, setFailure] = useState('')
  const [value, setValue] = useState('')
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [modal, setModal] = useState<'help' | 'projects'>()
  const [deleting, setDeleting] = useState('')
  const controller = useRef<AbortController | null>(null)
  const lastWrite = useRef<Promise<void>>(Promise.resolve())
  const live = useRef<Project | undefined>(undefined)
  const current = items.find((p) => p.id === id)
  const loadId = useRef(0)
  const blocked = useRef(false)
  async function refresh() {
    if (blocked.current) return
    const token = ++loadId.current
    setReady(false)
    try {
      await lastWrite.current
      if (blocked.current) return
      const rows = await projects()
      if (token !== loadId.current) return
      const target = location.hash.slice(1)
      live.current = rows.find((p) => p.id === target)
      setItems(rows)
      setId(target)
    } catch {
      blocked.current = true
      setFailure('无法读取项目，请检查浏览器存储权限。')
    } finally {
      if (token === loadId.current) setReady(true)
    }
  }
  function cancel() {
    controller.current?.abort()
    controller.current = null
    setBusy(false)
  }
  function navigate(next = '') {
    if (blocked.current) return
    window.scrollTo(0, 0)
    cancel()
    setModal(undefined)
    setDeleting('')
    setValue('')
    setError('')
    setId(next)
    live.current = items.find((p) => p.id === next)
    if (location.hash.slice(1) !== next)
      history.pushState(null, '', next ? '#' + next : location.pathname)
  }
  useEffect(() => {
    refresh()
    const back = () => {
      cancel()
      setModal(undefined)
      setError('')
      setValue('')
      refresh()
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    if (!saving && !failure) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving, failure])
  function save(next: Project, remove = false) {
    if (blocked.current) return
    if (!remove) live.current = next
    setSaving(true)
    setItems((rows) => [...(remove ? [] : [next]), ...rows.filter((p) => p.id !== next.id)])
    const done = lastWrite.current.then(async () => {
      if (blocked.current) return
      try {
        await persist(next, remove)
      } catch (e) {
        blocked.current = true
        cancel()
        setModal(undefined)
        if (!remove) {
          setId(next.id)
          live.current = next
        } else setItems((rows) => [next, ...rows.filter((p) => p.id !== next.id)])
        setFailure((e as Error).message || '保存失败。')
      }
    })
    lastWrite.current = done
    done.finally(() => {
      if (lastWrite.current === done) setSaving(false)
    })
  }
  async function run(task: Task) {
    if (controller.current || failure) return
    setError('')
    const ctrl = (controller.current = new AbortController())
    setProgress('正在规划应用…')
    setBusy(true)
    try {
      const { version, data } = await plan(task, ctrl.signal, current, (text) => {
        if (!ctrl.signal.aborted) setProgress(text)
      })
      if (ctrl.signal.aborted) return
      const next = current ? append(live.current!, version) : createProject(version, data)
      if (!current) navigate(next.id)
      save(next)
      setValue('')
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(
          task.qwen
            ? 'Qwen3 未完成生成，请重试或切换到快速模式。' +
                (e instanceof Error ? e.message.slice(0, 100) : '')
            : e instanceof Error
              ? e.message
              : '生成失败，请重试。',
        )
    } finally {
      if (controller.current === ctrl) {
        controller.current = null
        setBusy(false)
      }
    }
  }
  function records(input: unknown) {
    const p = live.current
    if (!p || p.id !== id || failure) return
    try {
      save({ ...p, data: checkedData(input), revision: p.revision + 1, updated: Date.now() })
    } catch (e) {
      blocked.current = true
      setFailure((e as Error).message)
    }
  }
  const compose = { busy, progress, cancel, error, value, setValue, onRun: run }
  const logo = (
    <button className="logo" title="返回首页" onClick={() => navigate()}>
      <img width={32} height={32} src="./leaf.svg" alt="" />
      Sprout
    </button>
  )
  const library = (
    <button
      className="library"
      disabled={!!failure}
      onClick={() => {
        setModal('projects')
        setDeleting('')
      }}
    >
      <FolderOpen size={17} />
      我的项目{items.length > 0 && <span>{items.length}</span>}
    </button>
  )
  if (!ready) return <div className="loading">正在读取本机项目…</div>
  return (
    <>
      {failure && (
        <aside role="alert" className="fatal">
          <CloudOff size={18} />
          {failure} 当前更改无法保存，请先导出数据后刷新。
        </aside>
      )}
      {current ? (
        <Workspace
          key={id}
          project={current}
          compose={compose}
          saveData={records}
          restore={(index) => {
            try {
              setError('')
              save(restored(live.current!, index))
            } catch (e) {
              setError((e as Error).message)
            }
          }}
          saving={saving}
          failed={!!failure}
          logo={logo}
          library={library}
        />
      ) : (
        <div inert={!!failure} className="home">
          <section className="hero">
            <Meadow />
            <nav>
              {logo}
              <div>
                {library}
                <button
                  className="icon help"
                  title="使用指南"
                  aria-label="使用指南"
                  onClick={() => setModal('help')}
                >
                  <BookOpen size={19} />
                </button>
              </div>
            </nav>
            <div className="intro">
              <Bud />
              <h1>今天想做点什么？</h1>
              <p>用一句话或一张表格，生成可以直接使用的小应用</p>
              <Composer {...compose} />
            </div>
          </section>
          <main className="shelf">
            <div className="shelf-title">
              <h2>从灵感开始</h2>
              <span>试用 Codex 生成的示例</span>
            </div>
            <div className="ideas">
              {ideas.map((idea, i) => (
                <button
                  disabled={busy}
                  key={idea.name}
                  onClick={() => run({ sample: i, prompt: idea.prompt })}
                >
                  <div className={'art art' + i}>
                    <Artwork index={i} />
                  </div>
                  <div className="legend">
                    <div>
                      <strong>{idea.name}</strong>
                      <small>{idea.tag}</small>
                    </div>
                    <ChevronsRight size={17} />
                  </div>
                </button>
              ))}
            </div>
            {items.length > 0 && (
              <>
                <div className="shelf-title">
                  <h2>最近修改</h2>
                  <button onClick={() => setModal('projects')}>全部项目</button>
                </div>
                {items.slice(0, 3).map((p) => (
                  <button className="recent" key={p.id} onClick={() => navigate(p.id)}>
                    <History size={17} />
                    {latest(p).spec.title}
                    <span>v{p.versions.length}</span>
                  </button>
                ))}
              </>
            )}
          </main>
        </div>
      )}
      {modal === 'help' && (
        <Modal title="使用指南" close={() => setModal(undefined)}>
          <h3>描述用途和字段</h3>
          <p>
            适合做个人数据工具。输入“做个植物养护数据表，字段为名称、浇水日期、备注，用绿色卡片展示”，按
            Enter 生成。Shift + Enter 换行。
          </p>
          <h3>选择生成方式</h3>
          <p>
            快速模式用本地意图分类与规则生成常用工具。选择 Qwen3 可在支持 WebGPU
            的浏览器里用大模型设计新应用，首次需下载约 400
            MB。续改使用本地指令。暂不支持任意网站和外部服务。
          </p>
          <h3>用自己的数据试试</h3>
          <p>
            导入带表头的 UTF-8 CSV，最多 8 列、1000 条、1 MB。可附加“按状态做看板”等要求，文件留在本机。
          </p>
          <h3>在预览里直接使用</h3>
          <p>
            新增、编辑记录，继续输入“加一个温度字段”或“改成蓝色”。恢复历史版本时保留记录，暂时隐藏新增列。
          </p>
          <h3>保留成果</h3>
          <p>项目只保存在当前浏览器。清除网站数据前，请导出 HTML 或 CSV。</p>
        </Modal>
      )}
      {modal === 'projects' && (
        <Modal title="我的项目" close={() => setModal(undefined)}>
          <p>仅保存在当前浏览器，清除网站数据前请先导出。</p>
          <button className="primary new" onClick={() => navigate()}>
            <Plus size={16} />
            新建应用
          </button>
          {items.length === 0 && <p>还没有项目，生成后会自动保存在这里。</p>}
          {items.map((p) => (
            <div className="project-row" key={p.id}>
              <button onClick={() => navigate(p.id)}>
                <strong>{latest(p).spec.title}</strong>
                <small>
                  {layouts[latest(p).spec.layout]} · {p.data.rows.length} 条记录 · v{p.versions.length}
                </small>
              </button>
              {deleting === p.id ? (
                <>
                  <button onClick={() => setDeleting('')}>取消</button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (p.id === id) navigate()
                      save(p, true)
                      setDeleting('')
                    }}
                  >
                    <Check size={14} />
                    确认删除全部数据
                  </button>
                </>
              ) : (
                <button
                  className="icon"
                  aria-label={'删除项目 ' + latest(p).spec.title}
                  onClick={() => setDeleting(p.id)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
