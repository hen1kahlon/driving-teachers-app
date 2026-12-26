/**
 * Asks every outside service one harmless question, to learn whether the settings really work.
 * Nothing is sent to a person, published, uploaded or paid for, and no teacher data is involved.
 * Only setting NAMES and fixed texts come out of here: never a value, and never a service's own answer.
 */
import { randomBytes } from "node:crypto";
import { keyProviderFromEnv } from "../crypto/key-provider";
import { GRAPH_VERSION } from "../social/platforms";
import { SONIOX_MODEL, TRANSCRIBERS, TRANSCRIBER_KEYS, openAiModel, sonioxBase, type Transcriber } from "../video/transcribe";

export type Env = Record<string, string | undefined>;
export type Status = "missing" | "set" | "ok" | "attention" | "refused" | "unreachable";
export type Connection = { id: string; name: string; status: Status; missing: string[]; note?: string };
type Outcome = { status: Exclude<Status, "missing" | "set">; note?: string };
type Service = { id: string; name: string; needs: string[]; probe: (env: Env) => Promise<Outcome> };

export const STATUS_TEXT: Record<Status, string> = {
  missing: "לא מוגדר",
  set: "עוד לא נבדק",
  ok: "עובד",
  attention: "דורש טיפול",
  refused: "המפתח לא התקבל",
  unreachable: "אין תשובה",
};

type Answer = { status: number; body: Record<string, unknown> };
async function ask(url: string, init: RequestInit = {}): Promise<Answer> {
  const res = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown> };
}
const postForm = (url: string, body: Record<string, string>) =>
  ask(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });

/** What most services mean: 200 works, 400/401/403 the key is wrong, anything else is their fault for now. */
const byStatus = (s: number, okNote?: string): Outcome =>
  s === 200 ? { status: "ok", note: okNote } : [400, 401, 403].includes(s) ? { status: "refused" } : s === 404 ? { status: "attention", note: "המפתח עובד, אבל המודל שהוגדר לא נמצא." } : { status: "unreachable" };

const bearer = (key: string | undefined) => ({ headers: { authorization: `Bearer ${key}` } });

export const TRANSCRIBE_SERVICES: Record<Transcriber, Service> = {
  soniox: {
    id: "soniox", name: "תמלול: Soniox", needs: [TRANSCRIBER_KEYS.soniox],
    probe: async (env) => {
      const r = await ask(`${sonioxBase(env)}/v1/models`, bearer(env.SONIOX_API_KEY));
      if (r.status === 401) return { status: "refused", note: "המפתח שייך לאזור שבו נפתח הפרויקט. צריך מפתח של פרויקט באירופה." };
      if (r.status !== 200) return byStatus(r.status);
      const models = (r.body.models ?? []) as { id?: string; languages?: { code?: string }[] }[];
      const m = models.find((x) => x.id === SONIOX_MODEL);
      if (!m) return { status: "attention", note: "המפתח עובד, אבל המודל שבקוד כבר לא מוצע. צריך לעדכן את הקוד." };
      if (m.languages && !m.languages.some((l) => l.code === "he")) return { status: "attention", note: "המפתח עובד, אבל המודל לא מציין עברית." };
      return { status: "ok", note: env.SONIOX_REGION === "us" ? "אזור ארה\"ב: רק לסרטונים מומצאים." : "אזור אירופה." };
    },
  },
  elevenlabs: {
    id: "elevenlabs", name: "תמלול: ElevenLabs", needs: [TRANSCRIBER_KEYS.elevenlabs],
    probe: async (env) => {
      const r = await ask("https://api.elevenlabs.io/v1/models", { headers: { "xi-api-key": env.ELEVENLABS_API_KEY! } });
      // A key limited to transcription may not list models: it is a real key all the same.
      if (r.status === 401 && JSON.stringify(r.body).includes("missing_permissions")) return { status: "ok", note: "המפתח מוגבל. התמלול עצמו ייבדק בסרטון הראשון." };
      return byStatus(r.status);
    },
  },
  openai: {
    id: "openai", name: "תמלול: OpenAI", needs: [TRANSCRIBER_KEYS.openai],
    probe: async (env) => byStatus((await ask(`https://api.openai.com/v1/models/${encodeURIComponent(openAiModel(env))}`, bearer(env.OPENAI_API_KEY))).status, "המודל נסגר ב-26.2.2027."),
  },
};

const appSettings: Service = {
  id: "app", name: "הגדרות האפליקציה", needs: ["APP_URL", "CRON_SECRET", "OAUTH_STATE_KEY", "SUPPORT_CODE_KEY"],
  probe: async (env) => {
    let origin = "";
    try { origin = new URL(env.APP_URL!).origin; } catch { /* handled below */ }
    if (origin !== env.APP_URL || !origin.startsWith("https://")) return { status: "attention", note: "APP_URL צריך להיות הכתובת המלאה, עם https ובלי לוכסן בסוף." };
    if ([env.CRON_SECRET!, env.OAUTH_STATE_KEY!, env.SUPPORT_CODE_KEY!].some((x) => x.length < 32)) return { status: "attention", note: "אחת המחרוזות הסודיות קצרה מ-32 תווים." };
    return { status: "ok" };
  },
};

export const WEB_SERVICES: Service[] = [
  appSettings,
  {
    id: "anthropic", name: "קריאת קבלות: Claude", needs: ["ANTHROPIC_API_KEY"],
    probe: async (env) => byStatus((await ask(`https://api.anthropic.com/v1/models/${encodeURIComponent(env.OCR_MODEL || "claude-haiku-5-5")}`, { headers: { "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" } })).status, "לא נבדק אם יש יתרה בחשבון."),
  },
  {
    id: "kms", name: "מפתח הצפנה: AWS תל אביב", needs: ["KMS_KEY_ARN", "KMS_ACCESS_KEY_ID", "KMS_SECRET_ACCESS_KEY"],
    probe: async (env) => {
      const provider = keyProviderFromEnv({ ...env, ENCRYPTION_KEY_PROVIDER: "aws-kms" } as unknown as NodeJS.ProcessEnv, { realTeachersOpen: true });
      const sample = randomBytes(32); // made up here, belongs to nobody
      if (!(await provider.unwrap(await provider.wrap(sample))).equals(sample)) return { status: "attention", note: "ההצפנה והפענוח לא החזירו אותו ערך." };
      return env.ENCRYPTION_KEY_PROVIDER === "aws-kms" ? { status: "ok" } : { status: "attention", note: "המפתח עובד, אבל האפליקציה עוד לא משתמשת בו. צריך לשנות את ENCRYPTION_KEY_PROVIDER ל-aws-kms." };
    },
  },
  {
    id: "resend", name: "מיילים: Resend", needs: ["RESEND_API_KEY", "MAIL_FROM", "ADMIN_ALERT_EMAIL"],
    probe: async (env) => {
      const r = await ask("https://api.resend.com/domains?limit=100", bearer(env.RESEND_API_KEY));
      if (r.status === 401 && r.body.name === "restricted_api_key") return { status: "ok", note: "המפתח מוגבל לשליחה, ולכן לא נבדק אם הדומיין מאומת." };
      if (r.status !== 200) return byStatus(r.status);
      const domain = /@([^>\s]+)/.exec(env.MAIL_FROM!)?.[1]?.toLowerCase();
      const found = ((r.body.data ?? []) as { name?: string; status?: string }[]).find((d) => d.name === domain);
      return found?.status === "verified" ? { status: "ok" } : { status: "attention", note: "המפתח עובד, אבל הדומיין של כתובת השולח לא מאומת ב-Resend." };
    },
  },
  {
    id: "meta", name: "אינסטגרם ופייסבוק", needs: ["META_APP_ID", "META_APP_SECRET", "APP_URL"],
    probe: async (env) => {
      const r = await ask(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${new URLSearchParams({ client_id: env.META_APP_ID!, client_secret: env.META_APP_SECRET!, grant_type: "client_credentials" })}`);
      return byStatus(r.status, "כדי שמורים אחרים יתחברו צריך אישור של Meta.");
    },
  },
  {
    id: "google", name: "יוטיוב", needs: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APP_URL"],
    probe: async (env) => {
      // A made-up code. "invalid_grant" means that Google knew the app and its secret, and refused only the code.
      const r = await postForm("https://oauth2.googleapis.com/token", { grant_type: "authorization_code", code: "connection-check", client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${env.APP_URL}/connect/google/callback` });
      if (r.body.error === "invalid_grant") return { status: "ok", note: "עד הבדיקה של יוטיוב, סרטונים שעולים נשארים פרטיים." };
      if (r.body.error === "redirect_uri_mismatch") return { status: "attention", note: "כתובת החזרה לא רשומה באפליקציה ב-Google." };
      return r.status >= 500 ? { status: "unreachable" } : { status: "refused" };
    },
  },
  {
    id: "tiktok", name: "טיקטוק", needs: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "APP_URL"],
    probe: async (env) => {
      const r = await postForm("https://open.tiktokapis.com/v2/oauth/token/", { client_key: env.TIKTOK_CLIENT_KEY!, client_secret: env.TIKTOK_CLIENT_SECRET!, grant_type: "client_credentials" });
      if (r.body.access_token) return { status: "ok", note: "עד הבדיקה של טיקטוק, כל הפוסטים פרטיים." };
      return r.status >= 500 || ["server_error", "temporarily_unavailable"].includes(String(r.body.error)) ? { status: "unreachable" } : { status: "refused" };
    },
  },
];

/** Looks at the settings, and with `probe` also asks each configured service. One that fails never hides the others. */
export async function checkConnections(services: Service[], env: Env, opts: { probe: boolean }): Promise<Connection[]> {
  return Promise.all(services.map(async ({ id, name, needs, probe }) => {
    const missing = needs.filter((n) => !env[n]?.trim());
    if (missing.length) return { id, name, status: "missing" as const, missing };
    if (!opts.probe) return { id, name, status: "set" as const, missing };
    try {
      return { id, name, missing, ...(await probe(env)) };
    } catch (e) {
      // AWS answers a wrong key, a wrong permission or a wrong address by throwing.
      if (id === "kms" && !isNetworkFault(e)) return { id, name, status: "refused" as const, missing, note: "AWS סירב, או שכתובת המפתח לא באזור תל אביב. לבדוק את שלושת הערכים ואת ההרשאה." };
      return { id, name, status: "unreachable" as const, missing };
    }
  }));
}
const isNetworkFault = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || /ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|socket/i.test(`${(e as { code?: string }).code ?? ""} ${e.message}`));

/** The transcription services that have a key on this computer. */
export function workerTranscribers(env: Env): Service[] {
  return TRANSCRIBERS.filter((t) => env[TRANSCRIBER_KEYS[t]]).map((t) => TRANSCRIBE_SERVICES[t]);
}

