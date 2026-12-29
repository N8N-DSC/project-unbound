import { AppError } from '../core/errors.js';
import { findSecrets } from '../core/validation.js';

const APPROVED_PROVIDERS = new Set(['none', 'gemini', 'groq', 'cloudflare-workers-ai', 'nvidia-nim']);

/**
 * Optional AI adapter layer:
 * - Core platform runs identically with provider='none' or AI_ENABLED=false.
 * - Zero paid fallbacks.
 * - NVIDIA NIM is blocked outside dev/eval environments.
 * - AI outputs are strictly read-only advisory (never approve, merge, or grant roles).
 */
export async function runAdvisoryAi({
  config = {},
  task,
  inputText,
  classification = 'PUBLIC',
  envMode = 'development',
  providerFn = null,
}) {
  const enabled = String(config.AI_ENABLED ?? 'false') === 'true';
  const provider = String(config.AI_PROVIDER ?? 'none').toLowerCase();

  if (!enabled || provider === 'none') {
    return deterministicFallback(task, inputText, 'AI_DISABLED');
  }
  if (!APPROVED_PROVIDERS.has(provider)) {
    throw new AppError(400, 'UNAPPROVED_AI_PROVIDER', `Provider ${provider} is excluded from PROJECT: UNBOUND.`);
  }
  if (provider === 'nvidia-nim' && envMode === 'production') {
    throw new AppError(403, 'NIM_DEV_ONLY', 'NVIDIA NIM developer endpoint cannot serve production user traffic.');
  }
  if (['CONFIDENTIAL', 'RESTRICTED'].includes(classification)) {
    return deterministicFallback(task, inputText, 'BLOCKED_SENSITIVE_DATA');
  }
  if (findSecrets(inputText).length > 0) {
    return deterministicFallback(task, inputText, 'BLOCKED_SECRET_DETECTED');
  }

  try {
    if (!providerFn) {
      return deterministicFallback(task, inputText, 'NO_LIVE_KEY_CONFIGURED');
    }
    const raw = await providerFn({ provider, task, inputText });
    // Strict schema check: reject anything pretending to authorize merges/approvals
    if (!raw || typeof raw.summary !== 'string' || raw.authority) {
      return deterministicFallback(task, inputText, 'INVALID_AI_OUTPUT_SCHEMA');
    }
    return {
      mode: 'ai_advisory',
      provider,
      advisoryOnly: true,
      canApproveOrMerge: false,
      summary: raw.summary.slice(0, 2000),
      suggestions: Array.isArray(raw.suggestions) ? raw.suggestions.slice(0, 10).map(String) : [],
    };
  } catch {
    // Graceful deterministic fallback; never fallback to a paid API.
    return deterministicFallback(task, inputText, 'AI_PROVIDER_ERROR');
  }
}

function deterministicFallback(task, inputText, reason) {
  const snippet = String(inputText ?? '').trim().slice(0, 240);
  return {
    mode: 'deterministic_fallback',
    provider: 'none',
    advisoryOnly: true,
    canApproveOrMerge: false,
    fallbackReason: reason,
    summary: `AI unavailable (${reason}). Core workflow continues deterministically for task "${task}".`,
    suggestions: snippet ? [`Review input manually (${snippet.length} chars previewed).`] : [],
  };
}

function parseJsonAdvisory(text) {
  const cleaned = String(text ?? '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed.summary === 'string') return parsed;
  } catch { /* fall through to plain text summary */ }
  if (!cleaned) return null;
  return { summary: cleaned.slice(0, 2000), suggestions: [] };
}

/**
 * Zero-dependency HTTP provider factory for approved optional AI providers.
 * Returns null when credentials are absent so runAdvisoryAi falls back deterministically.
 * Zero paid fallbacks; key material is stripped from any error message.
 */
export function createAiProviderFn(config = {}, { fetchFn = globalThis.fetch, timeoutMs = 10_000 } = {}) {
  const provider = String(config.AI_PROVIDER ?? 'none').toLowerCase();
  const promptFor = (task, inputText) =>
    `You are a read-only advisory assistant for PROJECT: UNBOUND. You cannot approve, merge, or grant roles.\nTask: ${String(task).slice(0, 120)}\nReturn JSON with {"summary": string, "suggestions": string[]}.\nInput:\n${String(inputText ?? '').slice(0, 4000)}`;

  const postJson = async (url, headers, body, secretToRedact) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, Math.min(30_000, Number(timeoutMs) || 10_000)));
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error?.message ?? data?.errors?.[0]?.message ?? `HTTP ${res.status}`)
          .replaceAll(secretToRedact || '__NONE__', '[REDACTED]')
          .slice(0, 160);
        throw new Error(`AI provider ${provider} failed (${res.status}): ${msg}`);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  };

  if (provider === 'gemini') {
    const key = String(config.GEMINI_API_KEY ?? '').trim();
    if (!key) return null;
    const model = String(config.GEMINI_MODEL ?? 'gemini-2.0-flash').replace(/[^a-zA-Z0-9._-]/g, '');
    return async ({ task, inputText }) => {
      const data = await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { 'x-goog-api-key': key },
        { contents: [{ parts: [{ text: promptFor(task, inputText) }] }], generationConfig: { responseMimeType: 'application/json' } },
        key,
      );
      return parseJsonAdvisory(data?.candidates?.[0]?.content?.parts?.[0]?.text);
    };
  }

  if (provider === 'groq') {
    const key = String(config.GROQ_API_KEY ?? '').trim();
    if (!key) return null;
    const model = String(config.GROQ_MODEL ?? 'llama-3.1-8b-instant').trim();
    return async ({ task, inputText }) => {
      const data = await postJson(
        'https://api.groq.com/openai/v1/chat/completions',
        { Authorization: `Bearer ${key}` },
        { model, messages: [{ role: 'user', content: promptFor(task, inputText) }], temperature: 0.2 },
        key,
      );
      return parseJsonAdvisory(data?.choices?.[0]?.message?.content);
    };
  }

  if (provider === 'cloudflare-workers-ai') {
    const accountId = String(config.CLOUDFLARE_AI_ACCOUNT_ID ?? '').trim();
    const token = String(config.CLOUDFLARE_AI_API_TOKEN ?? '').trim();
    if (!accountId || !token || !/^[a-f0-9]{16,64}$/i.test(accountId)) return null;
    const model = String(config.CLOUDFLARE_AI_MODEL ?? '@cf/meta/llama-3.1-8b-instruct').trim();
    return async ({ task, inputText }) => {
      const data = await postJson(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        { Authorization: `Bearer ${token}` },
        { messages: [{ role: 'user', content: promptFor(task, inputText) }] },
        token,
      );
      return parseJsonAdvisory(data?.result?.response);
    };
  }

  if (provider === 'nvidia-nim') {
    const key = String(config.NVIDIA_NIM_API_KEY ?? '').trim();
    if (!key) return null;
    const model = String(config.NVIDIA_NIM_MODEL ?? 'meta/llama-3.1-8b-instruct').trim();
    return async ({ task, inputText }) => {
      const data = await postJson(
        'https://integrate.api.nvidia.com/v1/chat/completions',
        { Authorization: `Bearer ${key}` },
        { model, messages: [{ role: 'user', content: promptFor(task, inputText) }], temperature: 0.2 },
        key,
      );
      return parseJsonAdvisory(data?.choices?.[0]?.message?.content);
    };
  }

  return null;
}
