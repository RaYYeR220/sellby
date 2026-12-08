export interface Config {
  cgApiKey?: string;
  publicMode: boolean;
  cgBase: string;
  cgWsUrl: string;
  dbPath: string;
  port: number;
  rpcUrl: string;
  serverKeypairPath: string;
  fcmCredentialsPath?: string;
  publicUrl: string;
  dailyCreditCap: number;
}

const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.geckoterminal.com/api/v2";

function int(v: string | undefined, fallback: number): number {
  const n = v === undefined || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const key = env.CG_API_KEY?.trim() || undefined;
  return {
    cgApiKey: key,
    publicMode: !key,
    cgBase: key ? PRO_BASE : PUBLIC_BASE,
    cgWsUrl: "wss://stream.coingecko.com/v1",
    dbPath: env.DB_PATH || "data/sellby.sqlite",
    port: int(env.PORT, 8080),
    rpcUrl: env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    serverKeypairPath: env.SERVER_KEYPAIR_PATH || "keys/server-keypair.json",
    fcmCredentialsPath: env.FCM_CREDENTIALS_PATH || undefined,
    publicUrl: env.PUBLIC_URL || "http://localhost:8080",
    dailyCreditCap: int(env.CG_DAILY_CREDIT_CAP, 40000),
  };
}
