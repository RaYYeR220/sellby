import { existsSync, readFileSync } from "node:fs";
import { cert, initializeApp, type App } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface Push {
  readonly enabled: boolean;
  send(tokens: string[], msg: PushMessage): Promise<{ sent: number; invalid: string[] }>;
}

/** FCM sender. Without credentials it logs and sends nothing, so local runs and tests never push. */
export function createPush(credentialsPath?: string, log: (s: string) => void = console.log): Push {
  if (!credentialsPath || !existsSync(credentialsPath)) {
    return {
      enabled: false,
      async send(tokens, msg) {
        log(`[push disabled] ${tokens.length} device(s): ${msg.title} — ${msg.body}`);
        return { sent: 0, invalid: [] };
      },
    };
  }
  const app: App = initializeApp({ credential: cert(JSON.parse(readFileSync(credentialsPath, "utf8"))) }, "sellby");
  const messaging = getMessaging(app);
  return {
    enabled: true,
    async send(tokens, msg) {
      if (tokens.length === 0) return { sent: 0, invalid: [] };
      const res = await messaging.sendEachForMulticast({
        tokens,
        notification: { title: msg.title, body: msg.body },
        data: msg.data,
        android: { priority: "high", notification: { channelId: "alarms", tag: msg.data.mint ?? undefined } },
      });
      const invalid = res.responses
        .map((r, i) => (!r.success && /registration-token-not-registered|invalid-argument/.test(r.error?.code ?? "") ? tokens[i]! : null))
        .filter((t): t is string => t !== null);
      return { sent: res.successCount, invalid };
    },
  };
}
