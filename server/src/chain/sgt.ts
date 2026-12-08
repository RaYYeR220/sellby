import { address, createSolanaRpc } from "@solana/kit";
import { getSeekerGenesisTokens } from "@solana-mobile/skr-genesis-token";

/** Mints of the Seeker Genesis Tokens a wallet holds (mainnet). */
export async function sgtMintsFor(rpcUrl: string, owner: string): Promise<string[]> {
  const rpc = createSolanaRpc(rpcUrl);
  const tokens = await getSeekerGenesisTokens(rpc, address(owner));
  return tokens.map((t) => String(t.mint));
}
