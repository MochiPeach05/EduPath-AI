import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // npm run test:coverage -w @edupath/api: statement, branch, function and line coverage of the source files
    // (tests, fixtures and test-only helpers left out). Reports land in coverage/ (git-ignored).
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/fixtures/**", "src/**/test-fixture.ts", "src/**/test-rows.ts"],
      reporter: ["text-summary", "json-summary", "json", "html"]
    }
  }
});
