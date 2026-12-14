import crypto from 'crypto';
import { config } from './config.js';
import { hashPassword, verifyPassword } from './password.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY = crypto.scryptSync(config.encryptionKey || config.jwtSecret || 'cellivo-default-key-32b', 'cellivo-salt', 32);

export function encrypt(text) {
  if (text === null || text === undefined || text === '') return text;
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  let encrypted = cipher.update(String(text), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${tag}:${encrypted}`;
}

export function decrypt(encryptedText) {
  if (!encryptedText || typeof encryptedText !== 'string' || !encryptedText.includes(':')) {
    return encryptedText;
  }
  try {
    const parts = encryptedText.split(':');
    if (parts.length !== 3) return encryptedText;
    const [ivHex, tagHex, encrypted] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    return null;
  }
}

export function maskString(str, visibleChars = 4) {
  if (!str) return '';
  const s = String(str);
  if (s.length <= visibleChars) return '*'.repeat(s.length);
  return '*'.repeat(s.length - visibleChars) + s.slice(-visibleChars);
}

export function maskBank(accountNumber) {
  if (!accountNumber) return '';
  const s = String(accountNumber).replace(/\s+/g, '');
  if (s.length < 4) return s;
  return '**** **** ' + s.slice(-4);
}

export function maskNic(nic) {
  if (!nic) return '';
  const s = String(nic).trim();
  if (s.length <= 4) return s;
  return s.slice(0, 2) + '*'.repeat(s.length - 4) + s.slice(-2);
}

export function hashPosPin(pin) {
  const pepper = config.posPinPepper || 'cellivo-pos-pin-default-pepper';
  const peppered = crypto.createHmac('sha256', pepper).update(String(pin)).digest('hex');
  return hashPassword(peppered);
}

export function verifyPosPin(pin, hash) {
  if (!hash) return false;
  const pepper = config.posPinPepper || 'cellivo-pos-pin-default-pepper';
  const peppered = crypto.createHmac('sha256', pepper).update(String(pin)).digest('hex');
  return verifyPassword(peppered, hash);
}
