// Starts or removes the PostgreSQL container for PG_MAJOR (default 19).
import { execFileSync } from 'node:child_process';
import { PASSWORD, server } from './config.mjs';

const docker = (...a) => execFileSync('docker', a, { stdio: 'inherit' });
if (process.argv[2] === 'down') docker('rm', '-f', '-v', server.name);
else {
    // Everything except shared_buffers is the server default, so the plans are the ones
    // a fresh installation picks. autovacuum is off to keep the visibility map fixed.
    docker(
        'run',
        '-d',
        '--name',
        server.name,
        '--memory',
        '2g',
        '--shm-size',
        '512m',
        '-e',
        `POSTGRES_PASSWORD=${PASSWORD}`,
        '-p',
        `127.0.0.1:${server.port}:5432`,
        server.image,
        '-c',
        'shared_buffers=1GB',
        '-c',
        'autovacuum=off',
        '-c',
        'shared_preload_libraries=pg_stat_statements',
        '-c',
        'max_wal_size=4GB',
    );
}
