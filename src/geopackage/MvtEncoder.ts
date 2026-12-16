/**
 * Writes Mapbox Vector Tiles (spec 2.1): a layer per name, features with
 * integer geometry in tile units and attributes as shared keys and values.
 * https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */

/** 1 point, 2 line string, 3 polygon. */
export type MvtGeometryType = 1 | 2 | 3;

export interface MvtFeature {
    readonly id?: number;
    readonly type: MvtGeometryType;
    /**
     * In tile units, already clipped and rounded. Points: one part per
     * point. Lines: one part per line. Polygons: rings, each exterior ring
     * (positive area, y down) followed by its holes (negative area), not
     * closed -- the closing point is implied.
     */
    readonly parts: readonly (readonly number[])[];
    readonly properties: Readonly<Record<string, string | number | boolean | null>>;
}

export interface MvtLayer {
    readonly name: string;
    readonly extent: number;
    readonly features: readonly MvtFeature[];
}

/** A growable protobuf writer: just what MVT needs. */
class Writer {
    private bytes = new Uint8Array(1024);
    length = 0;

    private ensure(more: number): void {
        if (this.length + more <= this.bytes.length) return;
        let size = this.bytes.length * 2;
        while (size < this.length + more) size *= 2;
        const grown = new Uint8Array(size);
        grown.set(this.bytes.subarray(0, this.length));
        this.bytes = grown;
    }

    varint(value: number): void {
        this.ensure(10);
        // Past 2^31 bitwise operators wrap, so divide instead.
        while (value >= 0x80) {
            this.bytes[this.length++] = (value % 0x80) | 0x80;
            value = Math.floor(value / 0x80);
        }
        this.bytes[this.length++] = value;
    }

    tag(field: number, wire: number): void {
        this.varint(field * 8 + wire);
    }

    raw(bytes: Uint8Array): void {
        this.ensure(bytes.length);
        this.bytes.set(bytes, this.length);
        this.length += bytes.length;
    }

    double(value: number): void {
        this.ensure(8);
        new DataView(this.bytes.buffer).setFloat64(this.length, value, true);
        this.length += 8;
    }

    /** A length-delimited field. */
    message(field: number, body: Writer | Uint8Array): void {
        const bytes = body instanceof Writer ? body.finish() : body;
        this.tag(field, 2);
        this.varint(bytes.length);
        this.raw(bytes);
    }

    packed(field: number, values: readonly number[]): void {
        if (values.length === 0) return;
        const body = new Writer();
        for (const value of values) body.varint(value);
        this.message(field, body);
    }

    finish(): Uint8Array {
        return this.bytes.subarray(0, this.length);
    }
}

const encoder = new TextEncoder();

function zigzag(value: number): number {
    return value >= 0 ? value * 2 : -value * 2 - 1;
}

function command(id: number, count: number): number {
    return (id & 7) | (count << 3);
}

/** The geometry commands of a feature. */
function geometryOf(feature: MvtFeature): number[] {
    const out: number[] = [];
    let cx = 0;
    let cy = 0;
    const moveTo = (x: number, y: number): void => {
        out.push(zigzag(x - cx), zigzag(y - cy));
        cx = x;
        cy = y;
    };
    if (feature.type === 1) {
        const points = feature.parts.filter((part) => part.length >= 2);
        if (points.length === 0) return out;
        out.push(command(1, points.length));
        for (const point of points) moveTo(point[0], point[1]);
        return out;
    }
    for (const part of feature.parts) {
        const count = part.length / 2;
        if (count < (feature.type === 2 ? 2 : 3)) continue;
        out.push(command(1, 1));
        moveTo(part[0], part[1]);
        out.push(command(2, count - 1));
        for (let i = 2; i < part.length; i += 2) moveTo(part[i], part[i + 1]);
        if (feature.type === 3) out.push(command(7, 1));
    }
    return out;
}

/** The tile holding `layers`; layers without features are left out. */
export function encodeMvt(layers: readonly MvtLayer[]): Uint8Array {
    const tile = new Writer();
    for (const layer of layers) {
        if (layer.features.length === 0) continue;
        const body = new Writer();
        body.tag(15, 0);
        body.varint(2);
        body.message(1, encoder.encode(layer.name));
        const keys = new Map<string, number>();
        const values = new Map<string, number>();
        const valueBodies: Uint8Array[] = [];
        for (const feature of layer.features) {
            const geometry = geometryOf(feature);
            if (geometry.length === 0) continue;
            const tags: number[] = [];
            for (const [key, value] of Object.entries(feature.properties)) {
                if (value === null || value === undefined) continue;
                if (typeof value === 'number' && !Number.isFinite(value)) continue;
                let keyIndex = keys.get(key);
                if (keyIndex === undefined) {
                    keyIndex = keys.size;
                    keys.set(key, keyIndex);
                }
                const valueKey = `${typeof value}:${String(value)}`;
                let valueIndex = values.get(valueKey);
                if (valueIndex === undefined) {
                    valueIndex = values.size;
                    values.set(valueKey, valueIndex);
                    valueBodies.push(encodeValue(value));
                }
                tags.push(keyIndex, valueIndex);
            }
            const f = new Writer();
            if (feature.id !== undefined && Number.isSafeInteger(feature.id) && feature.id >= 0) {
                f.tag(1, 0);
                f.varint(feature.id);
            }
            f.packed(2, tags);
            f.tag(3, 0);
            f.varint(feature.type);
            f.packed(4, geometry);
            body.message(2, f);
        }
        for (const key of keys.keys()) body.message(3, encoder.encode(key));
        for (const value of valueBodies) body.message(4, value);
        body.tag(5, 0);
        body.varint(layer.extent);
        tile.message(3, body);
    }
    return tile.finish().slice();
}

function encodeValue(value: string | number | boolean): Uint8Array {
    const w = new Writer();
    if (typeof value === 'string') {
        w.message(1, encoder.encode(value));
    } else if (typeof value === 'boolean') {
        w.tag(7, 0);
        w.varint(value ? 1 : 0);
    } else if (Number.isSafeInteger(value)) {
        if (value >= 0) {
            w.tag(5, 0);
            w.varint(value);
        } else {
            w.tag(6, 0);
            w.varint(zigzag(value));
        }
    } else {
        w.tag(3, 1);
        w.double(value);
    }
    return w.finish().slice();
}
