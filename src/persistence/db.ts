/** A small key → value store in IndexedDB (HANDOFF §9: settings survive a reload). */
import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'footprint-lab';
const STORE = 'kv';

export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

let db: Promise<IDBPDatabase> | null = null;

function open(): Promise<IDBPDatabase> {
  db ??= openDB(DB_NAME, 1, {
    upgrade: (database) => void database.createObjectStore(STORE),
  });
  return db;
}

export const browserStore: KeyValueStore = {
  get: async (key) => (await open()).get(STORE, key),
  set: async (key, value) => void (await (await open()).put(STORE, value, key)),
};
