import { getDatabase } from "./sqlite";

/** Tiny persistent key/value store (JSON values) in the app's local SQLite database. */
export const localKv = {
  async get<T>(key: string): Promise<T | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string | null }>("SELECT value FROM local_kv WHERE key = ?", [key]);
    if (!row?.value) return null;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return null;
    }
  },

  async set(key: string, value: unknown): Promise<void> {
    const db = await getDatabase();
    await db.runAsync("INSERT OR REPLACE INTO local_kv (key, value) VALUES (?, ?)", [key, JSON.stringify(value)]);
  },

  async remove(key: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync("DELETE FROM local_kv WHERE key = ?", [key]);
  },
};
