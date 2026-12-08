/** Area under the ROC curve (Mann–Whitney), ties counted as half. 0.5 when a class is empty. */
export function auc(scores: number[], labels: Array<0 | 1>): number {
  const pos: number[] = [];
  const neg: number[] = [];
  scores.forEach((s, i) => (labels[i] === 1 ? pos : neg).push(s));
  if (pos.length === 0 || neg.length === 0) return 0.5;
  const all = scores.map((s, i) => ({ s, y: labels[i]! })).sort((a, b) => a.s - b.s);
  let rankSumPos = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j < all.length && all[j]!.s === all[i]!.s) j++;
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) if (all[k]!.y === 1) rankSumPos += avgRank;
    i = j;
  }
  return (rankSumPos - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}

export interface Confusion {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number | null;
  recall: number | null;
  flaggedShare: number;
}

export function confusion(flags: boolean[], labels: Array<0 | 1>): Confusion {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  flags.forEach((f, i) => {
    const y = labels[i] === 1;
    if (f && y) tp++;
    else if (f && !y) fp++;
    else if (!f && y) fn++;
    else tn++;
  });
  const n = flags.length;
  return {
    tp, fp, tn, fn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    flaggedShare: n ? (tp + fp) / n : 0,
  };
}

export function brier(p: number[], y: Array<0 | 1>): number {
  if (p.length === 0) return 0;
  return p.reduce((s, pi, i) => s + (pi - y[i]!) ** 2, 0) / p.length;
}
