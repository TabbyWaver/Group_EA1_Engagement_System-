import path from 'node:path';
import { fileURLToPath } from 'node:url';

import session from 'express-session';
import expressMySqlSession from 'express-mysql-session';

import bcrypt from 'bcryptjs';// for the password hashing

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

// session stuff
const MySQLStore = expressMySqlSession(session);

app.set('trust proxy', 1); // Render sits behind a proxy; needed for secure cookies

app.use(session({
    secret: process.env.SESSION_SECRET,
    store: new MySQLStore({}, pool),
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
    const [rows] = await pool.query('SELECT 1 AS ok');
    res.json({ status: 'ok', db: rows[0].ok === 1 });
});

app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const [rows] = await pool.query(
        'SELECT id, email, name, password_hash FROM users WHERE email = ? LIMIT 1',
        [email]
    );
    const user = rows[0];
    const valid = user && await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        return res.status(401).json({ error: 'Invalid email or password' });
    }

    // New session ID on login prevents session fixation attacks
    await new Promise((resolve, reject) =>
        req.session.regenerate(err => (err ? reject(err) : resolve()))
    );
    req.session.userId = user.id;

    res.json({ id: user.id, email: user.email, name: user.name });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
    const [rows] = await pool.query(
        'SELECT id, email, name FROM users WHERE id = ?',
        [req.session.userId]
    );
    if (!rows[0]) return res.status(401).json({ error: 'Not logged in' });
    res.json(rows[0]);
});

app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.sendStatus(204);
    });
});

app.get('/api/events/owned', requireAuth, async (req, res) => {
    try {
        const [events] = await pool.query(
            'SELECT name, date, url FROM events WHERE owner = ? ORDER BY created_at DESC',
            [req.session.userId]
        );

        res.status(200).json(events);
    } catch (error) {
        console.error('Error fetching events:', error);
        res.status(500).json({ error: 'Failed to fetch events' });
    }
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