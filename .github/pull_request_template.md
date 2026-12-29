## Summary
Concise description of what changed and why.

## Linked Issue / ADR
- Closes / Relates to: `#` (or explain why this is a trivial typo/doc edit not requiring an issue)
- Related ADR / Spec update:

## Verification Performed
- [ ] `npm run validate:registry`
- [ ] `npm run quality` (syntax + secret scan)
- [ ] `npm run check:license` (MIT, DCO v1.1, metadata consistency)
- [ ] `npm run scan:secrets` (working tree sensitive-file & secret scan)
- [ ] `npm test`
- [ ] Tested failure/edge cases relevant to this change
- [ ] No secrets, tokens, `.env*`, `.pem`, or personal data committed

## Risk, Licensing & Safety Checklist
- [ ] Preserves least-privilege RBAC and server-side authorisation
- [ ] Preserves append-only `audit_events` integrity
- [ ] Maintains ₹0/month free-tier constraints (no paid dependencies or hidden fallbacks)
- [ ] AI changes remain strictly optional and advisory-only (`AI_ADVISORY` never approves/merges)
- [ ] DCO v1.1 sign-off included on every commit (`git commit -s` — `Signed-off-by: Name <email>` per `CONTRIBUTING.md` and `DCO`)
- [ ] Third-party code, datasets, images, models, or documents listed below with licence & provenance
- [ ] Does not modify `n8n-ds-community.netlify.app` or create unapproved project repositories

## Third-Party Material & AI Disclosure
List any third-party material (source, licence, attribution) and any substantial AI assistance used, or write `None`.

## Notes / Known Limitations
Document any shortcuts, skipped checks, or deferred external/human dependencies honestly.
