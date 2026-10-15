import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  multipleStatements: true,
});

for (const file of ['schema.sql', 'seed.sql']) {
  const sql = await readFile(new URL(`../../../db/${file}`, import.meta.url), 'utf8');
  await conn.query(sql);
  console.log(`Ran ${file}`);
}

await conn.end();