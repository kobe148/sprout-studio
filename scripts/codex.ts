// Offline preparation of gallery examples. Never invoke a CLI from a public HTTP endpoint.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { messages } from '../server/generate'
import { validate } from '../src/validate'
import { ideas } from '../src/prompts'

const cwd = mkdtempSync(join(tmpdir(), 'sprout-plans-'))
const plans = ideas.map(({ prompt }, i) => {
  const out = join(cwd, i + '.json')
  const start = Date.now()
  execFileSync(
    'codex',
    [
      'exec',
      '--ephemeral',
      '--ignore-user-config',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '-o',
      out,
      '-',
    ],
    {
      input:
        'Only output the JSON. Do not use tools. ' +
        messages(prompt)
          .map((x) => x.content)
          .join('\n'),
      cwd,
      timeout: 100_000,
      stdio: ['pipe', 'ignore', 'pipe'],
    },
  )
  const spec = validate(
    JSON.parse(
      readFileSync(out, 'utf8')
        .trim()
        .replace(/^```(?:json)?\s*|\s*```$/g, ''),
    ),
  )
  console.log(i, spec.title, spec.layout, Date.now() - start, 'ms')
  return spec
})
writeFileSync('src/gallery.json', JSON.stringify(plans, null, 2) + '\n')
