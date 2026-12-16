import type { SqliteDatabase } from '../sqlite/SqliteDatabase';
import type { GeoPackageEnvelope } from './GeoPackageGeometry';

/**
 * A feature table's spatial index (the `gpkg_rtree_index` extension), read
 * from the shadow table SQLite keeps it in.
 *
 * An R-tree is a SQLite virtual table, so its rows are not in a B-tree of its
 * own: they are nodes in `rtree_<table>_<column>_node`, one blob per node, by
 * node number, with the root at 1. A node is a big-endian depth (meaningful
 * on the root only), a cell count, and cells of a 64-bit id and the box as
 * four 32-bit floats -- min x, max x, min y, max y. In a leaf the id is the
 * feature's rowid; above, it is a child node's number.
 * https://sqlite.org/src/file/ext/rtree/rtree.c
 *
 * The floats are rounded outwards when written, so a box found here may be a
 * little larger than the feature's own: a search can only find too much,
 * never too little.
 */
export class GeoPackageRTree {
    private constructor(
        private readonly database: SqliteDatabase,
        private readonly nodeTable: string,
        /** Levels below the root; 0 when the root is a leaf. */
        readonly depth: number,
        /** Cells in the root. */
        readonly rootCells: number,
        /** Most cells a node can hold, from the node size. */
        readonly capacity: number,
    ) {}

    /** The index of `column` in `table`, or null when the file has none. */
    static async open(
        database: SqliteDatabase,
        table: string,
        column: string,
        signal?: AbortSignal,
    ): Promise<GeoPackageRTree | null> {
        const nodeTable = `rtree_${table}_${column}_node`;
        if (!database.table(nodeTable)) return null;
        const root = await database.row(nodeTable, 1, signal);
        const data = root?.values.data;
        if (!(data instanceof Uint8Array) || data.length < 4) return null;
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        return new GeoPackageRTree(
            database,
            nodeTable,
            view.getUint16(0),
            view.getUint16(2),
            Math.floor((data.length - 4) / CELL_BYTES),
        );
    }

    /**
     * About how many features the index holds, from the root alone: a guess
     * good to an order of magnitude, for choosing zoom levels without reading
     * the tree.
     */
    estimateCount(): number {
        // Nodes run about two thirds full.
        return this.rootCells * Math.pow(Math.max(2, this.capacity * 0.67), this.depth);
    }

    /**
     * The rowids of the features whose boxes meet `box`, in no particular
     * order. The nodes of a level are read together, so a search costs about
     * one round of reads per level.
     */
    async search(box: GeoPackageEnvelope, signal?: AbortSignal): Promise<number[]> {
        let level = [1];
        for (let depth = this.depth; depth >= 0; depth--) {
            const next: number[] = [];
            const nodes = await Promise.all(level.map((node) => this.database.row(this.nodeTable, node, signal)));
            for (const node of nodes) {
                const data = node?.values.data;
                if (!(data instanceof Uint8Array) || data.length < 4) {
                    throw new Error(`${this.nodeTable} is missing a node`);
                }
                const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
                const cells = view.getUint16(2);
                for (let i = 0; i < cells; i++) {
                    const at = 4 + i * CELL_BYTES;
                    if (at + CELL_BYTES > data.length) break;
                    const minX = view.getFloat32(at + 8);
                    const maxX = view.getFloat32(at + 12);
                    const minY = view.getFloat32(at + 16);
                    const maxY = view.getFloat32(at + 20);
                    if (maxX < box.minX || minX > box.maxX || maxY < box.minY || minY > box.maxY) continue;
                    next.push(Number(view.getBigInt64(at)));
                }
            }
            if (depth === 0) return next;
            level = next;
            if (level.length === 0) return [];
        }
        return [];
    }
}

/** A cell: the 64-bit id and four 32-bit floats. */
const CELL_BYTES = 8 + 4 * 4;
