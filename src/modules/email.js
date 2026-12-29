import { AppError } from '../core/errors.js';

export const BREVO_SMTP_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

function sanitizeSingleLine(value, maxLen = 200) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function validateRecipient(email) {
  const clean = String(email ?? '').trim();
  if (!clean || clean.length > 254 || /[\r\n]/.test(clean) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new AppError(400, 'INVALID_EMAIL_RECIPIENT', 'A valid recipient email address is required.');
  }
  return clean;
}

export function getEmailConfig(config = {}) {
  const provider = String(config.EMAIL_PROVIDER ?? 'none').trim().toLowerCase();
  const apiKey = String(config.BREVO_API_KEY ?? config.EMAIL_API_KEY ?? '').trim();
  const fromEmail = String(config.EMAIL_FROM ?? '').trim();
  const fromName = sanitizeSingleLine(config.EMAIL_FROM_NAME ?? 'N8N-DSC · PROJECT: UNBOUND', 100);
  const timeoutMs = Math.max(1000, Math.min(30_000, Number(config.EMAIL_TIMEOUT_MS ?? 8000) || 8000));
  return { provider, apiKey, fromEmail, fromName, timeoutMs };
}

/**
 * Zero-dependency transactional email adapter.
 * Approved provider: Brevo (HTTP v3 API). Fails closed with no paid fallback.
 */
export function createEmailAdapter(config = {}, { fetchFn = globalThis.fetch } = {}) {
  const cfg = getEmailConfig(config);
  if (cfg.provider === 'none' || cfg.provider === '') {
    return { configured: false, provider: 'none', send: null };
  }
  if (cfg.provider !== 'brevo') {
    throw new AppError(500, 'UNSUPPORTED_EMAIL_PROVIDER', `Unsupported EMAIL_PROVIDER "${cfg.provider}". Approved options: none, brevo.`);
  }
  if (!cfg.apiKey || !cfg.fromEmail) {
    return { configured: false, provider: 'brevo', reason: 'MISSING_BREVO_CONFIG', send: null };
  }

  const senderEmail = validateRecipient(cfg.fromEmail);

  return {
    configured: true,
    provider: 'brevo',
    async send({ to, subject, text }) {
      const recipient = validateRecipient(to);
      const cleanSubject = sanitizeSingleLine(subject, 200);
      const textContent = String(text ?? '').trim();
      if (!cleanSubject || !textContent) {
        throw new AppError(400, 'INVALID_EMAIL_CONTENT', 'Email subject and text body are required.');
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      try {
        const res = await fetchFn(BREVO_SMTP_ENDPOINT, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'api-key': cfg.apiKey,
          },
          body: JSON.stringify({
            sender: { email: senderEmail, name: cfg.fromName },
            to: [{ email: recipient }],
            subject: cleanSubject,
            textContent,
          }),
          signal: controller.signal,
        });

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          const safeDetail = sanitizeSingleLine(body?.message ?? body?.code ?? `HTTP ${res.status}`, 160)
            .replaceAll(cfg.apiKey, '[REDACTED]');
          throw new AppError(502, 'EMAIL_DELIVERY_FAILED', `Brevo rejected send (${res.status}): ${safeDetail}`);
        }
        return { provider: 'brevo', messageId: typeof body?.messageId === 'string' ? body.messageId : null };
      } catch (err) {
        if (err instanceof AppError) throw err;
        const msg = err?.name === 'AbortError'
          ? `Brevo request timed out after ${cfg.timeoutMs}ms`
          : sanitizeSingleLine(err?.message ?? 'network error', 160).replaceAll(cfg.apiKey, '[REDACTED]');
        throw new AppError(502, 'EMAIL_DELIVERY_FAILED', msg);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/**
 * Bridges retryNotificationDeliveries(db, { deliveryFn }) to the configured email adapter.
 * Returns null when unconfigured so notifications remain safely DEFERRED in-app.
 */
export function createNotificationDeliveryFn(db, emailAdapter) {
  if (!emailAdapter?.configured || typeof emailAdapter.send !== 'function') return null;
  return async (row) => {
    const user = db.get('SELECT email FROM users WHERE id = ?', [row.user_id]);
    if (!user?.email) {
      throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient email not found.');
    }
    return emailAdapter.send({
      to: user.email,
      subject: row.title,
      text: row.body,
    });
  };
}
