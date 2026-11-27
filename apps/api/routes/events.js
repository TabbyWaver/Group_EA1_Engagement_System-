import express from 'express';

export default function layoutEditorRouter(pool) {
    const router = express.Router();
    
    router.get('/', async (req, res) => {
        try {
            const { rows: events } = await pool.query(
                `SELECT e.id, e.name, e.date_and_time, ep.permissions
                FROM events e
                JOIN eventpermissions ep ON ep.event_id = e.id
                WHERE ep.user_id = $1
                ORDER BY e.created_at DESC;`,
                [req.session.userId]
            );

            res.status(200).json(events);
        } catch (error) {
            console.error('Error fetching events:', error);
            res.status(500).json({ error: 'Failed to fetch events' });
        }
    });

    router.get('/:id', async (req, res) => {
        try {
            const { rows } = await pool.query(
                `SELECT e.name, e.date_and_time, e.start_time, e.end_time, ep.permissions
                FROM events e
                JOIN eventpermissions ep ON ep.event_id = e.id
                WHERE ep.user_id = $1 AND e.id = $2;`,
                [req.session.userId, req.params.id]
            );

            if (rows.length === 0) {
                return res.status(404).json({ error: 'Event not found' });
            }

            res.status(200).json(rows[0]);
        } catch (error) {
            console.error('Error fetching event:', error);
            res.status(500).json({ error: 'Failed to fetch event' });
        }
    });

    router.get('/:id/floors', async (req, res) => {
        try {
            const { rows: floors } = await pool.query(
                `SELECT f.id, f.name, ep.permissions
                FROM events e
                JOIN floors f ON f.event_id = e.id
                JOIN eventpermissions ep ON ep.event_id = e.id
                WHERE ep.user_id = $1 AND e.id = $2
                ORDER BY e.created_at DESC;`,
                [req.session.userId, req.params.id]
            );

            res.status(200).json(floors);
        } catch (error) {
            console.error('Error fetching floors:', error);
            res.status(500).json({ error: 'Failed to fetch floors' });
        }
    });

    return router;
}
