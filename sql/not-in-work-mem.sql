-- The nullable NOT IN again, with enough memory for PostgreSQL to hash the subquery.
SET work_mem = '256MB';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)
SELECT c.customer_id FROM customers c
WHERE c.customer_id NOT IN (SELECT o.legacy_customer_id FROM orders o);
