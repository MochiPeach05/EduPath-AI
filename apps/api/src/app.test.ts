import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import type { AppConfig } from "./config.js";
import { toAuthenticatedUser } from "./auth/security.js";
import type {
  AppRole,
  AuthTransaction,
  AuthenticatedUser,
  MicrosoftAuthClient,
  MicrosoftIdentity
} from "./auth/types.js";
import type { UserRepository } from "./users/user-repository.js";
import { MemoryUserRepository } from "./users/memory-user-repository.js";
import type { DatabasePool } from "./db/pool.js";
import { readsOnlyReference } from "./db/reference-cache.js";
import { TRANSCRIPT_SQL } from "./db/student-rows.js";
import { STUDENTS_SQL } from "./admin/reports/cache.js";

const clientId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";

const config: AppConfig = {
  nodeEnv: "test",
  port: 4000,
  webOrigin: "http://localhost:5173",
  session: {
    secret: "test-session-secret-that-is-longer-than-32-characters",
    maxAgeMs: 28_800_000,
    secure: false
  },
  trustProxy: false,
  database: {
    url: "postgresql://test:test@localhost:5432/edupath_test",
    maxConnections: 2,
    connectionTimeoutMs: 1_000,
    idleTimeoutMs: 1_000,
    autoMigrate: false
  },
  entra: {
    clientId,
    clientSecret: "test-secret",
    tenantId,
    authority: "https://login.microsoftonline.com/organizations",
    redirectUri: "http://localhost:4000/api/auth/microsoft/callback",
    postLogoutRedirectUri: "http://localhost:5173/",
    allowAnyTenant: true,
    allowedTenantIds: new Set([tenantId])
  },
  authDefaultRole: "student",
  staffEmailDomains: new Set(["vlu.edu.vn"])
};

class FakeMicrosoftAuthClient implements MicrosoftAuthClient {
  public transaction: AuthTransaction | null = null;
  public nextRoles: string[] = [];
  public nextEmail = "test@example.edu";
  public nextName = "Test User";
  public exchangeCount = 0;

  public async getAuthorizationUrl(transaction: AuthTransaction): Promise<string> {
    this.transaction = transaction;
    const url = new URL("https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize");
    url.searchParams.set("state", transaction.state);
    url.searchParams.set("code_challenge", transaction.codeChallenge);
    return url.toString();
  }

  public async exchangeAuthorizationCode(
    _code: string,
    _codeVerifier: string,
    nonce: string
  ): Promise<MicrosoftIdentity> {
    this.exchangeCount += 1;
    return {
      tenantId,
      objectId: "33333333-3333-4333-8333-333333333333",
      subject: "subject",
      name: this.nextName,
      email: this.nextEmail,
      username: this.nextEmail,
      loginHint: "test-login-hint",
      roles: this.nextRoles,
      nonce,
      audience: clientId,
      issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
      expiresAt: Math.floor(Date.now() / 1000) + 3600
    };
  }

  public getLogoutUrl(id?: string, returnPath: "/" | "/quantri" = "/", logoutHint?: string): string {
    const url = new URL(`https://login.microsoftonline.com/${id ?? "organizations"}/logout`);
    url.searchParams.set("post_logout_redirect_uri", new URL(returnPath, config.webOrigin).toString());
    if (logoutHint) url.searchParams.set("logout_hint", logoutHint);
    return url.toString();
  }
}

class FakeUserRepository implements UserRepository {
  public readonly users = new Map<string, AuthenticatedUser>();
  public upsertCount = 0;
  public shouldFail = false;
  public roleOverride: AppRole | null = null;

  public async getRoleOverride(_identity: MicrosoftIdentity): Promise<AppRole | null> {
    return this.roleOverride;
  }

  public async upsertMicrosoftUser(
    identity: MicrosoftIdentity,
    role: AppRole
  ): Promise<AuthenticatedUser> {
    this.upsertCount += 1;
    if (this.shouldFail) throw new Error("Database unavailable");

    const identityKey = `${identity.tenantId}:${identity.objectId}`;
    const existing = this.users.get(identityKey);
    const user = toAuthenticatedUser(
      identity,
      role,
      existing?.userId ?? "55555555-5555-4555-8555-555555555555"
    );
    this.users.set(identityKey, user);
    return user;
  }
}

function createTestApp(
  authClient: FakeMicrosoftAuthClient,
  userRepository = new FakeUserRepository()
) {
  return createApp({
    config,
    microsoftAuthClient: authClient,
    userRepository
  });
}

async function login(
  agent: ReturnType<typeof request.agent>,
  authClient: FakeMicrosoftAuthClient,
  returnTo = "/dashboard"
) {
  const start = await agent
    .get("/api/auth/microsoft/start")
    .query({ returnTo })
    .expect(302);
  const state = new URL(start.headers.location).searchParams.get("state");
  expect(state).toBeTruthy();

  return agent
    .get("/api/auth/microsoft/callback")
    .query({ code: "test-code", state })
    .expect(302);
}

describe("Microsoft authentication routes", () => {
  it("records successful sign-in and rejects a subsequently revoked session", async () => {
    const client = new FakeMicrosoftAuthClient(); client.nextRoles = ["Admin"];
    const activity = { current: vi.fn().mockResolvedValue(true), record: vi.fn().mockResolvedValue(undefined) };
    const agent = request.agent(createApp({ config, microsoftAuthClient: client, userRepository: new FakeUserRepository(), authActivity: activity }));
    await login(agent, client, "/quantri");
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ tenantId }), "success", "signed_in", "admin");
    await agent.get("/api/admin/me").expect(200);
    activity.current.mockResolvedValue(false);
    await agent.get("/api/admin/summary").expect(401);
    activity.current.mockResolvedValue(true);
    await agent.get("/api/admin/me").expect(401);
  });
  it("records verified admin denial but never fabricates an identity for invalid state", async () => {
    const client = new FakeMicrosoftAuthClient();
    const activity = { current: vi.fn().mockResolvedValue(true), record: vi.fn().mockResolvedValue(undefined) };
    const agent = request.agent(createApp({ config, microsoftAuthClient: client, userRepository: new FakeUserRepository(), authActivity: activity }));
    await login(agent, client, "/quantri");
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ tenantId }), "denied", "admin_required", "admin");
    activity.record.mockClear();
    await agent.get("/api/auth/microsoft/callback?state=invalid&code=bad").expect(302);
    expect(activity.record).not.toHaveBeenCalled();
  });
  it("does not leave a usable session if history persistence fails", async () => {
    const client = new FakeMicrosoftAuthClient(); client.nextRoles = ["Admin"];
    const activity = { current: vi.fn().mockResolvedValue(true), record: vi.fn().mockRejectedValue(new Error("storage unavailable")) };
    const agent = request.agent(createApp({ config, microsoftAuthClient: client, userRepository: new FakeUserRepository(), authActivity: activity }));
    expect((await login(agent, client, "/quantri")).headers.location).toContain("authError=callback_failed");
    await agent.get("/api/admin/me").expect(401);
  });
  it.each(["faculty_board", "department_head", "lecturer", "admin"] as const)("keeps assigned %s on the admin portal only", async role => {
    const client = new FakeMicrosoftAuthClient();
    client.nextEmail = "hoa.2374802010145@vanlanguni.vn";
    const repository = new FakeUserRepository(); repository.roleOverride = role;
    const activity = { current: vi.fn().mockResolvedValue(true), record: vi.fn().mockResolvedValue(undefined) };
    const agent = request.agent(createApp({ config, microsoftAuthClient: client, userRepository: repository, authActivity: activity }));
    expect((await login(agent, client, "/quantri")).headers.location).toBe(`${config.webOrigin}/quantri`);
    await agent.get("/api/admin/me").expect(200);
    expect((await agent.get("/api/auth/me").expect(200)).body.studentPortal).toBe(false);
    await agent.get("/api/student/summary").expect(403);
    await agent.post("/api/auth/logout").expect(200);
    expect((await login(agent, client, "/dashboard")).headers.location).toBe(`${config.webOrigin}/login?authError=admin_portal_only`);
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ tenantId }), "denied", "admin_portal_only", "student");
    expect((await agent.get("/api/auth/me")).body.authenticated).toBe(false);
  });
  it("keeps a staff mailbox out of the student portal before saving a user", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextEmail = "giangvien@vlu.edu.vn";
    const repository = new FakeUserRepository();
    const activity = { current: vi.fn().mockResolvedValue(true), record: vi.fn().mockResolvedValue(undefined) };
    const agent = request.agent(createApp({ config, microsoftAuthClient: client, userRepository: repository, authActivity: activity }));
    const callback = await login(agent, client, "/dashboard");
    expect(callback.headers.location).toBe(`${config.webOrigin}/login?authError=staff_portal_only`);
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ tenantId }), "denied", "staff_portal_only", "student");
    expect(repository.upsertCount).toBe(0);
    expect((await agent.get("/api/auth/me")).body.authenticated).toBe(false);
  });

  it("lets an approved staff mailbox use the admin portal but no student endpoint", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextEmail = "giangvien@vlu.edu.vn";
    const repository = new FakeUserRepository();
    repository.roleOverride = "lecturer";
    const agent = request.agent(createTestApp(client, repository));
    expect((await login(agent, client, "/quantri")).headers.location).toBe(`${config.webOrigin}/quantri`);
    await agent.get("/api/admin/me").expect(200);
    await agent.get("/api/student/summary").expect(403);
  });

  it("refuses an unapproved staff mailbox on the admin portal", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextEmail = "nhanvien@vlu.edu.vn";
    const repository = new FakeUserRepository();
    const agent = request.agent(createTestApp(client, repository));
    expect((await login(agent, client, "/quantri")).headers.location).toBe(`${config.webOrigin}/quantri?authError=admin_required`);
    expect(repository.upsertCount).toBe(0);
  });

  it("keeps a student-role mailbox on the student portal only", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextEmail = "duy.2374802010078@vanlanguni.vn";
    const agent = request.agent(createTestApp(client));
    expect((await login(agent, client, "/dashboard")).headers.location).toContain("/auth/callback");
    expect((await agent.get("/api/auth/me").expect(200)).body.studentPortal).toBe(true);
    await agent.get("/api/student/summary").expect(200);
    await agent.post("/api/auth/logout").expect(200);
    expect((await login(agent, client, "/quantri")).headers.location).toBe(`${config.webOrigin}/quantri?authError=admin_required`);
  });

  it("accepts a database-assigned Admin without a Microsoft Admin claim", async () => {
    const client = new FakeMicrosoftAuthClient();
    const repository = new FakeUserRepository();
    repository.roleOverride = "admin";
    const agent = request.agent(createTestApp(client, repository));
    const callback = await login(agent, client, "/quantri");
    expect(callback.headers.location).toBe(`${config.webOrigin}/quantri`);
    expect((await agent.get("/api/admin/me").expect(200)).body.user.role).toBe("admin");
    await agent.post("/api/auth/logout").expect(200);
    await login(agent, client, "/quantri");
    await agent.get("/api/admin/me").expect(200);
  });

  it("honors an explicit Student override even with a Microsoft Admin claim", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextRoles = ["Admin"];
    const repository = new FakeUserRepository();
    repository.roleOverride = "student";
    const agent = request.agent(createTestApp(client, repository));
    const callback = await login(agent, client, "/quantri");
    expect(callback.headers.location).toContain("authError=admin_required");
    await agent.get("/api/admin/me").expect(401);
    expect(repository.upsertCount).toBe(0);
  });
  it("admits an Admin via /quantri and ends access after logout", async () => {
    const client = new FakeMicrosoftAuthClient();
    client.nextRoles = ["Admin"];
    const agent = request.agent(createTestApp(client));
    await agent.get("/api/admin/me").expect(401);
    const callback = await login(agent, client, "/quantri");
    expect(callback.headers.location).toBe(`${config.webOrigin}/quantri`);
    const me = await agent.get("/api/admin/me").expect(200);
    expect(me.body.user.role).toBe("admin");
    expect(me.headers["cache-control"]).toBe("no-store");
    const result = await agent.post("/api/auth/logout?portal=admin").expect(200);
    expect(new URL(result.body.logoutUrl).searchParams.get("post_logout_redirect_uri")).toBe(`${config.webOrigin}/quantri`);
    await agent.get("/api/admin/me").expect(401);
    await agent.get("/api/admin/summary").expect(401);
  });

  it.each(["/quantri", "/quantri/", "/quantri?tab=users", "/quantri/users"])(
    "refuses Student authentication into %s before saving a user", async (path) => {
      const client = new FakeMicrosoftAuthClient();
      const repository = new FakeUserRepository();
      const agent = request.agent(createTestApp(client, repository));
      const callback = await login(agent, client, path);
      expect(callback.headers.location).toBe(`${config.webOrigin}/quantri?authError=admin_required`);
      expect(repository.upsertCount).toBe(0);
      await agent.get("/api/admin/me").expect(401);
      expect((await agent.get("/api/auth/me")).body.authenticated).toBe(false);
    }
  );

  it("keeps an existing Student out of admin and permits signing out to the admin login", async () => {
    const client = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(client));
    await login(agent, client);
    await agent.get("/api/admin/me").expect(403);
    const result = await agent.post("/api/auth/logout?portal=admin").expect(200);
    expect(new URL(result.body.logoutUrl).searchParams.get("post_logout_redirect_uri")).toBe(`${config.webOrigin}/quantri`);
    await agent.get("/api/admin/me").expect(401);
  });

  it.each(["denied", "missing_code", "exchange_failure"])("returns admin callback failure %s to the admin login", async (failure) => {
    const client = new FakeMicrosoftAuthClient();
    const repository = new FakeUserRepository();
    client.nextRoles = ["Admin"];
    repository.shouldFail = failure === "exchange_failure";
    const agent = request.agent(createTestApp(client, repository));
    const start = await agent.get("/api/auth/microsoft/start?returnTo=%2Fquantri").expect(302);
    const state = new URL(start.headers.location).searchParams.get("state");
    const query = failure === "denied" ? { state, error: "access_denied" }
      : failure === "missing_code" ? { state } : { state, code: "code" };
    const callback = await agent.get("/api/auth/microsoft/callback").query(query).expect(302);
    expect(callback.headers.location).toMatch(/\/quantri\?authError=/);
    await agent.get("/api/admin/me").expect(401);
  });

  it("ignores external logout destinations for Student sessions", async () => {
    const client = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(client));
    await login(agent, client);
    const result = await agent.post("/api/auth/logout?portal=https://evil.example&returnTo=https://evil.example").expect(200);
    expect(new URL(result.body.logoutUrl).searchParams.get("post_logout_redirect_uri")).toBe(`${config.webOrigin}/`);
  });
  it("supports login, repeated login and logout without PostgreSQL", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createApp({
      config: { ...config, database: { ...config.database, url: undefined } },
      microsoftAuthClient: authClient,
      userRepository: new MemoryUserRepository()
    }));
    await login(agent, authClient);
    const first = await agent.get("/api/auth/me").expect(200);
    expect(first.body.authenticated).toBe(true);
    await agent.get("/api/admin/summary").expect(403);
    await login(agent, authClient);
    const second = await agent.get("/api/auth/me").expect(200);
    expect(second.body.user.userId).toBe(first.body.user.userId);
    await agent.post("/api/auth/logout").expect(200);
    const signedOut = await agent.get("/api/auth/me").expect(200);
    expect(signedOut.body.authenticated).toBe(false);
  });
  it("creates PKCE state and a secure local session cookie before redirecting", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(authClient));

    const response = await agent.get("/api/auth/microsoft/start").expect(302);

    expect(response.headers.location).toContain("login.microsoftonline.com");
    expect(authClient.transaction?.state).toBeTruthy();
    expect(authClient.transaction?.nonce).toBeTruthy();
    expect(authClient.transaction?.codeVerifier).toBeTruthy();
    expect(response.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(response.headers["set-cookie"]?.[0]).toContain("SameSite=Lax");
  });

  it("creates a Student session after a valid callback", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const userRepository = new FakeUserRepository();
    const agent = request.agent(createTestApp(authClient, userRepository));

    const callback = await login(agent, authClient);
    expect(callback.headers.location).toContain("/auth/callback?returnTo=%2Fdashboard");

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.authenticated).toBe(true);
    expect(me.body.user.role).toBe("student");
    expect(me.body.user.userId).toBe("55555555-5555-4555-8555-555555555555");
    expect(me.body.user.identityKey).toBe(
      `${tenantId}:33333333-3333-4333-8333-333333333333`
    );
    expect(userRepository.upsertCount).toBe(1);
    expect(userRepository.users.size).toBe(1);
  });

  it("upserts the same Microsoft identity instead of creating a duplicate", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const userRepository = new FakeUserRepository();
    const agent = request.agent(createTestApp(authClient, userRepository));

    await login(agent, authClient);
    await login(agent, authClient);

    expect(userRepository.upsertCount).toBe(2);
    expect(userRepository.users.size).toBe(1);
  });

  it("does not create an authenticated session when persistence fails", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const userRepository = new FakeUserRepository();
    userRepository.shouldFail = true;
    const agent = request.agent(createTestApp(authClient, userRepository));

    const callback = await login(agent, authClient);
    expect(callback.headers.location).toContain("authError=callback_failed");

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body).toEqual({ authenticated: false });
  });

  it("rejects an invalid state without exchanging an authorization code", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(authClient));
    await agent.get("/api/auth/microsoft/start").expect(302);

    const callback = await agent
      .get("/api/auth/microsoft/callback")
      .query({ code: "test-code", state: "wrong-state" })
      .expect(302);

    expect(callback.headers.location).toContain("authError=invalid_state");
    expect(authClient.exchangeCount).toBe(0);
  });

  it("consumes state once and rejects a replayed callback", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(authClient));
    const start = await agent.get("/api/auth/microsoft/start").expect(302);
    const state = new URL(start.headers.location).searchParams.get("state");

    await agent
      .get("/api/auth/microsoft/callback")
      .query({ code: "first-code", state })
      .expect(302);
    const replay = await agent
      .get("/api/auth/microsoft/callback")
      .query({ code: "second-code", state })
      .expect(302);

    expect(replay.headers.location).toContain("authError=invalid_state");
    expect(authClient.exchangeCount).toBe(1);
  });

  it("allows Admin role and blocks Student from the admin endpoint", async () => {
    const studentClient = new FakeMicrosoftAuthClient();
    const student = request.agent(createTestApp(studentClient));
    await login(student, studentClient);
    await student.get("/api/admin/summary").expect(403);

    const adminClient = new FakeMicrosoftAuthClient();
    adminClient.nextRoles = ["Admin"];
    const admin = request.agent(createTestApp(adminClient));
    await login(admin, adminClient, "/quantri");
    await admin.get("/api/admin/summary").expect(200);
  });

  it("destroys the local session on logout and checks the request origin", async () => {
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createTestApp(authClient));
    await login(agent, authClient);

    await agent
      .post("/api/auth/logout")
      .set("Origin", "https://evil.example")
      .expect(403);

    const logout = await agent
      .post("/api/auth/logout")
      .set("Origin", config.webOrigin)
      .expect(200);
    expect(logout.body.logoutUrl).toContain(tenantId);
    expect(new URL(logout.body.logoutUrl).searchParams.get("post_logout_redirect_uri")).toBe(`${config.webOrigin}/`);
    expect(new URL(logout.body.logoutUrl).searchParams.get("logout_hint")).toBe("test-login-hint");
    expect(logout.headers["set-cookie"]?.[0]).toContain("edupath.sid=");

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body).toEqual({ authenticated: false });
  });
});

describe("the reference rows the student pages share (db/reference-cache.ts, 2026-11-10)", () => {
  it("are read once for many requests, and again after any write request to the admin API", async () => {
    const query = vi.fn(async (sql: string) => (sql.startsWith("SELECT id FROM users") ? { rowCount: 1, rows: [{ id: "u" }] } : { rowCount: 0, rows: [] }));
    const pool = { query, connect: vi.fn(async () => ({ query, release: vi.fn() })) } as unknown as DatabasePool;
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createApp({ config, microsoftAuthClient: authClient, userRepository: new FakeUserRepository(), databasePool: pool }));
    await login(agent, authClient);
    const catalogReads = () => query.mock.calls.filter(([sql]) => String(sql).includes("FROM career_positions c JOIN career_fields f")).length;
    await agent.get("/api/student/career-guidance").expect(200);
    await agent.get("/api/student/career-guidance").expect(200);
    expect(catalogReads()).toBe(1);
    // Any write to the admin API empties it, even one refused (a student session here).
    const write = await agent.post("/api/admin/careers").send({});
    expect(write.status).toBeGreaterThanOrEqual(400);
    await agent.get("/api/student/career-guidance").expect(200);
    expect(catalogReads()).toBe(2);
    // A read of the admin API does not.
    await agent.get("/api/admin/careers");
    await agent.get("/api/student/career-guidance").expect(200);
    expect(catalogReads()).toBe(2);
  });

  it("are read once by every other student route too, and the stored transcript is asked for by the version held (2026-12-19)", async () => {
    const query = vi.fn(async (sql: string) => (sql.startsWith("SELECT id FROM users") ? { rowCount: 1, rows: [{ id: "u" }] } : { rowCount: 0, rows: [] }));
    const pool = { query, connect: vi.fn(async () => ({ query, release: vi.fn() })) } as unknown as DatabasePool;
    const authClient = new FakeMicrosoftAuthClient();
    const agent = request.agent(createApp({ config, microsoftAuthClient: authClient, userRepository: new FakeUserRepository(), databasePool: pool }));
    await login(agent, authClient);
    const sent = (wanted: (sql: string) => boolean) => query.mock.calls.filter(([sql]) => typeof sql === "string" && wanted(sql)).length;
    // The routes app.ts gives the student pool (db/reference-pool.ts): the career list and the study plan read reference rows.
    for (const path of ["/api/student/careers", "/api/student/study-plan", "/api/student/graduation"]) await agent.get(path).expect(200);
    const first = sent(readsOnlyReference);
    expect(first).toBeGreaterThanOrEqual(3);
    for (const path of ["/api/student/careers", "/api/student/study-plan", "/api/student/graduation"]) await agent.get(path).expect(200);
    expect(sent(readsOnlyReference)).toBe(first);
    // The transcript (db/student-row-cache.ts): never the statement that always sends the whole row.
    expect(sent((sql) => sql === TRANSCRIPT_SQL)).toBe(0);
    expect(sent((sql) => sql.includes("FROM student_transcripts WHERE user_id=$1") && sql.includes("AS same"))).toBe(4);
    // The write stamp of the reference tables was asked once for all of it (at most every 30 seconds).
    expect(sent((sql) => sql.includes("FROM pg_stat_user_tables"))).toBe(1);
  });

  it("are what the admin reports compute a student's row from too (admin/reports/cache.ts, 2026-12-19)", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const query = vi.fn(async (sql: string) => {
      if (sql.startsWith("SELECT id FROM users")) return { rowCount: 1, rows: [{ id: "u" }] };
      // One synthetic student in the list of the reports.
      if (sql === STUDENTS_SQL) return { rowCount: 1, rows: [{ userId: "66666666-6666-4666-8666-666666666666", name: "Sinh Viên Mẫu", studentCode: "9900000001",
        cohortCode: "K29", majorCode: "7480201", specialty: "CNPM", fingerprint: "v1", className: null, advisorName: null }] };
      return { rowCount: 0, rows: [] };
    });
    const pool = { query, connect: vi.fn(async () => ({ query, release: vi.fn() })) } as unknown as DatabasePool;
    const authClient = new FakeMicrosoftAuthClient();
    authClient.nextRoles = ["Admin"];
    const agent = request.agent(createApp({ config, microsoftAuthClient: authClient, userRepository: new FakeUserRepository(), databasePool: pool }));
    await login(agent, authClient, "/quantri");
    const sent = (wanted: (sql: string) => boolean) => query.mock.calls.filter(([sql]) => typeof sql === "string" && wanted(sql)).length;
    const report = await agent.get("/api/admin/reports/dashboard").expect(200);
    expect(report.body.scope).toMatchObject({ students: 1, withTranscript: 0 });
    expect(failed).not.toHaveBeenCalled();
    // The row's snapshot read the transcript through db/student-row-cache.ts, after the write stamp of the reference tables.
    expect(sent((sql) => sql === TRANSCRIPT_SQL)).toBe(0);
    expect(sent((sql) => sql.includes("FROM student_transcripts WHERE user_id=$1") && sql.includes("AS same"))).toBe(1);
    expect(sent((sql) => sql.includes("FROM pg_stat_user_tables"))).toBe(1);
  });
});

describe("security headers and request bodies (LỖI-02, LỖI-03, LỖI-04 of the 2026-12-07 test run)", () => {
  const app = () => createApp({
    config: { ...config, database: { ...config.database, url: undefined } },
    microsoftAuthClient: new FakeMicrosoftAuthClient(),
    userRepository: new MemoryUserRepository()
  });

  it("answers 400 to a body that is not JSON and 413 to one over the limit, never 500", async () => {
    const broken = await request(app()).post("/api/auth/logout").set("content-type", "application/json").send("{ không phải JSON");
    expect(broken.status).toBe(400);
    expect(broken.body).toEqual({ error: "invalid_json" });
    const large = await request(app()).post("/api/auth/logout").set("content-type", "application/json")
      .send(JSON.stringify({ content: "a".repeat(150_000) }));
    expect(large.status).toBe(413);
    expect(large.body).toEqual({ error: "payload_too_large" });
  });

  it("sends a Content-Security-Policy that runs scripts from this site only and forbids plugins and foreign framing", async () => {
    const response = await request(app()).get("/api/health");
    const policy = String(response.headers["content-security-policy"] ?? "");
    const directive = (name: string) => policy.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? "";
    expect(directive("default-src")).toBe("default-src 'self'");
    expect(directive("script-src")).toBe("script-src 'self'");
    expect(directive("script-src-attr")).toBe("script-src-attr 'none'");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'self'");
    expect(directive("base-uri")).toBe("base-uri 'self'");
    // Google Fonts (core/styles.css) and the robot's textures (blob: URLs) still load.
    expect(directive("style-src")).toContain("https://fonts.googleapis.com");
    expect(directive("font-src")).toContain("https://fonts.gstatic.com");
    expect(directive("img-src")).toContain("blob:");
    expect(policy).not.toContain("upgrade-insecure-requests");
  });
});
