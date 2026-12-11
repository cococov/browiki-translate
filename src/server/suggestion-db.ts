import { Pool, type PoolClient } from "pg";
import type { ApiError, User } from "../lib/suggestion-api.ts";

export class Failure extends Error {
  status: number;
  details: ApiError;
  constructor(status: number, error: string, extra: Partial<ApiError> = {}) {
    super(error);
    this.status = status;
    this.details = { error, ...extra };
  }
}

let pool: Pool | undefined;
export function database() {
  const connectionString = process.env.WIKI_DATABASE_URL;
  if (!connectionString) throw new Failure(503, "unavailable");
  return pool ??= new Pool({ connectionString, max: 6, connectionTimeoutMillis: 5000, allowExitOnIdle: true });
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function role(id: string): User["role"] {
  const has = (ids?: string) => ids?.split(",").some(value => value.trim() === id);
  return has(process.env.WIKI_ADMIN_IDS) ? "admin" : has(process.env.WIKI_REVIEWER_IDS) ? "reviewer" : "author";
}

export const blocked = `CASE WHEN a.blocked_until > clock_timestamp() THEN a.blocked_until::text END AS "blockedUntil"`;

// A row lock serializes all writes by an account with changes to its sanctions.
export async function account(db: PoolClient, digest: string, lock = false): Promise<User | null> {
  const { rows: [row] } = await db.query(`
    SELECT a.id, a.name, ${blocked} FROM wiki_accounts a JOIN wiki_sessions s ON s.author_id=a.id
    WHERE s.digest=$1 AND s.expires_at > clock_timestamp() ${lock ? "FOR UPDATE OF a,s" : ""}`, [digest]);
  return row ? { ...row, role: role(row.id) } : null;
}

export async function limit(bucket: string, max: number, seconds: number) {
  const { rows: [row] } = await database().query(`
    INSERT INTO wiki_limits AS l VALUES ($1,1,now()+$2*interval '1 second')
    ON CONFLICT (bucket) DO UPDATE SET
      attempts=CASE WHEN l.expires_at <= now() THEN 1 ELSE l.attempts+1 END,
      expires_at=CASE WHEN l.expires_at <= now() THEN excluded.expires_at ELSE l.expires_at END
    RETURNING attempts, ceil(extract(epoch FROM expires_at-now()))::int AS wait`, [bucket, seconds]);
  if (row.attempts > max) throw new Failure(429, "rate_limit", { retryAfter: row.wait });
}
