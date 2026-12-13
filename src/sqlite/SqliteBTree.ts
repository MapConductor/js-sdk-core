import type { SqlitePager } from './SqlitePager';
import { compareValues, decodeRecord, readVarint, type SqliteValue } from './SqliteRecord';

/**
 * Walks SQLite's B-trees: table trees keyed by rowid, index trees keyed by
 * record. https://www.sqlite.org/fileformat2.html#b_tree_pages
 */

const INTERIOR_INDEX = 2;
const INTERIOR_TABLE = 5;
const LEAF_INDEX = 10;
const LEAF_TABLE = 13;

/** Deeper than any real tree; a cycle in a damaged file stops here instead of looping. */
const MAX_DEPTH = 40;

interface BTreePage {
    readonly number: number;
    readonly type: number;
    readonly bytes: Uint8Array;
    readonly cellOffsets: number[];
    /** The right-most child of an interior page; 0 on a leaf. */
    readonly rightChild: number;
}

/** A table row as stored: its rowid and its record, overflow included. */
export interface StoredRow {
    readonly rowid: number;
    readonly payload: Uint8Array;
}

function checkAborted(signal: AbortSignal | undefined): void {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
}

export class SqliteBTree {
    constructor(private readonly pager: SqlitePager) {}

    private async readPage(number: number, expected: 'table' | 'index'): Promise<BTreePage> {
        const bytes = await this.pager.page(number);
        const start = number === 1 ? 100 : 0;
        const type = bytes[start];
        const isTable = type === INTERIOR_TABLE || type === LEAF_TABLE;
        const isIndex = type === INTERIOR_INDEX || type === LEAF_INDEX;
        if (expected === 'table' ? !isTable : !isIndex) {
            throw new Error(`page ${number} is not a ${expected} b-tree page (type ${type})`);
        }
        const interior = type === INTERIOR_INDEX || type === INTERIOR_TABLE;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const cellCount = view.getUint16(start + 3);
        const pointers = start + (interior ? 12 : 8);
        const cellOffsets: number[] = new Array(cellCount);
        for (let i = 0; i < cellCount; i++) cellOffsets[i] = view.getUint16(pointers + i * 2);
        return {
            number,
            type,
            bytes,
            cellOffsets,
            rightChild: interior ? view.getUint32(start + 8) : 0,
        };
    }

    /**
     * The payload of a cell that starts at `offset` (after its child pointer
     * and rowid), with its overflow pages followed.
     */
    private async payload(page: BTreePage, offset: number, isTableLeaf: boolean): Promise<Uint8Array> {
        const [size, sizeLength] = readVarint(page.bytes, offset);
        let at = offset + sizeLength;
        if (isTableLeaf) at += readVarint(page.bytes, at)[1];
        const usable = this.pager.header.usableSize;
        const maxLocal = isTableLeaf ? usable - 35 : Math.floor(((usable - 12) * 64) / 255) - 23;
        if (size <= maxLocal) return page.bytes.subarray(at, at + size);

        const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23;
        const k = minLocal + ((size - minLocal) % (usable - 4));
        const local = k <= maxLocal ? k : minLocal;
        const out = new Uint8Array(size);
        out.set(page.bytes.subarray(at, at + local), 0);
        let filled = local;
        let next = new DataView(page.bytes.buffer, page.bytes.byteOffset).getUint32(at + local);
        let hops = 0;
        while (filled < size) {
            if (next === 0 || ++hops > 1_000_000) throw new Error(`overflow chain of page ${page.number} is broken`);
            const overflow = await this.pager.page(next);
            const take = Math.min(usable - 4, size - filled);
            out.set(overflow.subarray(4, 4 + take), filled);
            filled += take;
            next = new DataView(overflow.buffer, overflow.byteOffset).getUint32(0);
        }
        return out;
    }

    private childAt(page: BTreePage, cell: number): number {
        const offset = page.cellOffsets[cell];
        return new DataView(page.bytes.buffer, page.bytes.byteOffset).getUint32(offset);
    }

    /** The row whose rowid is `rowid` in the table rooted at `root`, or null. */
    async findRow(root: number, rowid: number, signal?: AbortSignal): Promise<StoredRow | null> {
        let number = root;
        for (let depth = 0; depth < MAX_DEPTH; depth++) {
            checkAborted(signal);
            const page = await this.readPage(number, 'table');
            if (page.type === LEAF_TABLE) {
                let low = 0;
                let high = page.cellOffsets.length - 1;
                while (low <= high) {
                    const middle = (low + high) >> 1;
                    const offset = page.cellOffsets[middle];
                    const sizeLength = readVarint(page.bytes, offset)[1];
                    const key = readVarint(page.bytes, offset + sizeLength)[0];
                    if (key === rowid) return { rowid, payload: await this.payload(page, offset, true) };
                    if (key < rowid) low = middle + 1;
                    else high = middle - 1;
                }
                return null;
            }
            // An interior cell's left child holds the rowids up to its key.
            let low = 0;
            let high = page.cellOffsets.length;
            while (low < high) {
                const middle = (low + high) >> 1;
                const key = readVarint(page.bytes, page.cellOffsets[middle] + 4)[0];
                if (key < rowid) low = middle + 1;
                else high = middle;
            }
            number = low < page.cellOffsets.length ? this.childAt(page, low) : page.rightChild;
        }
        throw new Error(`table b-tree at page ${root} is deeper than ${MAX_DEPTH}`);
    }

    /** Every row of the table rooted at `root`, in rowid order. */
    async *scanTable(root: number, signal?: AbortSignal, depth = 0): AsyncGenerator<StoredRow> {
        if (depth > MAX_DEPTH) throw new Error(`table b-tree at page ${root} is deeper than ${MAX_DEPTH}`);
        checkAborted(signal);
        const page = await this.readPage(root, 'table');
        if (page.type === LEAF_TABLE) {
            for (const offset of page.cellOffsets) {
                const sizeLength = readVarint(page.bytes, offset)[1];
                const rowid = readVarint(page.bytes, offset + sizeLength)[0];
                yield { rowid, payload: await this.payload(page, offset, true) };
            }
            return;
        }
        for (let i = 0; i < page.cellOffsets.length; i++) {
            yield* this.scanTable(this.childAt(page, i), signal, depth + 1);
        }
        yield* this.scanTable(page.rightChild, signal, depth + 1);
    }

    /**
     * The index entries whose first `key.length` columns equal `key`, in index
     * order. Each entry is the indexed columns followed by the rowid.
     *
     * @param descending per key column, whether the index sorts it DESC
     */
    async findInIndex(
        root: number,
        key: SqliteValue[],
        descending: boolean[],
        encoding: Parameters<typeof decodeRecord>[1],
        signal?: AbortSignal,
    ): Promise<SqliteValue[][]> {
        const found: SqliteValue[][] = [];
        const compare = (entry: SqliteValue[]): number => {
            for (let i = 0; i < key.length; i++) {
                const c = compareValues(entry[i] ?? null, key[i]);
                if (c !== 0) return descending[i] ? -c : c;
            }
            return 0;
        };

        const visit = async (number: number, depth: number): Promise<void> => {
            if (depth > MAX_DEPTH) throw new Error(`index b-tree at page ${root} is deeper than ${MAX_DEPTH}`);
            checkAborted(signal);
            const page = await this.readPage(number, 'index');
            const interior = page.type === INTERIOR_INDEX;
            const entryAt = async (cell: number): Promise<SqliteValue[]> =>
                decodeRecord(await this.payload(page, page.cellOffsets[cell] + (interior ? 4 : 0), false), encoding);

            // The first cell that is not below the key.
            let low = 0;
            let high = page.cellOffsets.length;
            while (low < high) {
                const middle = (low + high) >> 1;
                if (compare(await entryAt(middle)) < 0) low = middle + 1;
                else high = middle;
            }
            for (let cell = low; cell < page.cellOffsets.length; cell++) {
                const entry = await entryAt(cell);
                const c = compare(entry);
                // Everything in a cell's left child sorts at or before the cell.
                if (interior) await visit(this.childAt(page, cell), depth + 1);
                if (c > 0) return;
                found.push(entry);
            }
            if (interior) await visit(page.rightChild, depth + 1);
        };

        await visit(root, 0);
        return found;
    }
}
