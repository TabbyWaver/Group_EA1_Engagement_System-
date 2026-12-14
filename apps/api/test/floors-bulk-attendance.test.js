import test from 'node:test';
import assert from 'node:assert/strict';
import floorsRouter from '../routes/floors.js';

function getRouteHandler(router, method, path) {
    const layer = router.stack.find(
        (l) => l.route && l.route.path === path && l.route.methods[method]
    );
    assert.ok(layer, `Expected ${method.toUpperCase()} ${path} route`);
    return layer.route.stack[0].handle;
}

function createMockRes() {
    const res = {
        statusCode: 200,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
    return res;
}

test('M17: GET /floors/:id/rooms retrieves attendance in bulk instead of N+1 per-room queries', async () => {
    const queries = [];
    const mockRooms = [
        { id: '101', name: 'Lobby', shape: 'M 0 0 L 10 0 Z', max_occupancy: 50, permissions: 'view' },
        { id: '102', name: 'Hall A', shape: 'M 0 0 L 20 0 Z', max_occupancy: 120, permissions: 'view' },
        { id: '103', name: 'Hall B', shape: 'M 0 0 L 20 0 Z', max_occupancy: 100, permissions: 'view' },
        { id: '104', name: 'Studio', shape: 'M 0 0 L 15 0 Z', max_occupancy: 40, permissions: 'view' },
        { id: '105', name: 'Lounge', shape: 'M 0 0 L 15 0 Z', max_occupancy: 30, permissions: 'view' },
    ];
    const mockAttendance = [
        { room_id: '101', time: '2026-11-27T10:00:00.000Z', population: '12' },
        { room_id: '101', time: '2026-11-27T10:05:00.000Z', population: '18' },
        { room_id: '103', time: '2026-11-27T10:00:00.000Z', population: '45' },
    ];

    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (sql.includes('FROM floors f')) {
                return { rows: mockRooms.map((r) => ({ ...r })) };
            }
            if (sql.includes('FROM attendance a')) {
                if (Array.isArray(params?.[0])) {
                    const idSet = new Set(params[0].map(String));
                    return {
                        rows: mockAttendance.filter((row) => idSet.has(String(row.room_id))),
                    };
                }
                return {
                    rows: mockAttendance
                        .filter((row) => String(row.room_id) === String(params?.[0]))
                        .map(({ time, population }) => ({ time, population })),
                };
            }
            throw new Error(`Unexpected SQL: ${sql}`);
        },
    };

    const router = floorsRouter(pool);
    const handler = getRouteHandler(router, 'get', '/:id/rooms');
    const req = { params: { id: '10' }, session: { userId: 7 } };
    const res = createMockRes();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    // Bulk retrieval: 1 query for rooms + 1 query for attendance = 2 total (not 1 + 5 = 6).
    assert.equal(queries.length, 2, `Expected 2 queries, got ${queries.length}`);
    assert.equal(res.body.length, 5);
    assert.deepEqual(res.body[0].occupancy, [
        { time: '2026-11-27T10:00:00.000Z', population: '12' },
        { time: '2026-11-27T10:05:00.000Z', population: '18' },
    ]);
    assert.deepEqual(res.body[1].occupancy, []);
    assert.deepEqual(res.body[2].occupancy, [
        { time: '2026-11-27T10:00:00.000Z', population: '45' },
    ]);
});

test('M17: GET /floors/:id/rooms skips attendance query when floor has no rooms', async () => {
    const queries = [];
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            return { rows: [] };
        },
    };

    const router = floorsRouter(pool);
    const handler = getRouteHandler(router, 'get', '/:id/rooms');
    const req = { params: { id: '99' }, session: { userId: 7 } };
    const res = createMockRes();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
    assert.equal(queries.length, 1);
});
