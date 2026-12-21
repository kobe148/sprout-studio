import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Clock3,
  CodeXml,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  History,
  MessagesSquare,
  Monitor,
  RotateCcw,
  Smartphone,
  PanelLeft,
  CheckCheck,
} from 'lucide-react'
import { Bud } from './Art'
import { Composer, type ComposeProps } from './Composer'
import { latest, type Project, type Version } from './project'
import { layouts } from './agent'
import { compile } from './compiler'
import { Modal } from './Modal'
import { toCSV } from './csv'

function download(filename: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}

// Bind a fresh channel per design, keeping the live frame mounted on record edits.
function Preview({ p, save }: { p: Project; save: (data: unknown) => void }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [channel] = useState(() => crypto.randomUUID())
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useLayoutEffect(() => {
    const timer = setTimeout(() => setState((s) => (s === 'loading' ? 'error' : s)), 6000)
    return () => clearTimeout(timer)
  }, [])
  const [src] = useState(() => compile(latest(p).spec, p.data, p.id, channel))
  useLayoutEffect(() => {
    function receive(e: MessageEvent) {
      if (e.source !== ref.current?.contentWindow || e.origin !== 'null' || e.data?.channel !== channel)
        return
      if (e.data.ready) setState('ready')
      else save(e.data.data)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [save, channel])
  return (
    <>
      <iframe title="应用预览" sandbox="allow-scripts" ref={ref} srcDoc={src} />
      {state === 'error' && (
        <div role="alert" className="preview-failed">
          预览尚未就绪，可刷新页面或恢复其他版本。
        </div>
      )}
    </>
  )
}

function Reply({
  v,
  i,
  prev,
  restore,
}: {
  v: Version
  i: number
  prev?: Version
  restore?: () => void
}) {
  const { spec } = v
  const changes: string[] = []
  if (prev) {
    if (prev.spec.layout !== spec.layout) changes.push('切换到' + layouts[spec.layout] + '视图')
    if (prev.spec.color !== spec.color) changes.push('更新主题色')
    if (prev.spec.title !== spec.title) changes.push('改名为「' + spec.title + '」')
    for (const f of spec.fields) {
      const old = prev.spec.fields.find((o) => o.id === f.id)
      if (!old) changes.push('新增「' + f.label + '」')
      else if (old.label !== f.label) changes.push(old.label + '改为' + f.label)
    }
  }
  return (
    <div className="turn">
      <div className="request">{v.prompt}</div>
      <div className="agent-name">
        <Bud />
        Sprout <small>{v.model}</small>
      </div>
      <p>{prev ? (changes.join('，') || '已更新应用设计') + '。原有记录已保留。' : spec.description}</p>
      <details>
        <summary>
          <CheckCheck size={15} />
          生成步骤 · {layouts[spec.layout]} · {spec.fields.length} 个字段
        </summary>
        <p>
          已规划{layouts[spec.layout]}视图，字段包括{spec.fields.map((f) => f.label).join('、')}。
        </p>
        <p>字段和数据格式校验通过，已生成独立 HTML 并加载预览。</p>
      </details>
      <div className="stamp">
        <span style={{ background: spec.color }} />v{i + 1} · {spec.title}
        {restore ? <button onClick={restore}>恢复</button> : <Check size={15} />}
      </div>
    </div>
  )
}

type Props = {
  project: Project
  compose: ComposeProps
  restore: (n: number) => void
  saveData: (data: unknown) => void
  saving: boolean
  failed: boolean
  logo: ReactNode
  library: ReactNode
}
export function Workspace({
  project: p,
  compose,
  saveData,
  restore,
  saving,
  failed,
  logo,
  library,
}: Props) {
  const [view, setView] = useState<'preview' | 'code' | 'chat'>('preview')
  const [mobile, setMobile] = useState(false)
  const [hide, setHide] = useState(false)
  const [modal, setModal] = useState<'export' | 'history'>()
  const [include, setInclude] = useState(false)
  const thread = useRef<HTMLDivElement>(null)
  const { spec } = latest(p)
  const n = p.versions.length
  useLayoutEffect(() => {
    setView('preview')
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [n])
  useLayoutEffect(() => {
    if (view === 'chat' && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [view])
  const go = (i: number) => {
    if (failed) return
    compose.cancel()
    restore(i)
    setModal(undefined)
  }
  const filename = spec.title.replace(/[\\/:*?"<>|]/g, '-')
  const code = (withData: boolean) => {
    // Exclude any hidden values left behind by a version restore.
    const rows = p.data.rows.map((r) => ({
      ...r,
      values: Object.fromEntries(spec.fields.map((f) => [f.id, r.values[f.id] ?? ''])),
    }))
    return compile(
      { ...spec, seed: [] },
      withData ? { ...p.data, rows } : { rows: [] },
      p.id + '-' + n + (withData ? '-' + p.revision : '-blank'),
    )
  }
  const suggestions = [
    '加一个备注字段',
    '换成蓝色',
    '改成看板',
    '增加日期字段',
    '改成卡片布局',
    '换成紫色',
  ]
    .filter(
      (s) =>
        !(
          (spec.fields.length >= 8 && /备注|日期|看板/.test(s)) ||
          (s.includes('备注') && spec.fields.some((f) => f.label === '备注')) ||
          (s.includes('日期') && spec.fields.some((f) => f.label === '日期')) ||
          (s.includes('看板') && spec.layout === 'board') ||
          (s.includes('蓝色') && spec.color === '#285db7') ||
          (s.includes('卡片') && spec.layout === 'cards')
        ),
    )
    .slice(0, 2)
  return (
    <div className={'studio ' + (hide ? 'hide ' : '') + view}>
      <nav>
        {logo}
        <span className="slash">/</span>
        <strong className="project-title">{spec.title}</strong>
        <small className="save-state">
          {failed ? (
            '未保存'
          ) : saving ? (
            '保存中…'
          ) : (
            <>
              <Check size={14} />
              已保存到本机
            </>
          )}
        </small>
        <div>
          {library}
          <button
            className="primary"
            onClick={() => {
              setInclude(false)
              setModal('export')
            }}
          >
            <Download size={16} />
            导出
          </button>
        </div>
      </nav>
      <div className="desk">
        <aside className="sidebar">
          <header>
            <MessagesSquare size={17} />
            构建对话
            <button onClick={() => setModal('history')}>
              <History size={16} />
              版本 · {n}
            </button>
          </header>
          <div inert={failed} className="thread" ref={thread}>
            {p.versions.map((v, i) => (
              <Reply
                key={i}
                i={i}
                v={v}
                prev={p.versions[i - 1]}
                restore={i < n - 1 ? () => go(i) : undefined}
              />
            ))}
          </div>
          <div className="followup" inert={failed}>
            <div className="chips">
              {suggestions.map((s) => (
                <button key={s} onClick={() => compose.setValue(s)}>
                  {s}
                </button>
              ))}
            </div>
            <Composer {...compose} localOnly={p.versions[0].model === 'CSV 字段推断'} editing />
          </div>
        </aside>
        <section className="work">
          <div className="tools">
            <button
              className="icon collapse"
              title="切换对话栏"
              aria-label="切换对话栏"
              onClick={() => setHide(!hide)}
            >
              <PanelLeft size={17} />
            </button>
            <div className="tabs">
              <button
                className={'chat-tab ' + (view === 'chat' ? 'selected' : '')}
                onClick={() => setView('chat')}
              >
                <MessagesSquare size={15} />
                对话
              </button>
              <button
                className={view === 'preview' ? 'selected' : ''}
                onClick={() => setView('preview')}
              >
                <Eye size={16} />
                预览
              </button>
              <button className={view === 'code' ? 'selected' : ''} onClick={() => setView('code')}>
                <CodeXml size={16} />
                代码
              </button>
            </div>
            <div className="tabs devices">
              <button
                title="桌面预览"
                aria-label="桌面预览"
                onClick={() => setMobile(false)}
                className={!mobile ? 'selected' : ''}
              >
                <Monitor size={16} />
              </button>
              <button
                title="手机预览"
                aria-label="手机预览"
                onClick={() => setMobile(true)}
                className={mobile ? 'selected' : ''}
              >
                <Smartphone size={16} />
              </button>
            </div>
            <button className="version" onClick={() => setModal('history')}>
              <Clock3 size={16} />v{n}
            </button>
          </div>
          <div inert={failed} className={'surface ' + (mobile ? 'narrow' : '')}>
            <Preview key={n} p={p} save={saveData} />
            {view === 'code' && (
              <pre>
                <code>{code(false)}</code>
              </pre>
            )}
          </div>
        </section>
      </div>
      {modal === 'history' && (
        <Modal title="版本历史" close={() => setModal(undefined)}>
          <p>恢复设计会新建一个版本。记录不变，旧设计未包含的字段会暂时隐藏。</p>
          {p.versions
            .map((v, i) => (
              <div className="history" key={i}>
                <div>
                  <strong>
                    v{i + 1} · {v.spec.title}
                  </strong>
                  <p>{v.prompt}</p>
                </div>
                {i === n - 1 ? (
                  <small>当前版本</small>
                ) : (
                  <button disabled={failed} onClick={() => go(i)}>
                    <RotateCcw size={15} />
                    恢复 v{i + 1}
                  </button>
                )}
              </div>
            ))
            .reverse()}
        </Modal>
      )}
      {modal === 'export' && (
        <Modal title="导出应用与数据" close={() => setModal(undefined)}>
          <h3>
            <FileCode2 size={18} />
            独立应用 · HTML
          </h3>
          <p>
            文件始终包含应用名、字段名和分类选项，请检查后再分享。导出副本的后续改动保存在打开它的浏览器，与当前项目分开。
          </p>
          <label className="include">
            <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
            包含 {p.data.rows.length} 条记录和打卡、计时状态
          </label>
          <button
            className="primary"
            onClick={() => download(filename + '.html', code(include), 'text/html;charset=utf-8')}
          >
            <Download size={16} />
            下载 HTML
          </button>
          <h3>
            <FileSpreadsheet size={18} />
            数据表 · CSV
          </h3>
          <p>包含当前列、完成标记和打卡日期。CSV 用于表格分析，完整运行状态请用带记录的 HTML。</p>
          <button
            className="attach"
            onClick={() => download(filename + '.csv', toCSV(spec, p.data), 'text/csv;charset=utf-8')}
          >
            <Download size={16} />
            下载 CSV
          </button>
        </Modal>
      )}
    </div>
  )
}
