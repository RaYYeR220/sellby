import { FEATURE_NAMES, type FeatureName, type FeatureVector } from "./features.ts";

export interface LogisticModel {
  features: FeatureName[];
  mean: number[];
  std: number[];
  /** First half: standardized values; second half: missing flags. */
  weights: number[];
  bias: number;
}

export interface TrainOptions {
  iters?: number;
  lr?: number;
  l2?: number;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-40, Math.min(40, z))));

export function fitScaler(xs: FeatureVector[], features: readonly FeatureName[] = FEATURE_NAMES) {
  const mean: number[] = [];
  const std: number[] = [];
  for (const f of features) {
    const vals = xs.filter((x) => !x.missing[f]).map((x) => x.values[f]);
    const m = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const v = vals.length ? vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length : 0;
    mean.push(m);
    std.push(Math.sqrt(v) || 1);
  }
  return { mean, std };
}

/** Standardized values followed by missing flags; missing values become 0 (the mean). */
export function encode(m: Pick<LogisticModel, "features" | "mean" | "std">, x: FeatureVector): number[] {
  const z = m.features.map((f, i) => (x.missing[f] ? 0 : (x.values[f] - m.mean[i]!) / m.std[i]!));
  const flags = m.features.map((f) => (x.missing[f] ? 1 : 0));
  return [...z, ...flags];
}

/** Standardized values only (used for nearest-neighbour distance). */
export function standardize(m: Pick<LogisticModel, "features" | "mean" | "std">, x: FeatureVector): number[] {
  return m.features.map((f, i) => (x.missing[f] ? 0 : (x.values[f] - m.mean[i]!) / m.std[i]!));
}

export function trainLogistic(rows: Array<{ x: FeatureVector; y: 0 | 1 }>, opts: TrainOptions = {}): LogisticModel {
  const iters = opts.iters ?? 3000;
  const lr = opts.lr ?? 0.05;
  const l2 = opts.l2 ?? 1e-3;
  const features = [...FEATURE_NAMES];
  const { mean, std } = fitScaler(rows.map((r) => r.x), features);
  const shell = { features, mean, std };
  const X = rows.map((r) => encode(shell, r.x));
  const Y = rows.map((r) => r.y);
  const d = features.length * 2;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const n = Math.max(rows.length, 1);
  for (let it = 0; it < iters; it++) {
    const gw = new Array<number>(d).fill(0);
    let gb = 0;
    for (let i = 0; i < X.length; i++) {
      const xi = X[i]!;
      let z = b;
      for (let j = 0; j < d; j++) z += w[j]! * xi[j]!;
      const err = sigmoid(z) - Y[i]!;
      for (let j = 0; j < d; j++) gw[j]! += err * xi[j]!;
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] = w[j]! - lr * (gw[j]! / n + l2 * w[j]!);
    b -= lr * (gb / n);
  }
  return { features, mean, std, weights: w, bias: b };
}

export function predict(m: LogisticModel, x: FeatureVector): number {
  const e = encode(m, x);
  let z = m.bias;
  for (let j = 0; j < e.length; j++) z += m.weights[j]! * e[j]!;
  return sigmoid(z);
}

/** Per-feature contribution to the logit (standardized value × weight, plus the missing-flag term). */
export function contributions(m: LogisticModel, x: FeatureVector): Record<FeatureName, number> {
  const e = encode(m, x);
  const k = m.features.length;
  const out = {} as Record<FeatureName, number>;
  m.features.forEach((f, i) => {
    out[f] = m.weights[i]! * e[i]! + m.weights[k + i]! * e[k + i]!;
  });
  return out;
}
