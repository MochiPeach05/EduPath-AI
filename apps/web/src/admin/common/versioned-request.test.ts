import { describe, expect, it } from "vitest";
import { confirmedDelete, saveRequest } from "./versioned-request";

describe("versioned admin writes", () => {
  it("creates with POST and no version", () => {
    expect(saveRequest(null, { name: "A" })).toEqual({ method: "POST", headers: { "Content-Type": "application/json" }, body: '{"name":"A"}' });
  });
  it("edits with PATCH and the version of the row", () => {
    expect(saveRequest({ version: "v3" }, { name: "A" }))
      .toEqual({ method: "PATCH", headers: { "Content-Type": "application/json", "x-version": "v3" }, body: '{"name":"A"}' });
  });
  it("deletes a confirmed row under its version", () => {
    expect(confirmedDelete("v3")).toEqual({ method: "DELETE", headers: { "Content-Type": "application/json", "x-version": "v3" }, body: '{"confirmed":true}' });
  });
});
