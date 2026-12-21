import { useRef, useState, useEffect } from 'react'
import {
  Paperclip,
  Sparkles,
  X,
  FileSpreadsheet,
  LoaderCircle,
  Leaf,
  ChevronDown,
  Square,
} from 'lucide-react'
import { cloudAvailable, type Task } from './agent'
export type ComposeProps = {
  onRun: (task: Task) => void
  busy: boolean
  progress: string
  cancel: () => void
  error: string
  editing?: boolean
  localOnly?: boolean
  value: string
  setValue: (s: string) => void
}
export function Composer({
  onRun,
  busy,
  progress,
  cancel,
  error,
  editing,
  localOnly,
  value,
  setValue,
}: ComposeProps) {
  const [file, setFile] = useState<File>()
  const [cloud, setCloud] = useState(cloudAvailable && !localOnly)
  const [qwen, setQwen] = useState(false)
  const [details, setDetails] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (value && document.activeElement !== textarea.current) textarea.current?.focus()
  }, [value])
  const submit = () => {
    if (!busy && (file || value.trim())) {
      setDetails(false)
      onRun({ prompt: value, file, cloud, qwen: qwen && !file })
    }
  }
  return (
    <div className="compose-wrap">
      <div className="composer">
        {file && (
          <button className="file" onClick={() => setFile(undefined)} aria-label="移除文件">
            <FileSpreadsheet size={16} />
            {file.name}
            <X size={14} />
          </button>
        )}
        <textarea
          aria-label={editing ? '修改需求' : '应用需求'}
          ref={textarea}
          maxLength={1200}
          disabled={busy}
          rows={editing ? 3 : 2}
          placeholder={
            editing
              ? '继续描述想改的地方…'
              : file
                ? '可以补充布局、应用名或主题色…'
                : '描述你的想法，比如“帮我做一个能打分的电影收藏夹”'
          }
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="compose-bar">
          {!editing && (
            <>
              <input
                ref={picker}
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  setFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <button
                className="attach"
                disabled={busy}
                title="从 CSV 表格生成应用"
                onClick={() => picker.current?.click()}
              >
                <Paperclip size={16} />
                导入 CSV
              </button>
              <span className="divider" />
            </>
          )}
          <button
            className="mode"
            disabled={busy}
            aria-expanded={details}
            onClick={() => setDetails(!details)}
          >
            <Leaf size={16} />
            {file ? '表格分析' : cloud ? '云端模型' : qwen ? 'Qwen3' : '快速模式'}
            <ChevronDown size={14} />
          </button>
          {!editing && !file && !cloud && (
            <button
              disabled={busy}
              className={'neural ' + (qwen ? 'chosen' : '')}
              aria-pressed={qwen}
              onClick={() => setQwen(!qwen)}
            >
              {qwen ? '切回快速' : 'Qwen3'}
            </button>
          )}
          {details && (
            <>
              <button className="veil" aria-label="关闭模式说明" onClick={() => setDetails(false)} />
              <div className="popover">
                {!editing && !file && (
                  <div className="tabs">
                    <button className={!qwen ? 'selected' : ''} onClick={() => setQwen(false)}>
                      快速模式
                    </button>
                    <button
                      className={qwen ? 'selected' : ''}
                      onClick={() => {
                        setQwen(true)
                        setCloud(false)
                      }}
                    >
                      Qwen3
                    </button>
                  </div>
                )}
                {cloudAvailable && !localOnly && !file && (
                  <div className="tabs">
                    <button onClick={() => setCloud(false)} className={!cloud ? 'selected' : ''}>
                      本地
                    </button>
                    <button
                      onClick={() => {
                        setQwen(false)
                        setCloud(true)
                      }}
                      className={cloud ? 'selected' : ''}
                    >
                      云端
                    </button>
                  </div>
                )}
                <strong>
                  {file
                    ? '从数据开始'
                    : cloud
                      ? '云端大模型'
                      : qwen
                        ? 'Qwen3 0.6B · WebGPU'
                        : '浏览器本地生成'}
                </strong>
                <p>
                  {file
                    ? '使用含表头的 UTF-8 CSV，最多 8 列、1000 条、1 MB。文件只在本机处理。'
                    : qwen
                      ? '首次下载约 400 MB，模型在本机推理。需支持 WebGPU 和半精度计算。'
                      : cloud
                        ? '仅发送本次需求和应用结构，记录留在浏览器。'
                        : '用 TF-IDF 与近邻分类识别用途，再根据字段和布局生成代码。支持清单、账本、看板等数据工具，暂不支持任意网站。'}
                </p>
              </div>
            </>
          )}
          {busy ? (
            <button className="primary" onClick={cancel}>
              <Square size={14} />
              停止
            </button>
          ) : (
            <button className="primary" disabled={!file && !value.trim()} onClick={submit}>
              <Sparkles size={17} />
              {editing ? '应用修改' : '生成应用'}
            </button>
          )}
        </div>
      </div>
      {qwen && !file && !busy && !error && (
        <div className="activity">首次生成需下载约 400 MB · 需桌面 WebGPU</div>
      )}
      {busy && (
        <div className="activity" role="status">
          <LoaderCircle size={16} className="spin" />
          {progress}
        </div>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
    </div>
  )
}
