import { describe, expect, it } from "vitest";
import { isSafeHref } from "./is-safe-href";

describe("isSafeHref", () => {
  it.each([
    "https://www.kcvvelewijt.be/club",
    "http://example.com",
    "mailto:api@kcvvelewijt.be",
    "tel:+3216000000",
  ])("accepts %s", (href) => {
    expect(isSafeHref(href)).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    "/club/reglementen",
    "#top",
    "",
  ])("refuses %j", (href) => {
    expect(isSafeHref(href)).toBe(false);
  });
});
