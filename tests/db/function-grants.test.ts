import { describe, expect, it } from "vitest";
import { anon } from "./helpers";

/** Signed-out callers cannot run server functions; only the launch-state check is public. */
describe("function execute grants", () => {
  const blocked: [string, Record<string, unknown>][] = [
    ["add_school", { p_name: "בדיקה", p_city: null }],
    ["is_admin", {}],
    ["admin_dashboard", {}],
    ["admin_list_teachers", {}],
    ["admin_set_setting", { p_key: "app_name", p_value: "x" }],
    ["reserve_ocr_page", {}],
    ["refund_ocr_page", { p_teacher: "00000000-0000-0000-0000-000000000000" }],
    ["expire_videos", {}],
    ["video_in_use", { p_video: "00000000-0000-0000-0000-000000000000" }],
    ["handle_new_user", {}],
  ];
  it.each(blocked)("a signed-out caller cannot call %s", async (name, args) => {
    const { error } = await anon().rpc(name, args);
    expect(error).not.toBeNull();
    expect(error!.code === "42501" || /permission denied|not found|could not find/i.test(error!.message)).toBe(true);
  });
  it("a signed-out caller can only ask whether the launch gates are closed", async () => {
    const { data, error } = await anon().rpc("real_teachers_open");
    expect(error).toBeNull();
    expect(typeof data).toBe("boolean");
  });
});
