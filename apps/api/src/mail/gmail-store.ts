// The connected Gmail of EduPath AI (ad_mail_gmail, migration 071; user 2026-11-29): one row, the address and Google's
// refresh token sealed with AES-256-GCM and a key from SESSION_SECRET (grant-crypto.ts). The admin who connects it is also
// named as the account the automatic emails are queued under when none is (notifications/settings.ts nameQueueOwner), so
// notify.ts queues their emails; every message leaves from this one mailbox.
import type { PoolClient } from "pg";
import type { DatabasePool } from "../db/pool.js";
import { nameQueueOwner } from "../notifications/settings.js";
import { personName } from "../users/person-name.js";
import type { GmailStatus, GmailStore } from "./gmail.js";
import { openGrant, sealGrant } from "./grant-crypto.js";

type Db = Pick<DatabasePool, "query"> | Pick<PoolClient, "query">;

export class PostgresGmailStore implements GmailStore {
  public constructor(private readonly db: Db, private readonly key: Buffer) {}

  public async status(): Promise<GmailStatus | null> {
    const row = (await this.db.query<{ address: string; connectedAt: Date | string; connectedBy: string | null; lastError: string | null }>(
      `SELECT g.address,g.connected_at AS "connectedAt",u.display_name AS "connectedBy",g.last_error AS "lastError"
        FROM ad_mail_gmail g LEFT JOIN users u ON u.id=g.connected_by WHERE g.id`)).rows[0];
    return row ? {
      address: row.address, connectedAt: new Date(row.connectedAt).toISOString(),
      connectedBy: row.connectedBy ? personName(row.connectedBy) || row.connectedBy : null, lastError: row.lastError,
    } : null;
  }

  public async load(): Promise<{ address: string; refreshToken: string } | null> {
    const row = (await this.db.query<{ address: string; sealed: string }>("SELECT address,refresh_token AS sealed FROM ad_mail_gmail WHERE id")).rows[0];
    if (!row) return null;
    const refreshToken = openGrant(row.sealed, this.key);
    return refreshToken === null ? null : { address: row.address, refreshToken };
  }

  public async save(address: string, refreshToken: string, userId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO ad_mail_gmail(id,address,refresh_token,connected_by) VALUES(true,$1,$2,$3)
        ON CONFLICT (id) DO UPDATE SET address=EXCLUDED.address,refresh_token=EXCLUDED.refresh_token,connected_by=EXCLUDED.connected_by,
          connected_at=now(),last_error=NULL`,
      [address.toLowerCase(), sealGrant(refreshToken, this.key), userId]);
    // The automatic emails are queued only under a named account (notification-outbox.ts): the admin who connects, if none is.
    await nameQueueOwner(this.db, userId);
  }

  public async remove(): Promise<boolean> {
    return Boolean((await this.db.query("DELETE FROM ad_mail_gmail WHERE id")).rowCount);
  }

  public async markFailed(code: string): Promise<void> {
    await this.db.query("UPDATE ad_mail_gmail SET last_error=$1 WHERE id", [code.slice(0, 80)]);
  }
}
