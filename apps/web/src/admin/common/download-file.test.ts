import { describe, expect, it } from "vitest";
import { fileNameFrom } from "./download-file";

describe("downloaded files", () => {
  it("are named after the server's file, never with a path", () => {
    expect(fileNameFrom("attachment; filename=\"tien-do.xlsx\"; filename*=UTF-8''B%C3%A1o-c%C3%A1o%20ti%E1%BA%BFn%20%C4%91%E1%BB%99.xlsx", "x.xlsx")).toBe("Báo-cáo tiến độ.xlsx");
    expect(fileNameFrom("attachment; filename=\"nguy-co.xlsx\"", "x.xlsx")).toBe("nguy-co.xlsx");
    expect(fileNameFrom("attachment; filename=\"../../etc/a.xlsx\"", "x.xlsx")).toBe("..-..-etc-a.xlsx");
    expect(fileNameFrom(null, "bao-cao.xlsx")).toBe("bao-cao.xlsx");
  });
});
