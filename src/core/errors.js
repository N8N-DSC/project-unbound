import crypto from 'node:crypto';

export class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const newId = (prefix = 'id') => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
export const nowIso = () => new Date().toISOString();
export const sha256Hex = (input) => crypto.createHash('sha256').update(input).digest('hex');
