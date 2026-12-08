import { parseArgs } from "node:util";
import { openDb } from "../db/db.ts";
import { importPublic } from "../recorder/import-public.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { db: { type: "string", default: "data/sellby.sqlite" } } });
const dir = positionals[0];
if (!dir) {
  console.error("usage: import-public <bridge-recorder-dir> [--db path]");
  process.exit(1);
}
console.log(importPublic(openDb(values.db!), dir));
