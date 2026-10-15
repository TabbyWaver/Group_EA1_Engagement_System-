import path from 'node:path';
import { fileURLToPath } from 'node:url';

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise';

const app = express();
const pool = mysql.createPool({
  uri: process.env.DATABASE_URL,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
});

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true }));
app.use(express.json());

// endpoints!
app.get('/api/health', async (req, res) => {
  const [rows] = await pool.query('SELECT 1 AS ok');
  res.json({ status: 'ok', db: rows[0].ok === 1 });
});




// for serving
const webDir = fileURLToPath(new URL('../../web/dist/web/browser', import.meta.url));
app.use(express.static(webDir));

// Send index.html for any non-API GET so Angular's router handles the URL
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  res.sendFile(path.join(webDir, 'index.html'));
});





const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API listening on :${port}`));