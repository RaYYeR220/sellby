// Downloads General Sans from Fontshare into app/assets/fonts. The ITF Free Font License allows
// embedding the font in the app but not redistributing the files, so they are not committed.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, copyFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "app/assets/fonts");
const tmp = mkdtempSync(join(tmpdir(), "gs-"));
const res = await fetch("https://api.fontshare.com/v2/fonts/download/general-sans");
if (!res.ok) throw new Error(`Fontshare download failed: ${res.status}`);
writeFileSync(join(tmp, "gs.zip"), Buffer.from(await res.arrayBuffer()));
try {
  execFileSync("tar", ["-xf", join(tmp, "gs.zip"), "-C", tmp]); // bsdtar (Windows, macOS) reads zip
} catch {
  execFileSync("unzip", ["-q", join(tmp, "gs.zip"), "-d", tmp]); // GNU tar can't
}
mkdirSync(out, { recursive: true });
for (const w of ["Regular", "Medium", "Semibold"]) {
  copyFileSync(join(tmp, "GeneralSans_Complete/Fonts/WEB/fonts", `GeneralSans-${w}.ttf`), join(out, `GeneralSans-${w}.ttf`));
}
console.log("General Sans ->", out);
