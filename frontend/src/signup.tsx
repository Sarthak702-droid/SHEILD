import {useEffect, useState, type FormEvent, type ReactNode} from 'react';
import {AlertCircle, LockKeyhole} from 'lucide-react';
import {Mark} from './brand';
import {authClient, authConfig, type AuthConfig} from './auth';
import {getSession, post, setCsrf, type User} from './api';
import {db} from './offline';
import {publicSession} from './public-auth';
import {webOrigin} from './platform';
import {setLoginRole} from './login-intent';

export function Signup({onLogin, links}: {onLogin: (user: User) => Promise<void>; links: ReactNode}) {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    let active = true;
    setError('');
    authConfig().then(value => {if (active) setConfig(value);}).catch(e => {if (active) setError(e.message);});
    return () => {active = false;};
  }, [attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !config) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const displayName = String(data.get('name') || '').trim();
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    setError(''); setStatus('');
    if (!displayName) {setError('Enter your name.'); form.querySelector<HTMLInputElement>('[name="name"]')?.focus(); return;}
    if (password !== data.get('confirm')) {setError('Passwords do not match.'); form.querySelector<HTMLInputElement>('[name="confirm"]')?.focus(); return;}
    setBusy(true);
    setLoginRole('');
    try {
      if (await db.outbox.count()) throw new Error('This device has unsent evidence. Sign in as its original author and sync before creating another account.');
      if (config.mode === 'local') {
        const result = await post('/session/signup', {identifier: email, display_name: displayName, password});
        setCsrf(result.data.csrf_token);
        form.reset();
        await onLogin(await getSession());
      } else {
        const client = await authClient();
        if (!client) throw new Error('Sign-up is unavailable. Please retry.');
        const {data: result, error: signupError} = await client.auth.signUp({email, password, options: {
          emailRedirectTo: webOrigin + '/auth/callback', data: {display_name: displayName},
        }});
        if (signupError) throw new Error(signupError.status === 429 ? 'Too many requests. Wait a minute before trying again.' : signupError.message);
        form.reset();
        if (result.session) await onLogin(await publicSession(displayName));
        else setStatus('Check your email to confirm your account and open your dashboard. If you already have an account, sign in instead.');
      }
    } catch (e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  return (
    <section className="login-wrap">
      <div className="login-story">
        <div className="login-emblem" aria-hidden="true"><Mark size={48} /></div>
        <h1>Your SHIELD account starts here.</h1>
        <p>Create your account and open your personal dashboard. No coordinator invitation needed.</p>
        <small className="login-privacy-foot">Site workspaces and team permissions remain private to their authorized members.</small>
      </div>
      <form className="panel login-form" onSubmit={submit} aria-labelledby="signup-title" aria-busy={busy}>
        <span className="login-security"><LockKeyhole size={15} aria-hidden="true" />Public sign-up</span>
        <h2 id="signup-title">Sign up for SHIELD</h2>
        <p>Create an account with your name, email and password.</p>
        {error && <div className="notice error" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span></div>}
        {status && <p role="status">{status}</p>}
        <fieldset disabled={busy || !config || Boolean(status) || (config.mode === 'supabase' && !config.email_enabled)} className="signup-fields">
          <label htmlFor="signup-name">Full name<input id="signup-name" name="name" autoComplete="name" required maxLength={100} /></label>
          <label htmlFor="signup-email">Email address<input id="signup-email" name="email" type="email" autoComplete="email" required maxLength={200} /></label>
          <label htmlFor="signup-password">Password<input id="signup-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={200} aria-describedby="signup-password-help" /></label>
          <p id="signup-password-help" className="small">Use at least 12 characters.</p>
          <label htmlFor="signup-confirm">Confirm password<input id="signup-confirm" name="confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={200} /></label>
          <button type="button" className="button" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide passwords' : 'Show passwords'}</button>
          <button type="submit" className="button primary">{busy ? 'Creating account…' : 'Create account'}</button>
        </fieldset>
        {!config && !error && <p role="status">Loading sign-up options…</p>}
        {!config && error && <button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>Retry sign-up options</button>}
        {config?.mode === 'supabase' && !config.email_enabled && <p role="status">Email sign-up is unavailable. Please try again later.</p>}
        <div className="form-links">{links}</div>
      </form>
    </section>
  );
}
