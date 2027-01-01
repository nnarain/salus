export interface ScaleRange {
  scale_min: number | null;
  scale_max: number | null;
}

export function scaleRangeError(range: { scale_min?: unknown; scale_max?: unknown }): string | null {
  const { scale_min: min, scale_max: max } = range;
  if (min == null && max == null) return null;
  if (typeof min !== 'number' || typeof max !== 'number'
    || !Number.isFinite(min) || !Number.isFinite(max)
    || min < 0 || min >= max || max > 99999999.99
    || Math.round(min * 100) / 100 !== min || Math.round(max * 100) / 100 !== max) {
    return 'Provide both scale bounds as non-negative numbers with at most two decimal places, with minimum below maximum';
  }
  return null;
}

export function applyScaleRange(value: number, range: ScaleRange) {
  const adjusted = range.scale_min != null && range.scale_max != null
    ? Math.max(range.scale_min, Math.min(range.scale_max, value))
    : value;
  return {
    value: adjusted,
    scale_min: range.scale_min,
    scale_max: range.scale_max,
    adjustment: adjusted !== value
      ? { original_value: value, stored_value: adjusted, reason: 'Capped to the device range' }
      : null,
  };
}
