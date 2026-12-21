import { defineConfig, loadEnv } from 'vite'
import { build } from 'esbuild'
import { Readable } from 'node:stream'
import { generate } from './server/generate'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: './',
    plugins: [
      {
        name: 'standalone-app',
        resolveId(id) {
          if (id === 'virtual:runtime') return '\0' + id
        },
        async load(id) {
          if (id !== '\0virtual:runtime') return
          this.addWatchFile(process.cwd() + '/src/runtime.ts')
          const result = await build({
            entryPoints: ['src/runtime.ts'],
            bundle: true,
            format: 'iife',
            globalName: 'Sprout',
            write: false,
            target: 'es2020',
          })
          return 'export default ' + JSON.stringify(result.outputFiles[0].text)
        },
        configureServer(server) {
          server.middlewares.use('/api/generate', async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405).end()
              return
            }
            const init: RequestInit & { duplex: string } = {
              method: 'POST',
              headers: req.headers as Record<string, string>,
              body: Readable.toWeb(req) as ReadableStream,
              duplex: 'half',
            }
            const result = await generate(
              new Request('http://' + req.headers.host + '/api/generate', init),
              env,
            )
            res.writeHead(result.status, Object.fromEntries(result.headers)).end(await result.text())
          })
        },
      },
    ],
  }
})
