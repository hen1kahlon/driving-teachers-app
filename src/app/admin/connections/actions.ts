"use server";

import { redirect } from "next/navigation";
import { EnvKeyProvider, keyProviderFromEnv } from "@/lib/crypto/key-provider";
import { rewrapKeys } from "@/lib/crypto/rewrap";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { audit, currentAdmin } from "@/lib/support/service";

/** Moves the teachers' keys to AWS KMS. The admin never sees a key or anything that it opens. */
export async function moveKeysToKms() {
  const adminId = await currentAdmin();
  if (!adminId) redirect("/admin");
  const result = await (async () => {
    const svc = createServiceClient();
    const gates = await svc.rpc("real_teachers_open");
    if (gates.error) throw new Error("gates_read_failed");
    const opts = { realTeachersOpen: Boolean(gates.data) };
    const to = keyProviderFromEnv(process.env, opts);
    if (to.name !== "aws-kms") throw new Error("not_on_kms");
    return rewrapKeys(svc, new EnvKeyProvider(process.env.ENCRYPTION_MASTER_KEY, opts), to);
  })().catch(() => null);
  if (!result) redirect("/admin/connections?error=1");
  logEvent({ event: "keys.moved", status: result.failed ? "partial" : "done" });
  await audit("keys.moved_to_kms", null, adminId, { count: result.moved });
  redirect(`/admin/connections?moved=${result.moved}&failed=${result.failed}`);
}
