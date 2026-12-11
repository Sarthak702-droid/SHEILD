import {ApiError, getSession, post} from './api';
import {authClient} from './auth';

// Existing members keep their server-owned grants. New verified identities receive
// a personal account with no memberships; the server never trusts signup roles.
export async function publicSession(displayName = '') {
  try { return await getSession(); }
  catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403) throw error;
    if (!displayName) {
      const client = await authClient();
      // Google supplies full_name/name; email-code users may have none, so the server falls back to the email local part.
      const meta = client ? (await client.auth.getSession()).data.session?.user.user_metadata : undefined;
      const profile = [meta?.display_name, meta?.full_name, meta?.name].find((value) => typeof value === 'string' && value.trim());
      if (typeof profile === 'string') displayName = profile.trim().slice(0, 100);
    }
    await post('/session/register', {display_name: displayName});
    return getSession();
  }
}
