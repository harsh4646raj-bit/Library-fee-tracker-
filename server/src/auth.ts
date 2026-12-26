import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';

const COOKIE_NAME = 'lib_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const sessions = new Map<string, number>(); // token -> expiresAtMs

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(pin, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function parseCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function createSession(res: Response): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  );
  return token;
}

export function clearSession(req: Request, res: Response): void {
  const token = parseCookie(req.headers.cookie, COOKIE_NAME);
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

export function getPinHash(db: DatabaseSync): string {
  const envPin = process.env.ADMIN_PIN?.trim();
  const row = db.prepare('SELECT admin_pin_hash FROM settings WHERE id = 1').get() as
    | { admin_pin_hash?: string }
    | undefined;
  const dbHash = row?.admin_pin_hash ?? '';
  if (dbHash) return dbHash;
  if (envPin) return hashPin(envPin);
  return '';
}

export function isPinEnabled(db: DatabaseSync): boolean {
  const row = db.prepare('SELECT admin_pin_hash FROM settings WHERE id = 1').get() as
    | { admin_pin_hash?: string }
    | undefined;
  return Boolean(row?.admin_pin_hash || process.env.ADMIN_PIN?.trim());
}

export function verifyConfiguredPin(db: DatabaseSync, pin: string): boolean {
  const row = db.prepare('SELECT admin_pin_hash FROM settings WHERE id = 1').get() as
    | { admin_pin_hash?: string }
    | undefined;
  if (row?.admin_pin_hash) {
    return verifyPin(pin, row.admin_pin_hash);
  }
  const envPin = process.env.ADMIN_PIN?.trim();
  if (envPin) {
    const a = Buffer.from(pin);
    const b = Buffer.from(envPin);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return false;
}

export function isRequestAuthenticated(db: DatabaseSync, req: Request): boolean {
  if (!isPinEnabled(db)) return true;
  const token = parseCookie(req.headers.cookie, COOKIE_NAME);
  if (!token) return false;
  const exp = sessions.get(token);
  if (!exp || exp < Date.now()) {
    if (token) sessions.delete(token);
    return false;
  }
  return true;
}

export function requireAuthMiddleware(db: DatabaseSync) {
  return (req: Request, res: Response, next: NextFunction) => {
    const openPaths = new Set(['/health', '/auth/status', '/auth/login', '/auth/logout']);
    if (openPaths.has(req.path)) {
      next();
      return;
    }
    if (!isRequestAuthenticated(db, req)) {
      res.status(401).json({ error: 'Authentication required. Please enter your Admin PIN.' });
      return;
    }
    next();
  };
}
