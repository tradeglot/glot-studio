import { describe, expect, it } from "vitest";
import { ACCOUNTS_OFF } from "../src/account/account";
import { noticeDue, SHOW_UNTIL } from "../src/ui/records-notice";

const ada = { id: "u1", email: null, displayName: "Ada", avatarUrl: null, tier: "free" };
const signedIn = { ...ACCOUNTS_OFF, user: ada };
const now = Date.UTC(2026, 11, 23);

describe("records notice", () => {
  it("is for signed-in people who have not closed it", () => {
    expect(noticeDue(signedIn, null, now)).toBe(true);
    expect(noticeDue(signedIn, "u1", now)).toBe(false);
    expect(noticeDue(signedIn, "someone-else", now)).toBe(true);
    expect(noticeDue(ACCOUNTS_OFF, null, now)).toBe(false);
  });
  it("ends by itself", () => {
    expect(noticeDue(signedIn, null, SHOW_UNTIL)).toBe(false);
  });
});
