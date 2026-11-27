import path from 'node:path';
import { fileURLToPath } from 'node:url';

import session from 'express-session';
import connectPgSimple from "connect-pg-simple";
import layoutEditorRouter from '../routes/layout-editor.js';
import eventsRouter from '../routes/events.js';
import floorsRouter from '../routes/floors.js';
import roomsRouter from '../routes/rooms.js';
import { authenticationRouterOpen, authenticationRouterClosed } from '../routes/authentication.js';

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from "pg";

const app = express();
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true }));
app.use(express.json());

// session stuff
const PgStore = connectPgSimple(session);

app.set('trust proxy', 1); // Render sits behind a proxy; needed for secure cookies

app.use(session({
    secret: process.env.SESSION_SECRET,
    store: new PgStore({ pool, createTableIfMissing: true }),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: 'auto',
        maxAge: 24 * 60 * 60 * 1000, // 1 day
    },
}));

// middleware
function requireAuth(req, res, next) {
    if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
    next();
}

// endpoints!
app.get('/api/health', async (req, res) => {
    const { rows } = await pool.query('SELECT 1 AS ok');
    res.json({ status: 'ok', db: rows[0].ok === 1 });
});

app.use('/api/auth', authenticationRouterOpen(pool));
app.use('/api/auth', requireAuth, authenticationRouterClosed(pool));

app.use('/api/layouts', requireAuth, layoutEditorRouter(pool));

app.use('/api/events', requireAuth, eventsRouter(pool));
app.use('/api/floors', requireAuth, floorsRouter(pool));
app.use('/api/rooms', requireAuth, roomsRouter(pool));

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