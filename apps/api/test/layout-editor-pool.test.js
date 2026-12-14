import test from 'node:test';
import assert from 'node:assert/strict';
import layoutEditorRouter from '../routes/layout-editor.js';

function getRouteHandler(router, method, path) {
    const layer = router.stack.find(
        (l) => l.route && l.route.path === path && l.route.methods[method]
    );
    assert.ok(layer, `Expected ${method.toUpperCase()} ${path} route`);
    return layer.route.stack[0].handle;
}

function createMockRes() {
    return {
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
        end() {
            return this;
        },
    };
}

/**
 * Simulates a constrained pg.Pool with `maxConnections`.
 * Both `pool.connect()` and `pool.query()` acquire a slot from the same pool,
 * so calling `pool.query()` while holding the last checked-out client deadlocks.
 */
function createConstrainedPool(maxConnections, queryImpl) {
    let checkedOut = 0;
    let peakCheckedOut = 0;
    const waiters = [];
    const events = [];

    function acquire() {
        return new Promise((resolve) => {
            const grant = () => {
                checkedOut++;
                if (checkedOut > peakCheckedOut) peakCheckedOut = checkedOut;
                resolve();
            };
            if (checkedOut < maxConnections) grant();
            else waiters.push(grant);
        });
    }

    function releaseSlot() {
        checkedOut--;
        const next = waiters.shift();
        if (next) next();
    }

    return {
        events,
        getStats: () => ({ checkedOut, peakCheckedOut }),
        async connect() {
            await acquire();
            let released = false;
            events.push('connect');
            return {
                async query(sql, params) {
                    events.push(`client:${sql.trim().split(/\s+/)[0]}`);
                    return queryImpl(sql, params);
                },
                release() {
                    if (released) return;
                    released = true;
                    events.push('release');
                    releaseSlot();
                },
            };
        },
        async query(sql, params) {
            await acquire();
            events.push(`pool:${sql.trim().split(/\s+/)[0]}`);
            try {
                return await queryImpl(sql, params);
            } finally {
                releaseSlot();
            }
        },
    };
}

function withTimeout(promise, ms, label) {
    let timer;
    return Promise.race([
        promise.finally(() => clearTimeout(timer)),
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Timeout (${ms}ms): possible pool exhaustion in ${label}`)), ms);
        }),
    ]);
}

function createLayoutQueryHandler() {
    return async (sql, params) => {
        if (sql.includes('SELECT 1 FROM events WHERE LOWER(name)')) return { rows: [] };
        if (sql.includes('SELECT 1 FROM events e WHERE e.id = $3')) return { rows: [{ '?column?': 1 }] };
        if (sql.startsWith('BEGIN') || sql.startsWith('COMMIT') || sql.startsWith('ROLLBACK')) return { rows: [] };
        if (sql.includes('INSERT INTO events')) return { rows: [{ id: 42 }] };
        if (sql.includes('INSERT INTO eventpermissions')) return { rows: [] };
        if (sql.includes('UPDATE events SET')) return { rows: [] };
        if (sql.includes('SELECT id, name FROM floors')) return { rows: [{ id: 1, name: 'Ground' }] };
        if (sql.includes('SELECT id, name FROM rooms')) return { rows: [{ id: 10, name: 'Lobby' }] };
        if (sql.includes('UPDATE rooms SET shape')) return { rows: [] };
        if (sql.includes('INSERT INTO rooms')) return { rows: [] };
        if (sql.includes('SELECT e.id::int AS id')) {
            return {
                rows: [{
                    id: Number(params[0]),
                    title: 'Updated Event',
                    date: '2026-11-27',
                    start_time: '2026-11-27T00:00:00.000Z',
                    end_time: '2026-11-28T00:00:00.000Z',
                }],
            };
        }
        if (sql.includes('SELECT f.name AS floor, r.name AS room')) {
            return {
                rows: [{ floor: 'Ground', room: 'Lobby', shape: 'M 0 0 L 10 0 L 10 10 Z' }],
            };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
    };
}

test('M20: POST / releases transaction client before post-commit pool queries (maxConnections=1)', async () => {
    const pool = createConstrainedPool(1, createLayoutQueryHandler());
    const router = layoutEditorRouter(pool);
    const handler = getRouteHandler(router, 'post', '/');

    const req = {
        session: { userId: 7 },
        body: {
            title: 'New Expo',
            date: '2026-11-27',
            layout: { Ground: [{ name: 'Lobby', svgpath: 'M 0 0 L 10 0 L 10 10 Z' }] },
        },
    };
    const res = createMockRes();

    await withTimeout(handler(req, res), 250, 'POST /');

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.id, 42);
    assert.equal(pool.getStats().checkedOut, 0);
    const releaseIdx = pool.events.indexOf('release');
    const postCommitPoolIdx = pool.events.findIndex((e) => e.startsWith('pool:'));
    assert.ok(releaseIdx !== -1 && postCommitPoolIdx !== -1 && releaseIdx < postCommitPoolIdx);
});

test('M20: concurrent PUT /:id saves do not exhaust a constrained pool (6 saves, maxConnections=2)', async () => {
    const pool = createConstrainedPool(2, createLayoutQueryHandler());
    const router = layoutEditorRouter(pool);
    const handler = getRouteHandler(router, 'put', '/:id');

    const saves = Array.from({ length: 6 }, (_, idx) => {
        const req = {
            params: { id: String(idx + 1) },
            session: { userId: 7 },
            body: {
                title: `Updated Event ${idx + 1}`,
                date: '2026-11-27',
                layout: { Ground: [{ name: 'Lobby', svgpath: 'M 0 0 L 10 0 L 10 10 Z' }] },
            },
        };
        const res = createMockRes();
        return handler(req, res).then(() => res);
    });

    const results = await withTimeout(Promise.all(saves), 400, 'concurrent PUT /:id');

    for (const res of results) {
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body.layout, { Ground: [{ name: 'Lobby', svgpath: 'M 0 0 L 10 0 L 10 10 Z' }] });
    }
    assert.equal(pool.getStats().checkedOut, 0);
});

test('M20: PUT /:id rolls back and releases client on FK violation (23503)', async () => {
    const pool = createConstrainedPool(1, async (sql) => {
        if (sql.includes('SELECT 1 FROM events e WHERE e.id = $3')) return { rows: [{ '?column?': 1 }] };
        if (sql.includes('SELECT 1 FROM events WHERE LOWER(name)')) return { rows: [] };
        if (sql.startsWith('BEGIN') || sql.startsWith('ROLLBACK')) return { rows: [] };
        if (sql.includes('UPDATE events SET')) return { rows: [] };
        if (sql.includes('SELECT id, name FROM floors')) return { rows: [{ id: 1, name: 'Ground' }] };
        if (sql.includes('SELECT id, name FROM rooms')) return { rows: [{ id: 10, name: 'OldRoom' }] };
        if (sql.includes('INSERT INTO rooms')) return { rows: [] };
        if (sql.includes('DELETE FROM rooms')) {
            const err = new Error('fk violation');
            err.code = '23503';
            throw err;
        }
        throw new Error(`Unexpected SQL: ${sql}`);
    });
    const router = layoutEditorRouter(pool);
    const handler = getRouteHandler(router, 'put', '/:id');

    const req = {
        params: { id: '5' },
        session: { userId: 7 },
        body: {
            layout: { Ground: [{ name: 'RenamedRoom', svgpath: 'M 0 0 L 10 0 L 10 10 Z' }] },
        },
    };
    const res = createMockRes();

    await withTimeout(handler(req, res), 250, 'PUT /:id rollback');

    assert.equal(res.statusCode, 409);
    assert.ok(pool.events.includes('client:ROLLBACK'));
    assert.equal(pool.getStats().checkedOut, 0);
});
