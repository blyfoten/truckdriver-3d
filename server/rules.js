// Fingerprint of the driving rules. A recording can only be driven again by the rules it was made
// with, so the page and the server compare this before a time is accepted.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const FILES = ["run", "physics", "collision", "docking", "levels", "levelColliders", "spawnFit", "rigConfig", "math"];

export function rulesHash() {
  const hash = createHash("sha256");
  for (const name of FILES) hash.update(readFileSync(new URL(`../src/${name}.ts`, import.meta.url)));
  return hash.digest("hex").slice(0, 12);
}
