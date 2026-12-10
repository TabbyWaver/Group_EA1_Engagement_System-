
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
                `SELECT e.name, e.date_and_time, e.start_time,
                        e.end_time, ep.permissions
                 FROM events e
                 JOIN eventpermissions ep ON ep.event_id = e.id
                 WHERE ep.user_id = $1 AND e.id = $2;`,
                [req.session.userId, req.params.id]
            );

            if (rows.length === 0) {
                return res.status(404).json({
                    error: 'Event not found'
                });
            }

            res.status(200).json(rows[0]);
        } catch (error) {
            console.error('Error fetching event:', error);
            res.status(500).json({
                error: 'Failed to fetch event'
            });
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
            res.status(500).json({
                error: 'Failed to fetch floors'
            });
        }
    });

    // ------------------------------------------------------------
    // Historical occupancy peak statistics
    // GET /api/events/:id/occupancy-peaks
    // ------------------------------------------------------------

    router.get('/:id/occupancy-peaks', async (req, res) => {
        try {
            const eventId = req.params.id;
            const userId = req.session.userId;

            // Only users with event permission can access its analytics.
            const permissionResult = await pool.query(
                `SELECT e.id, e.name
                 FROM events e
                 JOIN eventpermissions ep ON ep.event_id = e.id
                 WHERE e.id = $1 AND ep.user_id = $2
                 LIMIT 1;`,
                [eventId, userId]
            );

            if (permissionResult.rows.length === 0) {
                return res.status(404).json({
                    error: 'Event not found or access denied'
                });
            }

            const event = permissionResult.rows[0];

            // Load all floors and rooms belonging to this event.
            const { rows: roomRows } = await pool.query(
                `SELECT
                    f.id AS floor_id,
                    f.name AS floor_name,
                    r.id AS room_id,
                    r.name AS room_name,
                    r.max_occupancy
                 FROM floors f
                 LEFT JOIN rooms r ON r.floor_id = f.id
                 WHERE f.event_id = $1
                 ORDER BY f.id, r.id;`,
                [eventId]
            );

            // Load the event's attendance readings in one query.
            // The room join prevents unrelated event readings leaking in.
            const { rows: attendanceRows } = await pool.query(
                `SELECT
                    a.room_id,
                    a.time,
                    a.population
                 FROM attendance a
                 JOIN rooms r ON r.id = a.room_id
                 JOIN floors f ON f.id = r.floor_id
                 WHERE f.event_id = $1
                 ORDER BY a.time ASC, a.room_id ASC;`,
                [eventId]
            );

            const floorMap = new Map();
            const roomMap = new Map();

            // Build floor and room structures.
            for (const row of roomRows) {
                const floorId = Number(row.floor_id);

                if (!floorMap.has(floorId)) {
                    floorMap.set(floorId, {
                        id: floorId,
                        name: row.floor_name,
                        peak: null,
                        rooms: []
                    });
                }

                if (row.room_id === null) continue;

                const roomId = Number(row.room_id);

                const room = {
                    id: roomId,
                    name: row.room_name,
                    floor_id: floorId,
                    max_occupancy: Number(row.max_occupancy),
                    peak: null,
                    reading_count: 0
                };

                roomMap.set(roomId, room);
                floorMap.get(floorId).rooms.push(room);
            }

            // Convert database readings to numbers and timestamps.
            const readings = [];

            for (const row of attendanceRows) {
                const roomId = Number(row.room_id);
                const timestamp = new Date(row.time).getTime();
                const population = Number(row.population);

                if (
                    !roomMap.has(roomId) ||
                    !Number.isFinite(timestamp) ||
                    !Number.isFinite(population) ||
                    population < 0
                ) {
                    continue;
                }

                readings.push({
                    roomId,
                    timestamp,
                    population
                });
            }

            // Sort defensively, since multiple readings may share a time.
            readings.sort(
                (a, b) =>
                    a.timestamp - b.timestamp ||
                    a.roomId - b.roomId
            );

            const currentPopulation = new Map();

            const venuePeak = {
                population: null,
                timestamp: null
            };

            // Update one peak only when a higher total is found.
            function updatePeak(target, population, timestamp) {
                if (
                    target.population === null ||
                    population > target.population
                ) {
                    target.population = population;
                    target.timestamp = new Date(timestamp).toISOString();
                }
            }

            // Calculate the total for a group only when every room
            // has at least one known occupancy reading.
            function groupTotal(rooms) {
                if (rooms.length === 0) return null;

                let total = 0;

                for (const room of rooms) {
                    if (!currentPopulation.has(room.id)) {
                        return null;
                    }

                    total += currentPopulation.get(room.id);
                }

                return total;
            }

            const allRooms = Array.from(roomMap.values());

            // Process every distinct timestamp. All readings with the
            // same timestamp are applied before computing group totals.
            let index = 0;

            while (index < readings.length) {
                const timestamp = readings[index].timestamp;

                while (
                    index < readings.length &&
                    readings[index].timestamp === timestamp
                ) {
                    const reading = readings[index];
                    const room = roomMap.get(reading.roomId);

                    currentPopulation.set(
                        reading.roomId,
                        reading.population
                    );

                    room.reading_count++;

                    if (!room.peak) {
                        room.peak = {
                            population: reading.population,
                            timestamp: new Date(timestamp).toISOString()
                        };
                    } else {
                        updatePeak(
                            room.peak,
                            reading.population,
                            timestamp
                        );
                    }

                    index++;
                }

                // Calculate simultaneous floor totals.
                for (const floor of floorMap.values()) {
                    const total = groupTotal(floor.rooms);

                    if (total === null) continue;

                    if (!floor.peak) {
                        floor.peak = {
                            population: total,
                            timestamp: new Date(timestamp).toISOString()
                        };
                    } else {
                        updatePeak(floor.peak, total, timestamp);
                    }
                }

                // Calculate the venue total at this same timestamp.
                const venueTotal = groupTotal(allRooms);

                if (venueTotal !== null) {
                    updatePeak(venuePeak, venueTotal, timestamp);
                }
            }

            const floors = Array.from(floorMap.values());

            res.status(200).json({
                event: {
                    id: Number(event.id),
                    name: event.name
                },

                venue: {
                    peak: venuePeak.population === null
                        ? null
                        : venuePeak,
                    floor_count: floors.length,
                    room_count: allRooms.length
                },

                floors: floors.map(floor => ({
                    id: floor.id,
                    name: floor.name,
                    peak: floor.peak,
                    rooms: floor.rooms.map(room => ({
                        id: room.id,
                        name: room.name,
                        max_occupancy: room.max_occupancy,
                        peak: room.peak,
                        reading_count: room.reading_count
                    }))
                }))
            });

        } catch (error) {
            console.error(
                'Error calculating occupancy peaks:',
                error
            );

            res.status(500).json({
                error: 'Failed to calculate occupancy peaks'
            });
        }
    });

    return router;
}
