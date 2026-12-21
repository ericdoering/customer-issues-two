// Shared config and a tiny HTTP helper. No dependencies: Node 20.6+ (global fetch, --env-file).
import {randomBytes} from 'node:crypto'

function required(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`)
    process.exit(1)
  }
  return v
}

export const config = {
  projectId: required('SANITY_PROJECT_ID'),
  dataset: required('SANITY_DATASET'),
  token: required('SANITY_TOKEN'),
  apiVersion: process.env.API_VERSION || '2025-02-19',
  type: process.env.TEST_TYPE || 'widget',
  docCount: Number(process.env.DOC_COUNT || 5000),
  targetId: process.env.TARGET_ID || 'versioncheck-target',
  runs: Number(process.env.RUNS || 3),
  // Override only for local testing against a mock server.
  apiHost: process.env.SANITY_API_HOST || null,
}

const base = () =>
  config.apiHost
    ? `${config.apiHost}/v${config.apiVersion}`
    : `https://${config.projectId}.api.sanity.io/v${config.apiVersion}`

export function newTraceparent() {
  const traceId = randomBytes(16).toString('hex')
  const spanId = randomBytes(8).toString('hex')
  return {traceId, header: `00-${traceId}-${spanId}-01`}
}

export async function api(path, body, {headers = {}} = {}) {
  const res = await fetch(`${base()}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.token}`,
      ...headers,
    },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = {raw: text}
  }
  return {status: res.status, headers: res.headers, json}
}

export async function apiOrThrow(path, body) {
  const r = await api(path, body)
  if (r.status >= 300) {
    throw new Error(`${path} -> HTTP ${r.status}: ${JSON.stringify(r.json).slice(0, 500)}`)
  }
  return r.json
}

export const query = (q, params = {}, opts = {}) =>
  api(`/data/query/${config.dataset}?perspective=raw`, {query: q, params}, opts)
