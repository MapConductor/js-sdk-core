import { pmtilesByteSourceOf, PMTilesChangedError, type PMTilesByteSource } from '../pmtiles/PMTilesByteSource';
import { SqliteBTree, type StoredRow } from './SqliteBTree';
import { parseSqliteHeader, SqlitePager, type SqliteFileHeader } from './SqlitePager';
import { decodeRecord, type SqliteValue } from './SqliteRecord';
import { parseCreateIndex, parseCreateTable, type SqliteColumn, type SqliteIndexColumn } from './SqliteSchema';

/** A row, by column name as the table declares it. */
export interface SqliteRow {
    readonly rowid: number;
    readonly values: Readonly<Record<string, SqliteValue>>;
}

/** An index the reader can look rows up through. */
export interface SqliteIndexInfo {
    readonly name: string;
    readonly columns: readonly SqliteIndexColumn[];
}

/** A table as its schema declares it. */
export interface SqliteTableInfo {
    readonly name: string;
    readonly columns: readonly SqliteColumn[];
    /** The INTEGER PRIMARY KEY column, the rowid under another name; null when there is none. */
    readonly rowidColumn: string | null;
    readonly indexes: readonly SqliteIndexInfo[];
}

export interface SqliteOpenOptions {
    /** Sent with every request when the database is opened by URL, for auth tokens. */
    readonly headers?: Record<string, string>;
    /** Bytes read at a time; neighbouring pages come with the one asked for. Default 64 KiB. */
    readonly readAheadBytes?: number;
    /** Bytes of pages kept between reads. Default 16 MiB. */
    readonly cacheBytes?: number;
}

interface Table extends SqliteTableInfo {
    readonly rootPage: number;
    readonly indexRoots: ReadonlyMap<string, number>;
}

interface State {
    readonly pager: SqlitePager;
    readonly tree: SqliteBTree;
    readonly tables: ReadonlyMap<string, Table>;
}

const DEFAULT_READ_AHEAD = 64 * 1024;
const DEFAULT_CACHE = 16 * 1024 * 1024;

/**
 * A SQLite database, read-only, read a page at a time: no SQL engine, no
 * WebAssembly, no third-party code.
 *
 * It does what a GeoPackage needs and no more: list the tables, scan one,
 * fetch a row by rowid, and look rows up by equality through an index. A
 * remote file is read with HTTP Range requests, so a lookup in a
 * multi-gigabyte file costs a handful of small reads.
 *
 * What it does not read: a file whose latest changes are still in its `-wal`
 * (the main file is read as of the last checkpoint), WITHOUT ROWID tables,
 * and indexes on expressions. Text is compared by its UTF-8 bytes, which is
 * SQLite's BINARY collation for a UTF-8 database.
 */
export class SqliteDatabase {
    private reloading: Promise<State> | null = null;

    private constructor(
        private readonly source: PMTilesByteSource,
        private readonly options: SqliteOpenOptions,
        private state: State,
    ) {}

    /**
     * Opens the database at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`, and reads its schema.
     */
    static async open(location: string | PMTilesByteSource, options: SqliteOpenOptions = {}): Promise<SqliteDatabase> {
        const source = typeof location === 'string' ? pmtilesByteSourceOf(location, options.headers ?? {}) : location;
        return new SqliteDatabase(source, options, await load(source, options));
    }

    /** What the file header says. */
    get header(): SqliteFileHeader {
        return this.state.pager.header;
    }

    /** The names of the tables, as the schema spells them. */
    tableNames(): string[] {
        return [...this.state.tables.values()].map((table) => table.name);
    }

    /** The table called `name` (case-insensitive, as in SQL), or undefined. */
    table(name: string): SqliteTableInfo | undefined {
        return this.state.tables.get(name.toLowerCase());
    }

    /** Every row of `table`, in rowid order. */
    async *rows(table: string, signal?: AbortSignal): AsyncGenerator<SqliteRow> {
        const state = this.state;
        const info = requireTable(state, table);
        for await (const stored of state.tree.scanTable(info.rootPage, signal)) {
            yield toRow(info, stored, state.pager.header.textEncoding);
        }
    }

    /** The row of `table` with this rowid, or null. */
    row(table: string, rowid: number, signal?: AbortSignal): Promise<SqliteRow | null> {
        return this.retryingOnChange(async (state) => {
            const info = requireTable(state, table);
            const stored = await state.tree.findRow(info.rootPage, rowid, signal);
            return stored ? toRow(info, stored, state.pager.header.textEncoding) : null;
        });
    }

    /**
     * The rows of `table` whose columns equal `where`, in index order.
     *
     * The lookup goes through an index whose leading columns are exactly the
     * columns of `where`, in any order; when `where` names only the rowid
     * column it is a rowid lookup.
     *
     * @throws when no index serves `where`. A remote table is not scanned
     *   instead: that would quietly read the whole file.
     */
    lookup(table: string, where: Record<string, SqliteValue>, signal?: AbortSignal): Promise<SqliteRow[]> {
        return this.retryingOnChange(async (state) => {
            const info = requireTable(state, table);
            const names = Object.keys(where);
            const lowered = names.map((name) => name.toLowerCase());
            if (lowered.length === 1 && info.rowidColumn && lowered[0] === info.rowidColumn.toLowerCase()) {
                const rowid = where[names[0]];
                if (typeof rowid !== 'number') return [];
                const stored = await state.tree.findRow(info.rootPage, rowid, signal);
                return stored ? [toRow(info, stored, state.pager.header.textEncoding)] : [];
            }
            const wanted = new Set(lowered);
            const index = info.indexes.find(
                (candidate) =>
                    candidate.columns.length >= wanted.size &&
                    candidate.columns.slice(0, wanted.size).every((column) => wanted.has(column.name.toLowerCase())),
            );
            if (!index) {
                throw new Error(`no index on ${info.name} starts with ${names.join(', ')}`);
            }
            const keyColumns = index.columns.slice(0, wanted.size);
            const key = keyColumns.map((column) => where[names[lowered.indexOf(column.name.toLowerCase())]]);
            const entries = await state.tree.findInIndex(
                info.indexRoots.get(index.name)!,
                key,
                keyColumns.map((column) => column.descending),
                state.pager.header.textEncoding,
                signal,
            );
            const rows: SqliteRow[] = [];
            for (const entry of entries) {
                const rowid = entry[entry.length - 1];
                if (typeof rowid !== 'number') continue;
                const stored = await state.tree.findRow(info.rootPage, rowid, signal);
                if (stored) rows.push(toRow(info, stored, state.pager.header.textEncoding));
            }
            return rows;
        });
    }

    /**
     * Runs `read`, and once more against a fresh schema when the file turned
     * out to have been replaced on the server meanwhile.
     */
    private async retryingOnChange<T>(read: (state: State) => Promise<T>): Promise<T> {
        try {
            return await read(this.state);
        } catch (error) {
            if (!(error instanceof PMTilesChangedError)) throw error;
            return read(await this.reload());
        }
    }

    private reload(): Promise<State> {
        if (!this.reloading) {
            this.state.pager.clear();
            this.source.forgetVersion?.();
            this.reloading = load(this.source, this.options).then(
                (state) => {
                    this.state = state;
                    this.reloading = null;
                    return state;
                },
                (error) => {
                    this.reloading = null;
                    throw error;
                },
            );
        }
        return this.reloading;
    }
}

function requireTable(state: State, name: string): Table {
    const table = state.tables.get(name.toLowerCase());
    if (!table) throw new Error(`no table named ${name}`);
    return table;
}

function toRow(table: Table, stored: StoredRow, encoding: SqliteFileHeader['textEncoding']): SqliteRow {
    const record = decodeRecord(stored.payload, encoding);
    const values: Record<string, SqliteValue> = {};
    table.columns.forEach((column, i) => {
        if (column.name === table.rowidColumn) values[column.name] = stored.rowid;
        else values[column.name] = i < record.length ? record[i] : column.defaultValue;
    });
    return { rowid: stored.rowid, values };
}

async function load(source: PMTilesByteSource, options: SqliteOpenOptions): Promise<State> {
    const readAhead = options.readAheadBytes ?? DEFAULT_READ_AHEAD;
    const first = await source.read(0, Math.max(readAhead, 100));
    const header = parseSqliteHeader(first);
    const pager = new SqlitePager(source, header, readAhead, options.cacheBytes ?? DEFAULT_CACHE, first);
    const tree = new SqliteBTree(pager);

    interface SchemaEntry {
        type: string;
        name: string;
        tableName: string;
        rootPage: number;
        sql: string | null;
    }
    const entries: SchemaEntry[] = [];
    for await (const stored of tree.scanTable(1)) {
        const [type, name, tableName, rootPage, sql] = decodeRecord(stored.payload, header.textEncoding);
        entries.push({
            type: String(type),
            name: String(name),
            tableName: String(tableName),
            rootPage: Number(rootPage ?? 0),
            sql: typeof sql === 'string' ? sql : null,
        });
    }

    const tables = new Map<string, Table>();
    for (const entry of entries) {
        // A virtual table (rootpage 0) keeps its rows in shadow tables, which
        // are listed as tables of their own.
        if (entry.type !== 'table' || entry.rootPage === 0 || !entry.sql) continue;
        let parsed;
        try {
            parsed = parseCreateTable(entry.sql);
        } catch {
            continue;
        }
        if (parsed.withoutRowid) continue;

        const indexes: SqliteIndexInfo[] = [];
        const indexRoots = new Map<string, number>();
        const autoPrefix = `sqlite_autoindex_${entry.name}_`.toLowerCase();
        for (const index of entries) {
            if (index.type !== 'index' || index.tableName.toLowerCase() !== entry.name.toLowerCase()) continue;
            let columns: SqliteIndexColumn[] | undefined;
            if (index.sql) {
                try {
                    const parsedIndex = parseCreateIndex(index.sql);
                    if (!parsedIndex.partial) columns = parsedIndex.columns;
                } catch {
                    columns = undefined;
                }
            } else if (index.name.toLowerCase().startsWith(autoPrefix)) {
                const number = Number(index.name.slice(autoPrefix.length));
                columns = parsed.autoIndexes[number - 1];
            }
            if (!columns) continue;
            indexes.push({ name: index.name, columns });
            indexRoots.set(index.name, index.rootPage);
        }
        tables.set(entry.name.toLowerCase(), {
            name: entry.name,
            columns: parsed.columns,
            rowidColumn: parsed.rowidColumn,
            indexes,
            rootPage: entry.rootPage,
            indexRoots,
        });
    }
    return { pager, tree, tables };
}
