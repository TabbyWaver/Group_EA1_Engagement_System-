import express from 'express';

const EDIT_PERMISSIONS = ['edit'];
const CREATOR_PERMISSION = 'edit';
const DELETE_PERMISSIONS = ['edit'];

// rooms.max_occupancy is NOT NULL and the editor doesn't set it, so new rooms get this value
const DEFAULT_MAX_OCCUPANCY = 50;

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
            // rooms.name is VARCHAR(50)
            if (!room || typeof room.name !== 'string' || !room.name.trim() || room.name.length > 50) {
                return `every room on "${key}" needs a name of 50 characters or fewer`;
            }
            const p = room.svgpath;
            // rooms.shape is VARCHAR(511)
            if (typeof p !== 'string' || p.length > 511) {
                return `"${room.name}" has a path longer than 511 characters. Simplify it or split the room`;
            }
            if (!PATH_CHARS.test(p)) return `"${room.name}" has an invalid svgpath`;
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
    if (!partial || date !== undefined) {
        if (typeof date !== 'string' || !date.trim() || date.length > 100) {
            return 'date is required (100 characters or fewer)';
        }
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

const FIELDS = `e.id::int AS id, e.name AS title, e.date_and_time AS date, e.start_time, e.end_time`;

/** Reads an event's floors and rooms as { floorName: [{ name, svgpath }] } */
async function readLayout(db, eventId) {
    const { rows } = await db.query(
        `SELECT f.name AS floor, r.name AS room, r.shape
         FROM floors f
         LEFT JOIN rooms r ON r.floor_id = f.id
         WHERE f.event_id = $1
         ORDER BY f.id, r.id`,
        [eventId]
    );
    const layout = {};
    for (const row of rows) {
        layout[row.floor] ??= [];
        if (row.room !== null) layout[row.floor].push({ name: row.room, svgpath: row.shape });
    }
    return layout;
}

/**
 * Makes the event's floors and rooms match `layout`, keeping existing rows
 * (and the activities/attendance attached to them) wherever the name matches.
 * Must run inside a transaction.
 */
async function writeLayout(client, eventId, layout) {
    const { rows: floors } = await client.query('SELECT id, name FROM floors WHERE event_id = $1', [eventId]);
    const floorIds = new Map(floors.map((f) => [f.name, f.id]));

    for (const [floorName, rooms] of Object.entries(layout)) {
        let floorId = floorIds.get(floorName);
        if (floorId === undefined) {
            const ins = await client.query(
                'INSERT INTO floors (name, event_id) VALUES ($1, $2) RETURNING id',
                [floorName, eventId]
            );
            floorId = ins.rows[0].id;
        }

        // Existing rooms grouped by name, so duplicate names are paired up in order
        const { rows: existing } = await client.query(
            'SELECT id, name FROM rooms WHERE floor_id = $1 ORDER BY id',
            [floorId]
        );
        const queues = new Map();
        for (const r of existing) {
            if (!queues.has(r.name)) queues.set(r.name, []);
            queues.get(r.name).push(r.id);
        }

        for (const room of rooms) {
            const id = queues.get(room.name)?.shift();
            if (id !== undefined) {
                await client.query('UPDATE rooms SET shape = $1 WHERE id = $2', [room.svgpath, id]);
            } else {
                await client.query(
                    'INSERT INTO rooms (name, floor_id, shape, max_occupancy) VALUES ($1, $2, $3, $4)',
                    [room.name, floorId, room.svgpath, DEFAULT_MAX_OCCUPANCY]
                );
            }
        }

        // Rooms that are no longer in the layout
        for (const ids of queues.values()) {
            for (const id of ids) await client.query('DELETE FROM rooms WHERE id = $1', [id]);
        }
    }

    // Floors that are no longer in the layout
    for (const f of floors) {
        if (Object.hasOwn(layout, f.name)) continue;
        await client.query('DELETE FROM rooms WHERE floor_id = $1', [f.id]);
        await client.query('DELETE FROM floors WHERE id = $1', [f.id]);
    }
}

function fail(res, error, action) {
    // 23503 = foreign key violation: a removed room still has activities or attendance
    if (error.code === '23503') {
        return res.status(409).json({
            error: 'A room or floor you removed or renamed already has activities or attendance data, so it cannot be removed. Keep it with the same name and try again.',
        });
    }
    console.error(`Error trying to ${action}:`, error);
    res.status(500).json({ error: `Failed to ${action}` });
}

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
            fail(res, error, 'list layouts');
        }
    });

    router.get('/:id', async (req, res) => {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        try {
            const { rows } = await pool.query(
                `SELECT ${FIELDS} FROM events e WHERE e.id = $3 AND ${CAN_EDIT}`,
                [req.session.userId, EDIT_PERMISSIONS, id]
            );
            if (!rows.length) return res.status(404).json({ error: 'Layout not found' });
            res.json({ ...rows[0], layout: await readLayout(pool, id) });
        } catch (error) {
            fail(res, error, 'fetch layout');
        }
    });

    router.post('/', async (req, res) => {
        const problem = validateBody(req.body);
        if (problem) return res.status(400).json({ error: problem });

        const { layout, date } = req.body;
        const title = req.body.title.trim();

        // events needs start/end times, which the editor doesn't collect.
        // Placeholder: an all-day event starting on the chosen date.
        const parsed = new Date(date);
        const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

        let eventId;
        const client = await pool.connect();
        let inTransaction = false;
        try {
            const dupe = await client.query('SELECT 1 FROM events WHERE LOWER(name) = LOWER($1)', [title]);
            if (dupe.rows.length) {
                return res.status(409).json({ error: `An event called "${title}" already exists` });
            }

            await client.query('BEGIN');
            inTransaction = true;
            const { rows } = await client.query(
                `INSERT INTO events (name, date_and_time, host_id, start_time, end_time)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id::int AS id`,
                [title, date, req.session.userId, start, end]
            );
            eventId = rows[0].id;
            await client.query(
                'INSERT INTO eventpermissions (user_id, event_id, permissions) VALUES ($1, $2, $3)',
                [req.session.userId, eventId, CREATOR_PERMISSION]
            );
            await writeLayout(client, eventId, layout);
            await client.query('COMMIT');
            inTransaction = false;
        } catch (error) {
            if (inTransaction) await client.query('ROLLBACK').catch(() => {});
            return fail(res, error, 'create layout');
        } finally {
            client.release();
        }

        // Perform post-commit reads only after releasing the transaction client
        // so concurrent saves cannot exhaust the connection pool.
        try {
            res.status(201).json({
                id: eventId,
                title,
                date,
                start_time: start.toISOString(),
                end_time: end.toISOString(),
                layout: await readLayout(pool, eventId),
            });
        } catch (error) {
            fail(res, error, 'create layout');
        }
    });

    router.put('/:id', async (req, res) => {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        const problem = validateBody(req.body, { partial: true });
        if (problem) return res.status(400).json({ error: problem });

        const title = req.body.title?.trim() ?? null;
        const date = req.body.date ?? null;
        const layout = req.body.layout ?? null;

        const client = await pool.connect();
        let inTransaction = false;
        try {
            const allowed = await client.query(
                `SELECT 1 FROM events e WHERE e.id = $3 AND ${CAN_EDIT}`,
                [req.session.userId, EDIT_PERMISSIONS, id]
            );
            if (!allowed.rows.length) return res.status(404).json({ error: 'Layout not found' });

            if (title) {
                const dupe = await client.query(
                    'SELECT 1 FROM events WHERE LOWER(name) = LOWER($1) AND id <> $2',
                    [title, id]
                );
                if (dupe.rows.length) {
                    return res.status(409).json({ error: `An event called "${title}" already exists` });
                }
            }

            await client.query('BEGIN');
            inTransaction = true;
            await client.query(
                `UPDATE events SET
                    name = COALESCE($2, name),
                    date_and_time = COALESCE($3, date_and_time)
                 WHERE id = $1`,
                [id, title, date]
            );
            if (layout) await writeLayout(client, id, layout);
            await client.query('COMMIT');
            inTransaction = false;
        } catch (error) {
            if (inTransaction) await client.query('ROLLBACK').catch(() => {});
            return fail(res, error, 'update layout');
        } finally {
            client.release();
        }

        // Perform post-commit reads only after releasing the transaction client
        // so concurrent saves cannot exhaust the connection pool.
        try {
            const { rows } = await pool.query(`SELECT ${FIELDS} FROM events e WHERE e.id = $1`, [id]);
            res.json({ ...rows[0], layout: await readLayout(pool, id) });
        } catch (error) {
            fail(res, error, 'update layout');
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

            const roomIds = `SELECT r.id FROM rooms r JOIN floors f ON f.id = r.floor_id WHERE f.event_id = $1`;
            await client.query('BEGIN');
            await client.query(`DELETE FROM attendance WHERE room_id IN (${roomIds})`, [id]);
            await client.query(`DELETE FROM activities WHERE room_id IN (${roomIds})`, [id]);
            await client.query('DELETE FROM rooms WHERE floor_id IN (SELECT id FROM floors WHERE event_id = $1)', [id]);
            await client.query('DELETE FROM floors WHERE event_id = $1', [id]);
            await client.query('DELETE FROM eventpermissions WHERE event_id = $1', [id]);
            await client.query('DELETE FROM events WHERE id = $1', [id]);
            await client.query('COMMIT');
            res.status(204).end();
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            fail(res, error, 'delete layout');
        } finally {
            client.release();
        }
    });

    return router;
}