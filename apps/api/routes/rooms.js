import express from 'express';

export default function roomsRouter(pool) {
    const router = express.Router();
    
    router.get('/', async (req, res) => {
        try {
            const { rows: rooms } = await pool.query(
                `SELECT r.id, r.name, r.floor_id, f.event_id, r.shape, r.max_occupancy, ep.permissions
                FROM rooms r
                JOIN floors f ON f.id = r.floor_id
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1
                ORDER BY f.event_id DESC;`,
                [req.session.userId]
            );

            res.status(200).json(rooms);
        } catch (error) {
            console.error('Error fetching rooms:', error);
            res.status(500).json({ error: 'Failed to fetch rooms' });
        }
    });

    router.get('/:id', async (req, res) => {
        try {
            const { rows } = await pool.query(
                `SELECT r.name, r.floor_id, f.event_id, r.shape, r.max_occupancy, ep.permissions
                FROM rooms r
                JOIN floors f ON f.id = r.floor_id
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1 AND r.id = $2;`,
                [req.session.userId, req.params.id]
            );

            if (rows.length === 0) {
                return res.status(404).json({ error: 'Room not found' });
            }

            res.status(200).json(rows[0]);
        } catch (error) {
            console.error('Error fetching room:', error);
            res.status(500).json({ error: 'Failed to fetch room' });
        }
    });

    router.get('/:id/activities', async (req, res) => {
        try {
            const { rows: activities } = await pool.query(
                `SELECT a.name, a.start_time, a.end_time, ep.permissions
                FROM rooms r
                JOIN activities a ON a.room_id = r.id
                JOIN floors f ON f.id = r.floor_id
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1 AND r.id = $2;`,
                [req.session.userId, req.params.id]
            );

            res.status(200).json(activities);
        } catch (error) {
            console.error('Error fetching activities:', error);
            res.status(500).json({ error: 'Failed to fetch activities' });
        }
    });

    return router;
}
