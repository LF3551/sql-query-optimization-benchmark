-- LIMIT without ORDER BY: one unrelated UPDATE changes which rows come back.
BEGIN;
SELECT customer_id FROM customers LIMIT 3;
UPDATE customers SET country = 'DE' WHERE customer_id = 1;
SELECT customer_id FROM customers LIMIT 3;
ROLLBACK;
-- One NULL in the list and NOT IN matches nothing.
SELECT count(*) FROM customers WHERE customer_id NOT IN (1, 2);
SELECT count(*) FROM customers WHERE customer_id NOT IN (1, 2, NULL);
