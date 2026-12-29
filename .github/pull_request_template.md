## Summary
Concise description of what changed and why.

## Linked Issue / ADR
- Closes / Relates to: `#` (or explain why this is a trivial typo/doc edit not requiring an issue)
- Related ADR / Spec update:

## Verification Performed
- [ ] `npm run validate:registry`
- [ ] `npm run quality` (syntax + secret scan)
- [ ] `node --test tests/*.test.js`
- [ ] Tested failure/edge cases relevant to this change
- [ ] No secrets, tokens, `.env*`, `.pem`, or personal data committed

## Risk & Safety Checklist
- [ ] Preserves least-privilege RBAC and server-side authorisation
- [ ] Preserves append-only `audit_events` integrity
- [ ] Maintains ₹0/month free-tier constraints (no paid dependencies or hidden fallbacks)
- [ ] AI changes remain strictly optional and advisory-only (`AI_ADVISORY` never approves/merges)
- [ ] DCO sign-off included (`Signed-off-by: Name <email>` per `CONTRIBUTING.md`)
- [ ] Does not modify `n8n-dsc-netlify.app` or create unapproved project repositories

## Notes / Known Limitations
Document any shortcuts, skipped checks, or deferred external/human dependencies honestly.
