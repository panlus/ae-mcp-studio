export const BEZIER_PRESETS = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.33, 0, 0.67, 1],
  expoOut: [0.16, 1, 0.3, 1],
  quintOut: [0.22, 1, 0.36, 1],
  cubicInOut: [0.65, 0, 0.35, 1],
  snappy: [0.2, 0.8, 0.2, 1]
};

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function resolveBezierSpec(spec) {
  if (!spec) return null;
  if (typeof spec === "string") {
    const p = BEZIER_PRESETS[spec];
    if (!p) throw new Error(`Unknown bezier preset: ${spec}`);
    return p;
  }
  if (Array.isArray(spec) && spec.length === 4) {
    return spec.map(Number);
  }
  throw new Error("Bezier must be a preset name or [x1, y1, x2, y2]");
}

export function bezierToAeEase(v0, v1, dt, bezier, isSpatial = false) {
  if (!(dt > 0)) {
    throw new Error(`bezierToAeEase requires dt > 0 (got ${dt})`);
  }
  const curve = resolveBezierSpec(bezier) || BEZIER_PRESETS.easeInOut;
  const x1 = clamp(Number(curve[0]), 0, 1);
  const y1 = Number(curve[1]);
  const x2 = clamp(Number(curve[2]), 0, 1);
  const y2 = Number(curve[3]);

  const outInf = clamp(x1 * 100, 0.1, 100);
  const inInf = clamp((1 - x2) * 100, 0.1, 100);
  const slopeOut = x1 > 0.001 ? y1 / x1 : 0;
  const slopeIn = 1 - x2 > 0.001 ? (1 - y2) / (1 - x2) : 0;

  if (typeof v0 === "number" && typeof v1 === "number") {
    const avg = (v1 - v0) / dt;
    return {
      outEase: [{ speed: avg * slopeOut, influence: outInf }],
      inEase: [{ speed: avg * slopeIn, influence: inInf }]
    };
  }

  const a0 = Array.isArray(v0) ? v0 : [Number(v0) || 0];
  const a1 = Array.isArray(v1) ? v1 : [Number(v1) || 0];
  const dims = Math.max(a0.length, a1.length);

  if (isSpatial) {
    let sumSq = 0;
    for (let i = 0; i < dims; i++) {
      const d = (Number(a1[i]) || 0) - (Number(a0[i]) || 0);
      sumSq += d * d;
    }
    const avgSpeed = Math.sqrt(sumSq) / dt;
    return {
      outEase: [{ speed: avgSpeed * slopeOut, influence: outInf }],
      inEase: [{ speed: avgSpeed * slopeIn, influence: inInf }]
    };
  }

  const outEase = [];
  const inEase = [];
  for (let i = 0; i < dims; i++) {
    const avgCh = ((Number(a1[i]) || 0) - (Number(a0[i]) || 0)) / dt;
    outEase.push({ speed: avgCh * slopeOut, influence: outInf });
    inEase.push({ speed: avgCh * slopeIn, influence: inInf });
  }
  return { outEase, inEase };
}
