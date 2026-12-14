import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { calculateOccupancyPeaks } from '../routes/events.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');

test('H08: resolves conflicting duplicate (room_id, time) readings deterministically regardless of SQL order', () => {
    const event = {
        id: 1,
        name: 'Test Event',
        start_time: '2026-11-27T10:00:00Z',
        end_time: '2026-11-27T11:00:00Z',
    };
    const roomRows = [
        { floor_id: 10, floor_name: 'Ground', room_id: 101, room_name: 'Hall', max_occupancy: 100 },
    ];
    const orderA = [
        { room_id: 101, time: '2026-11-27T10:15:00Z', population: 12 },
        { room_id: 101, time: '2026-11-27T10:15:00Z', population: 28 },
    ];
    const orderB = [...orderA].reverse();

    const resA = calculateOccupancyPeaks({ event, roomRows, attendanceRows: orderA });
    const resB = calculateOccupancyPeaks({ event, roomRows, attendanceRows: orderB });

    assert.deepEqual(resA, resB);
    assert.equal(resA.venue.peak.population, 28);
    assert.equal(resA.floors[0].rooms[0].reading_count, 1);
});

test('H10: scopes peaks to official event start/end interval while carrying forward pre-event state', () => {
    const event = {
        id: 2,
        name: 'Windowed Event',
        start_time: '2026-11-27T10:00:00Z',
        end_time: '2026-11-27T11:00:00Z',
    };
    const roomRows = [
        { floor_id: 10, floor_name: 'Ground', room_id: 101, room_name: 'Hall', max_occupancy: 100 },
        { floor_id: 10, floor_name: 'Ground', room_id: 102, room_name: 'Studio', max_occupancy: 50 },
    ];
    const attendanceRows = [
        { room_id: 101, time: '2026-11-27T09:45:00Z', population: 95 }, // pre-event spike
        { room_id: 102, time: '2026-11-27T09:50:00Z', population: 10 }, // pre-event carry-forward
        { room_id: 101, time: '2026-11-27T10:00:00Z', population: 30 }, // in-window
        { room_id: 101, time: '2026-11-27T11:15:00Z', population: 99 }, // post-event spike
    ];

    const res = calculateOccupancyPeaks({ event, roomRows, attendanceRows });
    // At 10:00, room 101 is 30 and room 102 carries forward 10 => venue peak = 40 (not 95 or 99).
    assert.equal(res.venue.peak.population, 40);
    assert.equal(res.venue.peak.timestamp, '2026-11-27T10:00:00.000Z');
});

test('Benchmark: preserves verified historical peaks for all three seeded events', () => {
    const attSql = readFileSync(resolve(root, 'db/attendance.sql'), 'utf8');
    const allRows = [];
    for (const m of attSql.matchAll(/\((\d+),\s*(\d+),\s*'([^']+)'\)/g)) {
        allRows.push({ room_id: Number(m[1]), population: Number(m[2]), time: m[3] });
    }

    const benchmarks = [
        {
            event: { id: 1, name: 'Product Demo Day', start_time: '2026-11-14T08:30:00Z', end_time: '2026-11-14T17:00:00Z' },
            rooms: Array.from({ length: 10 }, (_, i) => ({ floor_id: i < 5 ? 1 : 2, floor_name: i < 5 ? 'Ground' : 'First', room_id: i + 1, room_name: `R${i + 1}`, max_occupancy: 200 })),
            expectedPeak: 214,
            expectedTime: '2026-11-14T13:05:00.000Z',
        },
        {
            event: { id: 2, name: 'Business Conference (1 day)', start_time: '2026-11-21T08:00:00Z', end_time: '2026-11-21T18:30:00Z' },
            rooms: Array.from({ length: 16 }, (_, i) => ({ floor_id: i < 5 ? 3 : i < 10 ? 4 : 5, floor_name: 'F', room_id: i + 11, room_name: `R${i + 11}`, max_occupancy: 450 })),
            expectedPeak: 468,
            expectedTime: '2026-11-21T13:45:00.000Z',
        },
        {
            event: { id: 3, name: 'Winter Music Festival', start_time: '2026-11-27T13:00:00Z', end_time: '2026-11-29T22:30:00Z' },
            rooms: Array.from({ length: 6 }, (_, i) => ({ floor_id: 6, floor_name: 'Festival Site', room_id: i + 27, room_name: `R${i + 27}`, max_occupancy: 4000 })),
            expectedPeak: 4832,
            expectedTime: '2026-11-28T18:15:00.000Z',
        },
    ];

    for (const b of benchmarks) {
        const roomSet = new Set(b.rooms.map(r => r.room_id));
        const res = calculateOccupancyPeaks({
            event: b.event,
            roomRows: b.rooms,
            attendanceRows: allRows.filter(r => roomSet.has(r.room_id)),
        });
        assert.equal(res.venue.peak.population, b.expectedPeak);
        assert.equal(res.venue.peak.timestamp, b.expectedTime);
    }
});
