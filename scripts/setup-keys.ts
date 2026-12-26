// Puts the owner's keys in their places: Vercel for the site, .env.worker for the editing computer.
// The owner runs it (double-click setup-keys.cmd) and pastes each key here. A key is never shown, logged,
// or put on a command line, and goes only to those two places. Each service is asked one harmless question first.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { STATUS_TEXT, TRANSCRIBE_SERVICES, WEB_SERVICES, checkConnections } from "../src/lib/connections/check";
import { withSetting } from "../src/lib/connections/env-file";

/** Only what the editing computer needs. No Vercel, so no sign-in on the way: setup-video.cmd */
const VIDEO_ONLY = process.argv.includes("--video");
const PROJECT = "driving-teachers-app";
const SITE = "https://driving-teachers-app.vercel.app";
const WORKER_FILE = ".env.worker";

type Ask = { name: string; text: string };
type Group = { title: string; id: string; to: "vercel" | "worker"; open?: string; how: string; ask: Ask[] };
const GROUPS: Group[] = [
  { id: "anthropic", title: "קריאת קבלות: Claude", to: "vercel", open: "https://platform.claude.com/settings/keys", how: "יוצרים מפתח חדש (Create key) ומעתיקים.", ask: [{ name: "ANTHROPIC_API_KEY", text: "המפתח של Claude" }] },
  { id: "soniox", title: "תמלול: Soniox", to: "worker", open: "https://console.soniox.com", how: "בפרויקט באזור Europe יוצרים API key.", ask: [{ name: "SONIOX_API_KEY", text: "המפתח של Soniox" }] },
  { id: "elevenlabs", title: "תמלול: ElevenLabs", to: "worker", open: "https://elevenlabs.io/app/settings/api-keys", how: "יוצרים מפתח עם הרשאה ל-Speech to Text בלבד.", ask: [{ name: "ELEVENLABS_API_KEY", text: "המפתח של ElevenLabs" }] },
  { id: "", title: "המסד, בשביל מחשב העריכה", to: "worker", open: "https://supabase.com/dashboard/project/_/settings/api-keys", how: "בוחרים את הפרויקט driving-teachers-app. צריך את כתובת הפרויקט ואת ה-Secret key.", ask: [{ name: "NEXT_PUBLIC_SUPABASE_URL", text: "כתובת הפרויקט (https://...supabase.co)" }, { name: "SUPABASE_SECRET_KEY", text: "ה-Secret key" }] },
  { id: "kms", title: "הצפנה: AWS תל אביב", to: "vercel", open: "https://il-central-1.console.aws.amazon.com/kms/home?region=il-central-1", how: "לפי חלק 3 במדריך.", ask: [{ name: "KMS_KEY_ARN", text: "ה-ARN של המפתח" }, { name: "KMS_ACCESS_KEY_ID", text: "Access key ID" }, { name: "KMS_SECRET_ACCESS_KEY", text: "Secret access key" }] },
  { id: "google", title: "יוטיוב: Google", to: "vercel", open: "https://console.cloud.google.com/auth/clients", how: `יוצרים OAuth client מסוג Web, עם כתובת החזרה ${SITE}/connect/google/callback`, ask: [{ name: "GOOGLE_CLIENT_ID", text: "Client ID" }, { name: "GOOGLE_CLIENT_SECRET", text: "Client secret" }] },
  { id: "meta", title: "אינסטגרם ופייסבוק: Meta", to: "vercel", open: "https://developers.facebook.com/apps/", how: `כתובת החזרה: ${SITE}/connect/meta/callback`, ask: [{ name: "META_APP_ID", text: "App ID" }, { name: "META_APP_SECRET", text: "App secret" }] },
  { id: "tiktok", title: "טיקטוק", to: "vercel", open: "https://developers.tiktok.com/apps/", how: `כתובת החזרה: ${SITE}/connect/tiktok/callback`, ask: [{ name: "TIKTOK_CLIENT_KEY", text: "Client key" }, { name: "TIKTOK_CLIENT_SECRET", text: "Client secret" }] },
];

/** A fixed command line only: what the owner pasted never becomes part of it. */
function vercel(args: string[], input?: string): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(`npx --yes vercel@latest ${args.join(" ")}`, { shell: true, stdio: [input === undefined ? "inherit" : "pipe", "pipe", input === undefined ? "inherit" : "ignore"] });
    let out = "";
    p.stdout!.on("data", (d) => (out += d));
    p.on("error", () => resolve({ ok: false, out: "" }));
    p.on("close", (c) => resolve({ ok: c === 0, out }));
    if (input !== undefined) p.stdin!.end(input);
  });
}

/** Reads one line. A hidden one shows stars for a paste, and not its length. */
function question(text: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(`${text}: `);
    const { stdin } = process;
    let value = "";
    if (hidden) stdin.setRawMode?.(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onData = (chunk: string) => {
      for (const c of chunk) {
        if (c === "\u0003") process.exit(1);
        if (c === "\r" || c === "\n") {
          stdin.off("data", onData);
          if (hidden) stdin.setRawMode?.(false);
          stdin.pause();
          process.stdout.write("\n");
          return resolve(value.trim());
        }
        if (c === "\b" || c === "\u007f") value = value.slice(0, -1);
        else if (c >= " ") { if (hidden && !value) process.stdout.write("***"); value += c; }
      }
    };
    stdin.on("data", onData);
  });
}

const toVercel = async (name: string, value: string) => {
  const { ok } = await vercel(["env", "add", name, "--environment", "production", "--project", PROJECT, "--sensitive", "--force", "--yes"], value);
  console.log(ok ? `  נשמר ב-Vercel: ${name}` : `  לא נשמר ב-Vercel: ${name}. אפשר להריץ שוב.`);
  return ok;
};
const toWorker = (name: string, value: string) => {
  writeFileSync(WORKER_FILE, withSetting(readFileSync(WORKER_FILE, "utf8"), name, value));
  console.log(`  נשמר במחשב: ${name}`);
};
const openPage = (url: string) => { if (process.platform === "win32") spawn("explorer.exe", [`"${url}"`], { windowsVerbatimArguments: true, stdio: "ignore" }).unref(); else console.log(`  ${url}`); };

const saved = (name: string) => new RegExp(`^${name}=.+`, "m").test(readFileSync(WORKER_FILE, "utf8"));

async function askGroup(g: Group): Promise<Record<string, string> | null> {
  console.log(`  ${g.how}`);
  if (g.open) openPage(g.open);
  const values: Record<string, string> = {};
  for (const a of g.ask) {
    const v = await question(`  ${a.text}`, true);
    if (!v) break;
    values[a.name] = v;
  }
  if (Object.keys(values).length < g.ask.length) { console.log("  דילגנו. לא נשמר כלום."); return null; }
  if (g.id) {
    const service = [...WEB_SERVICES, ...Object.values(TRANSCRIBE_SERVICES)].filter((s) => s.id === g.id);
    const [r] = await checkConnections(service, { APP_URL: SITE, ...values }, { probe: true });
    console.log(`  בדיקה: ${STATUS_TEXT[r.status]}${r.note ? `. ${r.note}` : ""}`);
    if (r.status === "refused") { console.log("  לא נשמר. כדאי ליצור מפתח חדש ולהריץ שוב."); return null; }
  }
  return values;
}

/** What the owner just copied. Read only after they pressed Enter, never shown, and used only if it looks like a missing key. */
const clipboard = () => (process.platform === "win32" ? (spawnSync("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" }).stdout ?? "").trim() : "");
const clearClipboard = () => { if (process.platform === "win32") spawnSync("powershell.exe", ["-NoProfile", "-Command", "Set-Clipboard -Value ' '"]); };

/** Two keys, in any order: the owner copies one and presses Enter. Returns whether the editing can start. */
async function videoKeys(): Promise<boolean> {
  const missing = () => [
    ...(saved("SUPABASE_SECRET_KEY") ? [] : [{ name: "SUPABASE_SECRET_KEY", title: "Supabase", id: "", looks: /^sb_secret_[\w-]{20,}$/, where: "תחת Secret keys, סימן ההעתקה ליד המפתח שמתחיל ב-sb_secret_" }]),
    ...(saved("ELEVENLABS_API_KEY") || saved("SONIOX_API_KEY") ? [] : [{ name: "ELEVENLABS_API_KEY", title: "ElevenLabs", id: "elevenlabs", looks: /^sk_[\w-]{20,}$/, where: "Create API key, עם הרשאה ל-Speech to Text בלבד" }]),
  ];
  if (!saved("NEXT_PUBLIC_SUPABASE_URL")) {
    const v = await question("  כתובת הפרויקט ב-Supabase (https://...supabase.co)");
    if (/^https:\/\/[a-z]{20}\.supabase\.co\/?$/.test(v)) toWorker("NEXT_PUBLIC_SUPABASE_URL", v);
  }
  // The saved address names the project, so its own keys page opens and not the list of projects.
  const ref = /^NEXT_PUBLIC_SUPABASE_URL=https:\/\/([a-z]{20})\./m.exec(readFileSync(WORKER_FILE, "utf8"))?.[1] ?? "_";
  const pages: Record<string, string> = { Supabase: `https://supabase.com/dashboard/project/${ref}/settings/api-keys`, ElevenLabs: "https://elevenlabs.io/app/settings/api-keys" };
  console.log("\nמפתחות לעריכת הסרטונים. הם נשמרים רק במחשב הזה, ולא מוצגים על המסך.\nלא צריך להדביק: מעתיקים מפתח בדפדפן, חוזרים לכאן ולוחצים Enter. הסדר לא משנה.");
  for (const m of missing()) openPage(pages[m.title]);
  for (let left = missing(), tries = 0; left.length && tries < 12; left = missing(), tries++) {
    console.log(`\nעוד חסר:\n${left.map((m) => `  ${m.title}: ${m.where}`).join("\n")}`);
    const value = (await question("  העתקת מפתח? Enter", true)) || clipboard();
    const m = left.find((x) => x.looks.test(value));
    if (!m) { console.log("  מה שהועתק הוא לא אחד המפתחות האלה. לא נשמר כלום. מעתיקים שוב ולוחצים Enter."); continue; }
    if (m.id) {
      const [r] = await checkConnections(Object.values(TRANSCRIBE_SERVICES).filter((s) => s.id === m.id), { [m.name]: value }, { probe: true });
      console.log(`  בדיקה: ${STATUS_TEXT[r.status]}${r.note ? `. ${r.note}` : ""}`);
      if (r.status === "refused") { console.log("  לא נשמר. צריך ליצור מפתח חדש."); continue; }
    }
    toWorker(m.name, value);
    clearClipboard();
  }
  const ready = saved("NEXT_PUBLIC_SUPABASE_URL") && missing().length === 0;
  console.log(ready ? "\nשני המפתחות שמורים. העריכה מתחילה עכשיו." : "\nעוד חסר מפתח. מה שנשמר נשאר, ואפשר להריץ שוב.");
  return ready;
}

async function main() {
  if (!process.stdin.isTTY) throw new Error("needs a window");
  if (!existsSync(WORKER_FILE)) writeFileSync(WORKER_FILE, readFileSync(".env.worker.example", "utf8"));
  if (VIDEO_ONLY) { if (!(await videoKeys())) process.exitCode = 2; return; }
  console.log("\nהכלי שומר את המפתחות שלך במקומות הנכונים. מפתח שמדביקים לא מוצג על המסך.\nבכל שלב אפשר ללחוץ Enter כדי לדלג, ולהריץ שוב אחר כך.\n");

  if (!(await vercel(["whoami"], "")).ok) {
    console.log("צריך להתחבר פעם אחת ל-Vercel. ייפתח דפדפן, ושם מאשרים.");
    if (!(await vercel(["login"])).ok) return console.log("ההתחברות לא הושלמה. אפשר להריץ שוב.");
  }
  const list = await vercel(["env", "list", "--environment", "production", "--project", PROJECT], "");
  if (!list.ok) return console.log("אין גישה לפרויקט ב-Vercel. צריך להתחבר לחשבון שבו נמצאת האפליקציה.");
  let changed = false;

  console.log("\nהגדרות האפליקציה");
  for (const name of ["CRON_SECRET", "OAUTH_STATE_KEY", "SUPPORT_CODE_KEY"]) {
    // One that exists stays: a new one would cut off what already relies on it.
    if (new RegExp(`\\b${name}\\b`).test(list.out)) { console.log(`  כבר קיים: ${name}`); continue; }
    const value = randomBytes(32).toString("base64url");
    if (!(await toVercel(name, value))) continue;
    changed = true;
    if (name === "CRON_SECRET") { toWorker("CRON_SECRET", value); toWorker("APP_URL", SITE); }
  }

  for (const g of GROUPS) {
    console.log(`\n${g.title}`);
    if ((await question("  לטפל עכשיו? כ = כן, Enter = דילוג")).search(/^(כ|y|f)/i) !== 0) continue; // f: the same key on an English keyboard
    const values = await askGroup(g);
    if (!values) continue;
    for (const [name, value] of Object.entries(values)) {
      if (g.to === "worker") toWorker(name, value);
      else if (await toVercel(name, value)) changed = true;
    }
  }

  if (changed && (await question("\nכדי שהאתר יכיר את ההגדרות צריך לבנות אותו מחדש. לבנות עכשיו? כ = כן")).search(/^(כ|y|f)/i) === 0) {
    const { ok } = await vercel(["redeploy", SITE.replace("https://", ""), "--environment", "production"], "");
    console.log(ok ? `האתר עודכן. בודקים כאן: ${SITE}/admin/connections` : "הבנייה מחדש לא הצליחה. אפשר לעשות Redeploy מתוך Vercel.");
  }
  console.log("\nסיימנו. את העריכה מפעילים בלחיצה כפולה על worker\\start.cmd.");
}
main().then(() => process.exit(), () => { console.error("משהו השתבש, ולא נשמר שום דבר נוסף. אפשר להריץ שוב."); process.exit(1); });
