import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";

describe("loadConfig", () => {
  it("uses the Pro base when a key is set", () => {
    const c = loadConfig({ CG_API_KEY: "k" });
    expect(c.cgBase).toBe("https://pro-api.coingecko.com/api/v3");
    expect(c.publicMode).toBe(false);
  });
  it("falls back to the public onchain API without a key", () => {
    const c = loadConfig({});
    expect(c.publicMode).toBe(true);
    expect(c.cgBase).toBe("https://api.geckoterminal.com/api/v2");
  });
  it("has sane defaults", () => {
    const c = loadConfig({});
    expect(c.port).toBe(8080);
    expect(c.dailyCreditCap).toBe(40000);
  });
});
