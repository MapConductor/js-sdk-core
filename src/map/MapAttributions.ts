import type { MapCameraPosition } from '../types/MapCamera';
import type { RasterLayerState } from '../raster/RasterLayerState';
import { resolveRasterAttributions } from '../raster/RasterLayerSource';
import { resolveAttributionRules, type AttributionRule } from './AttributionRule';

/**
 * The attributions the map shows now: the map design's rules, then the rules
 * of the visible raster layers whose zoom range holds the tile zoom, each
 * once. Android's core `resolveMapAttributions`.
 */
export function resolveMapAttributions(
    designRules: readonly AttributionRule[],
    rasterLayers: Iterable<RasterLayerState>,
    camera: MapCameraPosition,
): string[] {
    const sources = [];
    for (const layer of rasterLayers) if (layer.visible) sources.push(layer.source);
    return Array.from(new Set([
        ...resolveAttributionRules(designRules, camera),
        ...resolveRasterAttributions(sources, camera),
    ]));
}
