/**
 * Where the bytes of an archive come from: a range of it at a time.
 *
 * An archive is read in pieces -- the header and root directory once, then a
 * leaf directory or a tile per request -- so a source never has to hold the
 * whole file. Implement it to read through the app's own HTTP stack.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesByteSource` are the same contract.
 */
export interface PMTilesByteSource {
    /** Identifies the archive, for caches shared between sources. */
    readonly key: string;

    /**
     * Reads `length` bytes starting at `offset`; fewer at the end of the file.
     *
     * @throws when the bytes cannot be read now; callers treat that as "try
     *   again", not as "no such tile". {@link PMTilesChangedError} when the
     *   archive was replaced since it was first read.
     */
    read(offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;

    /** Starts over with whatever version of the archive exists now. */
    forgetVersion?(): void;
}

/** The archive on the server is no longer the one whose directories were read. */
export class PMTilesChangedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PMTilesChangedError';
    }
}

/**
 * A source for `location`: a URL, absolute or relative to the page.
 *
 * @param headers sent with every request, for auth tokens
 */
export function pmtilesByteSourceOf(location: string, headers: Record<string, string> = {}): PMTilesByteSource {
    return new HttpRangeSource(location, headers);
}

/**
 * Reads an archive over HTTP with `Range` requests.
 *
 * The server has to honour ranges -- most object stores and CDNs do. One that
 * answers 200 with the whole file is refused rather than downloaded: a basemap
 * archive is tens of gigabytes.
 */
export class HttpRangeSource implements PMTilesByteSource {
    readonly key: string;

    /**
     * The archive's ETag from the first answer. Later reads ask for the same
     * version with `If-Match`, so a file replaced on the server is noticed
     * rather than read as a mixture of the two.
     */
    private etag: string | null = null;

    constructor(
        private readonly url: string,
        private readonly headers: Record<string, string> = {},
    ) {
        this.key = url;
    }

    forgetVersion(): void {
        this.etag = null;
    }

    async read(offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array> {
        if (length <= 0) return new Uint8Array(0);
        const headers: Record<string, string> = { ...this.headers, Range: `bytes=${offset}-${offset + length - 1}` };
        if (this.etag) headers['If-Match'] = this.etag;
        const response = await fetch(this.url, { headers, signal });
        if (response.status === 206) {
            if (this.etag === null) {
                const etag = response.headers.get('ETag');
                if (etag && !etag.startsWith('W/')) this.etag = etag;
            }
            return new Uint8Array(await response.arrayBuffer());
        }
        if (response.status === 200) {
            // A file shorter than the range asked for comes back whole from
            // some servers; anything longer means the server ignored the range.
            const total = Number(response.headers.get('Content-Length') ?? NaN);
            if (Number.isFinite(total) && total <= offset + length) {
                const all = new Uint8Array(await response.arrayBuffer());
                return all.subarray(Math.min(offset, all.length), Math.min(all.length, offset + length));
            }
            await response.body?.cancel();
            throw new Error(`${this.url} does not support HTTP Range requests`);
        }
        if (response.status === 416) return new Uint8Array(0);
        if (response.status === 412) {
            throw new PMTilesChangedError(`${this.url} changed on the server while it was being read`);
        }
        throw new Error(`HTTP ${response.status} for ${this.url}`);
    }
}

/** Reads an archive held in memory: a downloaded file, or a test fixture. */
export class BytesSource implements PMTilesByteSource {
    constructor(
        private readonly bytes: Uint8Array,
        readonly key: string = 'memory',
    ) {}

    async read(offset: number, length: number): Promise<Uint8Array> {
        const start = Math.min(offset, this.bytes.length);
        return this.bytes.subarray(start, Math.min(this.bytes.length, offset + length));
    }
}
