import { describe, expect, it } from "vitest";
import { jsonPost, jsonWrite } from "./json-request";

describe("JSON requests", () => {
  it("writes the body as JSON under the method, with the request's own headers", () => {
    expect(jsonWrite("PATCH", { name: "A" }, { "x-version": "v3" }))
      .toEqual({ method: "PATCH", headers: { "Content-Type": "application/json", "x-version": "v3" }, body: '{"name":"A"}' });
    expect(jsonWrite("DELETE")).toEqual({ method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
  });
  it("posts JSON", () => {
    expect(jsonPost({ confirmed: true })).toEqual({ method: "POST", headers: { "Content-Type": "application/json" }, body: '{"confirmed":true}' });
    expect(jsonPost()).toEqual({ method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  });
});
