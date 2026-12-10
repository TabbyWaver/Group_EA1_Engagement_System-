import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import pg from "pg";

const conn = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});
await conn.connect();

for (const file of ['schema.sql', 'seed.sql', 'attendance.sql']) {
    const sql = await readFile(new URL(`../../../db/${file}`, import.meta.url), 'utf8');
    await conn.query(sql);
    console.log(`Ran ${file}`);
}

await conn.end();