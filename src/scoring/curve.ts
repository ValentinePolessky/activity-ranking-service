export type Curve = [value: number, factor: number][];

/** Reads a factor off the curve, holding the end values beyond its first and last point. */
export function readCurve(curve: Curve, value: number): number {
  let previous = curve[0]!;
  if (value <= previous[0]) return previous[1];
  for (const point of curve.slice(1)) {
    if (value <= point[0]) {
      const progress = (value - previous[0]) / (point[0] - previous[0]);
      return previous[1] + progress * (point[1] - previous[1]);
    }
    previous = point;
  }
  return previous[1];
}
