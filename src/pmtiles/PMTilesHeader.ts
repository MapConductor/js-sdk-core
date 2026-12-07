/** What the tiles in an archive are. The values are the spec's codes. */
export const PMTilesTileType = {
    Unknown: 0,
    Mvt: 1,
    Png: 2,
    Jpeg: 3,
    Webp: 4,
    Avif: 5,
} as const;
export type PMTilesTileType = (typeof PMTilesTileType)[keyof typeof PMTilesTileType];

/** How the directories, or the tiles, of an archive are compressed. The values are the spec's codes. */
export const PMTilesCompression = {
    Unknown: 0,
    None: 1,
    Gzip: 2,
    Brotli: 3,
    Zstd: 4,
} as const;
export type PMTilesCompression = (typeof PMTilesCompression)[keyof typeof PMTilesCompression];

/** Raster images, which a raster layer can show as they are. */
export function isRasterTileType(tileType: number): boolean {
    return (
        tileType === PMTilesTileType.Png ||
        tileType === PMTilesTileType.Jpeg ||
        tileType === PMTilesTileType.Webp ||
        tileType === PMTilesTileType.Avif
    );
}

/** A name for a tile type, for messages. */
export function pmtilesTileTypeName(tileType: number): string {
    return ['unknown', 'MVT', 'PNG', 'JPEG', 'WebP', 'AVIF', 'MLT'][tileType] ?? `type ${tileType}`;
}

/**
 * What an archive says about itself: zooms, bounds, tile type, compression.
 *
 * For a v3 archive this is the fixed 127-byte header at its start; offsets are
 * absolute positions in the archive. A v2 archive has no such header -- the
 * same facts come from its metadata JSON, and the v3-only offsets and counts
 * are 0. `specVersion` says which. The bounds and centre are in degrees; the
 * zooms are tile zooms.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesHeader` have the same fields.
 */
export interface PMTilesHeader {
    readonly rootDirectoryOffset: number;
    readonly rootDirectoryLength: number;
    readonly metadataOffset: number;
    readonly metadataLength: number;
    readonly leafDirectoryOffset: number;
    readonly leafDirectoryLength: number;
    readonly tileDataOffset: number;
    readonly tileDataLength: number;
    readonly addressedTilesCount: number;
    readonly tileEntriesCount: number;
    readonly tileContentsCount: number;
    readonly clustered: boolean;
    readonly internalCompression: number;
    readonly tileCompression: number;
    readonly tileType: number;
    readonly minZoom: number;
    readonly maxZoom: number;
    readonly minLongitude: number;
    readonly minLatitude: number;
    readonly maxLongitude: number;
    readonly maxLatitude: number;
    readonly centerZoom: number;
    readonly centerLongitude: number;
    readonly centerLatitude: number;
    /** The PMTiles spec version of the archive: 2 or 3. */
    readonly specVersion: number;
}

/** Bytes a v3 header takes. */
export const PMTILES_HEADER_LENGTH = 127;

/**
 * Reads a v3 header from the first {@link PMTILES_HEADER_LENGTH} bytes of an
 * archive.
 *
 * @throws if the bytes are not a PMTiles v3 header (v2 archives have none;
 *   `PMTilesArchive` reads them from their metadata)
 */
export function parsePMTilesHeader(bytes: Uint8Array): PMTilesHeader {
    if (bytes.length < PMTILES_HEADER_LENGTH) {
        throw new Error(`PMTiles header is ${bytes.length} bytes, expected ${PMTILES_HEADER_LENGTH}`);
    }
    if (String.fromCharCode(...bytes.subarray(0, 7)) !== 'PMTiles') throw new Error('not a PMTiles archive');
    const version = bytes[7];
    if (version !== 3) throw new Error(`PMTiles version ${version} is not supported; only versions 2 and 3 are`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, PMTILES_HEADER_LENGTH);
    const long = (at: number) => Number(view.getBigUint64(at, true));
    const int = (at: number) => view.getInt32(at, true);
    return {
        rootDirectoryOffset: long(8),
        rootDirectoryLength: long(16),
        metadataOffset: long(24),
        metadataLength: long(32),
        leafDirectoryOffset: long(40),
        leafDirectoryLength: long(48),
        tileDataOffset: long(56),
        tileDataLength: long(64),
        addressedTilesCount: long(72),
        tileEntriesCount: long(80),
        tileContentsCount: long(88),
        clustered: bytes[96] === 1,
        internalCompression: bytes[97],
        tileCompression: bytes[98],
        tileType: bytes[99],
        minZoom: bytes[100],
        maxZoom: bytes[101],
        minLongitude: int(102) / 1e7,
        minLatitude: int(106) / 1e7,
        maxLongitude: int(110) / 1e7,
        maxLatitude: int(114) / 1e7,
        centerZoom: bytes[118],
        centerLongitude: int(119) / 1e7,
        centerLatitude: int(123) / 1e7,
        specVersion: 3,
    };
}
