import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { GRAPH_VERSION, type Provider } from "./platforms";

type Config = { authorize: string; clientId: () => string | undefined; scopes: string; extra: Record<string, string> };

export const CONFIG: Record<Provider, Config> = {
  meta: {
    authorize: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    clientId: () => process.env.META_APP_ID,
    scopes: "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management",
    extra: {},
  },
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    scopes: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
    extra: { access_type: "offline", prompt: "consent", response_type: "code" },
  },
  tiktok: {
    authorize: "https://www.tiktok.com/v2/auth/authorize/",
    clientId: () => process.env.TIKTOK_CLIENT_KEY,
    scopes: "user.info.basic,video.publish",
    extra: { response_type: "code" },
  },
};

const key = () => {
  const k = process.env.OAUTH_STATE_KEY || process.env.ENCRYPTION_MASTER_KEY;
  if (!k) throw new Error("OAUTH_STATE_KEY is not set");
  return k;
};
const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

/** The `state` value: ties the returning browser to the teacher and provider that started the connection. */
export function makeState(teacherId: string, provider: Provider, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ t: teacherId, p: provider, e: now + 10 * 60_000, n: randomBytes(8).toString("hex") })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
export function readState(state: string, teacherId: string, provider: Provider, now = Date.now()): boolean {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString()) as { t: string; p: string; e: number };
    return v.t === teacherId && v.p === provider && v.e > now;
  } catch {
    return false;
  }
}

export const redirectUri = (provider: Provider) => `${process.env.APP_URL ?? ""}/connect/${provider}/callback`;

export function authorizeUrl(provider: Provider, state: string): string | null {
  const c = CONFIG[provider];
  const id = c.clientId();
  if (!id || !process.env.APP_URL) return null;
  const q = new URLSearchParams({ ...c.extra, [provider === "tiktok" ? "client_key" : "client_id"]: id, redirect_uri: redirectUri(provider), scope: c.scopes, state });
  if (provider === "meta") q.set("response_type", "code");
  return `${c.authorize}?${q}`;
}
