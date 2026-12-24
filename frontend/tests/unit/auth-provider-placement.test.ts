import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Clerk placement", () => {
  it("stays out of the root layout, so public pages do not download it", () => {
    expect(read("app/layout.tsx")).not.toMatch(/@clerk|auth-provider/);
  });

  it.each(["(app)", "sign-in", "sign-up", "sso-callback"])(
    "wraps app/%s in the auth provider",
    (segment) => {
      expect(read(`app/${segment}/layout.tsx`)).toContain("<AuthProvider>");
    },
  );
});
