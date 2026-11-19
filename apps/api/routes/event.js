import express from 'express';

export default function layoutEditorRouter(pool) {
    const router = express.Router();
    
    router.get('/', async (req, res) => {
        try {
            const { rows: events } = await pool.query(
                `SELECT e.id, e.name, e.date, ep.permissions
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

    router.get('/:name', async (req, res) => {
        try {
            const { rows } = await pool.query(
                `SELECT e.name, e.date, e.rooms, ep.permissions
                FROM events e
                JOIN eventpermissions ep ON ep.event_id = e.id
                WHERE ep.user_id = $1
                AND LOWER(e.name) = LOWER($2)`,
                [req.session.userId, req.params.name]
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

    return router;
}
