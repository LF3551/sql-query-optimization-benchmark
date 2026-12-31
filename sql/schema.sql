-- Fixed seed: every run and every version gets the same rows.
SELECT setseed(0.42);

CREATE TABLE customers (
  customer_id bigint PRIMARY KEY,
  name        text NOT NULL,
  email       text NOT NULL,
  country     text NOT NULL,
  bio         text NOT NULL
);

-- legacy_customer_id holds the same values as customer_id but is nullable: the NOT IN trap.
CREATE TABLE orders (
  order_id    bigint PRIMARY KEY,
  customer_id bigint NOT NULL,
  legacy_customer_id bigint,
  city        text NOT NULL,
  status      text NOT NULL,
  code        text NOT NULL,
  amount      numeric(10,2) NOT NULL,
  created_at  timestamp NOT NULL,
  note        text NOT NULL
);

CREATE TABLE order_items (
  item_id     bigint PRIMARY KEY,
  order_id    bigint NOT NULL,
  product_id  int NOT NULL,
  quantity    int NOT NULL
);
