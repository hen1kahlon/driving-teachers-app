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
/** The keys of the site in one window, with no questions in the terminal: setup-connect.cmd */
const SITE_ONLY = process.argv.includes("--site");
/** Services named after it are asked again although they are saved: setup-connect.cmd tiktok */
const AGAIN = process.argv.slice(process.argv.indexOf("--site") + 1);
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

type Field = { name: string; label: string; looks: string; secret: boolean; known?: string };
type WindowGroup = { id: string; title: string; hint: string; page: string; fields: Field[] };
/** Asks in a normal window with a field for each key. Returns what was saved there, or null when it was closed. */
function keysWindow(title: string, intro: string, groups: WindowGroup[], message = ""): Record<string, string> | null {
  const ask = Buffer.from(JSON.stringify({ title, intro, message, groups })).toString("base64");
  const w = spawnSync("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", "scripts/keys-window.ps1"], { encoding: "utf8", env: { ...process.env, KEYS_WINDOW: ask } });
  if (w.status === 0) return JSON.parse(w.stdout) as Record<string, string>;
  console.log(w.status === 2 ? "\nהחלון נסגר בלי שמירה. מה שנשמר קודם נשאר, ואפשר להריץ שוב." : "\nהחלון לא נפתח.");
  return null;
}

/** The two keys of the editing computer. Returns whether the editing can start. */
async function videoKeys(): Promise<boolean> {
  if (!saved("NEXT_PUBLIC_SUPABASE_URL")) {
    const v = await question("  כתובת הפרויקט ב-Supabase (https://...supabase.co)");
    if (!/^https:\/\/[a-z]{20}\.supabase\.co\/?$/.test(v)) { console.log("  זו לא כתובת של פרויקט."); return false; }
    toWorker("NEXT_PUBLIC_SUPABASE_URL", v);
  }
  // The saved address names the project, so its own keys page opens and not the list of projects.
  const ref = /^NEXT_PUBLIC_SUPABASE_URL=https:\/\/([a-z]{20})\./m.exec(readFileSync(WORKER_FILE, "utf8"))?.[1] ?? "_";
  const groups = (): WindowGroup[] => [
    ...(saved("SUPABASE_SECRET_KEY") ? [] : [{ id: "supabase", title: "המסד: Supabase", hint: "תחת Secret keys, המפתח שמתחיל ב-\u200esb_secret_\u200e", page: `https://supabase.com/dashboard/project/${ref}/settings/api-keys`, fields: [{ name: "SUPABASE_SECRET_KEY", label: "Secret key", looks: "^sb_secret_[\\w-]{20,}$", secret: true }] }]),
    ...(saved("ELEVENLABS_API_KEY") || saved("SONIOX_API_KEY") ? [] : [{ id: "elevenlabs", title: "תמלול: ElevenLabs", hint: "Create API key, עם הרשאה ל-Speech to Text בלבד", page: "https://elevenlabs.io/app/settings/api-keys", fields: [{ name: "ELEVENLABS_API_KEY", label: "API key", looks: "^sk_[\\w-]{20,}$", secret: true }] }]),
  ];
  let message = "";
  while (groups().length) {
    console.log("\nנפתח חלון עם שדות למפתחות. מדביקים שם ולוחצים שמירה.");
    const got = keysWindow("מפתחות לעריכת הסרטונים", "מעתיקים כל מפתח בדפדפן, ומדביקים כאן בשדה עם Ctrl+V. המפתחות נשמרים רק במחשב הזה.", groups(), message);
    if (!got) return false;
    message = "";
    if (got.SUPABASE_SECRET_KEY) toWorker("SUPABASE_SECRET_KEY", got.SUPABASE_SECRET_KEY);
    if (got.ELEVENLABS_API_KEY) {
      if (await refused("elevenlabs", got)) message = "ElevenLabs לא קיבל את המפתח. צריך ליצור מפתח חדש.";
      else toWorker("ELEVENLABS_API_KEY", got.ELEVENLABS_API_KEY);
    }
  }
  console.log("\nשני המפתחות שמורים. העריכה מתחילה עכשיו.");
  return true;
}

/** Asks the service itself one harmless question about the new values. */
async function refused(id: string, values: Record<string, string>): Promise<boolean> {
  const service = [...WEB_SERVICES, ...Object.values(TRANSCRIBE_SERVICES)].filter((s) => s.id === id);
  const [r] = await checkConnections(service, { APP_URL: SITE, ...values }, { probe: true });
  console.log(`  בדיקה של ${r.name}: ${STATUS_TEXT[r.status]}${r.note ? `. ${r.note}` : ""}`);
  return r.status === "refused";
}

/** What can be connected to the site now. An app id is not a secret, but the repository is public, so a known one waits in private/. */
const LOOKS: Record<string, string> = {
  META_APP_ID: "^\\d{10,20}$", META_APP_SECRET: "^[0-9a-f]{32}$",
  GOOGLE_CLIENT_ID: "^\\d+-\\w+\\.apps\\.googleusercontent\\.com$", GOOGLE_CLIENT_SECRET: "^[\\w-]{20,60}$",
  ANTHROPIC_API_KEY: "^sk-ant-[\\w-]{20,}$",
  TIKTOK_CLIENT_KEY: "^[A-Za-z0-9]{10,40}$", TIKTOK_CLIENT_SECRET: "^[A-Za-z0-9]{20,60}$",
};
function siteGroups(existing: string): WindowGroup[] {
  const known = existsSync("private/known-ids.json") ? JSON.parse(readFileSync("private/known-ids.json", "utf8")) as Record<string, string> : {};
  const hint: Record<string, string> = {
    meta: "בדף: Show ליד App secret, ואז מעתיקים",
    google: "בדף: פותחים את ה-Client ומעתיקים את שני הערכים",
    anthropic: "בדף: Create key, ואז מעתיקים",
    tiktok: "בדף: בוחרים Sandbox למעלה, ומעתיקים משם את שני הערכים",
  };
  return ["meta", "google", "anthropic", "tiktok"].map((id) => GROUPS.find((g) => g.id === id)!)
    .filter((g) => (AGAIN.length ? AGAIN.includes(g.id) && !existing.includes(`saved now: ${g.id}`) : !g.ask.every((a) => new RegExp(`\\b${a.name}\\b`).test(existing))))
    .map((g) => ({
      id: g.id, title: g.title, hint: hint[g.id], page: (g.id === "meta" && known.META_PAGE) || g.open!,
      fields: g.ask.map((a) => ({ name: a.name, label: a.text.replace("המפתח של Claude", "API key"), looks: LOOKS[a.name], secret: !/_ID$/.test(a.name), known: known[a.name] })),
    }));
}

/** The networks and the receipts reading, for the site. Saving here also rebuilds the site, and the window says so. */
async function siteKeys(existing: string): Promise<boolean> {
  let changed = false, message = "", done = existing;
  for (;;) {
    const groups = siteGroups(done);
    if (!groups.length) break;
    console.log("\nנפתח חלון עם שדות למפתחות. מדביקים שם ולוחצים שמירה.");
    const got = keysWindow("חיבור האתר לשירותים", "מעתיקים כל ערך בדפדפן, ומדביקים כאן עם Ctrl+V. אפשר למלא רק חלק. אחרי השמירה האתר מתעדכן, ושום דבר לא מתפרסם.", groups, message);
    if (!got) break;
    message = "";
    for (const g of groups) {
      const values = Object.fromEntries(g.fields.filter((f) => got[f.name]).map((f) => [f.name, got[f.name]]));
      if (Object.keys(values).length < g.fields.length) continue;
      if (await refused(g.id, values)) { message = `${g.title}: הערכים לא התקבלו. כדאי להעתיק שוב.`; continue; }
      for (const [name, value] of Object.entries(values)) if (await toVercel(name, value)) { changed = true; done += `\n${name}\nsaved now: ${g.id}`; }
    }
    if (!message) break;
  }
  return changed;
}

async function main() {
  if (!process.stdin.isTTY) throw new Error("needs a window");
  if (!existsSync(WORKER_FILE)) writeFileSync(WORKER_FILE, readFileSync(".env.worker.example", "utf8"));
  if (VIDEO_ONLY) { if (!(await videoKeys())) process.exitCode = 2; return; }
  if (!SITE_ONLY) console.log("\nהכלי שומר את המפתחות שלך במקומות הנכונים. מפתח שמדביקים לא מוצג על המסך.\nבכל שלב אפשר ללחוץ Enter כדי לדלג, ולהריץ שוב אחר כך.\n");

  if (!(await vercel(["whoami"], "")).ok) {
    console.log("צריך להתחבר פעם אחת ל-Vercel. ייפתח דפדפן, ושם מאשרים.");
    if (!(await vercel(["login"])).ok) return console.log("ההתחברות לא הושלמה. אפשר להריץ שוב.");
  }
  const list = await vercel(["env", "list", "--environment", "production", "--project", PROJECT], "");
  if (!list.ok) return console.log("אין גישה לפרויקט ב-Vercel. צריך להתחבר לחשבון שבו נמצאת האפליקציה.");
  let changed = false;

  console.log("\nהגדרות האפליקציה");
  if (!/\bAPP_URL\b/.test(list.out) && await toVercel("APP_URL", SITE)) changed = true;
  for (const name of ["CRON_SECRET", "OAUTH_STATE_KEY", "SUPPORT_CODE_KEY"]) {
    // One that exists stays: a new one would cut off what already relies on it.
    if (new RegExp(`\\b${name}\\b`).test(list.out)) { console.log(`  כבר קיים: ${name}`); continue; }
    const value = randomBytes(32).toString("base64url");
    if (!(await toVercel(name, value))) continue;
    changed = true;
    if (name === "CRON_SECRET") { toWorker("CRON_SECRET", value); toWorker("APP_URL", SITE); }
  }

  if (SITE_ONLY) changed = (await siteKeys(list.out)) || changed;
  else for (const g of GROUPS) {
    console.log(`\n${g.title}`);
    if ((await question("  לטפל עכשיו? כ = כן, Enter = דילוג")).search(/^(כ|y|f)/i) !== 0) continue; // f: the same key on an English keyboard
    const values = await askGroup(g);
    if (!values) continue;
    for (const [name, value] of Object.entries(values)) {
      if (g.to === "worker") toWorker(name, value);
      else if (await toVercel(name, value)) changed = true;
    }
  }

  if (changed && (SITE_ONLY || (await question("\nכדי שהאתר יכיר את ההגדרות צריך לבנות אותו מחדש. לבנות עכשיו? כ = כן")).search(/^(כ|y|f)/i) === 0)) {
    const { ok } = await vercel(["redeploy", SITE.replace("https://", ""), "--environment", "production"], "");
    console.log(ok ? `האתר עודכן. בודקים כאן: ${SITE}/admin/connections` : "הבנייה מחדש לא הצליחה. אפשר לעשות Redeploy מתוך Vercel.");
  }
  console.log("\nסיימנו. את העריכה מפעילים בלחיצה כפולה על worker\\start.cmd.");
}
main().then(() => process.exit(), () => { console.error("משהו השתבש, ולא נשמר שום דבר נוסף. אפשר להריץ שוב."); process.exit(1); });
