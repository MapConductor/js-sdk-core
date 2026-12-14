import type { PMTilesByteSource } from '../pmtiles/PMTilesByteSource';
import type { SqliteTextEncoding } from './SqliteRecord';

/** What the 100-byte header at the start of the file says. */
export interface SqliteFileHeader {
    readonly pageSize: number;
    /** The page size less the bytes each page reserves at its end for extensions. */
    readonly usableSize: number;
    /** Pages in the file, or null when the header's count is stale and cannot be trusted. */
    readonly pageCount: number | null;
    readonly textEncoding: SqliteTextEncoding;
    /** The file was last written in WAL mode; changes not yet checkpointed are not in it. */
    readonly wal: boolean;
    /**
     * Goes up whenever the file is written outside WAL mode: a cheap way to
     * tell one version of a file from the next, for cache keys.
     */
    readonly changeCounter: number;
}

const MAGIC = 'SQLite format 3\u0000';

export function parseSqliteHeader(bytes: Uint8Array): SqliteFileHeader {
    if (bytes.length < 100) throw new Error('not a SQLite database: the file is shorter than its header');
    for (let i = 0; i < MAGIC.length; i++) {
        if (bytes[i] !== MAGIC.charCodeAt(i)) throw new Error('not a SQLite database');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, 100);
    const rawPageSize = view.getUint16(16);
    const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
    if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) {
        throw new Error(`not a SQLite database: page size ${pageSize}`);
    }
    const readVersion = bytes[19];
    if (readVersion > 2) throw new Error(`SQLite file format read version ${readVersion} is newer than this reader`);
    const reserved = bytes[20];
    const encodingCode = view.getUint32(56);
    const textEncoding: SqliteTextEncoding =
        encodingCode === 2 ? 'utf-16le' : encodingCode === 3 ? 'utf-16be' : 'utf-8';
    // The page count is valid only when written by a SQLite that also
    // updated the "version valid for" number to match the change counter.
    const pageCount = view.getUint32(24) === view.getUint32(92) && view.getUint32(28) > 0 ? view.getUint32(28) : null;
    return {
        pageSize,
        usableSize: pageSize - reserved,
        pageCount,
        textEncoding,
        wal: readVersion === 2,
        changeCounter: view.getUint32(24),
    };
}

/**
 * Pages of the file, read in blocks of several pages at a time and kept.
 *
 * A remote database costs a round trip per read, and the pages a lookup walks
 * -- an index, then the table, then the blob's overflow chain -- are often
 * near each other, so one 64 KiB read usually serves several of them.
 *
 * Reads are shared between callers and are not cancelled by any one of them:
 * a block one caller gave up on is still wanted by the next.
 */
export class SqlitePager {
    private readonly blocks = new Map<number, Promise<Uint8Array>>();
    private readonly blockSize: number;
    private readonly maxBlocks: number;

    constructor(
        private readonly source: PMTilesByteSource,
        readonly header: SqliteFileHeader,
        readAheadBytes: number,
        cacheBytes: number,
        firstBlock?: Uint8Array,
    ) {
        this.blockSize = Math.max(header.pageSize, Math.ceil(readAheadBytes / header.pageSize) * header.pageSize);
        this.maxBlocks = Math.max(4, Math.floor(cacheBytes / this.blockSize));
        if (firstBlock && firstBlock.length >= Math.min(this.blockSize, header.pageSize)) {
            this.blocks.set(0, Promise.resolve(firstBlock.subarray(0, this.blockSize)));
        }
    }

    /** Page `number`, counting from 1, whole: page 1 includes the file header. */
    async page(number: number): Promise<Uint8Array> {
        if (!Number.isInteger(number) || number < 1 || (this.header.pageCount !== null && number > this.header.pageCount)) {
            throw new Error(`page ${number} is not in the database`);
        }
        const offset = (number - 1) * this.header.pageSize;
        const index = Math.floor(offset / this.blockSize);
        const block = await this.block(index);
        const start = offset - index * this.blockSize;
        if (block.length < start + this.header.pageSize) throw new Error(`page ${number} is past the end of the file`);
        return block.subarray(start, start + this.header.pageSize);
    }

    /** Drops every page read so far. */
    clear(): void {
        this.blocks.clear();
    }

    private block(index: number): Promise<Uint8Array> {
        const cached = this.blocks.get(index);
        if (cached) {
            this.blocks.delete(index);
            this.blocks.set(index, cached);
            return cached;
        }
        const read = this.source.read(index * this.blockSize, this.blockSize);
        this.blocks.set(index, read);
        // A read that failed is forgotten, so the next request tries again.
        read.catch(() => {
            if (this.blocks.get(index) === read) this.blocks.delete(index);
        });
        while (this.blocks.size > this.maxBlocks) {
            const oldest = this.blocks.keys().next().value as number;
            this.blocks.delete(oldest);
        }
        return read;
    }
}
