import 'dotenv/config';
import pg from 'pg';

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

const { rowCount } = await pool.query(
    `UPDATE eventpermissions SET permissions = 'edit'
     WHERE user_id = 1 OR (user_id = 3 AND event_id = 3)`
);
console.log(`Updated ${rowCount} rows`);

const { rows } = await pool.query(
    'SELECT user_id, event_id, permissions FROM eventpermissions ORDER BY id'
);
console.table(rows);

await pool.end();