// Creates the schema, generates the data and builds the indexes.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { CUSTOMERS, ITEMS, ORDERS, connection, version } from './config.mjs';

const db = new pg.Client(connection);
await db.connect().catch((e) => {
    throw new Error(`PostgreSQL ${version} is not reachable yet, try again: ${e.message}`);
});
const step = async (name, sql) => {
    const t = performance.now();
    await db.query(sql);
    console.log(`${name}: ${((performance.now() - t) / 1000).toFixed(1)} s`);
};
await db.query('DROP TABLE IF EXISTS customers, orders, order_items');
await db.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
await db.query(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));

await step(
    'customers',
    `
  INSERT INTO customers
  SELECT g, 'Customer ' || g, 'c' || g || '@example.com',
         (ARRAY['DE','FR','IT','ES','PL','NL','AT','SE'])[1 + g % 8], repeat(md5(g::text), 8)
  FROM generate_series(1, ${CUSTOMERS}) g`,
);

// 90% of the customers have orders: ids that end in 0 never appear here.
// About one order every 10.5 seconds, 2025-07-01 to 2026-06-30. One in 500 was "imported"
// with a date and no time, so it sits at exactly midnight.
await step(
    'orders',
    `
  INSERT INTO orders
  SELECT g, c, c, city, status, code, amount, ts, repeat(md5(g::text), 4)
  FROM (
    SELECT g,
           (floor(random() * ${CUSTOMERS / 10}) * 10 + 1 + floor(random() * 9))::bigint AS c,
           'City ' || floor(random() * 5000)::int AS city,
           (ARRAY['CLOSED','CLOSED','CLOSED','CLOSED','CLOSED','CLOSED','CLOSED','SHIPPED','SHIPPED','NEW'])[1 + floor(random() * 10)::int] AS status,
           upper(substr(md5(random()::text), 1, 8)) AS code,
           round((10 + 1190 * power(random(), 3))::numeric, 2) AS amount,
           date_trunc(CASE WHEN g % 500 = 0 THEN 'day' ELSE 'second' END,
                      timestamp '2025-07-01' + g * (interval '365 days' / ${ORDERS + 1})) AS ts
    FROM generate_series(1, ${ORDERS}) g
  ) s`,
);

// Order ids that end in 0 have no items.
await step(
    'order_items',
    `
  INSERT INTO order_items
  SELECT g, floor(random() * ${ORDERS / 10})::bigint * 10 + 1 + floor(random() * 9)::bigint,
         1 + floor(random() * 50000)::int, 1 + floor(random() * 5)::int
  FROM generate_series(1, ${ITEMS}) g`,
);

await step(
    'indexes',
    `
  CREATE INDEX orders_customer ON orders (customer_id);
  CREATE INDEX orders_created  ON orders (created_at);
  CREATE INDEX orders_code     ON orders (code);
  CREATE INDEX items_order     ON order_items (order_id);`,
);
for (const t of ['customers', 'orders', 'order_items'])
    await step(`vacuum ${t}`, `VACUUM (ANALYZE) ${t}`);
const { rows } = await db.query(`
  SELECT relname, reltuples::bigint AS rows, pg_size_pretty(pg_table_size(oid)) AS size
  FROM pg_class WHERE relname IN ('customers','orders','order_items') ORDER BY 1`);
console.table(rows);
await db.end();
