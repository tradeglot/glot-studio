import { describe, expect, it } from "vitest";
import { localTime, openSessions, sessionHours, SESSIONS } from "../src/trader/market-sessions";

const at = (hhmm: string) => Date.parse(`2026-12-18T${hhmm}:00Z`);
const ids = (now: number) => openSessions(now).map((s) => s.id);

describe("market sessions", () => {
  it("lists the sessions open at a UTC time, both during the overlap", () => {
    expect(ids(at("03:00"))).toEqual(["asia"]);
    expect(ids(at("08:00"))).toEqual(["europe"]);
    expect(ids(at("14:00"))).toEqual(["europe", "us"]);
    expect(ids(at("13:29"))).toEqual(["europe"]);
    expect(ids(at("16:00"))).toEqual(["us"]);
    expect(ids(at("21:00"))).toEqual([]);
    expect(ids(at("23:59"))).toEqual([]);
  });

  it("shows the hours in the person's time zone", () => {
    const europe = SESSIONS.find((s) => s.id === "europe")!;
    expect(sessionHours(europe, at("12:00"), "Asia/Ho_Chi_Minh")).toEqual(["15:00", "23:00"]);
    expect(sessionHours(europe, at("12:00"), "UTC")).toEqual(["08:00", "16:00"]);
    expect(localTime(13 * 60 + 30, at("12:00"), "America/New_York")).toBe("08:30");
  });
});
