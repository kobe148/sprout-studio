import type { Spec, Data } from './spec'
import styles from './runtime.css?raw'
import runtime from 'virtual:runtime'

function json(value: unknown) {
  return JSON.stringify(value, null, 2).replaceAll('<', '\\u003c')
}

// The runtime bundle is constant. User and model values only occur as escaped JSON.
export function compile(spec: Spec, data: Data, projectId: string, channel?: string) {
  const bridge = channel
    ? `const save = (data) => parent.postMessage({channel:${json(channel)},data}, '*');`
    : `const key = "sprout-export-" + ${json(projectId)};
function save(data) {
  try { localStorage.setItem(key, JSON.stringify(data)); }
  catch { alert("本地存储不足或不可用，本次修改未保存。"); }
}
try { data = JSON.parse(localStorage.getItem(key)) ?? data; }
catch { alert("本地存储不可用，当前仅可临时使用。"); }`
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Sprout</title>
<style>${styles}</style>
</head>
<body>
<div id="app"></div>
<script>
const spec = ${json(spec)};
let data = ${json(data)};
document.title = spec.title;
${bridge}
${runtime}
Sprout.run(spec,data,save);
${channel ? `parent.postMessage({channel:${json(channel)},ready:true}, '*');` : ''}
</script>
</body>
</html>`
}
