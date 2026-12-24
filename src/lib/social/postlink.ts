/** A link the teacher gives for a post: https only, and only the network's own public domains. No ports, no login parts. */
const HOSTS: Record<string, string[]> = {
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.watch", "fb.com"],
  youtube: ["youtube.com", "youtu.be"],
  tiktok: ["tiktok.com"],
};

export function validPostLink(platform: string, raw: string): boolean {
  const allowed = HOSTS[platform];
  if (!allowed || raw.length > 300) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  return allowed.some((d) => h === d || h.endsWith(`.${d}`));
}
