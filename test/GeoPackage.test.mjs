import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

import { BytesSource, GeoPackage } from '../dist/index.mjs';

/**
 * GeoPackage tile pyramids seen through the XYZ grid.
 *
 * The fixtures are written with node:sqlite to the table definitions of the
 * GeoPackage standard (and the column spellings GDAL uses), so the reader is
 * held to the file layout, not to what this file's author expected.
 */

const HALF = 20037508.342789244;
const WORLD = 2 * HALF;

const SCHEMA = `
CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER NOT NULL PRIMARY KEY,
  organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
INSERT INTO gpkg_spatial_ref_sys VALUES
  ('WGS 84 / Pseudo-Mercator', 3857, 'EPSG', 3857, 'PROJCS["WGS 84 / Pseudo-Mercator"]', NULL),
  ('WGS 84 geodetic', 4326, 'EPSG', 4326, 'GEOGCS["WGS 84"]', NULL),
  ('a custom id for web mercator', 99, 'NONE', 99,
   'PROJCS["Popular Visualisation CRS / Mercator",GEOGCS["WGS 84"]]', NULL);
CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL,
  identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER,
  CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id));
CREATE TABLE gpkg_tile_matrix_set (table_name TEXT NOT NULL PRIMARY KEY, srs_id INTEGER NOT NULL,
  min_x DOUBLE NOT NULL, min_y DOUBLE NOT NULL, max_x DOUBLE NOT NULL, max_y DOUBLE NOT NULL);
CREATE TABLE gpkg_tile_matrix (table_name TEXT NOT NULL, zoom_level INTEGER NOT NULL,
  matrix_width INTEGER NOT NULL, matrix_height INTEGER NOT NULL, tile_width INTEGER NOT NULL,
  tile_height INTEGER NOT NULL, pixel_x_size DOUBLE NOT NULL, pixel_y_size DOUBLE NOT NULL,
  CONSTRAINT pk_ttm PRIMARY KEY (table_name, zoom_level));
`;

function tileTable(db, name) {
    db.exec(`CREATE TABLE "${name}" (id INTEGER PRIMARY KEY AUTOINCREMENT, zoom_level INTEGER NOT NULL,
      tile_column INTEGER NOT NULL, tile_row INTEGER NOT NULL, tile_data BLOB NOT NULL,
      UNIQUE (zoom_level, tile_column, tile_row))`);
}

function build(fill) {
    const dir = mkdtempSync(join(tmpdir(), 'mc-gpkg-'));
    const path = join(dir, 'test.gpkg');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA application_id = 1196444487');
    db.exec(SCHEMA);
    fill(db);
    db.close();
    const bytes = new Uint8Array(readFileSync(path));
    rmSync(dir, { recursive: true, force: true });
    return GeoPackage.open(new BytesSource(bytes));
}

const png = (label) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(label)]);
const text = (bytes) => new TextDecoder().decode(bytes.subarray(8));

test('a GoogleMapsCompatible pyramid: GeoPackage zoom, column and row are XYZ', async () => {
    const gp = await build((db) => {
        db.exec(`INSERT INTO gpkg_contents (table_name, data_type, identifier, min_x, min_y, max_x, max_y, srs_id)
          VALUES ('world', 'tiles', 'world', 15540000, 4250000, 15600000, 4300000, 3857)`);
        db.exec(`INSERT INTO gpkg_tile_matrix_set VALUES ('world', 3857, ${-HALF}, ${-HALF}, ${HALF}, ${HALF})`);
        tileTable(db, 'world');
        const matrix = db.prepare(`INSERT INTO gpkg_tile_matrix VALUES ('world', ?, ?, ?, 256, 256, ?, ?)`);
        const tile = db.prepare('INSERT INTO world (zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?)');
        for (let z = 0; z <= 3; z++) {
            const pixel = WORLD / 256 / 2 ** z;
            matrix.run(z, 2 ** z, 2 ** z, pixel, pixel);
            for (let x = 0; x < 2 ** z; x++) for (let y = 0; y < 2 ** z; y++) if ((x + y) % 2 === 0) tile.run(z, x, y, png(`${z}/${x}/${y}`));
        }
    });
    assert.deepEqual(gp.tileTables().map((c) => c.tableName), ['world']);
    const pyramid = await gp.tilePyramid('WORLD');
    assert.deepEqual(pyramid.zooms, [0, 1, 2, 3]);
    assert.equal(pyramid.format, 'png');
    assert.equal(pyramid.tileSize, 256);
    // The data's extent from gpkg_contents, not the whole-world matrix set.
    assert.ok(pyramid.bounds.west > 139 && pyramid.bounds.east < 141, JSON.stringify(pyramid.bounds));
    for (let z = 0; z <= 3; z++) {
        for (let x = 0; x < 2 ** z; x++) {
            for (let y = 0; y < 2 ** z; y++) {
                const tile = await pyramid.getTile(z, x, y);
                if ((x + y) % 2 === 0) assert.equal(text(tile), `${z}/${x}/${y}`);
                else assert.equal(tile, null);
            }
        }
    }
    assert.equal(await pyramid.getTile(4, 0, 0), null);
    assert.equal(await pyramid.getTile(2, 9, 0), null);
});

test('a pyramid fitted to its data: only the levels on the XYZ grid, at their offset', async () => {
    const gp = await build((db) => {
        // The set starts at XYZ column 5, row 3 of zoom 3 (span WORLD/8);
        // at zoom 1 that corner is not on a tile edge, so level 1 is left out.
        const span = WORLD / 8;
        const minX = -HALF + 5 * span;
        const maxY = HALF - 3 * span;
        db.exec(`INSERT INTO gpkg_contents (table_name, data_type, identifier, srs_id) VALUES ('fit', 'tiles', 'fit', 99)`);
        db.exec(`INSERT INTO gpkg_tile_matrix_set VALUES ('fit', 99, ${minX}, ${maxY - 2 * span}, ${minX + 2 * span}, ${maxY})`);
        tileTable(db, 'fit');
        const matrix = db.prepare(`INSERT INTO gpkg_tile_matrix VALUES ('fit', ?, ?, ?, 512, 512, ?, ?)`);
        // GeoPackage zooms 0..2 are XYZ 2..4 here: the numbering is the file's own.
        matrix.run(0, 1, 1, (2 * span) / 512, (2 * span) / 512);
        matrix.run(1, 2, 2, span / 512, span / 512);
        matrix.run(2, 4, 4, span / 2 / 512, span / 2 / 512);
        const tile = db.prepare('INSERT INTO fit (zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?)');
        tile.run(0, 0, 0, png('g0'));
        tile.run(1, 1, 0, png('g1 1 0'));
        tile.run(2, 3, 2, png('g2 3 2'));
    });
    const pyramid = await gp.tilePyramid();
    assert.deepEqual(pyramid.zooms, [3, 4]);
    assert.equal(pyramid.tileSize, 512);
    assert.equal(await pyramid.getTile(2, 2, 1), null);
    assert.equal(text(await pyramid.getTile(3, 6, 3)), 'g1 1 0');
    assert.equal(text(await pyramid.getTile(4, 13, 8)), 'g2 3 2');
    assert.equal(await pyramid.getTile(3, 4, 3), null);
});

test('vector tiles come back as plain MVT, gzip or not', async () => {
    const mvt = new Uint8Array([0x1a, 0x03, 0x78, 0x02, 0x01]);
    const gp = await build((db) => {
        db.exec(`INSERT INTO gpkg_contents (table_name, data_type, identifier, srs_id) VALUES ('vt', 'vector-tiles', 'vt', 3857)`);
        db.exec(`INSERT INTO gpkg_tile_matrix_set VALUES ('vt', 3857, ${-HALF}, ${-HALF}, ${HALF}, ${HALF})`);
        tileTable(db, 'vt');
        db.prepare(`INSERT INTO gpkg_tile_matrix VALUES ('vt', 0, 1, 1, 4096, 4096, ?, ?)`).run(WORLD / 4096, WORLD / 4096);
        db.prepare(`INSERT INTO gpkg_tile_matrix VALUES ('vt', 1, 2, 2, 4096, 4096, ?, ?)`).run(WORLD / 8192, WORLD / 8192);
        const tile = db.prepare('INSERT INTO vt (zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?)');
        tile.run(0, 0, 0, gzipSync(mvt));
        tile.run(1, 1, 1, mvt);
    });
    const pyramid = await gp.tilePyramid();
    assert.equal(pyramid.format, 'mvt');
    assert.deepEqual(await pyramid.getTile(0, 0, 0), mvt);
    assert.deepEqual(await pyramid.getTile(1, 1, 1), mvt);
});

test('tiles in another projection are refused, by name', async () => {
    const gp = await build((db) => {
        db.exec(`INSERT INTO gpkg_contents (table_name, data_type, identifier, srs_id) VALUES ('geo', 'tiles', 'geo', 4326)`);
        db.exec(`INSERT INTO gpkg_tile_matrix_set VALUES ('geo', 4326, -180, -90, 180, 90)`);
        tileTable(db, 'geo');
    });
    await assert.rejects(gp.tilePyramid(), /EPSG:4326.*only Web Mercator/);
    await assert.rejects(gp.tilePyramid('nope'), /no tile table named nope/);
});

test('a SQLite file without the GeoPackage tables is refused', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-gpkg-'));
    const path = join(dir, 'plain.db');
    const db = new DatabaseSync(path);
    db.exec('CREATE TABLE t (a)');
    db.close();
    const bytes = new Uint8Array(readFileSync(path));
    rmSync(dir, { recursive: true, force: true });
    await assert.rejects(GeoPackage.open(new BytesSource(bytes)), /not a GeoPackage/);
});
