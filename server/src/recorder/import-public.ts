import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { num, type PoolAttrs, type TokenInfoAttrs } from "../cg/types.ts";
import type { Db, Offset } from "../db/db.ts";
import { extractFeatures } from "../model/features.ts";
import { BONDING_DEXES } from "./recorder.ts";

interface Discovered { pool: string; token: string; dex: string; attrs: PoolAttrs; _t: string }
interface Snap { pool: string; token: string; dex: string; age_s: number; pool_attrs: PoolAttrs | null; token_info: TokenInfoAttrs | null; _t: string }
interface Cp { pool: string; offset: Offset; price_usd: string | null; reserve_usd: string | null; _t: string }

function lines<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

/** Load the keyless bridge recorder's JSONL (30m snapshots + checkpoints) into the store. */
export function importPublic(db: Db, dir: string): { pools: number; snapshots: number; checkpoints: number } {
  let pools = 0;
  let snapshots = 0;
  let checkpoints = 0;
  for (const d of lines<Discovered>(join(dir, "discovered.jsonl"))) {
    if (BONDING_DEXES.has(d.dex)) continue;
    db.upsertPool({ pool: d.pool, mint: d.token, dex: d.dex, created_at: d.attrs.pool_created_at, source: "bridge" }, Date.parse(d._t));
    pools++;
  }
  const snapIds = new Map<string, number>();
  for (const s of lines<Snap>(join(dir, "snapshot.jsonl"))) {
    if (!s.pool_attrs || BONDING_DEXES.has(s.dex)) continue;
    const features = extractFeatures({ poolAttrs: s.pool_attrs, tokenInfo: s.token_info, ageSec: s.age_s, dex: s.dex });
    db.insertSnapshot({
      pool: s.pool,
      mint: s.token,
      age_bucket: "30m",
      taken_at: new Date(s._t).toISOString(),
      price_usd: num(s.pool_attrs.base_token_price_usd),
      reserve_usd: num(s.pool_attrs.reserve_in_usd),
      features_json: JSON.stringify(features),
      raw_json: JSON.stringify({ pool: s.pool_attrs, info: s.token_info, dex: s.dex, source: "bridge" }),
    });
    const row = db.raw.prepare(`SELECT id FROM snapshots WHERE pool = ? AND age_bucket = '30m'`).get(s.pool) as { id: number } | undefined;
    if (row) {
      snapIds.set(s.pool, row.id);
      snapshots++;
    }
  }
  for (const c of lines<Cp>(join(dir, "checkpoint.jsonl"))) {
    const id = snapIds.get(c.pool);
    if (!id) continue;
    db.insertCheckpoint({ snapshot_id: id, offset: c.offset, price_usd: num(c.price_usd), reserve_usd: num(c.reserve_usd), taken_at: new Date(c._t).toISOString() });
    checkpoints++;
  }
  return { pools, snapshots, checkpoints };
}
