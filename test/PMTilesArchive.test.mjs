import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';

import { BytesSource, FlatJson, PMTilesArchive, PMTilesCompression, PMTilesTileType } from '../dist/index.mjs';

// android-pmtiles の PMTilesArchiveTest / PMTilesV2Test、ios-pmtiles の同名テストと同じ組。

test('タイル ID は仕様どおり', () => {
    assert.equal(PMTilesArchive.zxyToTileId(0, 0, 0), 0);
    assert.equal(PMTilesArchive.zxyToTileId(1, 0, 0), 1);
    assert.equal(PMTilesArchive.zxyToTileId(1, 0, 1), 2);
    assert.equal(PMTilesArchive.zxyToTileId(1, 1, 1), 3);
    assert.equal(PMTilesArchive.zxyToTileId(1, 1, 0), 4);
    assert.equal(PMTilesArchive.zxyToTileId(2, 0, 0), 5);
    assert.equal(PMTilesArchive.zxyToTileId(12, 3423, 1763), 19078479);
});

test('z26 でも桁あふれしない', () => {
    const max = 2 ** 26 - 1;
    const first = PMTilesArchive.zxyToTileId(26, 0, 0);
    assert.equal(first, (2 ** 52 - 1) / 3);
    assert.equal(PMTilesArchive.zxyToTileId(26, max, 0), first + 2 ** 52 - 1);
});

test('tileIdToZxy は zxyToTileId の逆', () => {
    for (let z = 0; z <= 8; z++) {
        const n = 2 ** z;
        for (let x = 0; x < n; x += Math.max(1, Math.floor(n / 7))) {
            for (let y = 0; y < n; y += Math.max(1, Math.floor(n / 5))) {
                assert.deepEqual(PMTilesArchive.tileIdToZxy(PMTilesArchive.zxyToTileId(z, x, y)), { z, x, y });
            }
        }
    }
    const deep = PMTilesArchive.zxyToTileId(26, 2 ** 26 - 1, 12345);
    assert.deepEqual(PMTilesArchive.tileIdToZxy(deep), { z: 26, x: 2 ** 26 - 1, y: 12345 });
});

// -- v2: 仕様 (spec/v2/spec.md) どおりにバイト列を組んで読み戻す ----------------

test('v2: ルートだけのアーカイブを読み、header はメタデータから作る', async () => {
    const tiles = [[[0, 0, 0], 'world'], [[1, 1, 0], 'ne'], [[2, 3, 1], 'deep']];
    const bytes = v2Archive(
        '{"name":"t","format":"pbf","compression":"gzip","minzoom":"0","maxzoom":"2","bounds":"-10.5,20,30,40.25","center":"1,2,1"}',
        tiles.map(([zxy, text]) => [zxy, gzipSync(Buffer.from(text))]),
    );
    const archive = await PMTilesArchive.open(new BytesSource(bytes));
    const header = archive.header;
    assert.equal(header.specVersion, 2);
    assert.equal(header.tileType, PMTilesTileType.Mvt);
    assert.equal(header.tileCompression, PMTilesCompression.Gzip);
    assert.equal(header.minZoom, 0);
    assert.equal(header.maxZoom, 2);
    assert.equal(header.minLongitude, -10.5);
    assert.equal(header.maxLatitude, 40.25);
    assert.equal(header.centerZoom, 1);
    for (const [[z, x, y], text] of tiles) {
        assert.equal(Buffer.from(await archive.getTile(z, x, y)).toString(), text);
    }
    assert.equal(await archive.getTile(1, 0, 0), null);
    assert.equal(await archive.getTile(3, 0, 0), null); // maxzoom の外
    assert.equal((await archive.metadata())[0], '{');
});

test('v2: リーフの z より深いタイルはリーフディレクトリをたどって見つける', async () => {
    const root = [[[0, 0, 0], 'z0'], [[1, 0, 1], 'z1']];
    const leaves = [];
    for (const [lx, ly] of [[0, 0], [2, 3]]) {
        const leaf = [[[2, lx, ly], `2/${lx}/${ly}`]];
        for (const dx of [0, 1]) for (const dy of [0, 1]) leaf.push([[3, lx * 2 + dx, ly * 2 + dy], `3/${lx * 2 + dx}/${ly * 2 + dy}`]);
        leaves.push([[2, lx, ly], leaf.map(([zxy, t]) => [zxy, Buffer.from(t)])]);
    }
    const bytes = v2Archive(
        '{"format":"png","minzoom":0,"maxzoom":3,"bounds":[-180,-85,180,85]}',
        root.map(([zxy, t]) => [zxy, Buffer.from(t)]),
        leaves,
    );
    const archive = await PMTilesArchive.open(new BytesSource(bytes));
    const text = async (z, x, y) => {
        const tile = await archive.getTile(z, x, y);
        return tile === null ? null : Buffer.from(tile).toString();
    };
    assert.equal(archive.header.tileType, PMTilesTileType.Png);
    assert.equal(archive.header.tileCompression, PMTilesCompression.None);
    assert.equal(archive.header.minLongitude, -180);
    assert.equal(await text(1, 0, 1), 'z1');
    assert.equal(await text(2, 2, 3), '2/2/3');
    assert.equal(await text(3, 5, 7), '3/5/7');
    assert.equal(await text(3, 0, 1), '3/0/1');
    assert.equal(await text(3, 2, 2), null); // そのリーフ (2/1/1) が無い
    assert.equal(await text(2, 0, 1), null);
});

test('v1 は断る', async () => {
    const bytes = new Uint8Array(16);
    bytes.set([0x50, 0x4d, 1]);
    await assert.rejects(PMTilesArchive.open(new BytesSource(bytes)), {
        message: 'PMTiles version 1 is not supported; only versions 2 and 3 are',
    });
});

test('FlatJson は文字列・数・範囲を読む', () => {
    const json = new FlatJson('{"a":"x\\"y","n":12,"s":"3","b":"1, 2,3,4","c":[5,6.5,7],"o":{"n":99}}');
    assert.equal(json.string('a'), 'x\\"y');
    assert.equal(json.number('n'), 12);
    assert.equal(json.number('s'), 3);
    assert.deepEqual(json.numbers('b'), [1, 2, 3, 4]);
    assert.deepEqual(json.numbers('c'), [5, 6.5, 7]);
    assert.equal(json.string('missing'), null);
});

// -- v3: 実ファイルの全タイルを MBTiles の双子と突き合わせる ---------------------
// PMTILES_FIXTURE=<dir> に school.pmtiles と school-expected.txt（`z/x/y md5` の行）。

const fixtureDir = process.env.PMTILES_FIXTURE ?? '';
const hasFixture = fixtureDir !== '' && existsSync(`${fixtureDir}/school.pmtiles`);

test('v3: 実ファイルの全タイルが MBTiles と一致する', { skip: !hasFixture && 'set PMTILES_FIXTURE to run' }, async () => {
    const archive = await PMTilesArchive.open(new BytesSource(new Uint8Array(readFileSync(`${fixtureDir}/school.pmtiles`))));
    assert.equal(archive.header.specVersion, 3);
    assert.equal(archive.header.tileType, PMTilesTileType.Mvt);
    assert.equal(archive.header.tileCompression, PMTilesCompression.Gzip);
    const lines = readFileSync(`${fixtureDir}/school-expected.txt`, 'utf8').trim().split('\n');
    const expected = new Set();
    for (const line of lines) {
        const [zxy, hash] = line.split(' ');
        expected.add(zxy);
        const [z, x, y] = zxy.split('/').map(Number);
        const tile = await archive.getTile(z, x, y);
        assert.ok(tile, `missing ${zxy}`);
        assert.equal(createHash('md5').update(tile).digest('hex'), hash, zxy);
    }
    for (let z = 0; z <= Math.min(archive.header.maxZoom, 6); z++) {
        for (let x = 0; x < 2 ** z; x++) {
            for (let y = 0; y < 2 ** z; y++) {
                if (!expected.has(`${z}/${x}/${y}`)) assert.equal(await archive.getTile(z, x, y), null, `${z}/${x}/${y}`);
            }
        }
    }
});

function v2Archive(metadata, rootTiles, leaves = []) {
    const headerSection = 512_000;
    const body = [];
    let bodyLength = 0;
    const place = (bytes) => {
        const offset = headerSection + bodyLength;
        body.push(bytes);
        bodyLength += bytes.length;
        return offset;
    };
    const byZxy = (a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1] || a[0][2] - b[0][2];
    const rootEntries = [];
    for (const [zxy, data] of [...rootTiles].sort(byZxy)) rootEntries.push(entry(zxy, place(data), data.length, false));
    for (const [leafZxy, tiles] of [...leaves].sort(byZxy)) {
        const leafBytes = Buffer.concat([...tiles].sort(byZxy).map(([zxy, data]) => entry(zxy, place(data), data.length, false)));
        rootEntries.push(entry(leafZxy, place(leafBytes), leafBytes.length, true));
    }
    const meta = Buffer.from(metadata);
    const head = Buffer.concat([Buffer.from('PM'), le(2, 2), le(meta.length, 4), le(rootEntries.length, 2), meta, ...rootEntries]);
    const section = Buffer.alloc(headerSection);
    head.copy(section);
    return new Uint8Array(Buffer.concat([section, ...body]));
}

function entry([z, x, y], offset, length, leaf) {
    return Buffer.concat([Buffer.from([z | (leaf ? 0x80 : 0)]), le(x, 3), le(y, 3), le(offset, 6), le(length, 4)]);
}

function le(value, width) {
    const out = Buffer.alloc(width);
    for (let i = 0; i < width; i++) out[i] = Math.floor(value / 256 ** i) % 256;
    return out;
}
