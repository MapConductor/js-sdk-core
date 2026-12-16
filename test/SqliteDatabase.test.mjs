import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { BytesSource, SqliteDatabase } from '../dist/index.mjs';

/**
 * The reader must return exactly what SQLite itself returns.
 *
 * Each case builds a database with node:sqlite -- the real engine -- and
 * compares every row and every lookup against a SELECT on the same file. Small
 * pages force deep trees and long overflow chains, which a default 4 KiB page
 * and a handful of rows would never reach.
 */

function build(pageSize, statements) {
    const dir = mkdtempSync(join(tmpdir(), 'mc-sqlite-'));
    const path = join(dir, 'test.db');
    const db = new DatabaseSync(path);
    db.exec(`PRAGMA page_size = ${pageSize};`);
    statements(db);
    db.close();
    const bytes = new Uint8Array(readFileSync(path));
    const check = new DatabaseSync(path, { readOnly: true });
    return {
        bytes,
        sql: (query, ...params) => check.prepare(query).all(...params),
        done: () => {
            check.close();
            rmSync(dir, { recursive: true, force: true });
        },
    };
}

/** node:sqlite gives blobs as Uint8Array and integers as numbers; so does the reader. */
const normalize = (value) => (value instanceof Uint8Array ? Buffer.from(value).toString('hex') : value);
const normalizeRow = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, normalize(v)]));

/** Counts the reads, so a lookup can be held to a few pages rather than the whole file. */
class CountingSource extends BytesSource {
    reads = 0;
    async read(offset, length) {
        this.reads++;
        return super.read(offset, length);
    }
}

function random(seed) {
    return () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
    };
}

test('a tile table: every row, and every tile looked up by its unique key', async () => {
    const next = random(42);
    const fixture = build(512, (db) => {
        db.exec(`CREATE TABLE tiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            zoom_level INTEGER NOT NULL,
            tile_column INTEGER NOT NULL,
            tile_row INTEGER NOT NULL,
            tile_data BLOB NOT NULL,
            UNIQUE (zoom_level, tile_column, tile_row))`);
        const insert = db.prepare('INSERT INTO tiles (zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?)');
        db.exec('BEGIN');
        for (let z = 0; z <= 5; z++) {
            for (let x = 0; x < 2 ** z; x++) {
                for (let y = 0; y < 2 ** z; y++) {
                    if (next() < 0.3) continue;
                    // From empty to many overflow pages.
                    const size = Math.floor(next() ** 3 * 5000);
                    const data = new Uint8Array(size).map(() => Math.floor(next() * 256));
                    insert.run(z, x, y, data);
                }
            }
        }
        db.exec('COMMIT');
    });
    try {
        const source = new CountingSource(fixture.bytes);
        const db = await SqliteDatabase.open(source, { readAheadBytes: 512, cacheBytes: 0 });
        assert.deepEqual(db.table('TILES').indexes.map((i) => i.columns.map((c) => c.name)), [
            ['zoom_level', 'tile_column', 'tile_row'],
        ]);
        assert.equal(db.table('tiles').rowidColumn, 'id');

        const scanned = [];
        for await (const row of db.rows('tiles')) scanned.push(normalizeRow(row.values));
        assert.deepEqual(scanned, fixture.sql('SELECT * FROM tiles ORDER BY rowid').map(normalizeRow));

        for (let z = 0; z <= 5; z++) {
            for (let x = 0; x < 2 ** z; x++) {
                for (let y = 0; y < 2 ** z; y++) {
                    source.reads = 0;
                    const got = await db.lookup('tiles', { tile_row: y, zoom_level: z, tile_column: x });
                    const want = fixture.sql(
                        'SELECT * FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?',
                        z,
                        x,
                        y,
                    );
                    assert.deepEqual(got.map((r) => normalizeRow(r.values)), want.map(normalizeRow), `${z}/${x}/${y}`);
                    // An index walk plus a table walk plus the blob, not a scan.
                    assert.ok(source.reads < 40, `${z}/${x}/${y} took ${source.reads} reads`);
                }
            }
        }
        // A prefix of the key: a whole zoom level.
        for (let z = 0; z <= 5; z++) {
            const got = await db.lookup('tiles', { zoom_level: z });
            assert.deepEqual(
                got.map((r) => r.rowid),
                fixture.sql('SELECT id FROM tiles WHERE zoom_level = ? ORDER BY tile_column, tile_row', z).map((r) => r.id),
            );
        }
    } finally {
        fixture.done();
    }
});

test('every serial type, negative and 64-bit rowids, defaults of added columns', async () => {
    const fixture = build(1024, (db) => {
        db.exec('CREATE TABLE "odd ""name""" (k INTEGER PRIMARY KEY, v, w TEXT, [x y] REAL)');
        const insert = db.prepare('INSERT INTO "odd ""name""" VALUES (?, ?, ?, ?)');
        const values = [
            null, 0, 1, -1, 127, -128, 128, 32767, -32768, 32768, 8388607, -8388608, 8388608,
            2147483647, -2147483648, 2147483648, 140737488355327, -140737488355328, 140737488355328,
            Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, 0.5, -1e300, 'text', 'テキスト', '',
            'x'.repeat(3000), new Uint8Array([0, 1, 2]), new Uint8Array(0),
        ];
        let k = -5;
        for (const v of values) insert.run(k++ === 0 ? -9007199254740991 : k * 1000, v, String(v), 1.25);
        insert.run(9007199254740991, 'max rowid', null, null);
        db.exec(`ALTER TABLE "odd ""name""" ADD COLUMN added INTEGER DEFAULT -7`);
        db.exec(`ALTER TABLE "odd ""name""" ADD COLUMN said TEXT DEFAULT 'it''s'`);
        insert.run.call(db.prepare(`INSERT INTO "odd ""name""" VALUES (?, ?, ?, ?, ?, ?)`), 1, 'after', null, null, 3, 'z');
    });
    try {
        const db = await SqliteDatabase.open(new BytesSource(fixture.bytes));
        const scanned = [];
        for await (const row of db.rows('odd "name"')) scanned.push(normalizeRow(row.values));
        assert.deepEqual(scanned, fixture.sql('SELECT * FROM "odd ""name""" ORDER BY rowid').map(normalizeRow));
        for (const { k } of fixture.sql('SELECT k FROM "odd ""name"""')) {
            const row = await db.row('odd "name"', k);
            assert.equal(row.rowid, k);
        }
        assert.equal(await db.row('odd "name"', 424242), null);
    } finally {
        fixture.done();
    }
});

test('explicit, descending and multi-column indexes; a partial index is not used', async () => {
    const next = random(7);
    const fixture = build(512, (db) => {
        db.exec(`CREATE TABLE features (
            fid INTEGER PRIMARY KEY,
            name TEXT,
            kind TEXT,
            score REAL,
            code TEXT UNIQUE)`);
        db.exec('CREATE INDEX by_kind ON features (kind DESC, score)');
        db.exec('CREATE INDEX "by name" ON features ("name" COLLATE BINARY)');
        db.exec('CREATE INDEX only_some ON features (score) WHERE score > 0.5');
        const insert = db.prepare('INSERT INTO features (name, kind, score, code) VALUES (?, ?, ?, ?)');
        db.exec('BEGIN');
        for (let i = 0; i < 3000; i++) {
            const kind = ['road', 'river', 'rail', null, 'ええ'][Math.floor(next() * 5)];
            insert.run(`name ${Math.floor(next() * 300)} ${'p'.repeat(Math.floor(next() * 200))}`, kind, next(), `c${i}`);
        }
        db.exec('COMMIT');
    });
    try {
        const db = await SqliteDatabase.open(new BytesSource(fixture.bytes));
        assert.deepEqual(
            db.table('features').indexes.map((i) => i.name).sort(),
            ['by name', 'by_kind', 'sqlite_autoindex_features_1'],
        );
        for (const kind of ['road', 'river', 'rail', 'ええ', 'none']) {
            const got = await db.lookup('features', { kind });
            const want = fixture.sql('SELECT fid FROM features INDEXED BY by_kind WHERE kind = ? ORDER BY kind DESC, score', kind);
            assert.deepEqual(got.map((r) => r.rowid), want.map((r) => r.fid), kind);
        }
        for (const { name } of fixture.sql('SELECT DISTINCT name FROM features LIMIT 50')) {
            const got = await db.lookup('features', { name });
            const want = fixture.sql('SELECT fid FROM features WHERE name = ? ORDER BY fid', name);
            assert.deepEqual(got.map((r) => r.rowid).sort((a, b) => a - b), want.map((r) => r.fid));
        }
        const coded = await db.lookup('features', { code: 'c1234' });
        assert.deepEqual(coded.map((r) => r.values.code), ['c1234']);
        assert.deepEqual((await db.lookup('features', { fid: 17 })).map((r) => r.rowid), [17]);
        await assert.rejects(db.lookup('features', { score: 0.7 }), /no index/);
    } finally {
        fixture.done();
    }
});

test('a WAL database is read as of its last checkpoint', async () => {
    const fixture = build(4096, (db) => {
        db.exec('PRAGMA journal_mode = WAL');
        db.exec('CREATE TABLE t (a)');
        db.exec('INSERT INTO t VALUES (1), (2)');
    });
    try {
        const db = await SqliteDatabase.open(new BytesSource(fixture.bytes));
        assert.equal(db.header.wal, true);
        const values = [];
        for await (const row of db.rows('t')) values.push(row.values.a);
        assert.deepEqual(values, [1, 2]);
    } finally {
        fixture.done();
    }
});

test('a file that is not SQLite is refused', async () => {
    await assert.rejects(
        SqliteDatabase.open(new BytesSource(new TextEncoder().encode('PMTiles'.padEnd(200, '\0')))),
        /not a SQLite database/,
    );
});

test('the change counter goes up with every write, so it can key caches', async () => {
    const counters = [];
    for (const writes of [1, 2, 5]) {
        const fixture = build(4096, (db) => {
            db.exec('CREATE TABLE t (a)');
            for (let i = 1; i < writes; i++) db.exec(`INSERT INTO t VALUES (${i})`);
        });
        try {
            counters.push((await SqliteDatabase.open(new BytesSource(fixture.bytes))).header.changeCounter);
        } finally {
            fixture.done();
        }
    }
    assert.ok(counters[0] > 0 && counters[0] < counters[1] && counters[1] < counters[2], `${counters}`);
});
