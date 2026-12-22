import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, verified INTEGER NOT NULL DEFAULT 0,
      name TEXT, tg_id INTEGER UNIQUE, tg_username TEXT, channel TEXT NOT NULL, source TEXT, utm TEXT,
      consent_at TEXT NOT NULL, coins INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0,
      promo TEXT NOT NULL UNIQUE, claimed_at TEXT, lead_message_id INTEGER, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, player_id INTEGER NOT NULL REFERENCES players(id), created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, player_id INTEGER NOT NULL REFERENCES players(id), started_at INTEGER NOT NULL, finished_at INTEGER, credited INTEGER);
    CREATE TABLE IF NOT EXISTS tg_starts (tg_id INTEGER PRIMARY KEY, source TEXT);
    CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, player_id INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, UNIQUE(kind, player_id));
  `);
  return db;
}
