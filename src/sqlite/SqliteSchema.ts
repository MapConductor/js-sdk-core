import type { SqliteValue } from './SqliteRecord';

/**
 * Just enough of SQLite's CREATE TABLE and CREATE INDEX to read rows: column
 * names and order, the column that is the rowid, and which columns each index
 * is built on. Constraints the reader has no use for -- CHECK, REFERENCES,
 * GENERATED, ON CONFLICT -- are skipped, not checked.
 */

/** A column as its table declares it. */
export interface SqliteColumn {
    readonly name: string;
    /** The declared type as written, `''` when there is none. */
    readonly type: string;
    /** The DEFAULT, when it is a literal; rows written before ALTER TABLE ADD COLUMN take it. */
    readonly defaultValue: SqliteValue;
}

/** A column of an index, in key order. */
export interface SqliteIndexColumn {
    readonly name: string;
    readonly descending: boolean;
}

export interface ParsedTable {
    readonly columns: SqliteColumn[];
    /** The INTEGER PRIMARY KEY column, which the record stores as NULL; null when there is none. */
    readonly rowidColumn: string | null;
    readonly withoutRowid: boolean;
    /** The column lists behind `sqlite_autoindex_<table>_1`, `_2`, ... in that order. */
    readonly autoIndexes: SqliteIndexColumn[][];
}

interface Token {
    readonly kind: 'word' | 'quoted' | 'string' | 'number' | 'punct';
    readonly text: string;
}

function tokenize(sql: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    while (i < sql.length) {
        const c = sql[i];
        if (/\s/.test(c)) {
            i++;
        } else if (c === '-' && sql[i + 1] === '-') {
            while (i < sql.length && sql[i] !== '\n') i++;
        } else if (c === '/' && sql[i + 1] === '*') {
            const end = sql.indexOf('*/', i + 2);
            i = end < 0 ? sql.length : end + 2;
        } else if (c === '"' || c === '`' || c === "'") {
            let text = '';
            i++;
            while (i < sql.length) {
                if (sql[i] === c) {
                    if (sql[i + 1] === c) {
                        text += c;
                        i += 2;
                        continue;
                    }
                    i++;
                    break;
                }
                text += sql[i++];
            }
            tokens.push({ kind: c === "'" ? 'string' : 'quoted', text });
        } else if (c === '[') {
            const end = sql.indexOf(']', i);
            const stop = end < 0 ? sql.length : end;
            tokens.push({ kind: 'quoted', text: sql.slice(i + 1, stop) });
            i = stop + 1;
        } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] ?? ''))) {
            const match = /^(0x[0-9a-f]+|[0-9]*\.?[0-9]+(e[+-]?[0-9]+)?)/i.exec(sql.slice(i));
            const text = match ? match[0] : c;
            tokens.push({ kind: 'number', text });
            i += text.length;
        } else if (/[A-Za-z_\u0080-￿]/.test(c)) {
            const match = /^[A-Za-z0-9_$\u0080-￿]+/.exec(sql.slice(i))!;
            tokens.push({ kind: 'word', text: match[0] });
            i += match[0].length;
        } else {
            tokens.push({ kind: 'punct', text: c });
            i++;
        }
    }
    return tokens;
}

const isWord = (token: Token | undefined, word: string): boolean =>
    token !== undefined && token.kind === 'word' && token.text.toUpperCase() === word;

const isPunct = (token: Token | undefined, text: string): boolean =>
    token !== undefined && token.kind === 'punct' && token.text === text;

/** The tokens between the parenthesis at `open` and its match, split at top-level commas. */
function splitParenthesized(tokens: Token[], open: number): { items: Token[][]; end: number } {
    const items: Token[][] = [];
    let current: Token[] = [];
    let depth = 0;
    for (let i = open; i < tokens.length; i++) {
        const token = tokens[i];
        if (isPunct(token, '(')) {
            if (depth > 0) current.push(token);
            depth++;
        } else if (isPunct(token, ')')) {
            depth--;
            if (depth === 0) {
                items.push(current);
                return { items, end: i };
            }
            current.push(token);
        } else if (depth === 1 && isPunct(token, ',')) {
            items.push(current);
            current = [];
        } else {
            current.push(token);
        }
    }
    throw new Error('unbalanced parentheses in the schema');
}

const COLUMN_CONSTRAINT_WORDS = new Set([
    'CONSTRAINT',
    'PRIMARY',
    'NOT',
    'NULL',
    'UNIQUE',
    'CHECK',
    'DEFAULT',
    'COLLATE',
    'REFERENCES',
    'GENERATED',
    'AS',
]);

const TABLE_CONSTRAINT_WORDS = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'CHECK', 'FOREIGN']);

/** A list of indexed columns: `a`, `b DESC`, `c COLLATE NOCASE ASC`. */
function indexedColumns(items: Token[][]): SqliteIndexColumn[] {
    return items.map((item) => {
        const name = item[0];
        if (!name || (name.kind !== 'word' && name.kind !== 'quoted')) {
            throw new Error('an index on an expression cannot be read');
        }
        if (item.some((token) => isPunct(token, '('))) {
            throw new Error('an index on an expression cannot be read');
        }
        return { name: name.text, descending: item.some((token) => isWord(token, 'DESC')) };
    });
}

function literal(tokens: Token[], at: number): SqliteValue {
    let sign = 1;
    let i = at;
    if (isPunct(tokens[i], '(')) i++;
    if (isPunct(tokens[i], '-') || isPunct(tokens[i], '+')) {
        if (tokens[i].text === '-') sign = -1;
        i++;
    }
    const token = tokens[i];
    if (!token) return null;
    if (token.kind === 'number') return sign * Number(token.text);
    if (token.kind === 'string') return token.text;
    return null;
}

/** Reads a `CREATE TABLE` statement as stored in `sqlite_schema.sql`. */
export function parseCreateTable(sql: string): ParsedTable {
    const tokens = tokenize(sql);
    const open = tokens.findIndex((token) => isPunct(token, '('));
    if (open < 0) throw new Error('CREATE TABLE ... AS SELECT cannot be read');
    const { items, end } = splitParenthesized(tokens, open);
    const trailer = tokens.slice(end + 1);
    const withoutRowid = trailer.some((token, i) => isWord(token, 'WITHOUT') && isWord(trailer[i + 1], 'ROWID'));

    const columns: SqliteColumn[] = [];
    const autoIndexes: SqliteIndexColumn[][] = [];
    let rowidColumn: string | null = null;

    const addAutoIndex = (key: SqliteIndexColumn[]): void => {
        const same = autoIndexes.some(
            (existing) =>
                existing.length === key.length &&
                existing.every(
                    (column, i) =>
                        column.name.toLowerCase() === key[i].name.toLowerCase() &&
                        column.descending === key[i].descending,
                ),
        );
        if (!same) autoIndexes.push(key);
    };

    const primaryKey = (key: SqliteIndexColumn[], descending: boolean): void => {
        const column = key.length === 1 ? columns.find((c) => c.name.toLowerCase() === key[0].name.toLowerCase()) : undefined;
        // "INTEGER PRIMARY KEY DESC" on the column itself is not an alias,
        // a quirk SQLite keeps for compatibility; as a table constraint it is.
        if (!withoutRowid && column && column.type.toUpperCase() === 'INTEGER' && !descending) {
            rowidColumn = column.name;
        } else if (!withoutRowid) {
            addAutoIndex(key);
        }
    };

    for (const item of items) {
        if (item.length === 0) continue;
        const head = item[0];
        if (head.kind === 'word' && TABLE_CONSTRAINT_WORDS.has(head.text.toUpperCase())) {
            let i = 0;
            if (isWord(item[i], 'CONSTRAINT')) i += 2;
            if (isWord(item[i], 'PRIMARY') || isWord(item[i], 'UNIQUE')) {
                const isPrimary = isWord(item[i], 'PRIMARY');
                const open2 = item.findIndex((token, j) => j > i && isPunct(token, '('));
                const { items: keyItems } = splitParenthesized(item, open2);
                const key = indexedColumns(keyItems);
                if (isPrimary) primaryKey(key, false);
                else addAutoIndex(key);
            }
            continue;
        }

        const name = head.text;
        let i = 1;
        const typeWords: string[] = [];
        while (i < item.length && !(item[i].kind === 'word' && COLUMN_CONSTRAINT_WORDS.has(item[i].text.toUpperCase()))) {
            if (isPunct(item[i], '(')) {
                // VARCHAR(255), DECIMAL(10, 2)
                let depth = 0;
                do {
                    if (isPunct(item[i], '(')) depth++;
                    else if (isPunct(item[i], ')')) depth--;
                    i++;
                } while (i < item.length && depth > 0);
                continue;
            }
            typeWords.push(item[i].text);
            i++;
        }
        let defaultValue: SqliteValue = null;
        let primary: { descending: boolean } | null = null;
        let unique = false;
        for (; i < item.length; i++) {
            if (isWord(item[i], 'PRIMARY') && isWord(item[i + 1], 'KEY')) {
                primary = { descending: isWord(item[i + 2], 'DESC') };
            } else if (isWord(item[i], 'UNIQUE')) {
                unique = true;
            } else if (isWord(item[i], 'DEFAULT')) {
                defaultValue = literal(item, i + 1);
            }
        }
        columns.push({ name, type: typeWords.join(' '), defaultValue });
        if (primary) primaryKey([{ name, descending: primary.descending }], primary.descending);
        if (unique) addAutoIndex([{ name, descending: false }]);
    }
    return { columns, rowidColumn, withoutRowid, autoIndexes };
}

/**
 * Reads the column list of a `CREATE INDEX` statement.
 *
 * @returns `partial` when the index has a WHERE clause: it holds only some
 *   rows, so a lookup through it would miss the others
 */
export function parseCreateIndex(sql: string): { columns: SqliteIndexColumn[]; partial: boolean } {
    const tokens = tokenize(sql);
    const on = tokens.findIndex((token) => isWord(token, 'ON'));
    const open = tokens.findIndex((token, i) => i > on && isPunct(token, '('));
    if (on < 0 || open < 0) throw new Error('not a CREATE INDEX statement');
    const { items, end } = splitParenthesized(tokens, open);
    const partial = tokens.slice(end + 1).some((token) => isWord(token, 'WHERE'));
    return { columns: indexedColumns(items), partial };
}
