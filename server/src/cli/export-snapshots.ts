import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "../config.ts";
import { openDb } from "../db/db.ts";
import { hourKey, hourLeaves } from "../eval/commit.ts";

// Writes eval/results/snapshots-<date>.jsonl: one line per eval snapshot with its hour and leaf fields,
// for the hours of that day that fall inside the evaluation window (the hours that were committed on chain).
const { values } = parseArgs({
  options: {
    date: { type: "string" },
    db: { type: "string" },
    out: { type: "string", default: "../eval/results" },
    from: { type: "string", default: process.env.EVAL_FROM || "2026-12-11T00:00:00Z" },
    to: { type: "string", default: process.env.EVAL_TO || "2026-12-14T12:00:00Z" },
  },
});
const cfg = loadConfig();
const db = openDb(values.db ?? cfg.dbPath);
const day = values.date ?? new Date().toISOString().slice(0, 10);
const start = Date.parse(`${day}T00:00:00Z`);
const windowFrom = Date.parse(values.from!);
const windowTo = Date.parse(values.to!);
const lines: string[] = [];
for (let h = start; h < start + 86400e3; h += 3600e3) {
  if (h < windowFrom || h >= windowTo) continue;
  for (const r of hourLeaves(db, h).rows) lines.push(JSON.stringify({ hour: hourKey(h), ...r }));
}
mkdirSync(values.out!, { recursive: true });
writeFileSync(`${values.out}/snapshots-${day}.jsonl`, lines.join("\n") + (lines.length ? "\n" : ""));
console.log(`${lines.length} snapshots -> ${values.out}/snapshots-${day}.jsonl`);
