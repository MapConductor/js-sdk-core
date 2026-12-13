/**
 * The bytes of SQLite's file format below the B-tree: varints, records and the
 * order between values.
 *
 * https://www.sqlite.org/fileformat2.html#record_format
 */

/** A value as SQLite stores it. Integers beyond 2^53 come back as `bigint`. */
export type SqliteValue = null | number | bigint | string | Uint8Array;

/** The database's text encoding, from byte 56 of the header. */
export type SqliteTextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';

/**
 * Reads the varint at `offset`: 1 to 9 bytes, big-endian, seven bits a byte
 * except the ninth, which gives all eight.
 *
 * @returns the value -- a 64-bit two's complement integer, so a negative rowid
 *   is nine bytes -- and the number of bytes it took
 */
export function readVarint(bytes: Uint8Array, offset: number): [number, number] {
    let value = 0;
    for (let i = 0; i < 8; i++) {
        const byte = bytes[offset + i];
        if (byte === undefined) throw new Error('varint runs past the end of the page');
        // Seven bytes are 49 bits: still exact as a double.
        if (i === 7) return readLongVarint(bytes, offset);
        value = value * 128 + (byte & 0x7f);
        if ((byte & 0x80) === 0) return [value, i + 1];
    }
    /* c8 ignore next */
    throw new Error('unreachable');
}

function readLongVarint(bytes: Uint8Array, offset: number): [number, number] {
    let value = 0n;
    for (let i = 0; i < 8; i++) {
        const byte = bytes[offset + i];
        if (i === 7 && byte === undefined) throw new Error('varint runs past the end of the page');
        value = (value << 7n) | BigInt(byte & 0x7f);
        if ((byte & 0x80) === 0) return [Number(value), i + 1];
    }
    const last = bytes[offset + 8];
    if (last === undefined) throw new Error('varint runs past the end of the page');
    value = (value << 8n) | BigInt(last);
    return [Number(BigInt.asIntN(64, value)), 9];
}

const decoders: Record<SqliteTextEncoding, TextDecoder> = {
    'utf-8': new TextDecoder('utf-8'),
    'utf-16le': new TextDecoder('utf-16le'),
    'utf-16be': new TextDecoder('utf-16be'),
};

/**
 * The values of a record: a header of serial types, then the values packed
 * one after another.
 *
 * Text and blobs are views into `payload`, not copies; a caller that keeps a
 * blob past the page cache's lifetime should copy it.
 */
export function decodeRecord(payload: Uint8Array, encoding: SqliteTextEncoding): SqliteValue[] {
    const [headerSize, headerSizeLength] = readVarint(payload, 0);
    if (headerSize > payload.length) throw new Error('record header is longer than the record');
    const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const values: SqliteValue[] = [];
    let typeOffset = headerSizeLength;
    let bodyOffset = headerSize;
    while (typeOffset < headerSize) {
        const [serialType, length] = readVarint(payload, typeOffset);
        typeOffset += length;
        const size = serialTypeSize(serialType);
        if (bodyOffset + size > payload.length) throw new Error('record value runs past the end of the record');
        values.push(readValue(view, payload, bodyOffset, serialType, encoding));
        bodyOffset += size;
    }
    return values;
}

function serialTypeSize(serialType: number): number {
    switch (serialType) {
        case 0:
        case 8:
        case 9:
            return 0;
        case 1:
            return 1;
        case 2:
            return 2;
        case 3:
            return 3;
        case 4:
            return 4;
        case 5:
            return 6;
        case 6:
        case 7:
            return 8;
        case 10:
        case 11:
            throw new Error(`serial type ${serialType} is reserved`);
        default:
            return serialType % 2 === 0 ? (serialType - 12) / 2 : (serialType - 13) / 2;
    }
}

function readValue(
    view: DataView,
    payload: Uint8Array,
    offset: number,
    serialType: number,
    encoding: SqliteTextEncoding,
): SqliteValue {
    switch (serialType) {
        case 0:
            return null;
        case 1:
            return view.getInt8(offset);
        case 2:
            return view.getInt16(offset);
        case 3:
            return (view.getInt8(offset) << 16) | (payload[offset + 1] << 8) | payload[offset + 2];
        case 4:
            return view.getInt32(offset);
        case 5:
            return view.getInt16(offset) * 2 ** 32 + view.getUint32(offset + 2);
        case 6: {
            const value = view.getBigInt64(offset);
            return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)
                ? Number(value)
                : value;
        }
        case 7:
            return view.getFloat64(offset);
        case 8:
            return 0;
        case 9:
            return 1;
        default: {
            const size = serialTypeSize(serialType);
            const bytes = payload.subarray(offset, offset + size);
            return serialType % 2 === 0 ? bytes : decoders[encoding].decode(bytes);
        }
    }
}

const encoder = new TextEncoder();

/**
 * SQLite's order between two values under the BINARY collation: NULL, then
 * numbers (integers and reals compared by value), then text (by its UTF-8
 * bytes), then blobs (by bytes).
 */
export function compareValues(a: SqliteValue, b: SqliteValue): number {
    const rankA = rank(a);
    const rankB = rank(b);
    if (rankA !== rankB) return rankA - rankB;
    switch (rankA) {
        case 0:
            return 0;
        case 1:
            return compareNumbers(a as number | bigint, b as number | bigint);
        case 2:
            return compareBytes(encoder.encode(a as string), encoder.encode(b as string));
        default:
            return compareBytes(a as Uint8Array, b as Uint8Array);
    }
}

function rank(value: SqliteValue): number {
    if (value === null) return 0;
    if (typeof value === 'number' || typeof value === 'bigint') return 1;
    if (typeof value === 'string') return 2;
    return 3;
}

function compareNumbers(a: number | bigint, b: number | bigint): number {
    if (typeof a === 'bigint' || typeof b === 'bigint') {
        if (typeof a === 'number' && !Number.isInteger(a)) return a < Number(b) ? -1 : 1;
        if (typeof b === 'number' && !Number.isInteger(b)) return Number(a) < b ? -1 : 1;
        const x = BigInt(a);
        const y = BigInt(b);
        return x < y ? -1 : x > y ? 1 : 0;
    }
    return a < b ? -1 : a > b ? 1 : 0;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
    const length = Math.min(a.length, b.length);
    for (let i = 0; i < length; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return a.length - b.length;
}
