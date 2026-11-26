import express from 'express';


const EDIT_PERMISSIONS = ['edit'];

const CREATOR_PERMISSION = 'edit';

const DELETE_PERMISSIONS = ['edit'];


const PATH_CHARS = /^[MLCZHVmlczhv0-9eE.,+\-\s]*$/;

export function validateLayout(layout) {
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) {
        return 'layout must be an object of floors';
    }
    const floors = Object.entries(layout);
    if (floors.length === 0) return 'layout needs at least one floor';
    if (floors.length > 50) return 'too many floors';

    for (const [key, rooms] of floors) {
        if (!/^[\w \-]{1,40}$/.test(key)) return `invalid floor name "${key}"`;
        if (!Array.isArray(rooms)) return `floor "${key}" must be a list of rooms`;
        if (rooms.length > 200) return `too many rooms on "${key}"`;
        for (const room of rooms) {
            if (!room || typeof room.name !== 'string' || !room.name.trim() || room.name.length > 100) {
                return `every room on "${key}" needs a name`;
            }
            const p = room.svgpath;
            if (typeof p !== 'string' || p.length > 20000 || !PATH_CHARS.test(p)) {
                return `"${room.name}" has an invalid svgpath`;
            }
            if (p.trim() && !/^\s*[Mm]/.test(p)) return `"${room.name}"'s path must start with M`;
        }
    }
    return null;
}

function validateBody(body, { partial = false } = {}) {
    const { title, date, layout } = body ?? {};
    if (!partial || title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) return 'title is required';
        if (title.trim().length > 100) return 'title must be 100 characters or fewer';
    }
    if (date !== undefined && date !== null) {
        if (typeof date !== 'string' || date.length > 100) return 'date must be text of 100 characters or fewer';
    }
    if (!partial || layout !== undefined) return validateLayout(layout);
    return null;
}

function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}


const CAN_EDIT = `EXISTS (
    SELECT 1 FROM eventpermissions ep
    WHERE ep.event_id = e.id AND ep.user_id = $1 AND ep.permissions = ANY($2)
)`;

const FIELDS = `e.id::int AS id, e.name AS title, e.date AS date`;

export default function layoutEditorRouter(pool) {
    const router = express.Router();

    router.get('/', async (req, res) => {
        try {
            const { rows } = await pool.query(
                `SELECT ${FIELDS} FROM events e WHERE ${CAN_EDIT} ORDER BY e.created_at DESC`,
                [req.session.userId, EDIT_PERMISSIONS]
            );
            res.json(rows);
        } catch (error) {
            console.error('Error listing layouts:', error);
            res.status(500).json({ error: 'Failed to list layouts' });
        }
    });

    router.get('/:id', async (req, res) => {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        try {
            const { rows } = await pool.query(
                `SELECT ${FIELDS}, e.rooms AS layout FROM events e WHERE e.id = $3 AND ${CAN_EDIT}`,
                [req.session.userId, EDIT_PERMISSIONS, id]
            );
            if (!rows.length) return res.status(404).json({ error: 'Layout not found' });
            res.json(rows[0]);
        } catch (error) {
            console.error('Error fetching layout:', error);
            res.status(500).json({ error: 'Failed to fetch layout' });
        }
    });

    router.post('/', async (req, res) => {
        const problem = validateBody(req.body);
        if (problem) return res.status(400).json({ error: problem });

        const { layout } = req.body;
        const title = req.body.title.trim();
        const date = req.body.date ?? null;

        const client = await pool.connect();
        try {
            const dupe = await client.query('SELECT 1 FROM events WHERE LOWER(name) = LOWER($1)', [title]);
            if (dupe.rows.length) {
                return res.status(409).json({ error: `An event called "${title}" already exists` });
            }

            await client.query('BEGIN');
            const { rows } = await client.query(
                `INSERT INTO events (name, date, rooms) VALUES ($1, $2, $3::jsonb)
                 RETURNING id::int AS id, name AS title, date AS date, rooms AS layout`,
                [title, date, JSON.stringify(layout)]
            );
            await client.query(
                'INSERT INTO eventpermissions (user_id, event_id, permissions) VALUES ($1, $2, $3)',
                [req.session.userId, rows[0].id, CREATOR_PERMISSION]
            );
            await client.query('COMMIT');
            res.status(201).json(rows[0]);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            console.error('Error creating layout:', error);
            res.status(500).json({ error: 'Failed to create layout' });
        } finally {
            client.release();
        }
    });

    router.put('/:id', async (req, res) => {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        const problem = validateBody(req.body, { partial: true });
        if (problem) return res.status(400).json({ error: problem });

        const title = req.body.title?.trim() ?? null;
        const date = req.body.date ?? null;
        const layout = req.body.layout ? JSON.stringify(req.body.layout) : null;

        try {
            const allowed = await pool.query(
                `SELECT 1 FROM events e WHERE e.id = $3 AND ${CAN_EDIT}`,
                [req.session.userId, EDIT_PERMISSIONS, id]
            );
            if (!allowed.rows.length) return res.status(404).json({ error: 'Layout not found' });

            if (title) {
                const dupe = await pool.query(
                    'SELECT 1 FROM events WHERE LOWER(name) = LOWER($1) AND id <> $2',
                    [title, id]
                );
                if (dupe.rows.length) {
                    return res.status(409).json({ error: `An event called "${title}" already exists` });
                }
            }

            const { rows } = await pool.query(
                `UPDATE events SET
                    name  = COALESCE($2, name),
                    date  = COALESCE($3, date),
                    rooms = COALESCE($4::jsonb, rooms)
                 WHERE id = $1
                 RETURNING id::int AS id, name AS title, date AS date, rooms AS layout`,
                [id, title, date, layout]
            );
            res.json(rows[0]);
        } catch (error) {
            console.error('Error updating layout:', error);
            res.status(500).json({ error: 'Failed to update layout' });
        }
    });

    router.delete('/:id', async (req, res) => {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const client = await pool.connect();
        try {
            const allowed = await client.query(
                `SELECT 1 FROM eventpermissions
                 WHERE event_id = $1 AND user_id = $2 AND permissions = ANY($3)`,
                [id, req.session.userId, DELETE_PERMISSIONS]
            );
            if (!allowed.rows.length) return res.status(404).json({ error: 'Layout not found' });

            await client.query('BEGIN');
            await client.query('DELETE FROM eventpermissions WHERE event_id = $1', [id]);
            await client.query('DELETE FROM events WHERE id = $1', [id]);
            await client.query('COMMIT');
            res.status(204).end();
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            console.error('Error deleting layout:', error);
            res.status(500).json({ error: 'Failed to delete layout' });
        } finally {
            client.release();
        }
    });

    return router;
}