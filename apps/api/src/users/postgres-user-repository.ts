import { randomUUID } from "node:crypto";
import type { AppRole, MicrosoftIdentity } from "../auth/types.js";
import type { DatabasePool } from "../db/pool.js";
import type { UserRepository } from "./user-repository.js";

/**
 * The MSSV a student's first sign-in binds an account of a class list by (migration 075): the one at the head of their
 * Microsoft display name, "MSSV - Họ tên - Lớp" (2374802010078, K26 207CT12345, 074 237480201IS999; 005, 044, 074 read it
 * the same way), upper case, and only when their verified sign-in name or email holds it as a whole too (the school names
 * its students "ten.MSSV@…"), as it does for every student who signed in by 2026-12-16; null otherwise.
 */
export function listedStudentCode(identity: Pick<MicrosoftIdentity, "name" | "username" | "email">): string | null {
  const code = /^\s*(\d{8,32}|\d{9}[A-Za-z]{2}\d{3}|\d{3}[A-Za-z]{2}\d{5})\s+[-–—]\s+\S/u.exec(identity.name)?.[1]?.toUpperCase();
  if (!code) return null;
  const whole = new RegExp(`(?:^|[^0-9A-Z])${code}(?:[^0-9A-Z]|$)`);
  return [identity.username, identity.email].some((value) => Boolean(value && whole.test(value.toUpperCase()))) ? code : null;
}

interface UserRow {
  authVersion: number;
  id: string;
  tenantId: string;
  objectId: string;
  name: string;
  email: string | null;
  username: string | null;
  role: AppRole;
  lastLoginAt: Date | string;
}

export class PostgresUserRepository implements UserRepository {
  public constructor(private readonly pool: DatabasePool) {}

  public async getRoleOverride(identity: MicrosoftIdentity): Promise<AppRole | null> {
    const result = await this.pool.query<{ roleOverride: AppRole | null; isActive: boolean }>(
      `SELECT role_override AS "roleOverride", is_active AS "isActive"
       FROM users
       WHERE entra_tenant_id = $1 AND entra_object_id = $2`,
      [identity.tenantId, identity.objectId]
    );
    let user = result.rows[0];
    // Once bound, only tenant/object identity is authoritative. A pending grant
    // may match the verified Microsoft sign-in username in the same tenant.
    if (!user && identity.username) {
      const pending = await this.pool.query<{ roleOverride: AppRole | null; isActive: boolean }>(
        `SELECT role_override AS "roleOverride", is_active AS "isActive"
         FROM users WHERE entra_tenant_id = $1 AND entra_object_id IS NULL
           AND entra_subject IS NULL AND lower(btrim(username)) = $2`,
        [identity.tenantId, identity.username.trim().toLowerCase()]
      );
      if (pending.rows.length > 1) throw new Error("Ambiguous pending Microsoft account");
      user = pending.rows[0];
    }
    if (user && !user.isActive) throw new Error("The EduPath user account is inactive");
    return user?.roleOverride ?? null;
  }

  public async upsertMicrosoftUser(
    identity: MicrosoftIdentity,
    role: AppRole,
    options?: { requireRoleOverride: boolean }
  ) {
    const client = await this.pool.connect();
    let user: UserRow | undefined;
    try {
      await client.query("BEGIN");
      // Use the administrative mutation lock so creation, role/status changes
      // and first-login binding cannot create a duplicate account concurrently.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["edupath:admin-account-management"]);
      const loginAt = new Date();
      const existing = await client.query<{ id: string; isActive: boolean; roleOverride: AppRole | null }>(
        `SELECT id, is_active AS "isActive", role_override AS "roleOverride" FROM users
         WHERE entra_tenant_id = $1 AND entra_object_id = $2 FOR UPDATE`,
        [identity.tenantId, identity.objectId]
      );
      let account = existing.rows[0];
      if (!account && identity.username) {
        const pending = await client.query<{ id: string; isActive: boolean; roleOverride: AppRole | null }>(
          `SELECT id, is_active AS "isActive", role_override AS "roleOverride" FROM users
           WHERE entra_tenant_id = $1 AND entra_object_id IS NULL AND entra_subject IS NULL
             AND lower(btrim(username)) = $2
           FOR UPDATE`,
          [identity.tenantId, identity.username.trim().toLowerCase()]
        );
        if (pending.rows.length > 1) throw new Error("Ambiguous pending Microsoft account");
        account = pending.rows[0];
        if (account) {
          if (!account.isActive) throw new Error("The EduPath user account is inactive");
          await client.query(
            `UPDATE users SET entra_object_id = $2, entra_subject = $3,
               first_login_at = $4, last_login_at = $4
             WHERE id = $1 AND entra_object_id IS NULL AND entra_subject IS NULL`,
            [account.id, identity.objectId, identity.subject, loginAt]
          );
        }
      }
      // A student of a class list whose page the cố vấn học tập or the Khoa opened before their first sign-in already has
      // an account, known only by its MSSV (migration 075, advisors/repository.ts openListed): it becomes theirs, with all
      // that was done for them, when their verified sign-in holds that MSSV (listedStudentCode).
      const code = !account && role === "student" ? listedStudentCode(identity) : null;
      if (code) {
        const listed = await client.query<{ id: string; isActive: boolean; roleOverride: AppRole | null }>(
          `SELECT u.id, u.is_active AS "isActive", u.role_override AS "roleOverride" FROM users u
           JOIN student_profiles p ON p.user_id = u.id
           WHERE u.entra_tenant_id = $1 AND u.entra_object_id IS NULL AND u.entra_subject IS NULL
             AND u.username IS NULL AND u.is_student AND p.student_code = $2
           FOR UPDATE OF u`,
          [identity.tenantId, code]
        );
        account = listed.rows[0];
        if (account) {
          if (!account.isActive) throw new Error("The EduPath user account is inactive");
          await client.query(
            `UPDATE users SET entra_object_id = $2, entra_subject = $3,
               first_login_at = $4, last_login_at = $4
             WHERE id = $1 AND entra_object_id IS NULL AND entra_subject IS NULL`,
            [account.id, identity.objectId, identity.subject, loginAt]
          );
        }
      }
      if (account && !account.isActive) throw new Error("The EduPath user account is inactive");
      // A grant may have been revoked or consumed by a concurrent first login
      // after the portal check. Never turn that stale grant into a new admin.
      if (options?.requireRoleOverride && !account?.roleOverride) {
        throw new Error("The EduPath role assignment changed during sign-in");
      }
      role = account?.roleOverride ?? role;
      const result = await client.query<UserRow>(
        `
          INSERT INTO users (
            id,
            entra_tenant_id,
            entra_object_id,
            entra_subject,
            display_name,
            email,
            username,
            role,
            is_student,
            first_login_at,
            last_login_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8::varchar = 'student', $9, $9)
          ON CONFLICT (entra_tenant_id, entra_object_id)
          DO UPDATE SET
            entra_subject = EXCLUDED.entra_subject,
            display_name = EXCLUDED.display_name,
            email = COALESCE(EXCLUDED.email, users.email),
            username = COALESCE(EXCLUDED.username, users.username),
            role = COALESCE(users.role_override, EXCLUDED.role),
            is_student = users.is_student OR EXCLUDED.is_student,
            first_login_at = COALESCE(users.first_login_at, EXCLUDED.first_login_at),
            last_login_at = EXCLUDED.last_login_at,
            updated_at = EXCLUDED.last_login_at
          WHERE users.is_active = TRUE
          RETURNING
            id, auth_version AS "authVersion",
            entra_tenant_id AS "tenantId",
            entra_object_id AS "objectId",
            display_name AS "name",
            email,
            username,
            role,
            last_login_at AS "lastLoginAt"
        `,
        [
          randomUUID(),
          identity.tenantId,
          identity.objectId,
          identity.subject,
          identity.name,
          identity.email,
          identity.username,
          role,
          loginAt
        ]
      );

      user = result.rows[0];
      if (!user) throw new Error("The EduPath user account is inactive");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return {
      authVersion: user.authVersion,
      userId: user.id,
      identityKey: `${user.tenantId}:${user.objectId}`,
      tenantId: user.tenantId,
      objectId: user.objectId,
      name: user.name,
      email: user.email,
      username: user.username,
      role: user.role,
      signedInAt: new Date(user.lastLoginAt).toISOString()
    };
  }
}
