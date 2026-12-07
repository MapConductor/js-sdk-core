import { PMTilesCompression, PMTilesTileType, type PMTilesHeader } from './PMTilesHeader';

/**
 * PMTiles spec version 2 (https://github.com/protomaps/PMTiles/blob/main/spec/v2/spec.md).
 *
 * Deprecated by version 3 but still found in the wild. Read only: nothing here
 * writes it. The differences from v3 that matter to a reader:
 *
 *  - The header is `"PM"`, a 2-byte version, a 4-byte metadata length and a
 *    2-byte root entry count, then the metadata JSON, then the root directory
 *    -- all in the first 512,000 bytes. Integers are little-endian.
 *  - There is no binary header of zooms, bounds, tile type or compression:
 *    they live in the metadata JSON, which v2 requires to carry `bounds`,
 *    `minzoom` and `maxzoom`. Type and compression come from the MBTiles-style
 *    `format` and `compression` keys when present.
 *  - A directory is a run of 17-byte entries (z 1, x 3, y 3, offset 6,
 *    length 4), sorted by z, x, y. The top bit of z marks a leaf directory
 *    rather than a tile. Leaf entries come after tile entries and share one
 *    z. Offsets are absolute positions in the archive.
 *  - Nothing is compressed but the tiles.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesV2` are the same code.
 *
 * @internal
 */
export const PMTilesV2 = {
    /** The fixed header section; the root directory is inside it. */
    HEADER_SECTION_BYTES: 512_000,

    /** True when `bytes` start like a v1 or v2 archive (and not like v3). */
    recognises(bytes: Uint8Array): boolean {
        return bytes.length >= PREFIX_BYTES && bytes[0] === 0x50 && bytes[1] === 0x4d && [1, 2].includes(uLE(bytes, 2, 2));
    },

    version(bytes: Uint8Array): number {
        return uLE(bytes, 2, 2);
    },

    /** How many bytes from the start hold the metadata and the root directory. */
    prefixLength(bytes: Uint8Array): number {
        const end = PREFIX_BYTES + uLE(bytes, 4, 4) + uLE(bytes, 8, 2) * ENTRY_BYTES;
        if (end > PMTilesV2.HEADER_SECTION_BYTES) {
            throw new Error(`PMTiles v2 header section overruns ${PMTilesV2.HEADER_SECTION_BYTES} bytes`);
        }
        return end;
    },

    /** Reads `bytes`, which hold at least {@link prefixLength} bytes from the start. */
    open(bytes: Uint8Array): { header: PMTilesHeader; metadata: string; root: V2Directory } {
        const version = PMTilesV2.version(bytes);
        if (version !== 2) throw new Error(`PMTiles version ${version} is not supported; only versions 2 and 3 are`);
        const metadataLength = uLE(bytes, 4, 4);
        const rootEntries = uLE(bytes, 8, 2);
        const end = PMTilesV2.prefixLength(bytes);
        if (bytes.length < end) throw new Error('PMTiles v2 header section is cut short');
        const metadata = new TextDecoder().decode(bytes.subarray(PREFIX_BYTES, PREFIX_BYTES + metadataLength));
        const root = V2Directory.parse(bytes, PREFIX_BYTES + metadataLength, rootEntries);
        return { header: v2Header(metadata, root, metadataLength, rootEntries), metadata, root };
    },
};

const PREFIX_BYTES = 10;
const ENTRY_BYTES = 17;
const MAX_ZOOM = 26;

function v2Header(metadata: string, root: V2Directory, metadataLength: number, rootEntries: number): PMTilesHeader {
    const json = new FlatJson(metadata);
    const tileType =
        ({ pbf: PMTilesTileType.Mvt, mvt: PMTilesTileType.Mvt, png: PMTilesTileType.Png, jpg: PMTilesTileType.Jpeg,
            jpeg: PMTilesTileType.Jpeg, webp: PMTilesTileType.Webp, avif: PMTilesTileType.Avif } as Record<string, number>)[
            json.string('format')?.toLowerCase() ?? ''
        ] ?? PMTilesTileType.Unknown;
    // MBTiles practice: vector tiles are gzipped unless said otherwise.
    // Decompression looks for the gzip magic first, so a wrong guess costs
    // nothing.
    const tileCompression =
        ({ gzip: PMTilesCompression.Gzip, none: PMTilesCompression.None, br: PMTilesCompression.Brotli,
            brotli: PMTilesCompression.Brotli, zstd: PMTilesCompression.Zstd } as Record<string, number>)[
            json.string('compression')?.toLowerCase() ?? ''
        ] ??
        (tileType === PMTilesTileType.Mvt || tileType === PMTilesTileType.Unknown
            ? PMTilesCompression.Gzip
            : PMTilesCompression.None);
    const bounds = json.numbers('bounds');
    const center = json.numbers('center');
    const minZoom = trunc(json.number('minzoom')) ?? root.lowestZoom() ?? 0;
    const maxZoom = trunc(json.number('maxzoom')) ?? MAX_ZOOM;
    const west = bounds?.[0] ?? -180;
    const south = bounds?.[1] ?? -85.05112878;
    const east = bounds?.[2] ?? 180;
    const north = bounds?.[3] ?? 85.05112878;
    return {
        rootDirectoryOffset: PREFIX_BYTES + metadataLength,
        rootDirectoryLength: rootEntries * ENTRY_BYTES,
        metadataOffset: PREFIX_BYTES,
        metadataLength,
        leafDirectoryOffset: 0,
        leafDirectoryLength: 0,
        tileDataOffset: 0,
        tileDataLength: 0,
        addressedTilesCount: 0,
        tileEntriesCount: 0,
        tileContentsCount: 0,
        clustered: false,
        internalCompression: PMTilesCompression.None,
        tileCompression,
        tileType,
        minZoom,
        maxZoom,
        minLongitude: west,
        minLatitude: south,
        maxLongitude: east,
        maxLatitude: north,
        centerZoom: trunc(center?.[2]) ?? minZoom,
        centerLongitude: center?.[0] ?? (west + east) / 2,
        centerLatitude: center?.[1] ?? (south + north) / 2,
        specVersion: 2,
    };
}

function trunc(value: number | undefined | null): number | null {
    return value === undefined || value === null ? null : Math.trunc(value);
}

/** An unsigned little-endian integer of `width` bytes (up to 6: within 2^53). */
function uLE(bytes: Uint8Array, at: number, width: number): number {
    let value = 0;
    for (let i = width - 1; i >= 0; i--) value = value * 256 + bytes[at + i];
    return value;
}

/**
 * One v2 directory: tile entries sorted by z, x, y, then leaf entries, which
 * all name the same zoom.
 *
 * @internal
 */
export class V2Directory {
    private constructor(
        private readonly z: Uint8Array,
        private readonly x: Uint32Array,
        private readonly y: Uint32Array,
        private readonly offsets: Float64Array,
        private readonly lengths: Uint32Array,
        /** Index of the first leaf entry; `size` when there are none. */
        private readonly firstLeaf: number,
    ) {}

    get size(): number {
        return this.z.length;
    }

    lowestZoom(): number | null {
        return this.firstLeaf > 0 ? this.z[0] : null;
    }

    /**
     * The tile at `tz`/`tx`/`ty` if this directory has it; otherwise the leaf
     * directory that would, if any.
     */
    find(tz: number, tx: number, ty: number): { offset: number; length: number; isLeaf: boolean } | null {
        const tile = this.search(0, this.firstLeaf, tz, tx, ty);
        if (tile !== null) return { offset: this.offsets[tile], length: this.lengths[tile], isLeaf: false };
        if (this.firstLeaf === this.size) return null;
        const leafZoom = this.z[this.firstLeaf];
        if (tz < leafZoom) return null;
        const shift = tz - leafZoom;
        const leaf = this.search(this.firstLeaf, this.size, leafZoom, tx >>> shift, ty >>> shift);
        return leaf === null ? null : { offset: this.offsets[leaf], length: this.lengths[leaf], isLeaf: true };
    }

    private search(from: number, until: number, tz: number, tx: number, ty: number): number | null {
        let low = from;
        let high = until - 1;
        while (low <= high) {
            const mid = (low + high) >>> 1;
            const cmp =
                this.z[mid] !== tz ? this.z[mid] - tz : this.x[mid] !== tx ? this.x[mid] - tx : this.y[mid] - ty;
            if (cmp < 0) low = mid + 1;
            else if (cmp > 0) high = mid - 1;
            else return mid;
        }
        return null;
    }

    static parseAll(bytes: Uint8Array): V2Directory {
        if (bytes.length % ENTRY_BYTES !== 0) {
            throw new Error(`PMTiles v2 directory is ${bytes.length} bytes, not a multiple of 17`);
        }
        return V2Directory.parse(bytes, 0, bytes.length / ENTRY_BYTES);
    }

    static parse(bytes: Uint8Array, start: number, count: number): V2Directory {
        const z = new Uint8Array(count);
        const x = new Uint32Array(count);
        const y = new Uint32Array(count);
        const offsets = new Float64Array(count);
        const lengths = new Uint32Array(count);
        let firstLeaf = count;
        for (let i = 0; i < count; i++) {
            const at = start + i * ENTRY_BYTES;
            const rawZ = bytes[at];
            const leaf = (rawZ & 0x80) !== 0;
            if (leaf && firstLeaf === count) firstLeaf = i;
            if (!leaf && firstLeaf !== count) throw new Error('PMTiles v2 directory has a tile entry after a leaf entry');
            z[i] = rawZ & 0x7f;
            x[i] = uLE(bytes, at + 1, 3);
            y[i] = uLE(bytes, at + 4, 3);
            offsets[i] = uLE(bytes, at + 7, 6);
            lengths[i] = uLE(bytes, at + 13, 4);
        }
        return new V2Directory(z, x, y, offsets, lengths, firstLeaf);
    }
}

/**
 * Reads the top-level keys of a JSON object that v2 metadata uses: strings,
 * numbers, and number lists written either as a JSON array or as an
 * MBTiles-style comma-separated string.
 *
 * Not a JSON parser; the same regular expressions as android-pmtiles' and
 * ios-pmtiles' `FlatJson`, so all three read a file alike.
 *
 * @internal
 */
export class FlatJson {
    constructor(private readonly text: string) {}

    string(key: string): string | null {
        return new RegExp(`"${escape(key)}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(this.text)?.[1] ?? null;
    }

    number(key: string): number | null {
        const m = new RegExp(`"${escape(key)}"\\s*:\\s*"?\\s*(-?[0-9.eE+-]+)`).exec(this.text);
        if (!m) return null;
        const value = Number(m[1]);
        return Number.isNaN(value) ? null : value;
    }

    numbers(key: string): number[] | null {
        const m = new RegExp(`"${escape(key)}"\\s*:\\s*(?:\\[([^\\]]*)]|"([^"]*)")`).exec(this.text);
        if (!m) return null;
        const list = (m[1] || m[2] || '')
            .split(',')
            .map((part) => part.trim())
            .filter((part) => part !== '')
            .map(Number)
            .filter((value) => !Number.isNaN(value));
        return list.length ? list : null;
    }
}

function escape(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
