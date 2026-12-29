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
