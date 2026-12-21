// Seeds a throwaway dataset:
//   - DOC_COUNT filler docs of TEST_TYPE, so a full scan takes DOC_COUNT/200 Elasticsearch pages
//   - TARGET_ID as a published doc, plus a draft and a release version of it
//   - decoy docs whose IDs share a prefix with TARGET_ID, to catch over-matching
import {config, apiOrThrow, query} from './lib.mjs'
import {randomBytes} from 'node:crypto'

const {type, docCount, targetId, dataset} = config
const BATCH = 500

console.log(`Seeding ${docCount} "${type}" docs into ${config.projectId}/${dataset}...`)

const docs = []
for (let i = 0; i < docCount; i++) {
  docs.push({_id: `${type}-${String(i).padStart(6, '0')}`, _type: type, title: `Filler ${i}`})
}
docs.push({_id: targetId, _type: type, title: 'Target (published)'})
docs.push({_id: `${targetId}-decoy`, _type: type, title: 'Decoy (published)'})
docs.push({_id: `drafts.${targetId}-decoy`, _type: type, title: 'Decoy (draft)'})

for (let i = 0; i < docs.length; i += BATCH) {
  const mutations = docs.slice(i, i + BATCH).map((d) => ({createOrReplace: d}))
  await apiOrThrow(`/data/mutate/${dataset}?returnIds=false&visibility=async`, {mutations})
  process.stdout.write(`  ${Math.min(i + BATCH, docs.length)}/${docs.length}\r`)
}
console.log()

// Draft + release version of the target, via the Actions API.
// The API rejects release actions mixed with other actions in one request,
// so the release is created on its own first.
const existing = (await query('*[sanity::versionOf($id)]._id', {id: targetId})).json.result || []

if (!existing.includes(`drafts.${targetId}`)) {
  await apiOrThrow(`/data/actions/${dataset}`, {
    actions: [
      {
        actionType: 'sanity.action.document.version.create',
        publishedId: targetId,
        baseId: targetId,
        versionId: `drafts.${targetId}`,
      },
    ],
  })
  console.log(`Created drafts.${targetId}`)
}

if (!existing.some((id) => id.startsWith('versions.'))) {
  // Release IDs can't be reused within the retention period, so make a fresh one.
  const releaseId = `rvoftest${randomBytes(4).toString('hex')}`
  await apiOrThrow(`/data/actions/${dataset}`, {
    actions: [
      {
        actionType: 'sanity.action.release.create',
        releaseId,
        metadata: {title: 'versionOf pushdown test', releaseType: 'undecided'},
      },
    ],
  })
  await apiOrThrow(`/data/actions/${dataset}`, {
    actions: [
      {
        actionType: 'sanity.action.document.version.create',
        publishedId: targetId,
        baseId: targetId,
        versionId: `versions.${releaseId}.${targetId}`,
      },
    ],
  })
  console.log(`Created release ${releaseId} and versions.${releaseId}.${targetId}`)
}

// Mutations above used visibility=async; give the index a moment, then confirm.
await new Promise((r) => setTimeout(r, 3000))
const ids = (await query('*[sanity::versionOf($id)]._id', {id: targetId})).json.result
const count = (await query('count(*[_type == $type])', {type})).json.result
console.log(`Versions of ${targetId}:`, ids)
console.log(`"${type}" docs visible to queries: ${count} (expect ~${docs.length + 2})`)
console.log('Done. Now run: npm run check')
