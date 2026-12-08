import { hourMemo } from "../chain/memo.ts";
import { merkleRoot, sha256Hex } from "../chain/merkle.ts";
import type { Db } from "../db/db.ts";
import { canonicalJson } from "../model/artifact.ts";
import { MIN_RESERVE_USD } from "./scorecard.ts";

export interface HourLeafFields {
  pool: string;
  mint: string;
  takenAt: string;
  featuresSha256: string;
  p: number;
  label: string;
}

export function hourLeaf(f: HourLeafFields): string {
  return sha256Hex(canonicalJson({ pool: f.pool, mint: f.mint, takenAt: f.takenAt, featuresSha256: f.featuresSha256, p: f.p, label: f.label }));
}

export function hourKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 13);
}

/** Leaves for one hour of eval snapshots (30m bucket, ≥ $5k), in a fixed order. */
export function hourLeaves(db: Db, hourStartMs: number): { rows: HourLeafFields[]; leaves: string[] } {
  const from = new Date(hourStartMs).toISOString();
  const to = new Date(hourStartMs + 3600e3).toISOString();
  const rows = db.predictedSnapshots("30m", from, to, MIN_RESERVE_USD).map((r) => ({
    pool: r.pool,
    mint: r.mint,
    takenAt: r.taken_at,
    featuresSha256: r.features_sha256,
    p: r.p,
    label: r.label,
  }));
  return { rows, leaves: rows.map(hourLeaf) };
}

/**
 * Posts one memo per closed hour of the eval window that has no commitment yet.
 * An hour counts as closed 2 minutes after it ends (late snapshot writes land first).
 */
export async function commitClosedHours(opts: {
  db: Db;
  window: { from: string; to: string };
  now: number;
  post: (memo: string) => Promise<string>;
  log?: (s: string) => void;
}): Promise<number> {
  let posted = 0;
  const start = Date.parse(opts.window.from);
  const end = Date.parse(opts.window.to);
  for (let h = start; h < end && h + 3600e3 + 120e3 <= opts.now; h += 3600e3) {
    const key = hourKey(h);
    if (opts.db.hasCommitment("hour", key)) continue;
    const { leaves } = hourLeaves(opts.db, h);
    const memo = hourMemo(key, leaves.length, merkleRoot(leaves));
    const sig = await opts.post(memo);
    opts.db.insertCommitment("hour", memo, sig, opts.now);
    opts.log?.(`committed ${memo} -> ${sig}`);
    posted++;
  }
  return posted;
}
