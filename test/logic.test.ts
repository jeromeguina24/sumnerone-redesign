import { describe, expect, it } from "vitest";
import { readCookie } from "../src/auth";
import { businessMsBetween, pickRoute } from "../src/routing";
import type { RoutingRule } from "../src/types";
import { validateSubmission } from "../src/validate";

const contact = {
  type: "contact",
  name: "Pat Example",
  email: "Pat@Example.com ",
  organization: "Example School District",
  zip: "63101",
  message: "Our copier lease is up next quarter.",
};

describe("validateSubmission", () => {
  it("accepts a valid contact form and normalizes email", () => {
    const r = validateSubmission(contact);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.email).toBe("pat@example.com");
  });

  it("reports every missing required field", () => {
    const r = validateSubmission({ type: "contact" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["email", "message", "name", "organization", "zip"]);
  });

  it("rejects unknown form types", () => {
    expect(validateSubmission({ ...contact, type: "admin" }).ok).toBe(false);
  });

  it("rejects bad email and ZIP", () => {
    const r = validateSubmission({ ...contact, email: "nope", zip: "123" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toMatchObject({ email: expect.any(String), zip: expect.any(String) });
  });

  it("requires equipment ID, urgency and phone for service requests", () => {
    const r = validateSubmission({ ...contact, type: "service", details: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["equipmentId", "phone", "urgency"]);
  });

  it("rejects non-numeric meter reads", () => {
    const r = validateSubmission({ ...contact, type: "meter", details: { equipmentId: "KM-1", meterBw: "12a" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.meterBw).toBeDefined();
  });

  it("drops unknown detail fields and caps lengths", () => {
    const r = validateSubmission({
      ...contact,
      type: "supplies",
      details: { equipmentId: "X".repeat(500), evil: "<script>" },
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.details.equipmentId).toHaveLength(60);
      expect(r.value.details).not.toHaveProperty("evil");
    }
  });

  it("maps the Start Here stem to a solution when none is picked", () => {
    const r = validateSubmission({ ...contact, context: { chooserStem: "tech", chooserAnswer: "Our technology…" } });
    expect(r.ok && r.value.solution).toBe("technology");
  });
});

const rule = (over: Partial<RoutingRule>): RoutingRule => ({
  id: 1, form_type: null, solution: null, zip_prefix: null, branch: "B", assignee_email: "a@x.com", priority: 100, ...over,
});
const fallback = { branch: "Default", assignee: "inbox@x.com" };

describe("pickRoute", () => {
  it("falls back when nothing matches", () => {
    const r = pickRoute({ type: "contact", solution: null, zip: "10001" }, [rule({ form_type: "service" })], fallback);
    expect(r).toEqual({ ...fallback, ruleId: null });
  });

  it("prefers the more specific rule", () => {
    const rules = [
      rule({ id: 1, form_type: "contact", assignee_email: "general@x.com" }),
      rule({ id: 2, form_type: "contact", solution: "mail", assignee_email: "mail@x.com" }),
    ];
    expect(pickRoute({ type: "contact", solution: "mail", zip: null }, rules, fallback).assignee).toBe("mail@x.com");
  });

  it("prefers a longer ZIP prefix", () => {
    const rules = [rule({ id: 1, zip_prefix: "6", assignee_email: "wide@x.com" }), rule({ id: 2, zip_prefix: "631", assignee_email: "near@x.com" })];
    expect(pickRoute({ type: "contact", solution: null, zip: "63101" }, rules, fallback).assignee).toBe("near@x.com");
  });

  it("breaks ties on priority", () => {
    const rules = [rule({ id: 1, priority: 50, assignee_email: "low@x.com" }), rule({ id: 2, priority: 10, assignee_email: "high@x.com" })];
    expect(pickRoute({ type: "contact", solution: null, zip: null }, rules, fallback).assignee).toBe("high@x.com");
  });
});

describe("businessMsBetween", () => {
  const H = 3_600_000;
  it("counts weekdays only", () => {
    // Friday 2026-11-27 12:00 UTC → Monday 2026-11-30 12:00 UTC = 12h Fri + 12h Mon
    expect(businessMsBetween(new Date("2026-11-27T12:00:00Z"), new Date("2026-11-30T12:00:00Z"))).toBe(24 * H);
  });
  it("is zero over a weekend", () => {
    expect(businessMsBetween(new Date("2026-11-28T08:00:00Z"), new Date("2026-11-29T20:00:00Z"))).toBe(0);
  });
});

describe("readCookie", () => {
  const req = (cookie?: string) => new Request("https://x.test/", cookie ? { headers: { Cookie: cookie } } : {});
  it("finds the Access cookie among others", () => {
    expect(readCookie(req("a=1; CF_Authorization=tok.en.sig; b=2"), "CF_Authorization")).toBe("tok.en.sig");
  });
  it("returns null when missing or empty", () => {
    expect(readCookie(req(), "CF_Authorization")).toBeNull();
    expect(readCookie(req("CF_Authorization="), "CF_Authorization")).toBeNull();
    expect(readCookie(req("XCF_Authorization=zzz"), "CF_Authorization")).toBeNull();
  });
});
