// Runs the baseline, the buggy correlated versionOf, the proposed workaround and the _id control.
// For each: checks the result against the baseline and reports server time plus trace IDs.
import {config, query, newTraceparent} from './lib.mjs'

const {type, targetId, runs} = config
const includeB = process.argv.includes('--include-b')

const params = {type, id: targetId, f: [{id: targetId}]}

const QUERIES = [
  {name: 'A  baseline  versionOf($id)', q: `*[sanity::versionOf($id)]._id`},
  ...(includeB
    ? [{name: 'B  bug, no type filter', q: `$f[]{ "v": *[sanity::versionOf(^.id)]._id }`}]
    : []),
  {name: 'C  bug       versionOf(^.id)', q: `$f[]{ "v": *[_type == $type && sanity::versionOf(^.id)]._id }`},
  {
    name: 'W  workaround _id in / path()',
    q: `$f[]{ "v": *[_type == $type && (_id in [^.id, "drafts." + ^.id] || _id in path("versions.*." + ^.id))]._id }`,
  },
  {
    name: 'D  control    _id == (no releases)',
    q: `$f[]{ "v": *[_type == $type && (_id == ^.id || _id == "drafts." + ^.id)]._id }`,
  },
]

const normalize = (result) => {
  const ids = Array.isArray(result) && result.length && typeof result[0] === 'object' ? result.flatMap((r) => r?.v ?? []) : result
  return [...(ids || [])].sort()
}

// Sanity ignores the traceparent we send and returns its own; the trace ID is its middle segment.
const traceId = (headers) => headers.get('traceparent')?.split('-')[1] ?? 'none'

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

console.log(`Project ${config.projectId}/${config.dataset}, API v${config.apiVersion}, type "${type}", ${runs} runs each\n`)

let expected = null
const rows = []

for (const {name, q} of QUERIES) {
  const serverMs = []
  const traces = []
  let ids = null
  let error = null

  // One untimed warm-up run so cold caches don't skew the numbers.
  await query(q, params, {headers: {traceparent: newTraceparent().header}})

  for (let i = 0; i < runs; i++) {
    const started = performance.now()
    const r = await query(q, params, {headers: {traceparent: newTraceparent().header}})
    const wall = Math.round(performance.now() - started)
    traces.push(traceId(r.headers))
    if (r.status >= 300) {
      error = `HTTP ${r.status} after ${wall}ms: ${JSON.stringify(r.json).slice(0, 200)}`
      break
    }
    serverMs.push(r.json.ms ?? wall)
    ids = normalize(r.json.result)
  }

  if (!expected && ids) expected = ids
  const correct = ids && JSON.stringify(ids) === JSON.stringify(expected)
  rows.push({name, serverMs, ids, correct, error, traces})
}

for (const r of rows) {
  console.log(r.name)
  if (r.error) {
    console.log(`  ERROR      ${r.error}`)
  } else {
    console.log(`  server ms  median ${median(r.serverMs)}  (all: ${r.serverMs.join(', ')})`)
    console.log(`  result     ${JSON.stringify(r.ids)}`)
    console.log(`  matches A  ${r.correct ? 'yes' : 'NO'}`)
  }
  console.log(`  trace IDs  ${r.traces.join(', ')}`)
  console.log()
}

if (!expected?.includes(`drafts.${targetId}`) || !expected?.some((id) => id.startsWith('versions.'))) {
  console.log(`WARNING: A found no draft and/or release version of ${targetId}, so the correctness`)
  console.log('check below proves nothing. Re-run `npm run seed` and check it finishes without errors.\n')
}

const ms = (label) => {
  const r = rows.find((x) => x.name.startsWith(label))
  return r && !r.error ? median(r.serverMs) : null
}
const [a, c, w] = [ms('A'), ms('C'), ms('W')]
const wRow = rows.find((x) => x.name.startsWith('W'))

console.log('Summary')
console.log(`  C vs A: ${c ?? '-'}ms vs ${a ?? '-'}ms  (C much slower = bug reproduced)`)
console.log(`  W vs A: ${w ?? '-'}ms vs ${a ?? '-'}ms  (W close to A = workaround likely pushed down)`)
console.log(`  W correct: ${wRow?.correct ? 'yes' : 'NO'}`)
console.log('\nTiming is a hint. To confirm, open the trace IDs in Tempo and count Elasticsearch spans (see README).')
