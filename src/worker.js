/**
 * DEFERRED — See docs/ARCHITECTURE_DECISIONS.md (ADR-0001).
 * PROJECT: UNBOUND is standardized on Node.js 24 + SQLite (src/server.js).
 * Do not deploy this stub to Cloudflare Workers until an explicit async/D1 batch migration is approved.
 */
export default {
  async fetch() {
    return new Response(
      JSON.stringify({
        error: 'RUNTIME_DEFERRED',
        message: 'ADR-0001 standardized this release on Node.js 24 + SQLite (src/server.js).',
      }),
      { status: 501, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  },
};
