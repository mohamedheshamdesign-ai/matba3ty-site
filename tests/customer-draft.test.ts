import { describe, expect, it } from "vitest";
import { phoneNote } from "@/lib/customer-draft";
import { otherSocialPage, socialPages } from "@/lib/social";

describe("phone note", () => {
  it("stays quiet for an empty or correct number, in any digits", () => {
    for (const value of ["", "  ", "01000000101", "010 0000 0101", "٠١٠٠٠٠٠٠١٠١", "+201000000101"]) expect(phoneNote(value), value).toBe("");
  });
  it("points out a number that cannot be right", () => {
    for (const value of ["123", "0100000010", "0230000000"]) expect(phoneNote(value), value).toContain("11 رقم");
  });
});
describe("social pages", () => {
  it("adds only a page that is not already in the footer", () => {
    expect(otherSocialPage("")).toBe(false);
    expect(otherSocialPage(socialPages[0].url)).toBe(false);
    expect(otherSocialPage("https://www.linkedin.com/company/example")).toBe(true);
  });
});
