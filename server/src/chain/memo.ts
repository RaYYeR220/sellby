import { readFileSync } from "node:fs";
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type KeyPairSigner,
} from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";

export function modelMemo(sha256: string, thr: { likelyDead: number; coinFlip: number }, window: { from: string; to: string }): string {
  return `sellby:v1:model:${sha256}:thr:${thr.likelyDead.toFixed(2)}/${thr.coinFlip.toFixed(2)}:window:${window.from.slice(0, 10)}/${window.to.slice(0, 10)}`;
}

export function hourMemo(hourKey: string, n: number, root: string): string {
  return `sellby:v1:hour:${hourKey}:n:${n}:root:${root}`;
}

export function dayMemo(day: string, n: number, root: string): string {
  return `sellby:v1:day:${day}:n:${n}:root:${root}`;
}

export async function loadSigner(path: string): Promise<KeyPairSigner> {
  const bytes = Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]);
  return createKeyPairSignerFromBytes(bytes);
}

/** Posts an SPL Memo from the server wallet and waits (up to ~60 s) for confirmation. */
export async function postMemo(rpcUrl: string, signer: KeyPairSigner, text: string): Promise<string> {
  const rpc = createSolanaRpc(rpcUrl);
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions([getAddMemoInstruction({ memo: text, signers: [signer] })], m),
  );
  const tx = await signTransactionMessageWithSigners(msg);
  const sig = getSignatureFromTransaction(tx);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", skipPreflight: false }).send();
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const { value } = await rpc.getSignatureStatuses([sig]).send();
    const st = value[0];
    if (st?.err) throw new Error(`memo tx failed: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return sig;
  }
  throw new Error(`memo tx not confirmed in time: ${sig}`);
}
