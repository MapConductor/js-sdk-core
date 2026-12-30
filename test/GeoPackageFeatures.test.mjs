import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { BytesSource, GeoPackage, GeoPackageVectorTiles, decodeGeoPackageGeometry, geoPackageClickBox, geoPackageGeometryHit } from '../dist/index.mjs';

/**
 * GeoPackage feature tables: geometry blobs, the R-tree, reading by area,
 * and the vector tiles cut from them.
 *
 * The fixtures are written with node:sqlite, R-tree included (SQLite's own
 * rtree module, as GDAL and every other writer use it), and what the reader
 * finds is compared with what SQLite finds. The geometry blobs are written
 * here to the standard's layout, both byte orders, every envelope kind.
 *
 * android-geopackage の `GeoPackageFeaturesTest`、ios-geopackage の
 * `GeoPackageFeaturesTests` と 1 対 1 で対応する。
 */

const R = 6378137;

function seeded(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** WKB for a GeoJSON-shaped geometry, with `extra` dimensions (Z, M) written as 0. */
function wkb(geometry, { little = true, extra = 0, ewkb = false } = {}) {
    const parts = [];
    const u8 = (v) => parts.push(Uint8Array.of(v));
    const u32 = (v) => {
        const b = new Uint8Array(4);
        new DataView(b.buffer).setUint32(0, v, little);
        parts.push(b);
    };
    const f64 = (v) => {
        const b = new Uint8Array(8);
        new DataView(b.buffer).setFloat64(0, v, little);
        parts.push(b);
    };
    const codes = { Point: 1, LineString: 2, Polygon: 3, MultiPoint: 4, MultiLineString: 5, MultiPolygon: 6, GeometryCollection: 7 };
    const pos = ([x, y]) => {
        f64(x);
        f64(y);
        for (let i = 0; i < extra; i++) f64(0);
    };
    const write = (g) => {
        u8(little ? 1 : 0);
        let code = codes[g.type];
        if (ewkb) code = (code | (extra >= 1 ? 0x80000000 : 0) | (extra >= 2 ? 0x40000000 : 0)) >>> 0;
        else code += extra === 1 ? 1000 : extra === 2 ? 3000 : 0;
        u32(code);
        switch (g.type) {
            case 'Point':
                pos(g.coordinates);
                break;
            case 'LineString':
                u32(g.coordinates.length);
                g.coordinates.forEach(pos);
                break;
            case 'Polygon':
                u32(g.coordinates.length);
                for (const ring of g.coordinates) {
                    u32(ring.length);
                    ring.forEach(pos);
                }
                break;
            case 'MultiPoint':
                u32(g.coordinates.length);
                for (const c of g.coordinates) write({ type: 'Point', coordinates: c });
                break;
            case 'MultiLineString':
                u32(g.coordinates.length);
                for (const c of g.coordinates) write({ type: 'LineString', coordinates: c });
                break;
            case 'MultiPolygon':
                u32(g.coordinates.length);
                for (const c of g.coordinates) write({ type: 'Polygon', coordinates: c });
                break;
            case 'GeometryCollection':
                u32(g.geometries.length);
                g.geometries.forEach(write);
        }
    };
    write(geometry);
    return concat(parts);
}

function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

function positions(g) {
    if (g.type === 'Point') return [g.coordinates];
    if (g.type === 'GeometryCollection') return g.geometries.flatMap(positions);
    return g.coordinates.flat(g.type === 'MultiPolygon' ? 2 : g.type === 'LineString' || g.type === 'MultiPoint' ? 0 : 1);
}

function extentOf(g) {
    const ps = positions(g);
    return {
        minX: Math.min(...ps.map((p) => p[0])),
        maxX: Math.max(...ps.map((p) => p[0])),
        minY: Math.min(...ps.map((p) => p[1])),
        maxY: Math.max(...ps.map((p) => p[1])),
    };
}

/** A GeoPackage geometry blob: header, envelope of `envelopeKind`, WKB. */
function gpb(geometry, { srsId = 4326, envelopeKind = 1, littleHeader = true, empty = false, ...wkbOptions } = {}) {
    const doubles = [0, 4, 6, 6, 8][envelopeKind];
    const header = new Uint8Array(8 + doubles * 8);
    const view = new DataView(header.buffer);
    header[0] = 0x47;
    header[1] = 0x50;
    header[3] = (littleHeader ? 1 : 0) | (envelopeKind << 1) | (empty ? 0x10 : 0);
    view.setInt32(4, srsId, littleHeader);
    if (envelopeKind > 0 && geometry) {
        const e = extentOf(geometry);
        [e.minX, e.maxX, e.minY, e.maxY, 0, 0, 0, 0].slice(0, doubles).forEach((v, i) => view.setFloat64(8 + i * 8, v, littleHeader));
    }
    if (empty) return concat([header, wkb({ type: 'Point', coordinates: [NaN, NaN] }, wkbOptions)]);
    return concat([header, wkb(geometry, wkbOptions)]);
}

const SCHEMA = `
CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER NOT NULL PRIMARY KEY,
  organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
INSERT INTO gpkg_spatial_ref_sys VALUES
  ('WGS 84 / Pseudo-Mercator', 3857, 'EPSG', 3857, 'PROJCS["WGS 84 / Pseudo-Mercator"]', NULL),
  ('WGS 84 geodetic', 4326, 'EPSG', 4326, 'GEOGCS["WGS 84"]', NULL),
  ('JGD2011 / Japan Plane Rectangular CS IX', 6677, 'EPSG', 6677, 'PROJCS["JGD2011 / Japan Plane Rectangular CS IX"]', NULL),
  ('Undefined geographic SRS', 0, 'NONE', 0, 'undefined', NULL);
CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL,
  identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER);
CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL,
  geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL,
  CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name));
`;

/**
 * A feature table as GDAL writes one: `fid`, a geometry column, attributes,
 * and (with `index`) the R-tree with the triggers' contents written directly.
 */
function featureTable(db, name, rows, { srsId = 4326, column = 'geom', type = 'GEOMETRY', index = true, bounds } = {}) {
    db.exec(`CREATE TABLE "${name}" (fid INTEGER PRIMARY KEY AUTOINCREMENT, "${column}" BLOB, name TEXT,
      score REAL, n INTEGER, big INTEGER, flag BOOLEAN, raw BLOB)`);
    const insert = db.prepare(`INSERT INTO "${name}" ("${column}", name, score, n, big, flag, raw) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const row of rows) insert.run(row.blob, row.name ?? null, row.score ?? null, row.n ?? null, row.big ?? null, row.flag ?? null, row.raw ?? null);
    const b = bounds ?? [null, null, null, null];
    db.prepare('INSERT INTO gpkg_contents (table_name, data_type, identifier, min_x, min_y, max_x, max_y, srs_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(name, 'features', name, ...b, srsId);
    db.prepare('INSERT INTO gpkg_geometry_columns VALUES (?, ?, ?, ?, 0, 0)').run(name, column, type, srsId);
    if (!index) return;
    db.exec(`CREATE VIRTUAL TABLE "rtree_${name}_${column}" USING rtree(id, minx, maxx, miny, maxy)`);
    const add = db.prepare(`INSERT INTO "rtree_${name}_${column}" VALUES (?, ?, ?, ?, ?)`);
    for (const { fid, geometry } of rows.map((row, i) => ({ fid: i + 1, geometry: row.geometry }))) {
        if (!geometry) continue;
        const e = extentOf(geometry);
        add.run(fid, e.minX, e.maxX, e.minY, e.maxY);
    }
}

function build(fill, pageSize = 4096) {
    const dir = mkdtempSync(join(tmpdir(), 'mc-gpkg-f-'));
    const path = join(dir, 'test.gpkg');
    const db = new DatabaseSync(path);
    db.exec(`PRAGMA page_size = ${pageSize}`);
    db.exec('PRAGMA application_id = 1196444487');
    db.exec(SCHEMA);
    // One transaction: row by row, every insert would be a sync to disk.
    db.exec('BEGIN');
    fill(db);
    db.exec('COMMIT');
    return {
        db,
        async open() {
            const bytes = new Uint8Array(readFileSync(path));
            return GeoPackage.open(new BytesSource(bytes));
        },
        close() {
            db.close();
            rmSync(dir, { recursive: true, force: true });
        },
    };
}

/** A small MVT reader, enough to check what was written: layers, features, decoded commands. */
function readMvt(bytes) {
    let at = 0;
    const varint = (buf) => {
        let result = 0;
        let shift = 1;
        for (;;) {
            const b = buf.bytes[buf.at++];
            result += (b & 0x7f) * shift;
            if (b < 0x80) return result;
            shift *= 128;
        }
    };
    const fields = (bytes) => {
        const buf = { bytes, at: 0 };
        const out = [];
        while (buf.at < bytes.length) {
            const key = varint(buf);
            const field = Math.floor(key / 8);
            const wire = key % 8;
            if (wire === 0) out.push([field, varint(buf)]);
            else if (wire === 1) {
                out.push([field, new DataView(bytes.buffer, bytes.byteOffset + buf.at, 8).getFloat64(0, true)]);
                buf.at += 8;
            } else if (wire === 2) {
                const n = varint(buf);
                out.push([field, bytes.subarray(buf.at, buf.at + n)]);
                buf.at += n;
            } else throw new Error(`wire ${wire}`);
        }
        return out;
    };
    const packed = (bytes) => {
        const buf = { bytes, at: 0 };
        const out = [];
        while (buf.at < bytes.length) out.push(varint(buf));
        return out;
    };
    const unzig = (n) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);
    const text = (b) => new TextDecoder().decode(b);
    const layers = {};
    void at;
    for (const [field, value] of fields(bytes)) {
        if (field !== 3) continue;
        const layer = { features: [], keys: [], values: [], extent: 4096, version: 0 };
        const rawFeatures = [];
        for (const [f, v] of fields(value)) {
            if (f === 1) layer.name = text(v);
            else if (f === 2) rawFeatures.push(v);
            else if (f === 3) layer.keys.push(text(v));
            else if (f === 4) {
                const [[vf, vv]] = fields(v);
                layer.values.push(vf === 1 ? text(vv) : vf === 6 ? unzig(vv) : vf === 7 ? vv === 1 : vv);
            } else if (f === 5) layer.extent = v;
            else if (f === 15) layer.version = v;
        }
        for (const raw of rawFeatures) {
            const feature = { properties: {}, rings: [] };
            let tags = [];
            let commands = [];
            for (const [f, v] of fields(raw)) {
                if (f === 1) feature.id = v;
                else if (f === 2) tags = packed(v);
                else if (f === 3) feature.type = v;
                else if (f === 4) commands = packed(v);
            }
            for (let i = 0; i < tags.length; i += 2) feature.properties[layer.keys[tags[i]]] = layer.values[tags[i + 1]];
            let x = 0;
            let y = 0;
            let current = null;
            for (let i = 0; i < commands.length; ) {
                const id = commands[i] & 7;
                const count = commands[i] >> 3;
                i++;
                if (id === 7) continue;
                for (let k = 0; k < count; k++) {
                    x += unzig(commands[i++]);
                    y += unzig(commands[i++]);
                    if (id === 1) {
                        current = [];
                        feature.rings.push(current);
                    }
                    current.push([x, y]);
                }
            }
            layer.features.push(feature);
        }
        layers[layer.name] = layer;
    }
    return layers;
}

function ringArea(ring) {
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[(i + 1) % ring.length];
        sum += x1 * y2 - x2 * y1;
    }
    return sum / 2;
}

test('every geometry type, both byte orders, Z and M, every envelope kind', () => {
    const geometries = [
        { type: 'Point', coordinates: [139.7, 35.6] },
        { type: 'LineString', coordinates: [[0, 0], [1, 1], [2, 0]] },
        { type: 'Polygon', coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [1, 2], [2, 2], [1, 1]]] },
        { type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] },
        { type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]], [[2, 2], [3, 3], [4, 2]]] },
        { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] },
        {
            type: 'GeometryCollection',
            geometries: [{ type: 'Point', coordinates: [9, 9] }, { type: 'LineString', coordinates: [[0, 0], [-1, -1]] }],
        },
    ];
    for (const geometry of geometries) {
        for (const little of [true, false]) {
            for (const extra of [0, 1, 2]) {
                for (const ewkb of [false, true]) {
                    for (const envelopeKind of [0, 1, 2, 3, 4]) {
                        const blob = gpb(geometry, { little, littleHeader: !little, extra, ewkb, envelopeKind, srsId: 3857 });
                        const decoded = decodeGeoPackageGeometry(blob);
                        assert.deepEqual(decoded.geometry, geometry, `${geometry.type} ${little} ${extra} ${ewkb} ${envelopeKind}`);
                        assert.equal(decoded.srsId, 3857);
                        assert.deepEqual(decoded.envelope, extentOf(geometry));
                    }
                }
            }
        }
    }
    const empty = decodeGeoPackageGeometry(gpb(null, { empty: true, envelopeKind: 0 }));
    assert.equal(empty.geometry, null);
    // A curve, and something that is not a GeoPackage geometry at all.
    const curve = gpb({ type: 'Point', coordinates: [0, 0] }, { envelopeKind: 0 });
    new DataView(curve.buffer).setUint32(9, 8, true);
    assert.throws(() => decodeGeoPackageGeometry(curve), /curve/);
    assert.throws(() => decodeGeoPackageGeometry(Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9)), /GP header/);
});

test('the R-tree finds exactly what SQLite finds, through a deep tree', async () => {
    const next = seeded(11);
    const rows = [];
    for (let i = 0; i < 4000; i++) {
        const x = next() * 2 - 1;
        const y = next() * 2 - 1;
        const w = next() * 0.05;
        const geometry = next() < 0.5
            ? { type: 'Point', coordinates: [x, y] }
            : { type: 'LineString', coordinates: [[x, y], [x + w, y + w * next()]] };
        rows.push({ geometry, blob: gpb(geometry), name: `f${i}` });
    }
    // 1 KiB pages: a node holds about 40 boxes, so the tree is three levels deep.
    const fixture = build((db) => featureTable(db, 'things', rows), 1024);
    try {
        const gp = await fixture.open();
        const table = await gp.featureTable('things');
        assert.ok(table.spatialIndex);
        assert.ok(table.spatialIndex.depth >= 2, `depth ${table.spatialIndex.depth}`);
        // The guess from the root is good to an order of magnitude.
        assert.ok(table.estimatedCount > 400 && table.estimatedCount < 40000, `${table.estimatedCount}`);
        const query = fixture.db.prepare(
            'SELECT id FROM rtree_things_geom WHERE maxx >= ? AND minx <= ? AND maxy >= ? AND miny <= ? ORDER BY id',
        );
        for (let i = 0; i < 200; i++) {
            const minX = next() * 2 - 1;
            const minY = next() * 2 - 1;
            const size = next() * next() * 0.5;
            const box = { minX, maxX: minX + size, minY, maxY: minY + size };
            const got = (await table.spatialIndex.search(box)).sort((a, b) => a - b);
            const want = query.all(box.minX, box.maxX, box.minY, box.maxY).map((row) => Number(row.id));
            assert.deepEqual(got, want, JSON.stringify(box));
        }
    } finally {
        fixture.close();
    }
});

test('features by area: with and without an index, Web Mercator in degrees, attributes', async () => {
    const next = seeded(5);
    const rows4326 = [];
    const rows3857 = [];
    for (let i = 0; i < 600; i++) {
        const lon = 139 + next();
        const lat = 35 + next();
        const geometry = { type: 'Point', coordinates: [lon, lat] };
        const row = { name: `n${i}`, score: next(), n: -i, big: 2n ** 60n + BigInt(i), flag: i % 2, raw: Uint8Array.of(1) };
        rows4326.push({ ...row, geometry, blob: gpb(geometry) });
        const mercator = {
            type: 'Point',
            coordinates: [(lon * Math.PI * R) / 180, R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))],
        };
        rows3857.push({ ...row, geometry: mercator, blob: gpb(mercator, { srsId: 3857 }) });
    }
    const fixture = build((db) => {
        featureTable(db, 'indexed', rows4326, { type: 'POINT', bounds: [139, 35, 140, 36] });
        featureTable(db, 'plain', rows4326, { index: false });
        featureTable(db, 'mercator', rows3857, { srsId: 3857 });
        featureTable(db, 'grid', [], { srsId: 6677 });
        featureTable(db, 'undefined', rows4326.slice(0, 3), { srsId: 0, index: false });
    });
    try {
        const gp = await fixture.open();
        assert.deepEqual(gp.featureTables().map((c) => c.tableName), ['indexed', 'plain', 'mercator', 'grid', 'undefined']);
        const indexed = await gp.featureTable('INDEXED');
        const plain = await gp.featureTable('plain');
        const mercator = await gp.featureTable('mercator');
        assert.equal(plain.spatialIndex, null);
        assert.deepEqual(indexed.bounds, { west: 139, south: 35, east: 140, north: 36 });
        assert.deepEqual(indexed.attributeColumns.map((c) => c.name), ['name', 'score', 'n', 'big', 'flag', 'raw']);
        await assert.rejects(gp.featureTable('grid'), /Plane Rectangular CS IX \(EPSG:6677\)/);
        assert.equal((await (await gp.featureTable('undefined')).features()).length, 3);

        for (let i = 0; i < 40; i++) {
            const west = 139 + next() * 0.9;
            const south = 35 + next() * 0.9;
            const area = { west, south, east: west + next() * 0.2, north: south + next() * 0.2 };
            const want = rows4326
                .map((row, k) => ({ id: k + 1, c: row.geometry.coordinates }))
                .filter(({ c }) => c[0] >= area.west && c[0] <= area.east && c[1] >= area.south && c[1] <= area.north)
                .map(({ id }) => id);
            assert.deepEqual((await indexed.features(area)).map((f) => f.id), want);
            assert.deepEqual((await plain.features(area)).map((f) => f.id), want);
            const fromMercator = await mercator.features(area);
            // Rounding at the box's edge may move a point across it; nothing else may differ.
            assert.ok(Math.abs(fromMercator.length - want.length) <= 1, `${fromMercator.length} vs ${want.length}`);
            for (const feature of fromMercator) {
                const [lon, lat] = rows4326[feature.id - 1].geometry.coordinates;
                assert.ok(Math.abs(feature.geometry.coordinates[0] - lon) < 1e-9);
                assert.ok(Math.abs(feature.geometry.coordinates[1] - lat) < 1e-9);
            }
        }
        const [first] = await indexed.features({ west: 139, south: 35, east: 140, north: 36 });
        assert.deepEqual(first.properties, {
            name: 'n0',
            score: rows4326[0].score,
            n: 0,
            big: (2n ** 60n).toString(),
            flag: false,
        });
    } finally {
        fixture.close();
    }
});

test('vector tiles: clipped, wound, simplified, one layer per table, only the layers asked for', async () => {
    // One z10 tile around Tokyo, and geometry made to cross its edges.
    const z = 10;
    const x = 909;
    const y = 403;
    const lon = (u) => (u / 2 ** z) * 360 - 180;
    const lat = (v) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / 2 ** z))) * 180) / Math.PI;
    const at = (fx, fy) => [lon(x + fx), lat(y + fy)];
    // The two windings: the tiler has to make shells positive and holes
    // negative in tile units whichever way the file wound them.
    const square = (a, b) => [at(a, a), at(a, b), at(b, b), at(b, a), at(a, a)];
    const otherWay = (a, b) => [at(a, a), at(b, a), at(b, b), at(a, b), at(a, a)];
    const lines = [
        { type: 'LineString', coordinates: [at(-0.5, 0.5), at(1.5, 0.5)] },
        // In and out of the tile twice.
        { type: 'LineString', coordinates: [at(0.5, -0.5), at(0.5, 0.5), at(0.5, 1.5), at(0.6, 1.5), at(0.6, 0.5), at(0.6, -0.5)] },
        // Nowhere near.
        { type: 'LineString', coordinates: [at(3, 3), at(4, 4)] },
        // A dense line that simplifies to its ends.
        { type: 'LineString', coordinates: Array.from({ length: 200 }, (_, i) => at(0.1 + i * 0.004, 0.25)) },
    ];
    const polygons = [
        // Bigger than the tile, with a hole wound the same way as its shell.
        { type: 'Polygon', coordinates: [square(-1, 2), square(0.25, 0.75)] },
        // Wound the other way.
        { type: 'Polygon', coordinates: [otherWay(0.1, 0.2)] },
        // Collapses to nothing at this zoom.
        { type: 'Polygon', coordinates: [[at(0.5, 0.5), at(0.50001, 0.5), at(0.50001, 0.50001), at(0.5, 0.5)]] },
    ];
    const points = [
        { type: 'Point', coordinates: at(0.5, 0.5) },
        { type: 'Point', coordinates: at(1.01, 0.5) }, // in the buffer
        { type: 'Point', coordinates: at(1.5, 0.5) }, // out
        { type: 'MultiPoint', coordinates: [at(0.2, 0.2), at(5, 5)] },
    ];
    const rowsOf = (gs) => gs.map((geometry, i) => ({ geometry, blob: gpb(geometry), name: `g${i}`, n: i, flag: 1, score: 0.5 }));
    const fixture = build((db) => {
        featureTable(db, 'lines', rowsOf(lines));
        featureTable(db, 'polygons', rowsOf(polygons));
        featureTable(db, 'points', rowsOf(points));
        featureTable(db, 'grid', [], { srsId: 6677 });
    });
    try {
        const gp = await fixture.open();
        const tiles = await GeoPackageVectorTiles.open(gp);
        assert.deepEqual(tiles.layerNames, ['lines', 'polygons', 'points']);
        assert.deepEqual(tiles.skipped.map((s) => s.tableName), ['grid']);
        assert.equal(tiles.minZoom, 0);
        const layers = readMvt(await tiles.getTile(z, x, y));
        assert.deepEqual(Object.keys(layers).sort(), ['lines', 'points', 'polygons']);
        for (const layer of Object.values(layers)) {
            assert.equal(layer.version, 2);
            assert.equal(layer.extent, 4096);
        }

        const lineFeatures = layers.lines.features;
        assert.deepEqual(lineFeatures.map((f) => f.id), [1, 2, 4]);
        assert.deepEqual(lineFeatures[0].rings, [[[-256, 2048], [4352, 2048]]]);
        // Straight, so simplified to its ends.
        assert.deepEqual(lineFeatures[1].rings, [
            [[2048, -256], [2048, 4352]],
            [[2458, 4352], [2458, -256]],
        ]);
        assert.deepEqual(lineFeatures[2].rings, [[[410, 1024], [3670, 1024]]]);
        assert.deepEqual(lineFeatures[0].properties, { name: 'g0', score: 0.5, n: 0, flag: true });

        const [big, small] = layers.polygons.features;
        assert.equal(layers.polygons.features.length, 2);
        assert.equal(big.type, 3);
        // The shell cut to the buffer, positive; the hole negative.
        assert.equal(ringArea(big.rings[0]), (4096 + 512) ** 2);
        assert.equal(ringArea(big.rings[1]), -(2048 ** 2));
        assert.ok(ringArea(small.rings[0]) > 0);

        assert.deepEqual(layers.points.features.map((f) => [f.id, f.rings]), [
            [1, [[[2048, 2048]]]],
            [2, [[[4137, 2048]]]],
            [4, [[[819, 819]]]],
        ]);

        // Only the layers asked for; a tile with nothing is empty.
        assert.deepEqual(Object.keys(readMvt(await tiles.getTile(z, x, y, { layers: ['POINTS'] }))), ['points']);
        assert.equal((await tiles.getTile(z, x + 10, y)).length, 0);
    } finally {
        fixture.close();
    }
});

test('a dense table is left out of zooms where a tile would need too many of its rows', async () => {
    const next = seeded(3);
    const rows = [];
    for (let i = 0; i < 20000; i++) {
        const geometry = { type: 'Point', coordinates: [139 + next() * 0.01, 35 + next() * 0.01] };
        rows.push({ geometry, blob: gpb(geometry) });
    }
    const fixture = build((db) => {
        featureTable(db, 'dense', rows, { bounds: [139, 35, 139.01, 35.01] });
        db.exec('CREATE TABLE gpkg_ogr_contents (table_name TEXT NOT NULL PRIMARY KEY, feature_count INTEGER DEFAULT NULL)');
        db.exec("INSERT INTO gpkg_ogr_contents VALUES ('dense', 20000)");
    });
    try {
        const gp = await fixture.open();
        const tiles = await GeoPackageVectorTiles.open(gp);
        assert.equal(tiles.tables[0].estimatedCount, 20000);
        // 0.01° is about a z15 tile: 20000 points fit 16384 a tile once they span two.
        const min = tiles.minZoomOf('dense');
        assert.ok(min >= 14 && min <= 16, `${min}`);
        const tileOf = (zoom) => [zoom, Math.floor(((139.005 + 180) / 360) * 2 ** zoom), Math.floor(((1 - Math.log(Math.tan((35.005 * Math.PI) / 180) + 1 / Math.cos((35.005 * Math.PI) / 180)) / Math.PI) / 2) * 2 ** zoom)];
        assert.equal((await tiles.getTile(...tileOf(min - 1))).length, 0);
        assert.ok((await tiles.getTile(...tileOf(min))).length > 0);
    } finally {
        fixture.close();
    }
});

test('a click: what it hits on screen, and the features at a point', async () => {
    // Zoom 16 near Tokyo: 1 px is about 0.0000215 degrees of longitude.
    const z = 16;
    const px = 360 / (256 * 2 ** z);
    const square = (x, y, d) => [[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]];
    const polygon = { type: 'Polygon', coordinates: [square(139.7, 35.68, 0.001), square(139.7, 35.68, 0.0003)] };
    const line = { type: 'LineString', coordinates: [[139.71, 35.68], [139.712, 35.68]] };
    const point = { type: 'Point', coordinates: [139.72, 35.68] };
    // Inside the polygon, not in its hole; near the outline counts, from outside too.
    assert.equal(geoPackageGeometryHit(polygon, 139.7006, 35.68, z, 8), true);
    assert.equal(geoPackageGeometryHit(polygon, 139.7, 35.68, z, 8), false);
    assert.equal(geoPackageGeometryHit(polygon, 139.701 + 5 * px, 35.68, z, 8), true);
    assert.equal(geoPackageGeometryHit(polygon, 139.701 + 12 * px, 35.68, z, 8), false);
    // Lines and points: within the tolerance, in screen pixels.
    assert.equal(geoPackageGeometryHit(line, 139.711, 35.68 + 6 * px * 0.81, z, 8), true);
    assert.equal(geoPackageGeometryHit(line, 139.711, 35.68 + 12 * px, z, 8), false);
    assert.equal(geoPackageGeometryHit(point, 139.72 + 7 * px, 35.68, z, 8), true);
    assert.equal(geoPackageGeometryHit(point, 139.72 + 9 * px, 35.68, z, 8), false);
    // The same distance in degrees is further on screen at a higher zoom.
    assert.equal(geoPackageGeometryHit(point, 139.72 + 7 * px, 35.68, z + 1, 8), false);
    assert.equal(geoPackageGeometryHit({ type: 'GeometryCollection', geometries: [line, point] }, 139.72, 35.68, z, 8), true);
    const box = geoPackageClickBox(139.72, 35.68, z, 8);
    assert.ok(Math.abs(box.east - box.west - 16 * px) < 1e-12 && box.north > 35.68 && box.south < 35.68);

    const rows = [polygon, line, point, { type: 'Point', coordinates: [139.72 + 3 * px, 35.68] }]
        .map((geometry, i) => ({ geometry, blob: gpb(geometry), name: `f${i + 1}` }));
    const fixture = build((db) => {
        featureTable(db, 'indexed', rows);
        featureTable(db, 'plain', rows, { index: false });
    });
    try {
        const gp = await fixture.open();
        for (const name of ['indexed', 'plain']) {
            const table = await gp.featureTable(name);
            assert.deepEqual((await table.featuresAt(139.7006, 35.68, z, 8)).map((f) => f.properties.name), ['f1']);
            assert.deepEqual((await table.featuresAt(139.7, 35.68, z, 8)).map((f) => f.id), []);
            // Two points close together: both, in row order (the last is drawn on top).
            assert.deepEqual((await table.featuresAt(139.72 + px, 35.68, z, 8)).map((f) => f.id), [3, 4]);
            assert.deepEqual((await table.featuresAt(139.711, 35.68, z, 8)).map((f) => f.id), [2]);
        }
    } finally {
        fixture.close();
    }
});

test('real GeoPackages: every R-tree search agrees with SQLite', { skip: !process.env.GEOPACKAGE_FIXTURE }, async () => {
    const dir = process.env.GEOPACKAGE_FIXTURE;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.gpkg'))) {
        const path = join(dir, file);
        const db = new DatabaseSync(path, { readOnly: true });
        const gp = await GeoPackage.open(new BytesSource(new Uint8Array(readFileSync(path))));
        for (const content of gp.featureTables()) {
            let table;
            try {
                table = await gp.featureTable(content.tableName);
            } catch {
                continue;
            }
            if (!table.spatialIndex) continue;
            const name = `rtree_${content.tableName}_${table.geometryColumn.columnName}`;
            const extent = db.prepare(`SELECT min(minx) a, max(maxx) b, min(miny) c, max(maxy) d FROM "${name}"`).get();
            const query = db.prepare(`SELECT id FROM "${name}" WHERE maxx >= ? AND minx <= ? AND maxy >= ? AND miny <= ? ORDER BY id`);
            const next = seeded(content.tableName.length);
            for (let i = 0; i < 50; i++) {
                const minX = extent.a + (extent.b - extent.a) * next();
                const minY = extent.c + (extent.d - extent.c) * next();
                const box = { minX, maxX: minX + (extent.b - extent.a) * next() * 0.2, minY, maxY: minY + (extent.d - extent.c) * next() * 0.2 };
                const got = (await table.spatialIndex.search(box)).sort((a, b) => a - b);
                assert.deepEqual(got, query.all(box.minX, box.maxX, box.minY, box.maxY).map((r) => Number(r.id)), `${file} ${content.tableName}`);
            }
            const sample = await table.features(table.bounds ?? undefined);
            assert.ok(sample.length > 0, `${file} ${content.tableName}`);
        }
        db.close();
    }
});
