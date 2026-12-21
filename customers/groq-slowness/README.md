# versionOf pushdown repro (T-28333)

Repro for Motley Fool's report: `*[sanity::versionOf(^.id)]` scans every document in scope. Their trace for query C showed 258 Elasticsearch calls one after another, one per 200 documents. The same lookup with a literal or `$param` makes one call.

This repo seeds a throwaway dataset and runs four queries:

| | Query | Expect |
|---|---|---|
| A | `*[sanity::versionOf($id)]._id` | baseline: 1 ES call |
| C | `$f[]{ "v": *[_type == $type && sanity::versionOf(^.id)]._id }` | bug: DOC_COUNT/200 ES calls |
| W | `… (_id in [^.id, "drafts." + ^.id] \|\| _id in path("versions.*." + ^.id))` | workaround: should be 1 ES call, same IDs as A |
| D | `… (_id == ^.id \|\| _id == "drafts." + ^.id)` | control: 1 ES call, misses the release version |

## Run

Requires Node 20.6 or later. Has no dependencies.

```sh
cp .env.example .env        # fill in project, dataset, editor token
npx sanity dataset create versionof-test --visibility private   # or create it in Manage
npm run seed                # ~5k docs + draft + release version of the target
npm run check               # runs A, C, W, D (RUNS times each)
npm run check:b             # also runs B (no _type filter, whole dataset)
```

`check` runs each query once to warm up, then RUNS timed runs. For each query it prints:
- the server time (`ms` from the response),
- whether its IDs match A,
- the trace IDs, taken from the `traceparent` header Sanity returns. Sanity ignores the one the script sends.

It warns if A found no draft or release version, since then the correctness check proves nothing.

## Confirm in Tempo (the real test)

Timing only hints at the answer. Pushdown shows in the number of `Elasticsearch` spans under `http.query.execute`:

- **1 span**: the filter was pushed down.
- **about DOC_COUNT/200 spans**: a scan. With the default 5,000 docs that's about 25.

Open the trace IDs printed by `check` in Grafana Explore (Tempo). If they don't resolve, find the runs by namespace:

```traceql
{ resource.service.name = "gradient" && name = "http.query.execute"
  && span.gradient.namespace =~ "<projectId>.<dataset>.*" }
```

Then compare the `gradient.query_hash` values: C and W have different hashes.

Check that the trace runs through `gradient` → `Elasticsearch`, the same path as the customer's project (`1umn9qeh.production`). If yours runs on a different engine, the result may not carry over.

## Cleanup

```sh
npx sanity dataset delete versionof-test
```
