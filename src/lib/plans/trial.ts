export const STATUS_HE = { trial: "תקופת ניסיון", active: "פעיל", canceled: "בוטל" } as const;

/** Whole days until the trial ends. 0 when it is over. */
export const daysLeft = (endsAt: string, now = Date.now()) => Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / 86_400_000));
