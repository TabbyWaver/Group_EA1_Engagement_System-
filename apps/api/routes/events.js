
import express from 'express';

export function calculateOccupancyPeaks({ event, roomRows, attendanceRows }) {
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
                rooms: [],
                knownCount: 0,
                currentTotal: 0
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

    // Resolve conflicting readings for identical (roomId, timestamp) deterministically
    // without depending on SQL result order by keeping the higher recorded population.
    const deduped = new Map();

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

        const key = `${roomId}|${timestamp}`;
        const existing = deduped.get(key);
        if (!existing || population > existing.population) {
            deduped.set(key, { roomId, timestamp, population });
        }
    }

    const readings = Array.from(deduped.values()).sort(
        (a, b) => a.timestamp - b.timestamp || a.roomId - b.roomId
    );

    const eventStartMs = event.start_time ? Date.parse(event.start_time) : Number.NaN;
    const eventEndMs = event.end_time ? Date.parse(event.end_time) : Number.NaN;
    const hasWindow =
        Number.isFinite(eventStartMs) &&
        Number.isFinite(eventEndMs) &&
        eventStartMs < eventEndMs;

    const currentPopulation = new Map();
    const totalRoomCount = roomMap.size;
    let venueKnownCount = 0;
    let venueCurrentTotal = 0;

    const venuePeak = {
        population: null,
        timestampMs: null
    };

    // Update one peak only when a higher total is found.
    function updatePeak(target, population, timestamp) {
        if (
            target.population === null ||
            population > target.population
        ) {
            target.population = population;
            target.timestampMs = timestamp;
        }
    }

    function formatPeak(peak) {
        if (!peak || peak.population === null) return null;
        return {
            population: peak.population,
            timestamp: new Date(peak.timestampMs).toISOString()
        };
    }

    // Apply one room population update in O(1) by maintaining running floor & venue totals.
    function applyPopulation(room, population, touchedFloors) {
        const floor = floorMap.get(room.floor_id);
        const prev = currentPopulation.get(room.id);
        if (prev === undefined) {
            floor.knownCount++;
            floor.currentTotal += population;
            venueKnownCount++;
            venueCurrentTotal += population;
        } else {
            const delta = population - prev;
            floor.currentTotal += delta;
            venueCurrentTotal += delta;
        }
        currentPopulation.set(room.id, population);
        if (touchedFloors) touchedFloors.add(floor);
    }

    function evaluateGroupsAt(timestamp, floorsToCheck) {
        for (const floor of floorsToCheck) {
            if (floor.rooms.length === 0 || floor.knownCount < floor.rooms.length) {
                continue;
            }
            if (!floor.peak) {
                floor.peak = { population: floor.currentTotal, timestampMs: timestamp };
            } else {
                updatePeak(floor.peak, floor.currentTotal, timestamp);
            }
        }

        if (totalRoomCount > 0 && venueKnownCount === totalRoomCount) {
            updatePeak(venuePeak, venueCurrentTotal, timestamp);
        }
    }

    // Process every distinct timestamp. All readings with the
    // same timestamp are applied before computing group totals.
    let index = 0;
    let seededPreEvent = false;
    let evaluatedStart = false;
    const allFloors = Array.from(floorMap.values());
    const touchedFloors = new Set();

    while (index < readings.length) {
        const timestamp = readings[index].timestamp;

        if (hasWindow && timestamp > eventEndMs) {
            break;
        }

        if (hasWindow && timestamp < eventStartMs) {
            while (
                index < readings.length &&
                readings[index].timestamp === timestamp
            ) {
                const reading = readings[index];
                applyPopulation(roomMap.get(reading.roomId), reading.population, null);
                seededPreEvent = true;
                index++;
            }
            continue;
        }

        // If pre-event readings established state before eventStartMs and there
        // are no readings exactly at eventStartMs, evaluate carried-forward state at start.
        if (hasWindow && seededPreEvent && !evaluatedStart && timestamp > eventStartMs) {
            evaluatedStart = true;
            for (const [roomId, pop] of currentPopulation.entries()) {
                const room = roomMap.get(roomId);
                if (room && !room.peak) {
                    room.peak = { population: pop, timestampMs: eventStartMs };
                }
            }
            evaluateGroupsAt(eventStartMs, allFloors);
        }

        if (hasWindow && timestamp === eventStartMs) {
            evaluatedStart = true;
        }

        touchedFloors.clear();
        while (
            index < readings.length &&
            readings[index].timestamp === timestamp
        ) {
            const reading = readings[index];
            const room = roomMap.get(reading.roomId);

            applyPopulation(room, reading.population, touchedFloors);
            room.reading_count++;

            if (!room.peak) {
                room.peak = {
                    population: reading.population,
                    timestampMs: timestamp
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

        evaluateGroupsAt(timestamp, touchedFloors);
    }

    // If all readings were pre-event, evaluate the carried-forward state at eventStartMs.
    if (hasWindow && seededPreEvent && !evaluatedStart) {
        for (const [roomId, pop] of currentPopulation.entries()) {
            const room = roomMap.get(roomId);
            if (room && !room.peak) {
                room.peak = { population: pop, timestampMs: eventStartMs };
            }
        }
        evaluateGroupsAt(eventStartMs, allFloors);
    }

    return {
        event: {
            id: Number(event.id),
            name: event.name
        },
        venue: {
            peak: formatPeak(venuePeak),
            floor_count: allFloors.length,
            room_count: totalRoomCount
        },
        floors: allFloors.map(floor => ({
            id: floor.id,
            name: floor.name,
            peak: formatPeak(floor.peak),
            rooms: floor.rooms.map(room => ({
                id: room.id,
                name: room.name,
                max_occupancy: room.max_occupancy,
                peak: formatPeak(room.peak),
                reading_count: room.reading_count
            }))
        }))
    };
}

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
                `SELECT e.id, e.name, e.start_time, e.end_time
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

            res.status(200).json(
                calculateOccupancyPeaks({ event, roomRows, attendanceRows })
            );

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
