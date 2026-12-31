// One entry per PostgreSQL version. The password is a throwaway for a local container.
export const SERVERS = {
    19: { image: 'postgres:19.0', port: 18219, name: 'sqlopt-pg19' },
    18: { image: 'postgres:18.7', port: 18218, name: 'sqlopt-pg18' },
};
export const PASSWORD = 'local-bench-only';
export const version = process.env.PG_MAJOR ?? '19';
export const server = SERVERS[version];
if (!server) throw new Error(`PG_MAJOR must be one of ${Object.keys(SERVERS)}`);
export const connection = {
    host: '127.0.0.1',
    port: server.port,
    user: 'postgres',
    password: PASSWORD,
    database: 'postgres',
};
export const CUSTOMERS = 200_000;
export const ORDERS = 3_000_000;
export const ITEMS = 6_000_000;
