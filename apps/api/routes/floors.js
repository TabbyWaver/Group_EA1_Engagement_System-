import express from 'express';

export default function floorsRouter(pool) {
    const router = express.Router();
    
    router.get('/', async (req, res) => {
        try {
            const { rows: floors } = await pool.query(
                `SELECT f.id, f.name, f.event_id, ep.permissions
                FROM floors f
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1
                ORDER BY f.event_id DESC;`,
                [req.session.userId]
            );

            res.status(200).json(floors);
        } catch (error) {
            console.error('Error fetching floors:', error);
            res.status(500).json({ error: 'Failed to fetch floors' });
        }
    });

    router.get('/:id', async (req, res) => {
        try {
            const { rows } = await pool.query(
                `SELECT f.name, f.event_id, ep.permissions
                FROM floors f
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1 AND f.id = $2;`,
                [req.session.userId, req.params.id]
            );

            if (rows.length === 0) {
                return res.status(404).json({ error: 'Floor not found' });
            }

            res.status(200).json(rows[0]);
        } catch (error) {
            console.error('Error fetching floor:', error);
            res.status(500).json({ error: 'Failed to fetch floor' });
        }
    });

    router.get('/:id/rooms', async (req, res) => {
        try {
            const { rows: rooms } = await pool.query(
                `SELECT r.id, r.name, r.shape, r.max_occupancy, ep.permissions
                FROM floors f
                JOIN rooms r ON r.floor_id = f.id
                JOIN eventpermissions ep ON ep.event_id = f.event_id
                WHERE ep.user_id = $1 AND f.id = $2;`,
                [req.session.userId, req.params.id]
            );

            if (rooms.length === 0) {
                return res.status(200).json(rooms);
            }

            const roomIds = rooms.map(r => r.id);
            const { rows: occupancyRows } = await pool.query(
                `SELECT a.room_id, a.time, a.population
                FROM attendance a
                WHERE a.room_id = ANY($1)
                ORDER BY a.room_id ASC, a.time ASC;`,
                [roomIds]
            );

            const occupancyByRoom = new Map();
            for (const row of occupancyRows) {
                const key = String(row.room_id);
                let list = occupancyByRoom.get(key);
                if (!list) {
                    list = [];
                    occupancyByRoom.set(key, list);
                }
                list.push({ time: row.time, population: row.population });
            }

            for (const r of rooms) {
                r.occupancy = occupancyByRoom.get(String(r.id)) ?? [];
            }

            res.status(200).json(rooms);
        } catch (error) {
            console.error('Error fetching rooms:', error);
            res.status(500).json({ error: 'Failed to fetch rooms' });
        }
    });

    return router;
}
