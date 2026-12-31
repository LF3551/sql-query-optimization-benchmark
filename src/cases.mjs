// Every tip as a set of variants. `answer` says which variants must return the same rows:
// 'same' (checked, the run stops on a mismatch), 'differs' (the difference is the finding)
// or 'skip' (the variants return different columns by design). A variant with its own `index`
// runs after the others, so the extra index cannot help them.
import { CUSTOMERS } from './config.mjs';

// Deterministic id lists, spread over the whole key range, no duplicates.
const ids = (n) => Array.from({ length: n }, (_, i) => ((i * 7919) % (CUSTOMERS - 1)) + 1);
const cities = (n) => Array.from({ length: n }, (_, i) => `City ${i * 4}`);
const lit = (a) => a.map((v) => (typeof v === 'number' ? v : `'${v}'`)).join(', ');
const vals = (a) =>
    a.map((v) => `(${typeof v === 'number' ? `${v}::bigint` : `'${v}'`})`).join(', ');

const inList = (tag, col, list, type) => ({
    id: `in-list ${tag} (${list.length} values)`,
    answer: 'same',
    variants: {
        IN: { sql: `SELECT order_id, amount FROM orders WHERE ${col} IN (${lit(list)})` },
        'ANY(ARRAY[..])': {
            sql: `SELECT order_id, amount FROM orders WHERE ${col} = ANY(ARRAY[${lit(list)}]::${type}[])`,
        },
        'ANY($1)': {
            sql: `SELECT order_id, amount FROM orders WHERE ${col} = ANY($1::${type}[])`,
            params: [list],
        },
        'JOIN VALUES': {
            sql: `SELECT o.order_id, o.amount FROM orders o JOIN (VALUES ${vals(list)}) v(x) ON o.${col} = v.x`,
        },
    },
});

export const cases = [
    inList('indexed', 'customer_id', ids(4), 'bigint'),
    inList('indexed', 'customer_id', ids(100), 'bigint'),
    inList('indexed', 'customer_id', ids(1000), 'bigint'),
    inList('indexed', 'customer_id', ids(10000), 'bigint'),
    inList('no index', 'city', cities(3), 'text'),
    inList('no index', 'city', cities(8), 'text'),
    inList('no index', 'city', cities(9), 'text'),
    inList('no index', 'city', cities(1000), 'text'),
    {
        id: 'in-list with a duplicate',
        answer: 'differs',
        variants: {
            IN: { sql: `SELECT order_id FROM orders WHERE customer_id IN (1, 2, 2)` },
            'JOIN VALUES': {
                sql: `SELECT o.order_id FROM orders o JOIN (VALUES (1), (2), (2)) v(x) ON o.customer_id = v.x`,
            },
        },
    },
    {
        id: 'customers with an order over 1000',
        answer: 'same',
        variants: {
            EXISTS: {
                sql: `SELECT c.customer_id, c.name FROM customers c WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.amount > 1000)`,
            },
            'IN (subquery)': {
                sql: `SELECT c.customer_id, c.name FROM customers c WHERE c.customer_id IN (SELECT o.customer_id FROM orders o WHERE o.amount > 1000)`,
            },
            'JOIN + DISTINCT': {
                sql: `SELECT DISTINCT c.customer_id, c.name FROM customers c JOIN orders o ON o.customer_id = c.customer_id WHERE o.amount > 1000`,
            },
        },
    },
    {
        id: 'customers without orders',
        answer: 'same',
        timeout: 60_000,
        variants: {
            'NOT EXISTS': {
                sql: `SELECT c.customer_id FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)`,
            },
            'LEFT JOIN IS NULL': {
                sql: `SELECT c.customer_id FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id WHERE o.customer_id IS NULL`,
            },
            'NOT IN': {
                sql: `SELECT c.customer_id FROM customers c WHERE c.customer_id NOT IN (SELECT o.customer_id FROM orders o)`,
            },
            'NOT IN, nullable + IS NOT NULL': {
                sql: `SELECT c.customer_id FROM customers c WHERE c.customer_id NOT IN (SELECT o.legacy_customer_id FROM orders o WHERE o.legacy_customer_id IS NOT NULL)`,
            },
            'NOT IN, nullable column': {
                sql: `SELECT c.customer_id FROM customers c WHERE c.customer_id NOT IN (SELECT o.legacy_customer_id FROM orders o)`,
            },
        },
    },
    {
        id: 'last order date for every customer',
        answer: 'same',
        variants: {
            'subquery in SELECT': {
                sql: `SELECT c.customer_id, (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.customer_id) AS last FROM customers c`,
            },
            'JOIN to GROUP BY': {
                sql: `SELECT c.customer_id, o.last FROM customers c LEFT JOIN (SELECT customer_id, max(created_at) AS last FROM orders GROUP BY customer_id) o ON o.customer_id = c.customer_id`,
            },
        },
    },
    {
        id: 'last order date for one page of 50 customers',
        answer: 'same',
        variants: {
            'subquery in SELECT': {
                sql: `SELECT c.customer_id, (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.customer_id) AS last FROM customers c WHERE c.country = 'DE' ORDER BY c.name, c.customer_id LIMIT 50`,
            },
            'JOIN to GROUP BY': {
                sql: `SELECT c.customer_id, o.last FROM customers c LEFT JOIN (SELECT customer_id, max(created_at) AS last FROM orders GROUP BY customer_id) o ON o.customer_id = c.customer_id WHERE c.country = 'DE' ORDER BY c.name, c.customer_id LIMIT 50`,
            },
        },
    },
    {
        id: 'orders of 12 May',
        answer: 'same',
        variants: {
            'created_at::date =': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at::date = '2026-05-12'`,
            },
            'half-open range': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at >= '2026-05-12' AND created_at < '2026-05-13'`,
            },
        },
    },
    {
        id: 'orders of May',
        answer: 'same',
        variants: {
            'EXTRACT year and month': {
                sql: `SELECT order_id, amount FROM orders WHERE EXTRACT(YEAR FROM created_at) = 2026 AND EXTRACT(MONTH FROM created_at) = 5`,
            },
            'half-open range': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at >= '2026-05-01' AND created_at < '2026-06-01'`,
            },
        },
    },
    {
        id: 'May with BETWEEN',
        answer: 'differs',
        variants: {
            'half-open range': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at >= '2026-05-01' AND created_at < '2026-06-01'`,
            },
            'BETWEEN .. 05-31': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at BETWEEN '2026-05-01' AND '2026-05-31'`,
            },
            'BETWEEN .. 06-01': {
                sql: `SELECT order_id, amount FROM orders WHERE created_at BETWEEN '2026-05-01' AND '2026-06-01'`,
            },
        },
    },
    {
        id: 'code prefix',
        answer: 'same',
        variants: {
            'SUBSTRING =': {
                sql: `SELECT order_id, code FROM orders WHERE SUBSTRING(code, 1, 3) = 'ABC'`,
            },
            'LIKE, plain index': {
                sql: `SELECT order_id, code FROM orders WHERE code LIKE 'ABC%'`,
            },
            'LIKE, text_pattern_ops': {
                index: `CREATE INDEX orders_code_pattern ON orders (code text_pattern_ops)`,
                sql: `SELECT order_id, code FROM orders WHERE code LIKE 'ABC%'`,
            },
        },
    },
    {
        id: 'how many orders have items',
        answer: 'same',
        variants: {
            'JOIN + COUNT(DISTINCT)': {
                sql: `SELECT COUNT(DISTINCT o.order_id) FROM orders o JOIN order_items i ON i.order_id = o.order_id`,
            },
            'EXISTS + COUNT(DISTINCT)': {
                sql: `SELECT COUNT(DISTINCT o.order_id) FROM orders o WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.order_id)`,
            },
            'EXISTS + COUNT(*)': {
                sql: `SELECT COUNT(*) FROM orders o WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.order_id)`,
            },
        },
    },
    {
        id: 'distinct customers in the first quarter',
        answer: 'same',
        variants: {
            'COUNT(DISTINCT)': {
                sql: `SELECT COUNT(DISTINCT customer_id) FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2026-04-01'`,
            },
            'ROW_NUMBER() = 1': {
                sql: `SELECT COUNT(customer_id) FROM (SELECT customer_id, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY customer_id) AS rn FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2026-04-01') t WHERE rn = 1`,
            },
            'COUNT(*) over SELECT DISTINCT': {
                sql: `SELECT COUNT(*) FROM (SELECT DISTINCT customer_id FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2026-04-01') t`,
            },
        },
    },
    {
        id: 'latest order of every customer, whole row',
        answer: 'same',
        variants: {
            'ROW_NUMBER() = 1': {
                sql: `SELECT customer_id, order_id, amount FROM (SELECT customer_id, order_id, amount, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY created_at DESC, order_id DESC) AS rn FROM orders) t WHERE rn = 1`,
            },
            'DISTINCT ON': {
                sql: `SELECT DISTINCT ON (customer_id) customer_id, order_id, amount FROM orders ORDER BY customer_id, created_at DESC, order_id DESC`,
            },
        },
    },
    {
        id: 'columns for 200 customers',
        answer: 'skip',
        serialize: true,
        variants: {
            'SELECT *': { sql: `SELECT * FROM orders WHERE customer_id BETWEEN 1000 AND 1199` },
            'two columns, plain index': {
                sql: `SELECT customer_id, amount FROM orders WHERE customer_id BETWEEN 1000 AND 1199`,
            },
            'two columns, covering index': {
                index: `CREATE INDEX orders_customer_amount ON orders (customer_id) INCLUDE (amount)`,
                sql: `SELECT customer_id, amount FROM orders WHERE customer_id BETWEEN 1000 AND 1199`,
            },
        },
    },
    {
        id: 'whole customers table',
        answer: 'skip',
        serialize: true,
        variants: {
            'SELECT *': { sql: `SELECT * FROM customers` },
            'three columns': { sql: `SELECT customer_id, name, email FROM customers` },
        },
    },
    {
        id: 'conditional counts',
        answer: 'same',
        variants: {
            'SUM(CASE)': {
                sql: `SELECT SUM(CASE WHEN status = 'NEW' THEN 1 END) AS n, SUM(CASE WHEN status = 'CLOSED' THEN 1 END) AS c FROM orders`,
            },
            FILTER: {
                sql: `SELECT COUNT(*) FILTER (WHERE status = 'NEW') AS n, COUNT(*) FILTER (WHERE status = 'CLOSED') AS c FROM orders`,
            },
            'two subqueries': {
                sql: `SELECT (SELECT COUNT(*) FROM orders WHERE status = 'NEW') AS n, (SELECT COUNT(*) FROM orders WHERE status = 'CLOSED') AS c`,
            },
        },
    },
    {
        id: 'newest 50 orders',
        answer: 'skip',
        variants: {
            'no LIMIT': {
                sql: `SELECT order_id, created_at, status FROM orders ORDER BY created_at DESC, order_id DESC`,
            },
            'LIMIT 50': {
                sql: `SELECT order_id, created_at, status FROM orders ORDER BY created_at DESC LIMIT 50`,
            },
        },
    },
];
