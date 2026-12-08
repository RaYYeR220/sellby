import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 30 * 86400e3;

/** Stateless session tokens: base64url(wallet.expiry).hmac. */
export function createSessions(secret: string, now: () => number = Date.now) {
  const mac = (s: string) => createHmac("sha256", secret).update(s).digest("base64url");
  return {
    issue(wallet: string): string {
      const body = Buffer.from(`${wallet}.${now() + TTL_MS}`).toString("base64url");
      return `${body}.${mac(body)}`;
    },
    verify(token: string | undefined | null): string | null {
      if (!token) return null;
      const [body, sig] = token.split(".");
      if (!body || !sig) return null;
      const want = Buffer.from(mac(body));
      const got = Buffer.from(sig);
      if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
      const [wallet, exp] = Buffer.from(body, "base64url").toString().split(".");
      if (!wallet || !exp || Number(exp) < now()) return null;
      return wallet;
    },
  };
}

export type Sessions = ReturnType<typeof createSessions>;
