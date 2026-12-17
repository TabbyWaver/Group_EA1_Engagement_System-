import express from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit'

export function authenticationRouterOpen(pool) {
    const router = express.Router();

    router.post('/logout', (req, res) => {
        req.session.destroy(() => {
            res.clearCookie('connect.sid');
            res.sendStatus(204);
        });
    });

    const loginLimiter = rateLimit({
        windowMs: 60 * 1000,
        limit: 5,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: {
            error: 'You have incorrectly entered your password too many times'
        }
    });

    router.post('/login', loginLimiter, async (req, res) => {
        //pg.types.setTypeParser(20, Number); Hopefully not needed
        const { email, password } = req.body ?? {};
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }
        const { rows } = await pool.query(
            'SELECT id, email, name, password_hash FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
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
    
        res.status(200).json({ id: user.id, email: user.email, name: user.name });
    });

    return router;
}

export function authenticationRouterClosed(pool) {
    const router = express.Router();

    router.get('/me', async (req, res) => {
        const { rows } = await pool.query(
            'SELECT id, email, name FROM users WHERE id = $1',
            [req.session.userId]
        );
        if (!rows[0]) return res.status(401).json({ error: 'Not logged in' });
        res.json(rows[0]);
    });

    return router;
}
