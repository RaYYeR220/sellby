// Copies the server's API contract into the app, or with --check fails if they differ.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "server/src/contract.ts");
const dst = join(root, "app/src/api/contract.ts");
const banner = "// Generated from server/src/contract.ts by scripts/sync-contract.mjs. Do not edit.\n";
const want = banner + readFileSync(src, "utf8");
if (process.argv.includes("--check")) {
  let have = "";
  try {
    have = readFileSync(dst, "utf8");
  } catch {}
  if (have !== want) {
    console.error("app/src/api/contract.ts is out of date: run node scripts/sync-contract.mjs");
    process.exit(1);
  }
} else {
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, want);
  console.log("synced", dst);
}
