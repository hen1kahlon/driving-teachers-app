import { afterEach, describe, expect, it, vi } from "vitest";
import { TRANSCRIBE_SERVICES, WEB_SERVICES, checkConnections, type Env } from "@/lib/connections/check";

afterEach(() => vi.unstubAllGlobals());
const service = (id: string) => [WEB_SERVICES.find((s) => s.id === id) ?? TRANSCRIBE_SERVICES[id as "soniox"]];
async function check(id: string, env: Env, answer: () => Response) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => { urls.push(url); return answer(); });
  return { result: (await checkConnections(service(id), env, { probe: true }))[0], urls };
}
const META = { META_APP_ID: "1", META_APP_SECRET: "TRAP-secret", APP_URL: "https://a.test" };
const GOOGLE = { GOOGLE_CLIENT_ID: "1", GOOGLE_CLIENT_SECRET: "TRAP-secret", APP_URL: "https://a.test" };
const TIKTOK = { TIKTOK_CLIENT_KEY: "1", TIKTOK_CLIENT_SECRET: "TRAP-secret", APP_URL: "https://a.test" };
const MAIL = { RESEND_API_KEY: "TRAP-secret", MAIL_FROM: "App <reports@a.test>", ADMIN_ALERT_EMAIL: "x@a.test" };

describe("connection check", () => {
  it("asks nobody when a setting is missing, or when only the settings were asked about", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const none = await checkConnections(WEB_SERVICES, {}, { probe: true });
    expect(none.every((c) => c.status === "missing" && c.missing.length > 0)).toBe(true);
    expect((await checkConnections(service("meta"), META, { probe: false }))[0].status).toBe("set");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("tells a wrong key from a service that is down", async () => {
    const env = { ANTHROPIC_API_KEY: "TRAP-secret" };
    expect((await check("anthropic", env, () => Response.json({}))).result.status).toBe("ok");
    expect((await check("anthropic", env, () => Response.json({}, { status: 401 }))).result.status).toBe("refused");
    expect((await check("anthropic", env, () => Response.json({}, { status: 404 }))).result.status).toBe("attention");
    expect((await check("anthropic", env, () => Response.json({}, { status: 529 }))).result.status).toBe("unreachable");
    expect((await check("anthropic", env, () => { throw new TypeError("fetch failed"); })).result.status).toBe("unreachable");
  });

  it("mail: only a verified domain of the sender counts", async () => {
    const domains = (name: string, status: string) => () => Response.json({ data: [{ name, status }] });
    expect((await check("resend", MAIL, domains("a.test", "verified"))).result.status).toBe("ok");
    expect((await check("resend", MAIL, domains("a.test", "partially_failed"))).result.status).toBe("attention");
    expect((await check("resend", MAIL, domains("b.test", "verified"))).result.status).toBe("attention");
    expect((await check("resend", MAIL, () => Response.json({ name: "restricted_api_key" }, { status: 401 }))).result.status).toBe("ok");
    expect((await check("resend", MAIL, () => Response.json({ name: "validation_error" }, { status: 400 }))).result.status).toBe("refused");
  });

  it("networks: the app and its secret are recognised without connecting an account", async () => {
    expect((await check("google", GOOGLE, () => Response.json({ error: "invalid_grant" }, { status: 400 }))).result.status).toBe("ok");
    expect((await check("google", GOOGLE, () => Response.json({ error: "invalid_client" }, { status: 401 }))).result.status).toBe("refused");
    expect((await check("google", GOOGLE, () => Response.json({ error: "redirect_uri_mismatch" }, { status: 400 }))).result.status).toBe("attention");
    expect((await check("tiktok", TIKTOK, () => Response.json({ access_token: "t" }))).result.status).toBe("ok");
    expect((await check("tiktok", TIKTOK, () => Response.json({ error: "invalid_client" }))).result.status).toBe("refused"); // it answers 200 also for a fault
    expect((await check("meta", META, () => Response.json({ error: {} }, { status: 400 }))).result.status).toBe("refused");
  });

  it("transcription: Europe, the model of the code, and Hebrew", async () => {
    const env = { SONIOX_API_KEY: "TRAP-secret" };
    const models = (id: string, code: string) => () => Response.json({ models: [{ id, languages: [{ code }] }] });
    const good = await check("soniox", env, models("stt-async-v6", "he"));
    expect([good.result.status, good.urls]).toEqual(["ok", ["https://api.eu.soniox.com/v1/models"]]);
    expect((await check("soniox", env, models("stt-async-v5", "he"))).result.status).toBe("attention");
    expect((await check("soniox", env, models("stt-async-v6", "en"))).result.status).toBe("attention");
  });

  it("the app's own settings: a full address and long secrets", async () => {
    const long = "x".repeat(40), env = { APP_URL: "https://a.test", CRON_SECRET: long, OAUTH_STATE_KEY: long, SUPPORT_CODE_KEY: long };
    const status = async (e: Env) => (await checkConnections(service("app"), e, { probe: true }))[0].status;
    expect(await status(env)).toBe("ok");
    expect(await status({ ...env, APP_URL: "https://a.test/" })).toBe("attention");
    expect(await status({ ...env, APP_URL: "a.test" })).toBe("attention");
    expect(await status({ ...env, CRON_SECRET: "short" })).toBe("attention");
  });

  it("a wrong KMS setting is a refusal, without calling AWS", async () => {
    const env = { KMS_KEY_ARN: "arn:aws:kms:us-east-1:1:key/TRAP", KMS_ACCESS_KEY_ID: "TRAP-id", KMS_SECRET_ACCESS_KEY: "TRAP-secret" };
    const [c] = await checkConnections(service("kms"), env, { probe: true });
    expect(c.status).toBe("refused");
    expect(JSON.stringify(c)).not.toContain("TRAP");
  });

  it("never gives out a value or the service's own words", async () => {
    for (const [id, env] of [["meta", META], ["google", GOOGLE], ["tiktok", TIKTOK], ["resend", MAIL]] as const) {
      const { result } = await check(id, env, () => Response.json({ error: "TRAP-answer", message: "TRAP-answer" }, { status: 400 }));
      expect(JSON.stringify(result)).not.toContain("TRAP");
    }
  });
});
