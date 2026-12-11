# Owner issue rollout

Use local CI only. Draft PRs 69–76 preserve the individual issue commits; merge them sequentially after the combined CodeRabbit review and local regressions complete. Deployment acceptance, rather than a source merge alone, determines which issues close.

The release package is built from an explicit tracked source allowlist outside the development checkout. Vercel's Node selection is 24.x, matching the locally installed build tooling. Build with `vercel build --prod`, stage with `vercel deploy --prebuilt --prod --skip-domain`, then verify and promote the same artifact. Do not upload `.runtime`, local credentials, backups, tests or browser state.

Tenant identity rollout has two phases:

1. Apply `tenant_identity_scope` to prepare the narrow identity and invitation lookups. Existing SELECT policies remain available to the running release during this phase. Apply the additive device/governance/worker/sync migrations as reviewed.
2. Stage and verify the new runtime against the prepared schema. Promote it, then apply `tenant_identity_enforcement` to replace the broad SELECT policies and tenant-scope invitation uniqueness. Verify login, invitation scope and private requests again. After enforcement, rollback requires a runtime that also uses the narrow lookups; do not promote a legacy runtime blindly.

The deferred sync trigger assigns sequence numbers at commit, after domain work has finished. This avoids media-row/counter lock cycles and ensures a later-allocated ID that commits first cannot cause a delayed transaction to be skipped.

External evidence remains required for sponsor/pilot policies, consented model imagery, fluent Odia sign-off, physical Android/offline testing and team rehearsal. Dedicated devices remain the default; visual-cue inference remains unavailable without evaluation. No code change or test fixture constitutes those approvals.
