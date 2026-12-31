# sql-query-optimization-benchmark

Scripts behind the article
[Database Optimization: 7 SQL Query Tips, Tested Before and After](https://www.alekseialeinikov.com/en/blog/topics/data/sql-query-optimization-2026-faster-database-performance).

Common SQL rewrites (IN to JOIN VALUES, IN to ANY, EXISTS to JOIN, functions to ranges,
DISTINCT to ROW_NUMBER and others) run in both forms on PostgreSQL, with
`EXPLAIN (ANALYZE, BUFFERS)` and a check that both forms return the same rows.

## What you need

- Docker with about 2 GB of memory for the container and 3 GB of disk
- Node.js 20 or newer

## Run it

```bash
npm install
npm run up                     # PostgreSQL 19.0 on 127.0.0.1:18219
npm run load                   # 200,000 customers, 3 million orders, 6 million items
npm run bench                  # every case, 7 timed runs
npm run bench -- prefix        # only cases whose name contains "prefix"
npm run bench -- --plans       # also print the plan of each variant
npm run down
```

`PG_MAJOR=18` in front of each command uses PostgreSQL 18.7 on port 18218 instead.
`RUNS=3` changes the number of timed runs.

Two extra scripts are plain SQL:

```bash
docker exec -i sqlopt-pg19 psql -U postgres < sql/limit-order.sql
docker exec -i sqlopt-pg19 psql -U postgres < sql/not-in-work-mem.sql
```

## Files

| File | What it does |
| --- | --- |
| `sql/schema.sql` | tables and the fixed random seed |
| `src/load.mjs` | generates the rows, builds the indexes, runs `VACUUM ANALYZE` |
| `src/cases.mjs` | every query in every form |
| `src/bench.mjs` | runs the cases, compares the answers, prints the tables |
| `sql/limit-order.sql` | LIMIT without ORDER BY, and NOT IN with a NULL |
| `sql/not-in-work-mem.sql` | the nullable NOT IN with a larger `work_mem` |

## Notes on the method

- One warm-up run, then 7 timed runs. Variants of a case alternate, so a slow moment on
  the machine hits all of them. The table prints the median and the range.
- Times are `Execution Time` from `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`: work inside the
  server with a warm cache, without the network.
- Each result set gets an order-independent fingerprint. If two forms that should agree
  return different rows, the run stops.
- A case marked `DIFFERENT` is one where the rewrite changes the answer, on purpose.
- `customers without orders` contains queries that are cancelled after 60 seconds: one on
  PostgreSQL 19, three on PostgreSQL 18.
- Settings are the server defaults except `shared_buffers = 1GB` and `autovacuum = off`,
  which keeps the visibility map fixed during the test. Do not turn autovacuum off elsewhere.

## License

MIT, see [LICENSE](LICENSE). To cite, use [CITATION.cff](CITATION.cff).
