import { createHash } from "node:crypto";
import { canonicalJson } from "../model/artifact.ts";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hashPair(a: string, b: string): string {
  return sha256Hex(Buffer.concat([Buffer.from(a, "hex"), Buffer.from(b, "hex")]));
}

/** Binary Merkle root over hex sha256 leaves; an odd node is paired with itself. */
export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return sha256Hex("");
  let level = leaves;
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(hashPair(level[i]!, level[i + 1] ?? level[i]!));
    level = next;
  }
  return level[0]!;
}

/** Proof path for leaf `index`: sibling hashes from the bottom up, with the side each sibling sits on. */
export function merkleProof(leaves: string[], index: number): Array<{ sibling: string; side: "left" | "right" }> {
  const proof: Array<{ sibling: string; side: "left" | "right" }> = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    const isRight = i % 2 === 1;
    const sib = isRight ? level[i - 1]! : (level[i + 1] ?? level[i]!);
    proof.push({ sibling: sib, side: isRight ? "left" : "right" });
    const next: string[] = [];
    for (let j = 0; j < level.length; j += 2) next.push(hashPair(level[j]!, level[j + 1] ?? level[j]!));
    level = next;
    i = Math.floor(i / 2);
  }
  return proof;
}

export function verifyProof(leaf: string, proof: Array<{ sibling: string; side: "left" | "right" }>, root: string): boolean {
  let h = leaf;
  for (const step of proof) h = step.side === "left" ? hashPair(step.sibling, h) : hashPair(h, step.sibling);
  return h === root;
}

export interface LeafFields {
  mint: string;
  pool: string | null;
  createdAt: string;
  label: string;
  p: number | null;
  modelHash: string | null;
}

export function verdictLeaf(v: LeafFields): string {
  return sha256Hex(canonicalJson({ mint: v.mint, pool: v.pool, createdAt: v.createdAt, label: v.label, p: v.p, modelHash: v.modelHash }));
}
