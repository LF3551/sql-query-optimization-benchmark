// Runs every case: one warm-up, then RUNS timed executions, variants interleaved.
//   npm run bench                 all cases
//   npm run bench -- code         only cases whose id contains "code"
//   npm run bench -- --plans      also print the plan of each variant
import pg from 'pg';
import { cases } from './cases.mjs';
import { connection, version } from './config.mjs';

const RUNS = Number(process.env.RUNS ?? 7);
const args = process.argv.slice(2);
const plans = args.includes('--plans');
const filter = args.find((a) => !a.startsWith('--')) ?? '';

const db = new pg.Client(connection);
await db.connect();
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const ms = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(3));

// Order-independent fingerprint of a result set; count catches duplicates.
const fingerprint = async ({ sql, params }) => {
    const { rows } = await db.query(
        `SELECT count(*)::text || ':' || coalesce(sum(hashtextextended(q::text, 0)::numeric), 0)::text AS f FROM (${sql}) q`,
        params,
    );
    return rows[0].f;
};
const shape = (node, depth = 0) => {
    const name = [
        node.Strategy === 'Hashed' && 'Hash',
        node['Join Type'] && node['Join Type'] !== 'Inner' && node['Join Type'],
        node['Node Type'],
    ]
        .filter(Boolean)
        .join(' ');
    const extra = [node['Index Name'], node['Subplan Name'], node['Filter'] && 'filter']
        .filter(Boolean)
        .join(', ');
    const line = `${'  '.repeat(depth)}${name}${extra ? ` [${extra.slice(0, 80)}]` : ''}`;
    return [line, ...(node.Plans ?? []).flatMap((p) => shape(p, depth + 1))];
};

console.log((await db.query('SELECT version()')).rows[0].version);
for (const c of cases.filter((x) => x.id.includes(filter))) {
    const entries = Object.entries(c.variants);
    const stats = Object.fromEntries(entries.map(([n]) => [n, { exec: [], plan: [] }]));
    const prints = {};
    await db.query(`SET statement_timeout = ${c.timeout ?? 0}`);
    const measure = async (group) => {
        for (let run = 0; run <= RUNS; run++)
            for (const [name, v] of group) await one(run, name, v);
    };
    const one = async (run, name, v) => {
        if (stats[name].error) return;
        try {
            if (run === 0 && c.answer !== 'skip') prints[name] = await fingerprint(v);
            const { rows } = await db.query(
                `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON${c.serialize ? ', SERIALIZE TEXT' : ''}) ${v.sql}`,
                v.params,
            );
            const p = rows[0]['QUERY PLAN'][0];
            if (run === 0) return;
            stats[name].exec.push(p['Execution Time']);
            stats[name].plan.push(p['Planning Time']);
            stats[name].buffers = p.Plan['Shared Hit Blocks'] + p.Plan['Shared Read Blocks'];
            stats[name].rows = p.Plan['Actual Rows'];
            stats[name].kb = p.Serialization?.['Output Volume'];
            stats[name].shape = shape(p.Plan);
        } catch (e) {
            stats[name].error = e.message;
        }
    };
    await measure(entries.filter(([, v]) => !v.index));
    for (const [name, v] of entries.filter(([, x]) => x.index)) {
        await db.query(v.index);
        await db.query('VACUUM ANALYZE orders');
        await measure([[name, v]]);
        await db.query(`DROP INDEX ${v.index.match(/INDEX (\S+)/)[1]}`);
    }

    const seen = new Set(Object.values(prints));
    if (c.answer === 'same' && seen.size > 1)
        throw new Error(`${c.id}: variants return different rows`);
    console.log(
        `\n## ${c.id}  [answers: ${c.answer === 'skip' ? 'not compared' : seen.size === 1 ? 'identical' : 'DIFFERENT'}]`,
    );
    console.table(
        Object.fromEntries(
            entries.map(([n]) => {
                const s = stats[n];
                return [
                    n,
                    s.error
                        ? { 'exec ms': s.error }
                        : {
                              'exec ms': ms(median(s.exec)),
                              'min-max': `${ms(Math.min(...s.exec))}-${ms(Math.max(...s.exec))}`,
                              'plan ms': ms(median(s.plan)),
                              buffers: s.buffers,
                              rows: s.rows,
                              ...(c.serialize ? { 'output kB': s.kb } : {}),
                          },
                ];
            }),
        ),
    );
    if (plans)
        for (const [n] of entries) console.log(`-- ${n}\n${(stats[n].shape ?? []).join('\n')}`);
}
await db.end();
console.log(`\nPostgreSQL ${version}, median of ${RUNS} runs after one warm-up`);
