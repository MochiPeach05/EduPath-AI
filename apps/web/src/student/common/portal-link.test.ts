import { describe, expect, it } from "vitest";
import { portalLink } from "./portal-link";

describe("portalLink", () => {
  it("follows only pages of the portal", () => {
    expect(portalLink("#roadmap")).toBe("#roadmap");
    expect(portalLink("https://example.com")).toBeNull();
    expect(portalLink(null)).toBeNull();
    expect(portalLink("#skill-gap")).toBe("#skill-gap");
    expect(portalLink("#Roadmap")).toBeNull();
    expect(portalLink("#roadmap?x=1")).toBeNull();
  });
});
