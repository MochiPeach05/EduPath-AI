import { afterEach, describe, expect, it, vi } from "vitest";
import { getUncached, postUncached } from "./uncached-request";

const answer = () => vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(new Response("{}")));

describe("uncached requests", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("reads with the session cookie, past the HTTP cache, under the caller's signal", () => {
    const fetchMock = answer();
    vi.stubGlobal("fetch", fetchMock);
    const { signal } = new AbortController();
    void getUncached("/api/student/roadmap/status", signal);
    expect(fetchMock.mock.calls).toEqual([["/api/student/roadmap/status", { credentials: "include", cache: "no-store", signal }]]);
  });

  it("posts an empty JSON object the same way", () => {
    const fetchMock = answer();
    vi.stubGlobal("fetch", fetchMock);
    void postUncached("/api/student/roadmap");
    expect(fetchMock.mock.calls).toEqual([["/api/student/roadmap", {
      credentials: "include", cache: "no-store", method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    }]]);
  });
});
