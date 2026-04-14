import cors from '@fastify/cors'
import dotenv from 'dotenv'
import Fastify, { type FastifyInstance } from 'fastify'
import { pathToFileURL } from 'node:url'
import { AppError } from './errors.js'
import { registerCurrenciesRoutes } from './routes/currencies.js'
import { registerRatesRoutes } from './routes/rates.js'

dotenv.config()

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false })

  await app.register(cors, { origin: true })
  await registerCurrenciesRoutes(app)
  await registerRatesRoutes(app)

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: error.code,
        message: error.message,
        details: error.details,
      })
    }

    return reply.status(500).send({
      error: 'CONNECTION_ERROR',
      message: '伺服器發生未預期錯誤。',
    })
  })

  return app
}

async function start(): Promise<void> {
  const port = Number(process.env.PORT || 3001)
  const app = await buildServer()
  await app.listen({ port, host: '0.0.0.0' })
  console.log(`Backend listening on http://localhost:${port}`)
}

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : ''
if (import.meta.url === entryUrl) {
  start().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
