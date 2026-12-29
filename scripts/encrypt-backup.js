/**
 * Zero-dependency AES-256-GCM file encryption/decryption for off-host SQLite backups.
 * Uses scrypt key derivation + random 16-byte salt + 12-byte IV + auth tag.
 *
 * Passphrase comes from BACKUP_PASSPHRASE env var (never pass secrets as CLI args).
 *
 * Usage:
 *   BACKUP_PASSPHRASE=... node scripts/encrypt-backup.js encrypt <in.db> <out.db.enc>
 *   BACKUP_PASSPHRASE=... node scripts/encrypt-backup.js decrypt <in.db.enc> <out.db>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAGIC = Buffer.from('UNBENC01');
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

export function encryptFile(inputPath, outputPath, passphrase) {
  if (!passphrase || passphrase.length < 12) {
    throw new Error('BACKUP_PASSPHRASE must be at least 12 characters.');
  }
  const plain = fs.readFileSync(inputPath);
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, Buffer.concat([MAGIC, salt, iv, tag, encrypted]));
  return { outputPath, sizeBytes: MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN + encrypted.length };
}

export function decryptFile(inputPath, outputPath, passphrase) {
  if (!passphrase || passphrase.length < 12) {
    throw new Error('BACKUP_PASSPHRASE must be at least 12 characters.');
  }
  const raw = fs.readFileSync(inputPath);
  const minLen = MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN;
  if (raw.length < minLen || !raw.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Invalid encrypted backup header.');
  }
  let off = MAGIC.length;
  const salt = raw.subarray(off, off + SALT_LEN); off += SALT_LEN;
  const iv = raw.subarray(off, off + IV_LEN); off += IV_LEN;
  const tag = raw.subarray(off, off + TAG_LEN); off += TAG_LEN;
  const ciphertext = raw.subarray(off);
  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, plain);
  return { outputPath, sizeBytes: plain.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [, , mode, inFile, outFile] = process.argv;
  const pass = process.env.BACKUP_PASSPHRASE ?? '';
  if (!['encrypt', 'decrypt'].includes(mode) || !inFile || !outFile) {
    console.error('Usage: BACKUP_PASSPHRASE=... node scripts/encrypt-backup.js <encrypt|decrypt> <input> <output>');
    process.exit(1);
  }
  const res = mode === 'encrypt' ? encryptFile(inFile, outFile, pass) : decryptFile(inFile, outFile, pass);
  console.log(JSON.stringify({ mode, ...res }, null, 2));
}
