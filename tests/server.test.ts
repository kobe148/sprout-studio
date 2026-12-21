import assert from 'node:assert/strict'
import test from 'node:test'
import { generate, messages, type Env } from '../server/generate'
import type { Spec } from '../src/spec'

const origin = 'https://studio.example'
function request(body: unknown = { prompt: '做一个茶馆地图记录表' }, init: RequestInit = {}) {
  return new Request(origin + '/api/generate', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
    ...init,
  })
}

const spec: Spec = {
  title: '茶馆探访',
  description: '记录城市里的茶馆和到访时间',
  layout: 'cards',
  color: '#327154',
  fields: [
    { id: 'name', type: 'text', label: '茶馆' },
    { id: 'visited', type: 'date', label: '到访日期' },
  ],
  seed: [{ name: '临溪茶室', visited: '2026-01-20' }],
}

test('request must be same-origin JSON, valid and within both limits before any model call', async () => {
  let calls = 0
  const AI = {
    run: async () => {
      calls++
      return { response: spec }
    },
  }
  const requests: [Request, number][] = [
    [new Request(origin), 405],
    [request(undefined, { headers: { origin: 'https://other.example' } }), 403],
    [request(undefined, { headers: {} }), 403],
    [request(undefined, { headers: { origin, 'content-type': 'application/jsonp' } }), 415],
    [request(undefined, { body: '{' }), 400],
    [request({ prompt: '   ' }), 400],
    [request({ prompt: '茶'.repeat(1201) }), 400],
    [request({ prompt: 'a', prior: { title: 'missing fields' } }), 400],
    [
      request(
        { prompt: 'a', extra: '茶'.repeat(9000) },
        { headers: { origin, 'content-type': 'application/json', 'content-length': '2' } },
      ),
      413,
    ],
  ]
  for (const [req, expected] of requests) {
    const response = await generate(req, { AI })
    assert.equal(response.status, expected)
    assert.ok((await response.json()).error)
  }
  assert.equal(calls, 0)
})

test('prior rows are excluded and the prompt cannot provide provider configuration', async () => {
  const prompt = '改名为「山水茶行」'
  const chat = messages(prompt, spec)
  assert.equal(chat.length, 2)
  assert.equal(JSON.stringify(chat).includes('临溪茶室'), false)
  const updated = { ...spec, title: '山水茶行', seed: [] }
  const AI: Env['AI'] = {
    run: async (model, input) => {
      assert.equal(model, 'configured-model')
      assert.equal(input.messages.length, 2)
      assert.deepEqual(JSON.parse(input.messages[1].content), {
        prompt,
        prior: { ...spec, seed: [] },
      })
      return { response: updated }
    },
  }
  const response = await generate(request({ prompt, prior: spec, model: 'other', rows: spec.seed }), {
    AI,
    AI_MODEL: 'configured-model',
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { model: 'configured-model', attempts: 1, spec: updated })
})

test('one repair uses the failed plan and validator feedback', async () => {
  let calls = 0
  const AI: Env['AI'] = {
    run: async (_model, input) => {
      calls++
      if (calls === 1) return { response: { ...spec, layout: 'board' } }
      assert.equal(input.messages.length, 4)
      assert.equal(input.messages[2].role, 'assistant')
      assert.match(input.messages[2].content, /board/)
      assert.match(input.messages[3].content, /validation error.*: .*看板/)
      return { response: JSON.stringify(spec) }
    },
  }
  const result = await generate(request(), { AI })
  assert.equal(result.status, 200)
  assert.equal((await result.json()).attempts, 2)
  assert.equal(calls, 2)
})

test('repeated invalid output never reaches the renderer, unsupported requests skip repairs', async () => {
  let calls = 0
  const bad = await generate(request(), {
    AI: {
      run: async () => {
        calls++
        return { response: 'not JSON' }
      },
    },
  })
  assert.equal(bad.status, 422)
  assert.equal(calls, 2)
  const unsupported = await generate(request(), {
    AI: {
      run: async () => {
        calls++
        return { response: { unsupported: true } }
      },
    },
  })
  assert.equal(unsupported.status, 422)
  assert.equal(calls, 3)
})

test('absent credentials, throttling and provider failures return no raw error details', async () => {
  const AI = {
    run: async () => {
      throw new Error('private provider response')
    },
  }
  const LIMITER = { limit: async () => ({ success: false }) }
  assert.equal((await generate(request(), {})).status, 503)
  assert.equal((await generate(request(), { AI, LIMITER })).status, 429)
  const result = await generate(request(), { AI })
  assert.equal(result.status, 502)
  assert.doesNotMatch(await result.text(), /private provider response/)
})

test('abort propagates even when a binding ignores cancellation', async () => {
  const controller = new AbortController()
  const AI = {
    run: async () => {
      controller.abort()
      return new Promise<never>(() => {})
    },
  }
  const response = await generate(request(undefined, { signal: controller.signal }), { AI })
  assert.equal(response.status, 499)
})

test('OpenAI-compatible wire format uses only the server URL and secret', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.href, 'https://provider.example/v1/chat/completions')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-only')
    assert.equal(JSON.parse(String(init.body)).model, 'configured-model')
    return Response.json({ choices: [{ message: { content: JSON.stringify(spec) } }] })
  })
  const env = {
    OPENAI_API_KEY: 'test-only',
    OPENAI_BASE_URL: 'https://provider.example/v1/',
    AI_MODEL: 'configured-model',
  }
  const result = await generate(
    request({ prompt: '给我做个茶馆清单', url: 'https://other.example' }),
    env,
  )
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), { model: env.AI_MODEL, attempts: 1, spec })
  assert.equal(
    (await generate(request(), { ...env, OPENAI_BASE_URL: 'http://provider.example' })).status,
    502,
  )
  assert.equal(call.mock.callCount(), 1)
})

test('a repair cannot reset the total model timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const AI = {
    run: async () => {
      calls++
      t.mock.timers.tick(20_001)
      if (calls === 1) return { response: 'wrong' }
      return new Promise<never>(() => {})
    },
  }
  const result = await generate(request(), { AI })
  assert.equal(result.status, 504)
  assert.equal(calls, 2)
})

test('changing field ids would orphan records and must not succeed', async () => {
  const invalid = {
    ...spec,
    seed: [],
    fields: [spec.fields[0], { ...spec.fields[1], id: 'newdate' }],
  }
  const AI = { run: async () => ({ response: invalid }) }
  const result = await generate(request({ prompt: '改名叫茶客笔记', prior: spec }), { AI })
  assert.equal(result.status, 422)
})
