import { createHash } from "node:crypto";
import type { AgeBucket } from "../db/db.ts";
import type { LogisticModel } from "./logistic.ts";

export interface BucketModel extends LogisticModel {
  n: number;
  baseRateDead: number;
  holdoutAuc: number | null;
}

export interface ModelArtifact {
  version: "v1";
  trainedAt: string;
  trainWindow: { from: string; to: string };
  thresholds: { likelyDead: number; coinFlip: number };
  ageBuckets: Partial<Record<AgeBucket, BucketModel>>;
  /** When set, each bucket model was trained only on snapshots with at least this much in the pool. */
  trainMinReserveUsd?: number;
  sha256: string;
}

/** JSON with object keys sorted, so the hash does not depend on key order. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function artifactHash(a: Omit<ModelArtifact, "sha256"> | ModelArtifact): string {
  const { sha256: _ignored, ...rest } = a as ModelArtifact;
  return createHash("sha256").update(canonicalJson(rest)).digest("hex");
}

/** Pick the bucket whose age is closest (in log time) to the token's age. */
export function bucketForAge(ageSec: number, available: AgeBucket[]): AgeBucket | null {
  const secs: Record<AgeBucket, number> = { "30m": 1800, "2h": 7200, "6h": 21600, "24h": 86400 };
  let best: AgeBucket | null = null;
  let bestD = Infinity;
  for (const b of available) {
    const d = Math.abs(Math.log(Math.max(ageSec, 60)) - Math.log(secs[b]));
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}
