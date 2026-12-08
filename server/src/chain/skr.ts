import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
} from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

export const SKR_MINT = address("SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3");
export const SKR_DECIMALS = 6;
export const PRO_PRICE_SKR = 500n;
export const PRO_PRICE_RAW = PRO_PRICE_SKR * 10n ** BigInt(SKR_DECIMALS);
export const PRO_DAYS = 30;

export const invoiceMemo = (invoiceId: string) => `sellby:pro:${invoiceId}`;

export async function ataOf(owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint: SKR_MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return ata;
}

/** Unsigned v0 transfer of 500 SKR from `payer` to the server wallet, tagged with the invoice memo. */
export async function buildSkrInvoiceTx(
  payer: string,
  serverWallet: string,
  invoiceId: string,
  latest: { blockhash: string; lastValidBlockHeight: bigint },
): Promise<string> {
  const payerAddr = address(payer);
  const serverAddr = address(serverWallet);
  const signer = createNoopSigner(payerAddr);
  const source = await ataOf(payerAddr);
  const destination = await ataOf(serverAddr);
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: latest.blockhash as Blockhash, lastValidBlockHeight: latest.lastValidBlockHeight }, m),
    (m) =>
      appendTransactionMessageInstructions(
        [
          getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata: destination, owner: serverAddr, mint: SKR_MINT }),
          getTransferCheckedInstruction({ source, mint: SKR_MINT, destination, authority: signer, amount: PRO_PRICE_RAW, decimals: SKR_DECIMALS }),
          getAddMemoInstruction({ memo: invoiceMemo(invoiceId) }),
        ],
        m,
      ),
  );
  return getBase64EncodedWireTransaction(compileTransaction(msg));
}

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string };
}

export interface ParsedTx {
  meta: { err: unknown; preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[]; logMessages?: string[] } | null;
  transaction: { message: { instructions: Array<{ program?: string; parsed?: unknown }> } };
}

/** Checks a confirmed transaction paid >= 500 SKR to the server wallet and carries this invoice's memo. */
export function verifySkrPayment(tx: ParsedTx | null, invoiceId: string, serverWallet: string, payer: string): { ok: boolean; reason?: string } {
  if (!tx || !tx.meta) return { ok: false, reason: "transaction not found yet" };
  if (tx.meta.err) return { ok: false, reason: "transaction failed" };
  const memoOk =
    tx.transaction.message.instructions.some((ix) => ix.program === "spl-memo" && ix.parsed === invoiceMemo(invoiceId)) ||
    (tx.meta.logMessages ?? []).some((l) => l.includes(invoiceMemo(invoiceId)));
  if (!memoOk) return { ok: false, reason: "memo does not match the invoice" };
  const amt = (list: TokenBalance[] | undefined, owner: string) =>
    (list ?? []).filter((b) => b.mint === SKR_MINT && b.owner === owner).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const gained = amt(tx.meta.postTokenBalances, serverWallet) - amt(tx.meta.preTokenBalances, serverWallet);
  if (gained < PRO_PRICE_RAW) return { ok: false, reason: "less than 500 SKR reached Sellby" };
  const spent = amt(tx.meta.preTokenBalances, payer) - amt(tx.meta.postTokenBalances, payer);
  if (spent < PRO_PRICE_RAW) return { ok: false, reason: "payment did not come from this wallet" };
  return { ok: true };
}
