# Public registration

`/signup` creates a personal account without a coordinator invitation. Names are display information, never permissions. New accounts receive their own tenant and no shared site memberships. Existing staff keep their assigned permissions. Successful signup or login opens `/dashboard`, with a link to the user's authorized operational workspace when available.

Local authentication uses `POST /api/v1/session/signup`, validates input, hashes passwords with Argon2, rate limits signup attempts and issues the same secure session cookie as login. Passwords require at least 12 characters. Duplicate accounts return a recoverable error without replacing the existing session.

Hosted authentication uses Supabase email/password signup and password login, while preserving email OTP and Google sign-in. With email confirmation enabled, users confirm their email before their verified identity can provision a personal account. Only the server can call the private provisioning function; it checks the live identity session and email confirmation. Disabled accounts cannot re-register to restore access. Pending team invitations must be accepted through the existing invitation flow.

Apply the matching `public_signup` migration before deploying the new API. Local setup applies `migrations/`; managed deployments apply `supabase/migrations/`. Supabase must allow new users to sign up and its email provider must be enabled. `supabase/config.jsonc` enables signup for the repository-managed stack; an existing hosted project's Auth configuration must also enable signups. Keep email confirmation enabled and allow the deployed `/auth/callback` URL. No secret API key belongs in the browser.

## Production release — 11 December 2026

Published to https://shield-field-evidence.vercel.app using production deployment `dpl_H8GyXL7tszHgSL7XeHMcJmrW5uXa`. The signup migration is applied in the hosted project. Public signup is enabled, email confirmation remains enabled, and the existing custom SMTP provider is configured.

Live verification returned HTTP 200 for landing, login, signup, dashboard and API readiness. An anonymous profile-registration request returned 401. A synthetic, verified provider identity completed real password login, automatic personal-account provisioning, dashboard reload/session restoration and sign-out. It received no site workspace; the synthetic identity and personal workspace were removed afterward. Confirmation-email delivery to a real inbox was not tested. Deployment runtime error scan returned no errors during verification.

## Live email verification — 12 December 2026

Updated and saved the hosted confirmation template with the SHIELD subject and a direct `/auth/callback?token_hash=…&type=email` link. This allows the confirmation email to open in a fresh tab without the signup tab’s PKCE verifier. The application verifies the email token and removes it from the address bar. Supabase briefly continued sending its cached old template; the new branded email was confirmed in the real Gmail inbox after refresh.

Fresh public accounts completed landing → signup → real email confirmation in a separate tab → personal dashboard → dashboard reload on desktop (1440×900) and Pixel 7 Chromium mobile emulation. Password mismatch validation, password login back to the dashboard, sign-out, anonymous-dashboard protection and invalid-confirmation handling were also checked. Dashboard and email layout had no horizontal overflow; email previews included 320px width. New users received no operational site memberships. All five synthetic test identities and their two provisioned personal tenants were removed afterward.

The test browser experienced transient `ERR_NETWORK_CHANGED` failures; fresh mobile signup and password-login/logout checks succeeded on retry. No application JavaScript errors were recorded in the successful signup journeys. The readiness endpoint passed and the production runtime-error scan was empty. Mobile coverage uses browser device emulation, not a physical handset. Private test reports and screenshots are under `.runtime/live-flow-checks/`.
