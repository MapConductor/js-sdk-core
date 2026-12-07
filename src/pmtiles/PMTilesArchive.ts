import { pmtilesByteSourceOf, PMTilesChangedError, type PMTilesByteSource } from './PMTilesByteSource';
import { parsePMTilesHeader, PMTilesCompression, type PMTilesHeader } from './PMTilesHeader';
import { PMTilesV2, V2Directory } from './PMTilesV2';

/**
 * A PMTiles archive, spec version 3 or 2, read a range at a time.
 *
 * {@link PMTilesArchive.open} reads the header and the root directory; after
 * that a tile costs one read, or two the first time its leaf directory is
 * needed. Directories are kept, so a session of panning settles into one read
 * per tile.
 *
 * Version 2 (deprecated, see `PMTilesV2`) is read the same way: its root
 * directory sits in the first 512,000 bytes, and its zooms, bounds, tile type
 * and compression come from the metadata JSON into the same {@link header}.
 *
 * Tiles come back decompressed: a vector tile is plain MVT, an image is the
 * image. No third-party code: gzip is the platform's `DecompressionStream`.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesArchive` are the same class.
 */
export class PMTilesArchive {
    /** The deepest zoom a Hilbert tile id can address. */
    static readonly MAX_ZOOM = 26;

    private static readonly MAX_DIRECTORY_DEPTH = 4;
    private static readonly LEAF_CACHE_ENTRIES = 64;

    /**
     * Leaf directories by offset, most recently used last: {@link Directory}
     * for v3, {@link V2Directory} for v2. A read that fails is not kept, so
     * the next request for a tile under it reads it again.
     */
    private readonly leaves = new Map<number, Promise<Directory | V2Directory>>();
    /** A reload after the archive changed on the server, shared by the reads that saw it. */
    private reloading: Promise<State> | null = null;

    private constructor(
        private readonly source: PMTilesByteSource,
        private state: State,
    ) {}

    /** The archive's header, as read when it was opened. */
    get header(): PMTilesHeader {
        return this.state.header;
    }

    /**
     * Opens the archive at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`, and reads its header and root
     * directory.
     *
     * @param headers sent with every request, for auth tokens
     */
    static async open(
        location: string | PMTilesByteSource,
        headers: Record<string, string> = {},
    ): Promise<PMTilesArchive> {
        const source = typeof location === 'string' ? pmtilesByteSourceOf(location, headers) : location;
        return new PMTilesArchive(source, await load(source));
    }

    /** The JSON metadata the archive carries: layers, attribution, and so on. */
    metadata(signal?: AbortSignal): Promise<string> {
        return this.retryingOnChange(async () => {
            const state = this.state;
            if (state.v2Metadata !== null) return state.v2Metadata || '{}';
            const header = state.header;
            if (header.metadataLength === 0) return '{}';
            const bytes = await this.source.read(header.metadataOffset, header.metadataLength, signal);
            return new TextDecoder().decode(await decompress(bytes, header.internalCompression));
        });
    }

    /**
     * The tile at `z`/`x`/`y` (XYZ, y down), decompressed; null when the
     * archive has no tile there.
     *
     * @throws when it cannot be read now -- the network, not the archive.
     *   Callers retry that; null is final.
     */
    async getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null> {
        if (![z, x, y].every(Number.isInteger) || z < 0 || z > PMTilesArchive.MAX_ZOOM) return null;
        const n = 2 ** z;
        if (x < 0 || y < 0 || x >= n || y >= n) return null;
        const header = this.state.header;
        if (z < header.minZoom || z > header.maxZoom) return null;
        const raw = await this.getRawTile(z, x, y, signal);
        return raw === null ? null : decompress(raw, this.state.header.tileCompression);
    }

    /** The tile at `z`/`x`/`y` as stored, still compressed; null when there is none. */
    getRawTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null> {
        return this.retryingOnChange(async () => {
            const state = this.state;
            if (state.v2Root !== null) {
                let directory = state.v2Root;
                for (let depth = 0; depth < PMTilesArchive.MAX_DIRECTORY_DEPTH; depth++) {
                    const found = directory.find(z, x, y);
                    if (!found) return null;
                    if (!found.isLeaf) return this.source.read(found.offset, found.length, signal);
                    directory = (await this.leaf(found.offset, found.length, (bytes) =>
                        V2Directory.parseAll(bytes),
                    )) as V2Directory;
                }
            } else {
                const header = state.header;
                const tileId = PMTilesArchive.zxyToTileId(z, x, y);
                let directory = state.root as Directory;
                for (let depth = 0; depth < PMTilesArchive.MAX_DIRECTORY_DEPTH; depth++) {
                    const entry = directory.find(tileId);
                    if (!entry) return null;
                    if (entry.runLength > 0) {
                        return this.source.read(header.tileDataOffset + entry.offset, entry.length, signal);
                    }
                    directory = (await this.leaf(
                        header.leafDirectoryOffset + entry.offset,
                        entry.length,
                        async (bytes) => Directory.parse(await decompress(bytes, header.internalCompression)),
                    )) as Directory;
                }
            }
            throw new Error(`PMTiles directories nest deeper than ${PMTilesArchive.MAX_DIRECTORY_DEPTH} levels`);
        });
    }

    private leaf(
        offset: number,
        length: number,
        parse: (bytes: Uint8Array) => Directory | V2Directory | Promise<Directory | V2Directory>,
    ): Promise<Directory | V2Directory> {
        const cached = this.leaves.get(offset);
        if (cached) {
            this.leaves.delete(offset);
            this.leaves.set(offset, cached);
            return cached;
        }
        // Not tied to the caller's signal: other tiles under the same leaf
        // wait on this read, and one of them being cancelled must not fail
        // the rest.
        const reading = this.source.read(offset, length).then(parse);
        this.leaves.set(offset, reading);
        reading.catch(() => {
            if (this.leaves.get(offset) === reading) this.leaves.delete(offset);
        });
        while (this.leaves.size > PMTilesArchive.LEAF_CACHE_ENTRIES) {
            this.leaves.delete(this.leaves.keys().next().value as number);
        }
        return reading;
    }

    /**
     * Runs `block`; if the archive on the server was replaced meanwhile, reads
     * the new one's header and directories and runs it once more.
     */
    private async retryingOnChange<T>(block: () => Promise<T>): Promise<T> {
        try {
            return await block();
        } catch (error) {
            if (!(error instanceof PMTilesChangedError)) throw error;
            if (!this.reloading) {
                this.source.forgetVersion?.();
                this.leaves.clear();
                this.reloading = load(this.source).finally(() => {
                    this.reloading = null;
                });
            }
            this.state = await this.reloading;
            return block();
        }
    }

    /**
     * The Hilbert tile id of `z`/`x`/`y`: tiles of lower zooms first, then
     * along a Hilbert curve within the zoom. Exact up to zoom 26 (ids stay
     * below 2^53).
     */
    static zxyToTileId(z: number, x: number, y: number): number {
        if (!Number.isInteger(z) || z < 0 || z > PMTilesArchive.MAX_ZOOM) {
            throw new RangeError(`zoom ${z} is outside 0..${PMTilesArchive.MAX_ZOOM}`);
        }
        const n = 2 ** z;
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
            throw new RangeError(`tile ${z}/${x}/${y} is outside the zoom`);
        }
        // Tiles in all lower zooms: (4^z - 1) / 3.
        const acc = (4 ** z - 1) / 3;
        let tx = x;
        let ty = y;
        let d = 0;
        for (let s = n / 2; s >= 1; s /= 2) {
            const rx = (tx & s) > 0 ? 1 : 0;
            const ry = (ty & s) > 0 ? 1 : 0;
            d += s * s * ((3 * rx) ^ ry);
            if (ry === 0) {
                if (rx === 1) {
                    tx = s - 1 - tx;
                    ty = s - 1 - ty;
                }
                const t = tx;
                tx = ty;
                ty = t;
            }
        }
        return acc + d;
    }

    /** The `z`/`x`/`y` of Hilbert id `tileId`: the inverse of {@link zxyToTileId}. */
    static tileIdToZxy(tileId: number): { z: number; x: number; y: number } {
        if (!Number.isInteger(tileId) || tileId < 0) throw new RangeError(`tile id ${tileId} is not a valid id`);
        let acc = 0;
        for (let z = 0; z <= PMTilesArchive.MAX_ZOOM; z++) {
            const count = 4 ** z;
            if (tileId < acc + count) {
                let d = tileId - acc;
                let tx = 0;
                let ty = 0;
                const n = 2 ** z;
                for (let s = 1; s < n; s *= 2) {
                    const rx = Math.floor(d / 2) % 2;
                    const ry = (d % 2) ^ rx;
                    if (ry === 0) {
                        if (rx === 1) {
                            tx = s - 1 - tx;
                            ty = s - 1 - ty;
                        }
                        const t = tx;
                        tx = ty;
                        ty = t;
                    }
                    tx += s * rx;
                    ty += s * ry;
                    d = Math.floor(d / 4);
                }
                return { z, x: tx, y: ty };
            }
            acc += count;
        }
        throw new RangeError(`tile id ${tileId} is beyond zoom ${PMTilesArchive.MAX_ZOOM}`);
    }
}

const INITIAL_READ_BYTES = 16_384;

interface State {
    readonly header: PMTilesHeader;
    /** A v3 root directory, or null for v2. */
    readonly root: Directory | null;
    /** A v2 root directory and metadata, or null for v3. */
    readonly v2Root: V2Directory | null;
    readonly v2Metadata: string | null;
}

async function load(source: PMTilesByteSource): Promise<State> {
    // The spec keeps the header and the root directory in the first 16 KiB
    // (v3), so one read brings both.
    const start = await source.read(0, INITIAL_READ_BYTES);
    if (PMTilesV2.recognises(start)) {
        if (PMTilesV2.version(start) === 1) {
            throw new Error('PMTiles version 1 is not supported; only versions 2 and 3 are');
        }
        const needed = PMTilesV2.prefixLength(start);
        const prefix = needed <= start.length ? start : await source.read(0, needed);
        const opened = PMTilesV2.open(prefix);
        return { header: opened.header, root: null, v2Root: opened.root, v2Metadata: opened.metadata };
    }
    const header = parsePMTilesHeader(start);
    if (header.internalCompression !== PMTilesCompression.None && header.internalCompression !== PMTilesCompression.Gzip) {
        throw new Error(`PMTiles directories compressed with code ${header.internalCompression} are not supported`);
    }
    const rootEnd = header.rootDirectoryOffset + header.rootDirectoryLength;
    const rootBytes =
        rootEnd <= start.length
            ? start.subarray(header.rootDirectoryOffset, rootEnd)
            : await source.read(header.rootDirectoryOffset, header.rootDirectoryLength);
    return {
        header,
        root: Directory.parse(await decompress(rootBytes, header.internalCompression)),
        v2Root: null,
        v2Metadata: null,
    };
}

/**
 * `bytes` decompressed as `compression` says. Gzip goes through the
 * platform's `DecompressionStream`; brotli and zstd are refused, as on
 * Android and iOS.
 *
 * @internal
 */
export async function decompress(bytes: Uint8Array, compression: number): Promise<Uint8Array> {
    switch (compression) {
        case PMTilesCompression.None:
        case PMTilesCompression.Unknown:
            return bytes;
        case PMTilesCompression.Gzip: {
            // Some archives mark gzip yet store a tile as is.
            if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
            const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
            return new Uint8Array(await new Response(stream).arrayBuffer());
        }
        default:
            throw new Error(`PMTiles compression code ${compression} is not supported`);
    }
}

/**
 * One v3 directory: entries sorted by tile id.
 *
 * @internal
 */
export class Directory {
    private constructor(
        private readonly tileIds: Float64Array,
        private readonly runLengths: Float64Array,
        private readonly lengths: Float64Array,
        private readonly offsets: Float64Array,
    ) {}

    get size(): number {
        return this.tileIds.length;
    }

    find(tileId: number): { tileId: number; offset: number; length: number; runLength: number } | null {
        let low = 0;
        let high = this.tileIds.length - 1;
        while (low <= high) {
            const mid = (low + high) >>> 1;
            if (tileId > this.tileIds[mid]) low = mid + 1;
            else if (tileId < this.tileIds[mid]) high = mid - 1;
            else return this.entry(mid);
        }
        // `high` is now the last entry before the id: a leaf that may hold
        // it, or a run that may cover it.
        if (high >= 0) {
            if (this.runLengths[high] === 0) return this.entry(high);
            if (tileId - this.tileIds[high] < this.runLengths[high]) return this.entry(high);
        }
        return null;
    }

    private entry(i: number) {
        return { tileId: this.tileIds[i], offset: this.offsets[i], length: this.lengths[i], runLength: this.runLengths[i] };
    }

    static parse(bytes: Uint8Array): Directory {
        const reader = new VarintReader(bytes);
        const count = reader.next();
        const tileIds = new Float64Array(count);
        let last = 0;
        for (let i = 0; i < count; i++) {
            last += reader.next();
            tileIds[i] = last;
        }
        const runLengths = new Float64Array(count);
        for (let i = 0; i < count; i++) runLengths[i] = reader.next();
        const lengths = new Float64Array(count);
        for (let i = 0; i < count; i++) lengths[i] = reader.next();
        const offsets = new Float64Array(count);
        for (let i = 0; i < count; i++) {
            const value = reader.next();
            offsets[i] = value === 0 && i > 0 ? offsets[i - 1] + lengths[i - 1] : value - 1;
        }
        return new Directory(tileIds, runLengths, lengths, offsets);
    }
}

/** Varints as numbers: exact below 2^53, which every offset and id in a v3 archive is. */
class VarintReader {
    private position = 0;

    constructor(private readonly bytes: Uint8Array) {}

    next(): number {
        let result = 0;
        let scale = 1;
        for (;;) {
            if (this.position >= this.bytes.length) throw new Error('PMTiles directory ends inside a varint');
            const b = this.bytes[this.position++];
            result += (b & 0x7f) * scale;
            if ((b & 0x80) === 0) return result;
            scale *= 128;
            if (scale > 2 ** 63) throw new Error('PMTiles directory has a varint longer than 64 bits');
        }
    }
}
