import {LocationCorrections} from './location-correction';
import React, {Component, Suspense, createContext, lazy, type ErrorInfo, type ReactNode, useContext, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FilePlus2,
  FileText,
  Languages,
  ListChecks,
  LockKeyhole,
  LogOut,
  MapPin,
  RefreshCw,
  Shield,
} from 'lucide-react';
import {ApiError, api, getSession, getSessionStatus, originalPhotoURL, post, type User, setCsrf} from './api';
import {authClient, authConfig, authorization, clearProviderSession, exchangeLocalGoogleSession} from './auth';
import {en, english, englishStatus, odia, isOdia, localize, setLanguage, statusText, t, useLanguage, type Language, type MessageKey} from './i18n';
import {Login} from './login';
import {checkLoginRole, loginDestination, setLoginRole} from './login-intent';
import {locationFailure, locationOptions} from './location';
import {Signup} from './signup';
import {publicSession} from './public-auth';
import {AccountSecurity} from './account-security';
import {can, defaultRoute, sitesFor, roleLabels, mayRecordTask} from './permissions';
import {AccessWorkspace} from './access';
import {Exports,ObservationMap,ReviewExtensions,LiveCorridorSensors,MaintenanceTask} from './extensions';
import {Mark} from './brand';
import {nativeApp, webOrigin} from './platform';
import {NativeAppBar, NativeHome, NativeMenu, NativeTabs, PhotoSources} from './native-shell';
import heroImage from './landing/media/review-desktop.webp';
import heroImageSmall from './landing/media/review-desktop-720.webp';

// The Android app opens on sign-in, so its bundle leaves the public landing page out.
const Landing = import.meta.env.MODE === 'native' ? null : lazy(() => import('./landing/Landing'));

// Visitors on the public landing route: start the landing chunk and its hero image
// immediately so they load alongside the cached-session check instead of after it.
if (import.meta.env.MODE !== 'native' && (location.pathname === '/' || location.pathname === '/about')) {
  void import('./landing/Landing');
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.href = heroImage;
  link.setAttribute('imagesrcset', `${heroImageSmall} 720w, ${heroImage} 1440w`);
  link.setAttribute('imagesizes', '(min-width: 1024px) 640px, calc(100vw - 32px)');
  document.head.append(link);
}
import {evaluateClientGeofence, type GeofenceConfig} from './geofence';
import {
  broadcastSignOut,
  bumpActorStorageEpoch,
  cacheUser,
  cachedUser,
  clearActorStorage,
  db,
  freezeActorWrites,
  releaseActorWrites,
  renewActorWrites,
  readWorkGeneration,
  draftHasContent,
  taskWorkHasContent,
  makeDraft,
  offlineShellReady,
  onSignOutSignal,
  pauseForSignIn,
  prepare,
  preparedSiteIds,
  applyDraftConfig,
  categoryOffered,
  CATEGORY_RECHOOSE,
  putMeta,
  readActorEpoch,
  queueReport,
  queueResult,
  readMeta,
  reconcileClosureIntent,
  reconcileTaskIntent,
  refreshOwn,
  replacePhotos,
  replaceResultPhotos,
  resumeSync,
  saveDraft,
  syncAll,
  syncEvents,
  toFiles,
  usableLocation,
  validatePhotos,
  waitForPrepare,
  type Draft,
  type LocalFile,
} from './offline';
import './style.css';
import {CaseJourney, FieldReadiness, commitLeavingPage, mayLeavePage, useUnsavedWork} from './workspace';

// Field screens and the cached Help/Privacy pages follow the chosen language. The desktop
// review console stays in tested English.
const Localized = createContext(false);
const useLocalized = () => useContext(Localized);

const text = englishStatus;

const taskStatusLabel = (kind: string, status: string, label: (v: string) => string = text) =>
  kind === 'maintenance' && status === 'assigned' ? label('maintenance_assigned') : kind === 'mitigation' && status === 'assigned' ? label('mitigation_assigned') : label(status);

const time = (v: string) =>
  v ? new Date(v).toLocaleString('en-IN', {dateStyle: 'medium', timeStyle: 'short'}) : english['common.notAvailable'];

function usePath() {
  const [p, set] = useState(location.pathname);
  const current = useRef(location.pathname);
  useEffect(() => {
    const f = () => {
      if (current.current === location.pathname) return;
      if (!mayLeavePage()) {
        history.pushState({}, '', current.current);
        return;
      }
      commitLeavingPage();
      current.current = location.pathname;
      set(location.pathname);
    };
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []);
  return p;
}

function go(path: string) {
  if (path === location.pathname) return;
  if (!mayLeavePage()) return;
  commitLeavingPage();
  history.pushState({}, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

function Link({to, children, className = ''}: {to: string; children: React.ReactNode; className?: string}) {
  const active =
    location.pathname === to ||
    (to === '/app/reports' && location.pathname.startsWith(to + '/')) ||
    (to === '/app/tasks' && location.pathname.startsWith(to + '/')) ||
    (to === '/console/review' && location.pathname.startsWith('/console/cases/'));
  return (
    <a
      href={to}
      className={className}
      aria-current={active ? 'page' : undefined}
      onClick={(e) => {
        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          go(to);
        }
      }}
    >
      {children}
    </a>
  );
}

function Tag({value, label}: {value: string; label?: string}) {
  const localized = useLocalized();
  return (
    <span
      className={
        'tag ' +
        (value === 'closed' || value === 'ready'
          ? 'complete'
          : ['blocked', 'rejected'].includes(value)
            ? 'attention'
            : '')
      }
    >
      {label || (localized ? statusText(value) : text(value))}
    </span>
  );
}

function Notice({children, error = false}: {children: React.ReactNode; error?: boolean}) {
  return (
    <div className={'notice ' + (error ? 'error' : '')} role={error ? 'alert' : 'status'}>
      <AlertCircle size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

function FieldError({id, message}: {id: string; message?: string}) {
  if (!message) return null;
  return (
    <span className="field-error" id={id}>
      <AlertCircle size={15} aria-hidden="true" />
      <span>{message}</span>
    </span>
  );
}

function focusInvalid(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView({behavior: 'smooth', block: 'center'});
  el.focus();
}

function App() {
  const [publicLanding,setPublicLanding]=useState<boolean|null>(nativeApp?false:null);
  useEffect(()=>{if(nativeApp)return;const controller=new AbortController();fetch('/api/v1/public/config',{signal:controller.signal}).then(r=>r.json()).then(r=>setPublicLanding(r.data?.public_landing!==false)).catch(()=>setPublicLanding(true));return()=>controller.abort()},[]);
  const path = usePath();
  const language = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const authGen = useRef(0);
  const activeUserRef = useRef<User | null>(null);
  useEffect(() => {
    activeUserRef.current = user;
  }, [user]);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<{text: string; error?: boolean} | null>(null);
  const [syncNotice, setSyncNotice] = useState('');
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const switchingWorker = useRef(false);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [activeSiteName, setActiveSiteName] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const reload = () => setTick((x) => x + 1);
  const clearLocalAuthenticatedView = (expectedActorId?: string) => {
    const current = activeUserRef.current;
    if (!current) return;
    if (expectedActorId && current.id !== expectedActorId) return;
    authGen.current += 1;
    activeUserRef.current = null;
    setUser(null);
    setSyncNotice('');
    setActiveSiteName('');
    go('/login');
  };
  useEffect(() => onSignOutSignal((actorId) => clearLocalAuthenticatedView(actorId)), []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    void readMeta('actor').then(async (rawActor) => {
      if (!active) return;
      if (!rawActor || rawActor.id !== user.id) {
        clearLocalAuthenticatedView(user.id);
        return;
      }
      const cached = await cachedUser();
      if (active && cached?.id === user.id && JSON.stringify(cached.memberships) !== JSON.stringify(user.memberships)) setUser({...user, memberships: cached.memberships});
    });
    return () => {active = false};
  }, [tick, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const refresh = async () => {
      const rawActor = await readMeta('actor').catch(() => null);
      if (!active) return;
      if (!rawActor || rawActor.id !== user.id) {
        clearLocalAuthenticatedView(user.id);
        return;
      }
      if (!navigator.onLine || await readMeta('sync-pause:' + user.id).catch(() => true)) return;
      // Captured before the request: a sign-out in any tab meanwhile must win over this response.
      const epoch = await readActorEpoch();
      try {
        const fresh = await getSession();
        if (!active || fresh.id !== user.id) return;
        // false: another tab signed out or switched actor after this refresh began.
        if (!(await cacheUser(fresh, epoch))) return;
        if (active && JSON.stringify(fresh.memberships) !== JSON.stringify(user.memberships)) setUser(fresh);
      } catch (error) {
        const afterActor = await readMeta('actor').catch(() => null);
        if (!active) return;
        if (!afterActor || afterActor.id !== user.id) {
          clearLocalAuthenticatedView(user.id);
          return;
        }
        if (active && error instanceof ApiError && error.status === 401) {
          await pauseForSignIn(user.id, error.message);
          if (active) setSyncNotice(error.message);
        }
        if (active && error instanceof ApiError && error.status === 403) {
          const denied = {...user, memberships: []};
          if (!(await cacheUser(denied, epoch))) return;
          if (active) {setUser(denied); setSyncNotice(error.message)}
        }
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(refresh, 60000);
    return () => {active = false; clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', onVisibility)};
  }, [user]);

  const previousPath = useRef(path);
  useEffect(() => {
    const title = document.querySelector('h1,h2')?.textContent;
    document.title = title ? title + ' | SHIELD' : 'SHIELD';
    if (!loading && previousPath.current !== path) {
      document.getElementById('main')?.focus({preventScroll: true});
    }
    previousPath.current = path;
  }, [path, loading]);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      reload();
    };
    addEventListener('online', update);
    addEventListener('offline', update);
    syncEvents.addEventListener('change', reload);
    return () => {
      removeEventListener('online', update);
      removeEventListener('offline', update);
      syncEvents.removeEventListener('change', reload);
    };
  }, []);

  useEffect(() => {
    (async () => {
      let epoch: number | undefined;
      try {
        const cfg = await authConfig();
        const bearer = cfg.mode === 'supabase' ? await authorization().catch(() => undefined) : undefined;
        const authenticated = cfg.mode === 'supabase' ? Boolean(bearer) : await getSessionStatus();
        if (!authenticated) {
          setUser(await cachedUser());
          return;
        }
        // Captured before the request: a sign-out in another tab meanwhile must win.
        epoch = await readActorEpoch();
        const u = await getSession();
        const cached = await cachedUser();
        if (await db.outbox.filter((op) => op.owner !== u.id).count()) {
          await post('/session/logout', {});
          setUser(cached);
          setNotice({
            text: t('error.differentActor'),
            error: true,
          });
        } else {
          authGen.current += 1;
          // false: another tab signed out or switched actor; follow the device's actor instead.
          setUser((await cacheUser(u, epoch)) ? u : await cachedUser());
        }
      } catch (error) {
        const cached = await cachedUser();
        if (error instanceof ApiError && error.status === 403) {
          const denied = cached ? {...cached, memberships: []} : null;
          setUser(denied && (await cacheUser(denied, epoch)) ? denied : await cachedUser());
          setNotice({text: error.message, error: true});
        } else setUser(cached);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    db.outbox
      .where('owner')
      .equals(user.id)
      .count()
      .then((count) => {
        if (active) setPending(count);
      })
      .catch(() => {
        if (active) setNotice({text: t('error.storage'), error: true});
      });
    // "Prepared" means every field site has an unexpired cached configuration, not just the first.
    const fieldSiteIds = preparedSiteIds(user);
    Promise.all([
      Promise.all(fieldSiteIds.map((siteId) => readMeta('config:' + user.id + ':' + siteId))),
      offlineShellReady(),
    ])
      .then(([configs, shell]) => {
        if (!active) return;
        const expiries = fieldSiteIds.map((siteId, i) =>
          configs[i]?.site_id === siteId ? new Date(configs[i].expires_at).getTime() - Date.now() : 0,
        );
        const remaining = expiries.length ? Math.min(...expiries) : 0;
        setReady(shell && remaining > 0);
        if (shell && remaining > 0) expiry = setTimeout(() => setReady(false), Math.min(remaining, 2147483647));
      })
      .catch(() => {
        if (active) setReady(false);
      });
    return () => {
      active = false;
      clearTimeout(expiry);
    };
  }, [user, tick]);

  useEffect(() => {
    const fn = () => {
      // Reload only after the user accepted the update; the first install claiming this tab
      // just refreshes readiness.
      if (switchingWorker.current) window.location.reload();
      else reload();
    };
    navigator.serviceWorker?.addEventListener('controllerchange', fn);
    return () => navigator.serviceWorker?.removeEventListener('controllerchange', fn);
  }, []);

  useEffect(() => {
    const onSwUpdate = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker>).detail;
      if (worker) setWaitingWorker(worker);
    };
    const onRuntimeWarning = (e: Event) => {
      const msg = (e as CustomEvent<string>).detail;
      // Never replace a notice the user still needs (for example pending-evidence warnings).
      if (msg) setNotice((current) => current ?? {text: msg, error: true});
    };
    window.addEventListener('shield-sw-update', onSwUpdate);
    window.addEventListener('shield-runtime-warning', onRuntimeWarning);
    return () => {
      window.removeEventListener('shield-sw-update', onSwUpdate);
      window.removeEventListener('shield-runtime-warning', onRuntimeWarning);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const reconnect = () => {
      if (navigator.onLine) {
        void syncAll(user.id, false)
          .then(async () => {
            if (!(await readMeta('sync-pause:' + user.id)) && active) setSyncNotice('');
          })
          .catch((e) => {
            if (active && e instanceof ApiError && [401, 403].includes(e.status)) setSyncNotice(e.message);
          });
      }
    };
    addEventListener('online', reconnect);
    const timer = setInterval(reconnect, 15000);
    return () => {
      active = false;
      clearInterval(timer);
      removeEventListener('online', reconnect);
    };
  }, [user]);
  useEffect(() => {
    if (loading) return;
    if (user && (path === '/' || path === '/about' || path === '/app' || path === '/signup')) {
      go(defaultRoute(user));
      return;
    }
    if (!user && (path === '/app' || path === '/dashboard')) go('/login');
    if (!user && (path === '/' || path === '/about') && publicLanding === false) go('/login');
  }, [path, user, loading, publicLanding]);

  const signIn = async (u: User) => {
    let requestedRole = '';
    try {requestedRole = checkLoginRole(u);} catch (error) {
      await post('/session/logout', {}).catch(() => {});
      await clearProviderSession().catch(() => {});
      throw error;
    }
    // Queued evidence must be sent by its author. Unsent drafts and task work of another actor
    // are kept by cacheUser() and stay invisible to this one.
    if (await db.outbox.filter((op) => op.owner !== u.id).count()) {
      await post('/session/logout', {});
      throw new Error('This device has unsent evidence. Sign in as its original author before switching accounts.');
    }
    authGen.current += 1;
    if (!(await cacheUser(u))) {
      // Another tab signed out or switched actor meanwhile: do not leave this session behind.
      await post('/session/logout', {}).catch(() => {});
      throw new Error('Another tab changed who is signed in on this device. Sign in again.');
    }
    activeUserRef.current = u;
    await resumeSync(u.id);
    setUser(u);
    setNotice(null);
    setSyncNotice('');
    setActiveSiteName('');
    await prepare(u).catch(() =>
      setNotice({text: t('shell.prepareFailed'), error: false}),
    );
    reload();
    setLoginRole('');
    go(nativeApp ? '/dashboard' : loginDestination(requestedRole));
  };

  const signingOut = useRef(false);
  const securityCacheWrite = useRef<Promise<unknown>|null>(null);
  const signOut = async () => {
    if (signingOut.current) return;
    if (user && (await db.outbox.where('owner').equals(user.id).count())) {
      setNotice({
        text: t('shell.pendingSignOut'),
        error: false,
      });
      return;
    }
    if (!mayLeavePage()) return;
    // Freeze local work writes first: anything saved after this count could otherwise be
    // deleted without appearing in the confirmation below.
    signingOut.current = true;
    let freezeToken = '';
    let workGen = 0;
    try {
      freezeToken = await freezeActorWrites();
      workGen = await readWorkGeneration();
      if (user) {
        const unsentWork = async () => {
          const drafts = await db.drafts.where('owner').equals(user.id).filter(draftHasContent).count();
          const taskWork = await db.meta
            .filter((entry) => entry.key.startsWith('taskwork:' + user.id + ':') && taskWorkHasContent(entry.value))
            .count();
          return drafts + taskWork;
        };
        const before = await unsentWork();
        if (
          before > 0 &&
          !window.confirm(t('confirm.signOut'))
        ) {
          return;
        }
      }
      // The freeze lapses after a bounded interval; a confirmation left open longer than that
      // lets other tabs save. Re-arm the hold; it refuses if any work was committed meanwhile.
      await renewActorWrites(freezeToken, workGen);
      try {
        await post('/session/logout', {});
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e;
        await clearProviderSession().catch(() => {});
      }
      if (user && (await db.outbox.where('owner').equals(user.id).count())) {
        setNotice({
          text: t('shell.pendingSignOut'),
          error: false,
        });
        return;
      }
      authGen.current += 1;
      activeUserRef.current = null;
      await securityCacheWrite.current?.catch(()=>{});
      await bumpActorStorageEpoch();
      // Logout can outlast the hold: the clear rechecks the confirmed generation atomically with
      // its deletes. If work was saved meanwhile, keep it and only drop the cached actor.
      if (!(await clearActorStorage(undefined, false, user?.id, workGen))) {
        await db.meta.delete('actor');
        setNotice({
          text: 'Signed out. Draft work saved during sign-out was kept on this device.',
          error: false,
        });
      }
      commitLeavingPage();
      broadcastSignOut(user?.id);
      setUser(null);
      setSyncNotice('');
      setActiveSiteName('');
      go('/login');
    } catch (e) {
      setNotice({text: (e as Error).message, error: true});
    } finally {
      if (freezeToken) await releaseActorWrites(freezeToken).catch(() => {});
      signingOut.current = false;
    }
  };

  const runSync = async () => {
    if (!user) return;
    try {
      setNotice(null);
      await syncAll(user.id);
      setSyncNotice('');
      reload();
    } catch (e) {
      // A paused outbox (401/403) is a sign-in state, not a fault: show the same
      // status notice the automatic pass uses, with its sign-in link.
      if (e instanceof ApiError && [401, 403].includes(e.status)) setSyncNotice(e.message);
      else setNotice({text: (e as Error).message, error: true});
    }
  };

  const doPrepare = async () => {
    if (!user) return;
    try {
      await prepare(user);
      setNotice({
        text: t('shell.prepared'),
        error: false,
      });
      reload();
    } catch (e) {
      setNotice({text: (e as Error).message, error: true});
      // A partial preparation still committed some sites and tasks; reload readiness without claiming success.
      reload();
    }
  };

  const isReviewer = can(user, 'case.review');
  const isField = can(user, 'field.sync');
  const canReport = can(user, 'report.create');
  const hasTasks = can(user, 'task.assigned');
  const isAdmin = can(user, 'access.manage');
  const canSettings = can(user,'settings.read');
  const publicPage = path === '/help' || path === '/privacy';
  // Review and access consoles stay on the web; the Android app carries the field workspaces.
  const consoleView = Boolean(!nativeApp && (isReviewer || isAdmin) && path.startsWith('/console'));
  const fieldShell = Boolean(user && isField && !consoleView && path !== '/login');
  // Field shell and cached Help/Privacy follow the chosen language; everything else stays English.
  const localized = fieldShell || publicPage;
  const odiaActive = localized && language === 'or';
  const tr = (key: MessageKey, vars?: Record<string, string | number>) => (localized ? t(key, vars) : en(key, vars));
  useEffect(() => {
    document.documentElement.lang = odiaActive ? 'or' : 'en';
  }, [odiaActive]);

  if (loading) {
    return (
      <div className="boot">
        <Mark size={40} />
        <p>Opening SHIELD…</p>
      </div>
    );
  }

  // Fail-open by design: the landing page is static public content, so it renders while
  // the public config is still loading or unreachable. Only an explicit public_landing:false
  // redirects to sign-in once the config resolves.
  const landingPage = !user && (path === '/' || path === '/about') && publicLanding !== false;
  if (landingPage && Landing) {
    return (
      <Suspense
        fallback={
          <div className="boot">
            <Mark size={40} />
            <p>Opening SHIELD…</p>
          </div>
        }
      >
        <Landing navigate={go} />
      </Suspense>
    );
  }

  const tail = (prefix: string) => {
    if (!path.startsWith(prefix)) return '';
    const id = path.slice(prefix.length);
    return id && !id.includes('/') ? id : '';
  };
  const reportId = tail('/app/reports/');
  const taskId = tail('/app/tasks/');
  const caseId = tail('/console/cases/');

  const loginLinks = (
    <>
      {!nativeApp && <Link to="/">Back to home</Link>}
      <Link to="/signup">New to SHIELD? Sign up</Link>
      {!nativeApp && <Link to="/admin/login">Administrator sign in</Link>}
      <Link to="/help">Need help?</Link>
      <Link to="/privacy">Privacy &amp; demo notice</Link>
    </>
  );

  let content: React.ReactNode;
  if (publicPage) {
    content = <InfoPage privacy={path === '/privacy'} />;
  } else if (path === '/auth/callback') {
    content = <AuthCallback onLogin={signIn} />;
  } else if (path === '/admin/signup') {
    content = <section className="panel"><h1>Administrator access</h1><p>Administrator accounts are created by an existing authorized administrator. Public registration creates a personal account without team or admin permissions.</p><Link to="/admin/login">Administrator sign in</Link><p><Link to="/signup">Create a personal account</Link></p></section>;
  } else if (path === '/signup') {
    content = (
      <Signup
        onLogin={signIn}
        links={<>{!nativeApp && <Link to="/">Back to home</Link>}<Link to="/login">Already have an account? Sign in</Link><Link to="/help">Need help?</Link><Link to="/privacy">Privacy &amp; demo notice</Link></>}
      />
    );
  } else if (path === '/login' || path === '/admin/login' || !user) {
    content = (
      <Login
        key={path === '/admin/login' ? 'admin' : 'team'}
        admin={path === '/admin/login'}
        onLogin={signIn}
        links={path === '/admin/login' ? <><Link to="/login">User sign in</Link><Link to="/admin/signup">How to get administrator access</Link></> : loginLinks}
        currentUser={user}
        onContinue={user ? () => go(path === '/admin/login' ? '/console/access' : defaultRoute(user)) : undefined}
      />
    );
  } else if (path === '/account/security' && user) {
    const gen = authGen.current;
    const expectedUserId = user.id;
    content = (
      <AccountSecurity
        key={user.id}
        onSession={async (u) => {
          if (authGen.current !== gen || signingOut.current || u.id !== expectedUserId) return;
          // false: another tab signed out or switched actor; nothing was written.
          const pending=cacheUser(u);
          securityCacheWrite.current=pending;
          let cached=false;
          try{cached=await pending}finally{if(securityCacheWrite.current===pending)securityCacheWrite.current=null}
          if (!cached) return;
          if (authGen.current !== gen || signingOut.current) {
            if (!signingOut.current && activeUserRef.current) await cacheUser(activeUserRef.current);
            // Only completed sign-out owns actor deletion. A failed in-flight
            // logout must retain the cached actor for offline recovery.
            return;
          }
          setUser(u);
        }}
      />
    );
  } else if (path === '/dashboard' && nativeApp && isField) {
    content = (
      <NativeHome
        user={user}
        go={go}
        pending={pending}
        online={online}
        tick={tick}
        canReport={canReport}
        hasTasks={Boolean(hasTasks)}
        readiness={<FieldReadiness owner={user.id} ready={ready} tick={tick} showTasks={Boolean(hasTasks)} onPrepare={doPrepare} />}
      />
    );
  } else if (path === '/dashboard') {
    content = (
      <div className="reading">
        <Heading title="Your dashboard" sub={`Welcome, ${user.display_name}.`} />
        <section className="panel">
          <h2>Your SHIELD account</h2>
          <p>{user.identifier}</p>
          {!user.memberships.length ? <p>Your account is ready. Your personal dashboard is private. Site workspaces appear here when you join an authorized team.</p> : defaultRoute(user) === '/dashboard' ? <WebConsoleNote /> : <p>Open your assigned workspace to continue your work.</p>}
          <div className="form-links">
            {user.memberships.length > 0 && defaultRoute(user) !== '/dashboard' && <Link to={defaultRoute(user)} className="button primary">Open my workspace</Link>}
            <Link to="/account/security" className="button">Manage account security</Link>
            <Link to="/auth/callback?type=invite" className="button">Accept a team invitation</Link>
            <Link to="/help" className="button">Help and safe capture</Link>
          </div>
        </section>
      </div>
    );
  } else if (nativeApp && path.startsWith('/console')) {
    content = (
      <div className="reading">
        <Heading title="Open this on the web" sub="The Android app carries the field workspaces." />
        <WebConsoleNote />
        <Link to={defaultRoute(user)} className="button">
          {defaultRoute(user) === '/dashboard' ? 'Open my dashboard' : 'Open my workspace'}
        </Link>
      </div>
    );
  } else if (!isField && !isReviewer && !isAdmin && !canSettings) {
    content = (
      <div className="reading">
        <Heading
          title="Access not configured"
          sub="Your account does not have an operational site role."
        />
        <Notice>
          Contact your project coordinator to assign your site membership. Admin status alone cannot
          review or approve cases.
        </Notice>
        <Link to="/help" className="button">
          Open Help
        </Link>
      </div>
    );
  } else if ((path === '/console/access' && isAdmin) || (path === '/console/settings' && canSettings)) {
    content = <AccessWorkspace key={user.id + path} user={user} settings={path === '/console/settings'} onSiteChange={setActiveSiteName} />;
  } else if (path === '/app/report' && canReport) {
    content = <Capture key={user.id} user={user} onSaved={reload} />;
  } else if (path === '/app/reports' && isField) {
    content = <OwnList user={user} tick={tick} />;
  } else if (reportId && isField) {
    content = <Receipt id={reportId} user={user} tick={tick} onSync={runSync} />;
  } else if (path === '/app/sync' && isField) {
    content = <Sync user={user} tick={tick} onSync={runSync} onPrepare={doPrepare} />;
  } else if (path === '/app/tasks' && hasTasks) {
    content = <Tasks user={user} tick={tick} />;
  } else if (taskId && hasTasks) {
    content = <TaskDetail key={user.id + ':' + taskId} user={user} id={taskId} onSaved={reload} />;
  } else if (path === '/console/exports' && user && can(user,'export.create')) {
    content = <Exports user={user}/>;
  } else if (path === '/console/map' && user && sitesFor(user,'case.review').some(m=>m.features?.observation_map)) {
    content = <ObservationMap user={user} onNavigate={go}/>;
  } else if (path === '/console/review' && isReviewer) {
    content = <Queue user={user} onSiteChange={setActiveSiteName} />;
  } else if (caseId && isReviewer) {
    content = <CaseDetail key={path} user={user} id={caseId} />;
  } else {
    content = (
      <div className="reading">
        <Heading
          title="This page is not available"
          sub="Use the workspace your account is authorized to access."
        />
        <Link to={defaultRoute(user)} className="button">
          Open my workspace
        </Link>
      </div>
    );
  }

  const operationalMembership =
    user?.memberships.find((m) => m.role !== 'tenant_admin') || user?.memberships[0];
  const scopeSite = (consoleView && activeSiteName) || operationalMembership?.site_name || tr('shell.noMembership');
  const showFooter = publicPage || (!user && path !== '/login');

  return (
    <div className={(consoleView ? 'layout console' : fieldShell ? 'layout field-shell' : 'layout') + (nativeApp ? ' native-app' : '')}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // Fragment navigation alone does not reliably move focus to a tabindex=-1 target.
          const target = document.getElementById('main');
          if (!target) return;
          e.preventDefault();
          target.focus();
          target.scrollIntoView({block: 'start'});
        }}
      >
        {tr('shell.skip')}
      </a>
      <div className="demo-strip">{tr('shell.demo')}</div>
      {nativeApp && user && path !== '/login' && (
        <NativeAppBar site={scopeSite} user={user} online={online} pending={pending} go={go} onMenu={() => setMenuOpen(true)} />
      )}
      {!nativeApp && <header className="app-header">
        <Link to={user ? defaultRoute(user) : '/'} className="logo">
          <Mark size={30} />
          <span>
            SHIELD<small>{tr('shell.tagline')}</small>
          </span>
        </Link>
        {/* Field shell top row: product name and language (FEAT-19). */}
        {localized && <LanguageSwitch language={language} />}
        <div className="header-tools">
          {!localized && (
            <span className="language" aria-label="Language: English">
              English
            </span>
          )}
          {user && (
            <>
              <Link to="/dashboard">Dashboard</Link>
              <Link to="/account/security">{tr('shell.accountSecurity')}</Link>
              <span className={'connection ' + (!online ? 'offline' : '')}>
                {online ? tr('shell.connected') : tr('shell.offline')} · {tr('shell.pending', {n: pending})}
              </span>
              <button type="button" className="icon-button" onClick={signOut} aria-label={tr('shell.signOut')}>
                <LogOut size={19} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </header>}
      {!nativeApp && user && (
        <div className="scope-bar">
          <span>{scopeSite}</span>
          <span>{user.display_name} · {[...new Set(user.memberships.map(m => roleLabels[m.role] || m.role))].join(', ')}</span>
          {!nativeApp && (isReviewer || isAdmin) && isField && <Link to={consoleView ? (hasTasks ? '/app/tasks' : '/app/report') : isReviewer ? '/console/review' : '/console/access'}>{consoleView ? 'Open field workspace' : tr('shell.openConsole')}</Link>}
        </div>
      )}
      {consoleView && (
        <aside className="console-nav" aria-label="Review workspace">
          <p>{path.startsWith('/console/access') || path.startsWith('/console/settings') ? 'Access workspace' : 'Review workspace'}</p>
          {isReviewer && <Link to="/console/review">
            <ListChecks size={18} aria-hidden="true" />
            <span>Review queue</span>
          </Link>}
          {user && can(user,'export.create') && <Link to="/console/exports"><FileText size={18}/><span>Exports</span></Link>}
          {user && sitesFor(user,'case.review').some(m=>m.features?.observation_map) && <Link to="/console/map"><MapPin size={18}/><span>Map</span></Link>}
          {isAdmin && <Link to="/console/access"><LockKeyhole size={18} aria-hidden="true" /><span>Access</span></Link>}
          {canSettings && <Link to="/console/settings"><Shield size={18} aria-hidden="true" /><span>Settings</span></Link>}
          <Link to="/help">
            <FileText size={18} aria-hidden="true" />
            <span>Help</span>
          </Link>
          <Link to="/privacy">
            <LockKeyhole size={18} aria-hidden="true" />
            <span>Privacy</span>
          </Link>
          <div className="nav-foot">
            <LockKeyhole size={18} aria-hidden="true" />
            <p>
              Authorized site only.
              <br />
              Independent closure required.
            </p>
          </div>
        </aside>
      )}
      {nativeApp && fieldShell && <NativeTabs path={path} go={go} pending={pending} canReport={canReport} hasTasks={hasTasks} />}
      {nativeApp && menuOpen && user && (
        <NativeMenu
          user={user}
          site={scopeSite}
          go={go}
          language={<LanguageSwitch language={language} />}
          onSignOut={() => void signOut()}
          onClose={() => setMenuOpen(false)}
        />
      )}
      {!nativeApp && fieldShell && (
        <nav className="field-nav" aria-label={tr('nav.field')}>
          <p className="field-nav-heading">{tr('nav.field')}</p>
          {hasTasks && (
            <Link to="/app/tasks">
              <ListChecks size={20} aria-hidden="true" />
              <span>{tr('tasks.title')}</span>
            </Link>
          )}
          {canReport && (
            <Link to="/app/report">
              <FilePlus2 size={20} aria-hidden="true" />
              <span>{tr('nav.report')}</span>
            </Link>
          )}
          <Link to="/app/reports">
            <FileText size={20} aria-hidden="true" />
            <span>{tr('nav.reports')}</span>
          </Link>
          <Link to="/app/sync">
            <RefreshCw size={20} aria-hidden="true" />
            <span>{tr('nav.sync')}</span>
            {pending > 0 && <b>{pending}</b>}
          </Link>
          <Link to="/help">
            <AlertCircle size={20} aria-hidden="true" />
            <span>{tr('nav.help')}</span>
          </Link>
        </nav>
      )}
      <main className={consoleView || fieldShell ? 'console-main' : ''} id="main" tabIndex={-1}>
        {odiaActive && <DraftLanguageNotice />}
        {waitingWorker && (
          <Notice>
            A new version of SHIELD is ready.{' '}
            <button
              type="button"
              className="button"
              onClick={() => {
                switchingWorker.current = true;
                waitingWorker.postMessage({type: 'SKIP_WAITING'});
              }}
            >
              Reload to update
            </button>
          </Notice>
        )}
        {notice && (
          <Notice error={Boolean(notice.error)}>
            {localized ? localize(notice.text) : notice.text}{' '}
            {user && path !== '/login' && <Link to="/login">{tr('shell.reauth')}</Link>}
          </Notice>
        )}
        {syncNotice && (
          <Notice>
            {localized ? localize(syncNotice) : syncNotice} <Link to="/login">{tr('shell.signInAuthor')}</Link>
          </Notice>
        )}
        {!online && <Notice>{tr('shell.offlineNotice')}</Notice>}
        {nativeApp && fieldShell && !ready && path !== '/dashboard' && path !== '/app/sync' && !publicPage && (
          <button type="button" className="nready-banner" onClick={() => go('/dashboard')}>
            <AlertCircle size={18} aria-hidden="true" />
            <span>{t('home.notReady')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        )}
        {fieldShell && !publicPage && (!nativeApp || path === '/app/sync') && (
          <FieldReadiness
            owner={user!.id}
            ready={ready}
            tick={tick}
            showTasks={Boolean(hasTasks)}
            onPrepare={doPrepare}
          />
        )}
        <Localized.Provider value={localized}>{content}</Localized.Provider>
      </main>
      {showFooter && (
        <footer>
          <Link to="/privacy">{tr('footer.privacy')}</Link>
          <Link to="/help">{tr('footer.help')}</Link>
        </footer>
      )}
    </div>
  );
}

/** English stays the tested default; Odia is offered only as a clearly marked draft. */
function LanguageSwitch({language}: {language: Language}) {
  return (
    <label className="language-switch">
      <Languages size={18} aria-hidden="true" />
      <select aria-label="Language / ଭାଷା" value={language} onChange={(e) => setLanguage(e.target.value === 'or' ? 'or' : 'en')}>
        <option value="en" lang="en">
          English
        </option>
        <option value="or" lang="or">
          ଓଡ଼ିଆ (Draft)
        </option>
      </select>
    </label>
  );
}

function DraftLanguageNotice() {
  return (
    <aside className="language-draft" aria-label="Draft – review pending">
      <p>
        <strong lang="en">{english['language.draftTitle']}</strong>
        {' · '}
        <strong lang="or">{odia['language.draftTitle']}</strong>
      </p>
      <p lang="en">{english['language.draftNotice']}</p>
      <p lang="or">{odia['language.draftNotice']}</p>
      <button type="button" className="button" onClick={() => setLanguage('en')}>
        <span lang="en">{english['language.useEnglish']}</span>
        {' · '}
        <span lang="or">{odia['language.useEnglish']}</span>
      </button>
    </aside>
  );
}


function Heading({title, sub, children}: {title: string; sub?: string; children?: React.ReactNode}) {
  useEffect(() => {
    document.title = title + ' | SHIELD';
  }, [title]);
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Android app only: its embedded file chooser has no camera entry, so capture gets its own control. */
function CameraInput({onFiles, disabled}: {onFiles: (files: FileList | null) => void; disabled?: boolean}) {
  if (!nativeApp) return null;
  return (
    <label className="upload-target">
      {t('capture.camera')}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        disabled={disabled}
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function WebConsoleNote() {
  return (
    <Notice>
      Review, access and settings consoles are used in a browser. Sign in at {webOrigin.replace(/^https?:\/\//, '')} on a computer to continue there.
    </Notice>
  );
}

function AuthCallback({onLogin}: {onLogin: (u: User) => Promise<void>}) {
  const [error, setError] = useState('');
  const mfaResume=useRef<(()=>Promise<void>)|null>(null);
  const [mfaFactors,setMfaFactors]=useState<{id:string;friendly_name?:string}[]>([]);
  const [mfaFactor,setMfaFactor]=useState(''),[mfaCode,setMfaCode]=useState(''),[mfaError,setMfaError]=useState('');
  const [mfaBusy,setMfaBusy]=useState(false),[mfaVerified,setMfaVerified]=useState(false);
  const [invitation,setInvitation]=useState<{email:string;role:string;site_name:string;invitation_reference:string;csrf_token:string}|null>(null);
  const [accepting,setAccepting]=useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      let exchanged = false;
      try {
        const params=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1));
        const code=params.get('code');const isInvite=params.get('type')==='invite'||fragment.get('type')==='invite';
        const emailToken=params.get('token_hash');
        const isEmailConfirmation=params.get('type')==='email' && Boolean(emailToken);
        history.replaceState({}, '', location.pathname);
        if (!code && !isInvite && !isEmailConfirmation) throw new Error('The sign-in link is missing or expired. Start sign-in again in this browser.');
        const client = await authClient();
        if (!client) throw new Error('Hosted sign-in is not configured.');
        let result;
        if(code)result=await client.auth.exchangeCodeForSession(code);
        else if(isEmailConfirmation)result=await client.auth.verifyOtp({token_hash:emailToken!,type:'email'});
        else if(params.get('token_hash'))result=await client.auth.verifyOtp({token_hash:params.get('token_hash')!,type:'invite'});
        else if(fragment.get('access_token')&&fragment.get('refresh_token'))result=await client.auth.setSession({access_token:fragment.get('access_token')!,refresh_token:fragment.get('refresh_token')!});
        else if(isInvite&&(await client.auth.getSession()).data.session)result={error:null};
        else throw new Error('This invitation link is incomplete. Ask your coordinator to send it again.');
        if (result.error) {
          throw new Error('This sign-in link expired or belongs to another browser. Start sign-in again.');
        }
        exchanged = true;
        if (!active) {
          await clearProviderSession().catch(() => {});
          return;
        }
        const continueSignIn=async()=>{
        if((await authConfig()).local_google_enabled){
          await exchangeLocalGoogleSession();
          const localUser=await getSession();
          if(active)await onLogin(localUser);
          return;
        }
        if(isInvite){const preview=(await api('/invitations/preview')).data;if(!active){await clearProviderSession().catch(()=>{});return;}setInvitation(preview);return;}
        try {const preview=(await api('/invitations/preview')).data;if(preview.status !== 'accepted'){if(active)setInvitation(preview);return;}} catch {}
        let sessionUser;
        try{sessionUser=await getSession()}catch(error){
          if(error instanceof ApiError&&error.status===403){let preview;try{preview=(await api('/invitations/preview')).data}catch{}if(preview){if(active)setInvitation(preview);return;}}
          if(error instanceof ApiError&&error.status===403) sessionUser=await publicSession();
          else throw error;
        }
        if (!active) {
          await clearProviderSession().catch(() => {});
          return;
        }
        await onLogin(sessionUser);
        };
        mfaResume.current=continueSignIn;
        const {data:factors,error:factorError}=await client.auth.mfa.listFactors();
        if(factorError)throw new Error('Could not check your authenticator. Start sign-in again.');
        const verified=factors.totp.filter(f=>f.status==='verified');
        const {data:assurance,error:assuranceError}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if(assuranceError)throw new Error('Could not check session assurance. Start sign-in again.');
        if(verified.length&&assurance.currentLevel!=='aal2'){
          setMfaFactors(verified);setMfaFactor(verified[0].id);return;
        }
        await continueSignIn();
      } catch (e) {
        if (exchanged) await clearProviderSession().catch(() => {});
        if (active) setError((e as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function verifyGoogleAuthenticator(event:React.FormEvent){
    event.preventDefault();if(mfaBusy)return;setMfaBusy(true);setMfaError('');
    try{
      if(!mfaVerified){
        const client=await authClient();if(!client)throw new Error('Google session expired. Start sign-in again.');
        const {error}=await client.auth.mfa.challengeAndVerify({factorId:mfaFactor,code:mfaCode});
        if(error)throw new Error('Authenticator code could not be verified. Enter a fresh six-digit code and retry.');
        setMfaVerified(true);setMfaCode('');
      }
      if(!mfaResume.current)throw new Error('Sign-in continuation expired. Start sign-in again.');
      await mfaResume.current();setMfaFactors([]);
    }catch(e){setMfaError((e as Error).message)}finally{setMfaBusy(false)}
  }
  return (
    <div className="reading">
      <Heading
        title={error ? 'Sign-in needs attention' : mfaFactors.length ? 'Verify your authenticator' : invitation ? 'Accept site invitation' : 'Completing sign-in'}
        sub="Your saved observations remain on this device."
      />
      {mfaFactors.length ? <form className="panel access-form" onSubmit={e=>void verifyGoogleAuthenticator(e)}>
        <p>Google sign-in succeeded. Your account has two-step verification enabled. Verify your authenticator to open your assigned workspace.</p>
        {mfaError&&<Notice error>{mfaError}</Notice>}
        {!mfaVerified&&<><label>Authenticator<select value={mfaFactor} disabled={mfaBusy} onChange={e=>setMfaFactor(e.target.value)}>{mfaFactors.map(f=><option key={f.id} value={f.id}>{f.friendly_name||'Authenticator'}</option>)}</select></label>
        <label>Authenticator code<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={mfaCode} disabled={mfaBusy} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,''))}/></label></>}
        {mfaVerified&&<p role="status">Authenticator verified. Retry opening the workspace without entering another code.</p>}
        <button className="button" disabled={mfaBusy||(!mfaVerified&&mfaCode.length!==6)}>{mfaBusy?'Verifying…':mfaVerified?'Retry opening workspace':'Verify and open workspace'}</button>
      </form> : error ? (
        <>
          <Notice error>{error}</Notice>
          <Link to="/login" className="button">
            Return to sign in
          </Link>
        </>
      ) : invitation ? <section className="panel"><p>Verified recipient: <strong>{invitation.email}</strong></p><p>Site: {invitation.site_name} · Role: {roleLabels[invitation.role]}</p><p>Continue only if this is your email and the site access you expect. This does not transfer another person’s saved evidence.</p><button className="button" disabled={accepting} onClick={async()=>{setAccepting(true);try{setCsrf(invitation.csrf_token);await post('/invitations/accept',{invitation_reference:invitation.invitation_reference});await onLogin(await getSession())}catch(error){setError((error as Error).message);await clearProviderSession().catch(()=>{})}finally{setAccepting(false)}}}>{accepting?'Accepting invitation…':'Accept invitation and continue'}</button><button className="button secondary" disabled={accepting} onClick={async()=>{await clearProviderSession().catch(()=>{});go('/login')}}>Cancel invitation sign-in</button></section> : (
        <p role="status">Verifying your account and permitted workspace…</p>
      )}
    </div>
  );
}

function InfoPage({privacy}: {privacy: boolean}) {
  const sections: [MessageKey, MessageKey][] = privacy
    ? [
        ['privacy.factsTitle', 'privacy.factsText'],
        ['privacy.whoTitle', 'privacy.whoText'],
        ['privacy.savedTitle', 'privacy.savedText'],
        ['privacy.demoTitle', 'privacy.demoText'],
      ]
    : [
        ['help.safeTitle', 'help.safeText'],
        ['help.permissionTitle', 'help.permissionText'],
        ['help.prepareTitle', 'help.prepareText'],
        ['help.pendingTitle', 'help.pendingText'],
        ['help.storageTitle', 'help.storageText'],
        ['help.assistTitle', 'help.assistText'],
      ];
  return (
    <article className="reading">
      <Link to="/app" className="back">
        <ArrowLeft size={16} aria-hidden="true" />
        {t('page.back')}
      </Link>
      <Heading title={t(privacy ? 'privacy.title' : 'help.title')} sub={t('page.sub')} />
      {sections.map(([title, body]) => (
        <React.Fragment key={title}>
          <h2 lang={isOdia(title) ? undefined : 'en'}>{t(title)}</h2>
          <p lang={isOdia(body) ? undefined : 'en'}>{t(body)}</p>
        </React.Fragment>
      ))}
      <Link to={privacy ? '/help' : '/privacy'}>{t(privacy ? 'privacy.helpLink' : 'help.privacyLink')}</Link>
    </article>
  );
}

function Capture({user, onSaved}: {user: User; onSaved: () => void}) {
  const [draft, setDraft] = useState<Draft>(() => makeDraft(user));
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{landmark?: string; observed?: string}>({});
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [siteGeofence, setSiteGeofence] = useState<GeofenceConfig | null>(null);

  const categoryRef = useRef<HTMLSelectElement>(null);
  const landmarkRef = useRef<HTMLInputElement>(null);
  const observedRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (loaded && step === 2) categoryRef.current?.focus();
  }, [loaded, step]);
  const currentDraft = useRef(draft);
  const committed = useRef(false);
  const unsaved = useRef(false);
  const gpsGen = useRef(0);
  const siteChangeGen = useRef(0);
  useUnsavedWork(unsaved);

  const persist = async (next: Draft) => {
    try {
      await saveDraft(next);
      if (currentDraft.current === next && !committed.current) {
        unsaved.current = false;
        setSaved(t('draft.saved'));
        setError('');
      }
    } catch {
      setSaved('');
      setError(t('error.quota'));
    }
  };

  useEffect(() => {
    let cancelled = false;
    // A slow or captive network must not keep Capture on its loading screen; fall back to cached config.
    const refreshConfig = async (siteId: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const cfg = (await api('/bootstrap?site_id=' + siteId, {signal: controller.signal})).data;
        await putMeta('config:' + user.id + ':' + siteId, cfg);
        return cfg;
      } finally {
        clearTimeout(timer);
      }
    };
    (async () => {
      try {
        // Capture must open offline: wait briefly for a running prepare, then use local data.
        await waitForPrepare(3000);
        if (cancelled) return;
        const id = await readMeta('working:' + user.id);
        const d = id ? await db.drafts.get(id) : null;
        if (cancelled) return;
        if (d && d.owner === user.id && d.state === 'draft') {
          currentDraft.current = d;
          setDraft(d);
          let cachedCfg = (await readMeta('config:' + user.id + ':' + d.site_id)) || (await readMeta('config:' + user.id));
          if (navigator.onLine && d.site_id) {
            try {
              cachedCfg = await refreshConfig(d.site_id);
            } catch {}
          }
          if (cancelled) return;
          if (cachedCfg?.site_id === d.site_id) setSiteGeofence(cachedCfg.geofence || null);
          // Site configuration changed since this draft was started: refresh its category choices on the
          // latest stored copy. The restored draft is already shown; a failed refresh keeps it as it was.
          try {
            const updated = await applyDraftConfig(user.id, d.id, cachedCfg);
            if (updated && !cancelled && currentDraft.current?.id === d.id) {
              currentDraft.current = updated;
              setDraft(updated);
            }
          } catch {}
        } else {
          const defaultSite = sitesFor(user, 'report.create')[0]?.site_id || '';
          let cfg = (await readMeta('config:' + user.id + ':' + defaultSite)) || (await readMeta('config:' + user.id));
          if (navigator.onLine && defaultSite) {
            try {
              cfg = await refreshConfig(defaultSite);
            } catch {}
          }
          if (cancelled) return;
          const fresh = makeDraft(user, cfg);
          if (cfg?.site_id === fresh.site_id) setSiteGeofence(cfg.geofence || null);
          currentDraft.current = fresh;
          setDraft(fresh);
        }
        setLoaded(true);
      } catch {
        if (!cancelled) {
          setError(t('error.storage'));
          setLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const change = (x: Partial<Draft>) => {
    if (committed.current) return;
    unsaved.current = true;
    setSaved('');
    const next = {...currentDraft.current, ...x};
    currentDraft.current = next;
    setDraft(next);
    void persist(next);
  };

  const gps = () => {
    setError('');
    setFieldErrors((prev) => ({...prev, landmark: undefined}));
    if (!window.isSecureContext || !navigator.geolocation) {
      setError(locationFailure());
      return;
    }
    const gen = ++gpsGen.current;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (gen !== gpsGen.current) return;
        const location = {
          longitude: p.coords.longitude,
          latitude: p.coords.latitude,
          accuracy_m: p.coords.accuracy,
          source: 'device_gps',
        };
        if (!usableLocation(location)) {
          setError(locationFailure());
          return;
        }
        change({location});
      },
      (error) => {
        if (gen === gpsGen.current) setError(locationFailure(error.code));
      },
      locationOptions,
    );
  };

  const choosePhotos = (list: FileList | null) => {
    try {
      const files = [...currentDraft.current.files, ...toFiles(list)];
      validatePhotos(files);
      change({files});
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const openGuide = async (path: string) => {
    try {
      const current = currentDraft.current;
      await saveDraft(current);
      if (currentDraft.current === current) unsaved.current = false;
      go(path);
    } catch {
      setSaved('');
      setError(t('error.quota'));
    }
  };

  if (!loaded) {
    return (
      <div className="field-content">
        <Heading title={t('report.title')} />
        <p>{t('report.recovering')}</p>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    const fields = new FormData(e.currentTarget as HTMLFormElement);
    const landmarkVal = String(fields.get('landmark_text') ?? draft.landmark_text);
    const descriptionVal = String(fields.get('description') ?? draft.description);
    const current = {
      ...currentDraft.current,
      landmark_text: landmarkVal,
      description: descriptionVal,
    };

    const nextFieldErrors: {landmark?: string; observed?: string} = {};
    if (!current.observed_at || Number.isNaN(new Date(current.observed_at).getTime())) {
      nextFieldErrors.observed = t('error.observedInvalid');
    } else if (new Date(current.observed_at).getTime() > Date.now() + 86400000) {
      nextFieldErrors.observed = t('error.time');
    }
    if (!usableLocation(current.location) && !landmarkVal.trim()) {
      nextFieldErrors.landmark = t('error.requiredLocation');
    }
    if (!categoryOffered(current)) {
      setError(CATEGORY_RECHOOSE);
      categoryRef.current?.focus();
      return;
    }
    if (nextFieldErrors.observed || nextFieldErrors.landmark) {
      setFieldErrors(nextFieldErrors);
      setError(nextFieldErrors.landmark || nextFieldErrors.observed || t('error.fields'));
      focusInvalid(nextFieldErrors.observed ? observedRef.current : landmarkRef.current);
      return;
    }

    setBusy(true);
    try {
      if (!can(user, 'report.create', current.site_id)) throw new Error(t('error.reportAccess'));
      await queueReport(current);
      committed.current = true;
      unsaved.current = false;
      onSaved();
      go('/app/reports/' + current.id);
    } catch (err) {
      setSaved('');
      const msg = (err as Error).name === 'QuotaExceededError' ? t('error.quota') : (err as Error).message;
      setError(msg);
      if (localize(msg) === t('error.requiredLocation')) {
        setFieldErrors({landmark: msg});
        focusInvalid(landmarkRef.current);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field-content">
      <Heading title={t('report.title')} sub={t('report.guidance')} />
      <div className="steps" aria-label={t('report.stages')}>
        <span className={step === 1 ? 'current' : 'done'} aria-current={step === 1 ? 'step' : undefined}>
          {t('report.photoStage')}
        </span>
        <span className={step === 2 ? 'current' : ''} aria-current={step === 2 ? 'step' : undefined}>
          {t('report.factsStage')}
        </span>
        <span>{t('report.receiptStage')}</span>
      </div>
      {error && <Notice error>{localize(error)}</Notice>}
      <form onSubmit={submit} noValidate className="panel capture-form">
        <label>{t('report.site')}
          <select value={draft.site_id} onChange={async e => {const site=e.target.value;const gen=++siteChangeGen.current;try{let cfg=await readMeta('config:'+user.id+':'+site);if(navigator.onLine){try{cfg=(await api('/bootstrap?site_id='+site)).data}catch(err){if(!cfg)throw err}}if(gen!==siteChangeGen.current)return;if(!cfg)throw new Error(t('error.siteSwitch'));await putMeta('config:'+user.id+':'+site,cfg);if(gen!==siteChangeGen.current)return;setSiteGeofence(cfg.geofence||null);change({site_id:site,config_revision:cfg.config_revision||1,category_options:cfg.configuration?.categories,category:cfg.configuration?.categories?.[0]?.code||'dust_event'})}catch(error){if(gen===siteChangeGen.current)setError((error as Error).message)}}} disabled={busy}>
            {sitesFor(user, 'report.create').map(m => <option key={m.site_id} value={m.site_id}>{m.site_name}</option>)}
          </select>
        </label>
        {!draft.category_options && <Notice>Site categories have not been prepared offline for this site. Connect and prepare if your site uses custom categories.</Notice>}
        {!can(user, 'report.create', draft.site_id) && <Notice error>{t('report.siteInactive')}</Notice>}
        {step === 1 ? (
          <>
            <div className="capture-intro">
              <Camera size={32} aria-hidden="true" />
              <h2>{t('capture.title')}</h2>
              <p>{t('capture.limits')}</p>
            </div>
            <Photos files={draft.files} onChange={(files) => change({files})} />
            {nativeApp ? (
              <PhotoSources onCamera={choosePhotos} onGallery={choosePhotos} />
            ) : (
              <label className="upload-target">
                {t('capture.choose')}
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  multiple
                  onChange={(e) => {
                    choosePhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <div className="form-actions">
              <button type="button" className="button primary" onClick={() => setStep(2)}>
                {t('action.continue')}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  change({files: []});
                  setStep(2);
                }}
              >
                {t('action.skipPhoto')}
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              {t('report.category')}
              <select
                ref={categoryRef}
                autoFocus
                value={draft.category}
                onChange={(e) => change({category: e.target.value})}
              >
                {!categoryOffered(draft) && <option value={draft.category} disabled>{draft.category} (no longer offered; choose another)</option>}
                {(draft.category_options||[{code:'dust_event',label:t('report.dust')},{code:'road_condition',label:t('report.road')},{code:'other',label:t('report.other')}]).map(c=><option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </label>

            <div className="field-group">
              <div className="field-head">
                <label htmlFor="capture-observed">{t('report.observed')}</label>
                <span className="required" aria-hidden="true">{t('report.required')}</span>
              </div>
              <input
                id="capture-observed"
                ref={observedRef}
                type="datetime-local"
                required
                value={localDate(draft.observed_at)}
                aria-invalid={Boolean(fieldErrors.observed) || undefined}
                aria-describedby={fieldErrors.observed ? 'capture-observed-error' : undefined}
                onChange={(e) => {
                  if (fieldErrors.observed) setFieldErrors((prev) => ({...prev, observed: undefined}));
                  if (!e.target.value) {
                    change({observed_at: ''});
                    return;
                  }
                  const d = new Date(e.target.value);
                  if (!Number.isNaN(d.getTime())) change({observed_at: d.toISOString()});
                }}
              />
              <FieldError id="capture-observed-error" message={fieldErrors.observed} />
            </div>

            <div className="location-block">
              <div>
                <h3>{t('report.where')}</h3>
                <p>{t('report.locationFallback')}</p>
              </div>
              <button className="button" type="button" onClick={gps}>
                <MapPin size={17} aria-hidden="true" />
                {t('action.gps')}
              </button>
            </div>
            {draft.location && (() => {
              const clientGeo = evaluateClientGeofence(draft.location.longitude, draft.location.latitude, siteGeofence);
              return (
                <>
                  <Notice>
                    {t('report.gpsLocation', {m: Math.round(draft.location.accuracy_m)})}{' '}
                    <button
                      type="button"
                      onClick={() => {
                        gpsGen.current++;
                        change({location: undefined});
                      }}
                    >
                      {t('action.removeLocation')}
                    </button>
                  </Notice>
                  {clientGeo.status === 'unconfigured' && <Notice>Geofencing is unavailable because this site has no usable boundary on this device. Ask your administrator to configure a boundary in Settings and refresh site data. Your location can still be recorded.</Notice>}
                  {clientGeo.status !== 'unconfigured' && (
                    <Notice>
                      {clientGeo.status === 'inside_site'
                        ? t('geo.inside')
                        : t(clientGeo.status === 'buffer_zone' ? 'geo.buffer' : 'geo.outside', {m: String(clientGeo.distance_m)})}
                    </Notice>
                  )}
                </>
              );
            })()}

            <label htmlFor="capture-landmark">
              {t('report.landmark')}{' '}
              {!draft.location && <span className="required">{t('report.landmarkRequired')}</span>}
              <input
                id="capture-landmark"
                ref={landmarkRef}
                key={draft.id + ':landmark'}
                name="landmark_text"
                defaultValue={draft.landmark_text}
                maxLength={500}
                aria-invalid={Boolean(fieldErrors.landmark) || undefined}
                aria-describedby={fieldErrors.landmark ? 'capture-landmark-error' : undefined}
                onInput={(e) => {
                  if (fieldErrors.landmark) setFieldErrors((prev) => ({...prev, landmark: undefined}));
                  change({landmark_text: e.currentTarget.value});
                }}
                placeholder={t('report.landmarkExample')}
              />
              <FieldError id="capture-landmark-error" message={fieldErrors.landmark} />
            </label>

            <label>
              {t('report.note')} <span className="optional">{t('report.optional')}</span>
              <textarea
                key={draft.id + ':note'}
                name="description"
                rows={4}
                maxLength={2000}
                defaultValue={draft.description}
                onInput={(e) => change({description: e.currentTarget.value})}
              />
            </label>

            <Photos files={draft.files} onChange={(files) => change({files})} />
            <p className="small">
              {t('report.limits')}{' '}
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  void openGuide('/privacy');
                }}
              >
                {t('report.privacy')}
              </a>
            </p>
            <div className="form-actions">
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? t('report.saving') : t('action.saveReport')}
              </button>
              <button type="button" className="button" onClick={() => setStep(1)}>
                {t('action.backPhoto')}
              </button>
            </div>
          </>
        )}
        <p className="save-state" aria-live="polite">
          {saved || t('report.savingEdits')}
        </p>
        <a
          href="/help"
          className="small"
          onClick={(e) => {
            e.preventDefault();
            void openGuide('/help');
          }}
        >
          {t('help.safeCapture')}
        </a>
      </form>
    </div>
  );
}

function localDate(s: string) {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toIso(s: string) {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(t('task.timeError'));
  return d.toISOString();
}

function Photos({files, onChange}: {files: LocalFile[]; onChange?: (f: LocalFile[]) => void}) {
  return (
    <div className="photo-list">
      {files.map((f, i) => (
        <div className="photo-item" key={f.id}>
          <BlobImage blob={f.blob} />
          <div>
            <strong>{f.name}</strong>
            <small>
              {Math.round(f.blob.size / 1024)} KB · {statusText(f.state || 'local')}
            </small>
            {f.error && <p>{localize(f.error)}</p>}
          </div>
          {onChange && (
            <button
              type="button"
              aria-label={t('photo.removeLabel', {n: i + 1})}
              onClick={() => onChange(files.filter((x) => x.id !== f.id))}
            >
              {t('photo.remove')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function BlobImage({blob}: {blob: Blob}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return <img src={url} alt={t('photo.preview')} />;
}

function OwnList({user, tick}: {user: User; tick: number}) {
  const [items, setItems] = useState<Draft[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    db.drafts
      .where('owner')
      .equals(user.id)
      .reverse()
      .sortBy('created_at')
      .then(setItems)
      .catch(() => setError(t('error.storage')));

  useEffect(() => {
    void load();
  }, [user.id, tick]);

  const refresh = async () => {
    setBusy(true);
    setError('');
    try {
      await refreshOwn(user);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field-content">
      <Heading title={t('nav.reports')} sub={t('reports.sub')}>
        <button type="button" className="button" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={16} aria-hidden="true" />
          {busy ? t('action.refreshing') : t('action.refresh')}
        </button>
      </Heading>
      {error && <Notice error>{localize(error)}</Notice>}
      {!items.length ? (
        <Empty title={t('reports.empty')} text={t('reports.emptyText')} />
      ) : (
        <div className="record-list">
          {items.map((d) => (
            <Link to={'/app/reports/' + d.id} key={d.id} className="record">
              <div className="record-icon">
                <FileText aria-hidden="true" />
              </div>
              <div>
                <strong>{d.landmark_text || t('reports.gpsOnly')}</strong>
                <p>{time(d.observed_at)}</p>
                <small>{t('reports.receipt', {id: d.id.slice(0, 8)})}</small>
                <div className="tags">
                  <Tag value={d.receipt ? 'received' : d.state} />
                  {d.server?.media?.length ? (
                    d.server.media.map((m: any) => <Tag key={m.id} value={m.state} />)
                  ) : d.files.length ? (
                    <span className="tag">
                      {t(d.files.length === 1 ? 'reports.localPhoto' : 'reports.localPhotos', {n: d.files.length})}
                    </span>
                  ) : (
                    <span className="tag">{t('reports.noPhoto')}</span>
                  )}
                  {d.server && <Tag value={d.server.case_status} />}
                  {d.server?.information_request?.can_reply && <Tag value="blocked" label={t('reports.replyNeeded')} />}
                </div>
              </div>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Receipt({id, user, tick, onSync}: {id: string; user: User; tick: number; onSync: () => Promise<void>}) {
  const [d, setD] = useState<Draft | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);

  const load = () =>
    db.drafts
      .get(id)
      .then((x) => {
        setD(x?.owner === user.id ? x : null);
        setLoaded(true);
      })
      .catch(() => {
        setError(t('error.storage'));
        setLoaded(true);
      });

  useEffect(() => {
    void load();
  }, [id, user.id, tick]);

  if (!loaded) return <p>{t('receipt.loading')}</p>;
  if (!d) {
    return (
      <>
        {error && <Notice error>{localize(error)}</Notice>}
        <Empty title={t('receipt.unavailable')} text={t('receipt.unavailableText')} />
      </>
    );
  }

  return (
    <div className="field-content">
      <Link to="/app/reports" className="back">
        <ArrowLeft size={16} aria-hidden="true" />
        {t('nav.reports')}
      </Link>
      <Heading
        title={d.receipt ? t('receipt.received') : d.state === 'draft' ? t('receipt.draftTitle') : t('receipt.local')}
        sub={
          d.receipt
            ? t('receipt.partial')
            : d.state === 'draft'
              ? t('receipt.draftSub')
              : t('receipt.waiting')
        }
      />
      <div className="panel receipt">
        <div className="receipt-head">
          <CheckCircle2 aria-hidden="true" />
          <div>
            <h2>{d.landmark_text || t('reports.gpsOnly')}</h2>
            <code>{d.id}</code>
          </div>
        </div>
        <div className="facts">
          <Fact label={t('receipt.observed')} value={time(d.observed_at)} />
          <Fact label={t('receipt.serverReceived')} value={d.receipt ? time(d.receipt.received_at) : t('receipt.notReceived')} />
          <Fact label={t('receipt.delivery')} value={d.receipt ? t('receipt.received') : t('receipt.localOnly')} />
          <Fact
            label={t('receipt.disposition')}
            value={d.server ? statusText(d.server.case_status) : d.receipt ? t('receipt.reviewPending') : t('receipt.noCase')}
          />
        </div>
        {d.server?.disposition && (
          // Server disposition text is shown exactly as stored; only the fixed caveat is translated.
          <Notice>
            <span lang="en">{d.server.disposition}.</span> {t('receipt.closureNote')}
          </Notice>
        )}
        {d.server?.information_request && d.receipt?.report_id && (
          <InformationRequestPanel
            key={d.receipt.report_id + ':' + d.server.information_request.id}
            reportId={d.receipt.report_id}
            request={d.server.information_request}
            onAnswered={() => refreshOwn(user).then(load)}
          />
        )}
        {d.description ? <p>{d.description}</p> : <p>{t('receipt.noNote')}</p>}
        {d.server?.location_corrections?.length>0&&<Notice>{t('receipt.locationCorrected')}</Notice>}
        {d.server?.timeline?.length > 0 && (
          <section className="receipt-timeline" aria-label={t('receipt.history')}>
            <h3>{t('receipt.history')}</h3>
            <ol>
              {d.server.timeline.map((event: any) => (
                <li key={event.version}>
                  <span>{statusText(event.event_type)}</span>
                  <time dateTime={event.occurred_at}>{time(event.occurred_at)}</time>
                </li>
              ))}
            </ol>
          </section>
        )}
        <h3>{t('receipt.photos')}</h3>
        <Photos files={d.files} />
        {d.server?.media?.map((m: any) => (
          <div key={m.id} className="media-line">
            <span>{statusText(m.purpose)}</span>
            <Tag value={m.state} />
          </div>
        ))}
        {!d.files.length && !d.server?.media?.length && <p>{t('receipt.noPhoto')}</p>}
        {nativeApp && d.files.some((f) => ['rejected', 'expired'].includes(f.state || '')) && (
          <CameraInput
            disabled={photoBusy}
            onFiles={(list) => {
              if (!list?.length) return;
              setPhotoBusy(true);
              void replacePhotos(d, toFiles(list))
                .then(load)
                .catch((err) => setError(err.message))
                .finally(() => setPhotoBusy(false));
            }}
          />
        )}
        {d.files.some((f) => ['rejected', 'expired'].includes(f.state || '')) && (
          <label>
            {t('receipt.replacePhotos')}
            <input
              type="file"
              accept="image/jpeg,image/png"
              multiple
              disabled={photoBusy}
              onChange={(e) => {
                if (!e.target.files?.length) return;
                setPhotoBusy(true);
                void replacePhotos(d, toFiles(e.target.files))
                  .then(load)
                  .catch((err) => setError(err.message))
                  .finally(() => setPhotoBusy(false));
              }}
            />
          </label>
        )}
        {error && <Notice error>{localize(error)}</Notice>}
        <div className="form-actions">
          {d.state === 'draft' ? (
            <button
              type="button"
              className="button primary"
              onClick={() =>
                putMeta('working:' + user.id, d.id)
                  .then(() => go('/app/report'))
                  .catch((err) => setError(err.message))
              }
            >
              {t('action.continueEditing')}
            </button>
          ) : (
            <button type="button" className="button primary" disabled={photoBusy} onClick={onSync}>
              {photoBusy ? t('receipt.savingPhotos') : t('action.sync')}
            </button>
          )}
          <button
            type="button"
            className="button"
            disabled={refreshBusy}
            onClick={() => {
              setRefreshBusy(true);
              setError('');
              void refreshOwn(user)
                .then(load)
                .catch((err) => setError(err.message))
                .finally(() => setRefreshBusy(false));
            }}
          >
            {refreshBusy ? t('action.refreshing') : t('action.refreshDisposition')}
          </button>
        </div>
        <p className="small">
          {t('receipt.private', {when: d.refreshed_at ? time(d.refreshed_at) : t('common.notYet')})}{' '}
          <Link to="/help">{t('receipt.deliveryHelp')}</Link>
        </p>
      </div>
    </div>
  );
}

function InformationRequestPanel({reportId, request, onAnswered}: {reportId: string; request: any; onAnswered: () => Promise<unknown>}) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  // One stable operation ID per reply text, so a retry after a lost response replays instead of duplicating.
  const operation = useRef<{text: string; key: string} | null>(null);
  const unsaved = useRef(false);
  useUnsavedWork(unsaved);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  unsaved.current = Boolean(reply.trim()) && !sent;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = reply.trim();
    if (!text) {
      setError(t('info.empty'));
      return;
    }
    if (operation.current?.text !== text) operation.current = {text, key: crypto.randomUUID()};
    setBusy(true);
    setError('');
    try {
      await post('/reports/' + reportId + '/information-replies', {request_id: request.id, expected_version: request.case_version, reply: text}, operation.current.key);
      setSent(true);
      unsaved.current = false;
    } catch (e) {
      setError(localize((e as Error).message) + ' ' + t('info.retry'));
      setBusy(false);
      return;
    }
    try {
      await onAnswered();
    } catch {
      // The reply is already recorded; only the local refresh failed.
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="information-request" aria-labelledby="information-request-title">
      <h3 id="information-request-title">{t('info.title')}</h3>
      {/* The reviewer's question is stored text and is never translated. */}
      <p>{request.question}</p>
      <p className="small">{t('info.asked', {when: time(request.asked_at)})}</p>
      {request.status === 'answered' ? (
        <Notice>{t('info.answered', {when: time(request.replied_at), reply: request.reply})}</Notice>
      ) : request.status === 'withdrawn' ? (
        <p className="small">{t('info.withdrawn')}</p>
      ) : sent ? (
        <Notice>{t('info.sentRefreshPending')}</Notice>
      ) : request.can_reply ? (
        <form noValidate onSubmit={send}>
          <label htmlFor="information-reply">{t('info.reply')}</label>
          <textarea
            id="information-reply"
            maxLength={2000}
            disabled={busy}
            value={reply}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby="information-reply-help"
            onChange={(e) => {
              setReply(e.target.value);
              if (error) setError('');
            }}
          />
          <p className="small" id="information-reply-help">
            {t('info.help')}
          </p>
          {error && <Notice error>{error}</Notice>}
          <button type="submit" className="button primary" disabled={busy || !online}>
            {busy ? t('info.sending') : online ? t('info.send') : t('info.connect')}
          </button>
        </form>
      ) : (
        <p className="small">{t('info.refresh')}</p>
      )}
    </section>
  );
}

function Fact({label, value}: {label: string; value: React.ReactNode}) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function Empty({title, text: detail}: {title: string; text: string}) {
  return (
    <div className="empty">
      <FileText size={27} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}

function Sync({
  user,
  tick,
  onSync,
  onPrepare,
}: {
  user: User;
  tick: number;
  onSync: () => Promise<void>;
  onPrepare: () => Promise<void>;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const [prepareBusy, setPrepareBusy] = useState(false);
  const [closureReasons, setClosureReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);

  useEffect(() => {
    void db.outbox.where('owner').equals(user.id).toArray().then(setItems);
    void readMeta('last-sync:' + user.id).then(setLast);
  }, [tick, user.id]);

  return (
    <div className="field-content">
      <Heading title={t('sync.title')} sub={t('sync.sub')} />
      {error && <Notice error>{localize(error)}</Notice>}
      <div className="panel sync-summary">
        <div>
          <strong>{t('sync.pending', {n: items.length})}</strong>
          <p>{t('sync.last', {when: last ? time(last) : t('common.notYet')})}</p>
          <p>{t('sync.oldest', {when: items.length ? time(items.map((x) => x.created_at).sort()[0]) : t('common.none')})}</p>
        </div>
        <button
          type="button"
          className="button primary"
          disabled={busy || photoBusy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSync();
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={17} aria-hidden="true" />
          {busy ? t('sync.syncing') : t('action.sync')}
        </button>
      </div>

      {items.map((op) => (
        <article className="panel sync-item" key={op.id}>
          <div className="row-between">
            <h2>{op.kind === 'report' ? t('sync.source') : t('sync.result')}</h2>
            <Tag value={op.state} />
          </div>
          <p className="small">{t('sync.saved', {when: time(op.created_at), n: op.attempts})}</p>
          {op.error && <Notice error>{localize(op.error)}</Notice>}
          {op.kind === 'result' &&
            !op.result &&
            op.state === 'blocked' &&
            op.files.some((f: LocalFile) => ['rejected', 'expired'].includes(f.state || '')) && (
              <>
                <CameraInput
                  disabled={photoBusy}
                  onFiles={(list) => {
                    if (!list?.length) return;
                    setPhotoBusy(true);
                    void replaceResultPhotos(user.id, op.id, toFiles(list))
                      .then(() => setError(''))
                      .catch((err) => setError(err.message))
                      .finally(() => setPhotoBusy(false));
                  }}
                />
                <label>
                  {t('sync.replaceProof')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    multiple
                    disabled={photoBusy}
                    onChange={(e) => {
                      if (!e.target.files?.length) return;
                      setPhotoBusy(true);
                      void replaceResultPhotos(user.id, op.id, toFiles(e.target.files))
                        .then(() => setError(''))
                        .catch((err) => setError(err.message))
                        .finally(() => setPhotoBusy(false));
                    }}
                  />
                </label>
              </>
            )}
          {op.kind === 'result' && !op.result && op.state === 'blocked' && typeof op.last_status === 'number' && [409, 422].includes(op.last_status) && (
            <button
              type="button"
              className="button"
              onClick={() =>
                reconcileTaskIntent(user.id, op.id)
                  .then((id) => go('/app/tasks/' + id))
                  .catch((err) => setError(err.message))
              }
            >
              {t('sync.reconcile')}
            </button>
          )}
          {op.kind === 'result' && op.result && op.closure && op.state === 'blocked' && typeof op.last_status === 'number' && [409, 422].includes(op.last_status) && (
            <div className="form-actions">
              {op.payload?.action_type !== undefined && (
                <label>
                  {t('sync.closureException')}
                  <input
                    value={closureReasons[op.id] ?? op.closure.exception_reason ?? ''}
                    maxLength={2000}
                    disabled={busy}
                    onChange={(e) => setClosureReasons((prev) => ({...prev, [op.id]: e.target.value}))}
                  />
                </label>
              )}
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const reasonOverride = op.id in closureReasons ? closureReasons[op.id] : undefined;
                    const outcome = await reconcileClosureIntent(user.id, op.id, reasonOverride);
                    if (outcome === 'requeued') await onSync();
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('sync.reconcileClosure')}
              </button>
            </div>
          )}
          {op.state === 'auth_required' && <p>{t('sync.paused')}</p>}
          {op.result && <p>{t('sync.resultReceived')}</p>}
          <div className="form-actions">
            <Link
              to={op.kind === 'report' ? '/app/reports/' + op.aggregate : '/app/tasks/' + op.task_id}
              className="button"
            >
              {t('sync.inspect')}
            </Link>
            {op.state === 'blocked' && <p className="small">{t('sync.blocked')}</p>}
          </div>
        </article>
      ))}

      {!items.length && (
        <Empty title={t('sync.empty')} text={t('sync.emptyText')} />
      )}

      <div className="sync-footer-actions">
        <button
          type="button"
          className="button"
          disabled={prepareBusy}
          onClick={async () => {
            setPrepareBusy(true);
            try {
              await onPrepare();
            } finally {
              setPrepareBusy(false);
            }
          }}
        >
          {prepareBusy ? t('action.preparing') : t('sync.prepare')}
        </button>
        <p className="small">{t('sync.keep')}</p>
        <Link to="/login">{t('sync.reauth')}</Link>
      </div>
    </div>
  );
}

function Tasks({user, tick}: {user: User; tick: number}) {
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const cached = await db.tasks.where('owner').equals(user.id).toArray();
        if (active) setItems(cached);
      } catch {
        if (active) setError(t('error.storage'));
      }
    };
    void load();
    prepare(user)
      .then(load)
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [user.id, tick]);

  const refresh = async () => {
    setBusy(true);
    try {
      await prepare(user);
      setItems(await db.tasks.where('owner').equals(user.id).toArray());
      setError('');
    } catch (e) {
      setError((e as Error).message);
      // Tasks may have been refreshed before a site failed; show what was committed.
      setItems(await db.tasks.where('owner').equals(user.id).toArray().catch(() => items));
    } finally {
      setBusy(false);
    }
  };

  const groups: [string, any[]][] = [
    [t('tasks.overdue'), []],
    [t('tasks.open'), []],
    [t('tasks.done'), []],
  ];
  const now = Date.now();
  for (const item of items) {
    const task = item.data;
    const complete = ['submitted', 'accepted'].includes(task.status);
    groups[complete ? 2 : new Date(task.due_at).getTime() < now ? 0 : 1][1].push(item);
  }
  for (const [, tasks] of groups) {
    tasks.sort((a, b) => a.data.due_at.localeCompare(b.data.due_at) || a.id.localeCompare(b.id));
  }

  return (
    <div className="field-content">
      <Heading title={t('tasks.title')} sub={t('tasks.sub')}>
        <button type="button" className="button" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={16} aria-hidden="true" />
          {busy ? t('action.refreshing') : t('action.refresh')}
        </button>
      </Heading>
      {error && <Notice error>{localize(error)}</Notice>}
      {!items.length ? (
        <Empty title={t('tasks.empty')} text={t('tasks.emptyText')} />
      ) : (
        groups
          .filter(([, tasks]) => tasks.length)
          .map(([name, tasks]) => (
            <section className="task-group" key={name} aria-label={name}>
              <h2>
                {name}
                <span>{tasks.length}</span>
              </h2>
              <div className="record-list">
                {tasks.map(({data: task, refreshed_at}) => (
                  <Link to={'/app/tasks/' + task.id} className="record" key={task.id}>
                    <div className="record-icon">
                      <ClipboardCheck aria-hidden="true" />
                    </div>
                    <div>
                      <strong>{task.landmark_text || t('tasks.assigned')}</strong>
                      <p>{t('tasks.due', {kind: statusText(task.kind), when: time(task.due_at)})}</p>
                      <div className="tags">
                        <Tag value={task.status} label={taskStatusLabel(task.kind, task.status, statusText)} />
                        {new Date(task.due_at).getTime() < now &&
                          !['submitted', 'accepted'].includes(task.status) && (
                            <span className="tag attention">{t('tasks.overdue')}</span>
                          )}
                      </div>
                      <small>{t('tasks.refreshed', {when: time(refreshed_at)})}</small>
                    </div>
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          ))
      )}
    </div>
  );
}

function TaskDetail({user, id, onSaved}: {user: User; id: string; onSaved: () => void}) {
  const [task, setTask] = useState<any>(null);
  const [form, setForm] = useState({
    finding: 'visible_dust_observed',
    note: '',
    at: localDate(new Date().toISOString()),
    exception: '',
  });
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [visitLocation, setVisitLocation] = useState<{longitude: number; latitude: number; accuracy_m: number; source: string} | null>(null);
  const [error, setError] = useState('');
  const [versionPrompt, setVersionPrompt] = useState<{from: number; to: number} | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{at?: string; note?: string; exception?: string}>({});
  const [busy, setBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const atRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const exceptionRef = useRef<HTMLTextAreaElement>(null);
  const draftBaseVersion = useRef<number | null>(null);
  const draftLoaded = useRef(false);
  const visitGpsGen = useRef(0);
  const unsaved = useRef(false);
  useUnsavedWork(unsaved);

  const load = async () => {
    setRefreshBusy(true);
    try {
      const cache = await db.tasks.get(id).catch(() => {
        setError(t('error.storage'));
        return null;
      });
      if (cache?.owner === user.id) {
        setTask(cache.data);
        if (draftLoaded.current) {
          if (draftBaseVersion.current !== null && draftBaseVersion.current !== cache.data.version) {
            setVersionPrompt({from: draftBaseVersion.current, to: cache.data.version});
          } else {
            if (draftBaseVersion.current === null) draftBaseVersion.current = cache.data.version;
            setVersionPrompt(null);
          }
        }
      }
      try {
        const fetched = (await api('/tasks/' + id)).data;
        setTask(fetched);
        if (draftLoaded.current) {
          if (draftBaseVersion.current !== null && draftBaseVersion.current !== fetched.version) {
            setVersionPrompt({from: draftBaseVersion.current, to: fetched.version});
          } else {
            if (draftBaseVersion.current === null) draftBaseVersion.current = fetched.version;
            setVersionPrompt(null);
          }
        }
        await db.tasks.put({
          id,
          owner: user.id,
          data: fetched,
          refreshed_at: new Date().toISOString(),
        });
      } catch (e) {
        if (e instanceof ApiError && [403, 404].includes(e.status)) {
          setTask(null);
          await db.tasks.delete(id).catch(() => {});
        }
        setError((e as Error).message);
      }
    } finally {
      setRefreshBusy(false);
    }
  };

  useEffect(() => {
    visitGpsGen.current += 1;
    setVisitLocation(null);
    void load();
    readMeta('taskwork:' + user.id + ':' + id)
      .then((d) => {
        if (d) {
          setForm(d.form);
          setFiles(d.files);
          setVisitLocation(d.visitLocation ?? null);
          if (typeof d.base_version === 'number') {
            draftBaseVersion.current = d.base_version;
          }
          if (d.reconciled_from) {
            setError(t('task.retained'));
          }
        }
        draftLoaded.current = true;
        setLoaded(true);
      })
      .catch(() => {
        setError(t('error.storage'));
        draftLoaded.current = true;
        setLoaded(true);
      });
    return () => {
      visitGpsGen.current += 1;
    };
  }, [id, user.id]);

  useEffect(() => {
    if (!loaded || task?.version === undefined) return;
    if (draftBaseVersion.current !== null && draftBaseVersion.current !== task.version) {
      setVersionPrompt({from: draftBaseVersion.current, to: task.version});
    } else {
      if (draftBaseVersion.current === null) draftBaseVersion.current = task.version;
      setVersionPrompt(null);
    }
  }, [loaded, task?.version]);

  useEffect(() => {
    if (!loaded) return;
    let active = true;
    unsaved.current = true;
    const timer = setTimeout(
      () =>
        putMeta('taskwork:' + user.id + ':' + id, {
          form,
          files,
          visitLocation,
          ...(draftBaseVersion.current !== null ? {base_version: draftBaseVersion.current} : {}),
        })
          .then(() => {
            if (active) unsaved.current = false;
          })
          .catch(() =>
            setError(t('task.draftError')),
          ),
      350,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form, files, visitLocation, loaded, user.id, id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    const nextErrors: {at?: string; note?: string; exception?: string} = {};
    if (!form.at || Number.isNaN(new Date(form.at).getTime())) {
      nextErrors.at = t('task.timeError');
    }
    if (!form.note.trim()) {
      nextErrors.note = t('task.noteError');
    }
    if (task.kind === 'mitigation' && !files.length && !form.exception.trim()) {
      nextErrors.exception = t('task.exceptionError');
    }
    if (nextErrors.at || nextErrors.note || nextErrors.exception) {
      setFieldErrors(nextErrors);
      setError(nextErrors.at || nextErrors.note || nextErrors.exception || t('task.fieldsError'));
      focusInvalid(nextErrors.at ? atRef.current : nextErrors.note ? noteRef.current : exceptionRef.current);
      return;
    }

    setBusy(true);
    try {
      if (
        files.length > 3 ||
        files.some((f) => f.blob.size > 5242880 || !['image/jpeg', 'image/png'].includes(f.mime))
      ) {
        throw new Error(t('task.photosError'));
      }
      const payload = {
        expected_version: task.version,
        note: form.note,
        ...(visitLocation ? {location: visitLocation} : {}),
        ...(task.kind === 'inspection'
          ? {finding: form.finding, visited_at: toIso(form.at)}
          : {action_type: task.action_type, occurred_at: toIso(form.at)}),
      };
      const wantsClosure =
        task.kind === 'mitigation' ||
        ['not_observed_during_visit', 'referred', 'wrong_location'].includes(form.finding);
      const closure = wantsClosure
        ? {
            outcome: task.kind === 'mitigation' ? 'action_recorded' : form.finding,
            note: form.note,
            exception_reason: form.exception || null,
          }
        : null;
      await queueResult(user, task, payload, files, closure);
      unsaved.current = false;
      onSaved();
      go('/app/sync');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <p>{t('task.recovering')}</p>;
  if (!task) {
    return (
      <>
        <Heading title={t('task.unavailable')} sub={t('task.unavailableText')} />
        {error && <Notice error>{localize(error)}</Notice>}
      </>
    );
  }

  if(task.kind==='maintenance')return <MaintenanceTask task={task} onChanged={()=>void load()}/>;
  const actionable = mayRecordTask(user, task) && (task.allowed_actions ? task.allowed_actions.includes(task.kind === 'inspection' ? 'inspections' : 'actions') : ['assigned', 'rework', 'in_progress'].includes(task.status));
  const addTaskPhotos = (list: FileList | null) => {
    try {
      const next = [...files, ...toFiles(list)];
      validatePhotos(next);
      setFiles(next);
      setError('');
      if (fieldErrors.exception) setFieldErrors((prev) => ({...prev, exception: undefined}));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="field-content">
      <Link to="/app/tasks" className="back">
        <ArrowLeft size={16} aria-hidden="true" />
        {t('tasks.title')}
      </Link>
      <Heading
        title={task.kind === 'inspection' ? t('task.inspectionTitle') : t('task.actionTitle')}
        sub={task.landmark_text || t('task.uncertainty')}
      />
      {error && <Notice error>{localize(error)}</Notice>}
      {versionPrompt && (
        <Notice error>
          {t('task.versionChanged', versionPrompt)}{' '}
          <button
            type="button"
            onClick={() => {
              draftBaseVersion.current = task.version;
              setVersionPrompt(null);
            }}
          >
            {t('task.acknowledge')}
          </button>
        </Notice>
      )}
      <section className="panel task-facts">
        <div className="row-between">
          <Tag value={task.status} label={taskStatusLabel(task.kind, task.status, statusText)} />
          <span>{t('task.versions', {task: task.version, case: task.case_version})}</span>
        </div>
        <p>{task.instructions}</p>
        <p>
          <Clock size={15} aria-hidden="true" /> {t('task.due', {when: time(task.due_at)})}
        </p>
        {task.action_type && (
          <p>
            {t('task.approvedAction')} <b>{statusText(task.action_type)}</b>
          </p>
        )}
        <button type="button" className="button" disabled={refreshBusy} onClick={() => void load()}>
          <RefreshCw size={16} aria-hidden="true" />
          {refreshBusy ? t('action.refreshing') : t('task.refreshFacts')}
        </button>
      </section>

      <form className="panel task-form" onSubmit={submit} noValidate>
        {task.kind === 'inspection' && (
          <label>
            {t('task.finding')}
            <select
              value={form.finding}
              onChange={(e) => setForm({...form, finding: e.target.value})}
            >
              {[
                'visible_dust_observed',
                'not_observed_during_visit',
                'unable_to_access',
                'wrong_location',
                'referred',
              ].map((f) => (
                <option key={f} value={f}>
                  {statusText(f)}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="field-group">
          <div className="field-head">
            <label htmlFor="task-time">
              {task.kind === 'inspection' ? t('task.visitTime') : t('task.actionTime')}
            </label>
            <span className="required" aria-hidden="true">{t('report.required')}</span>
          </div>
          <input
            id="task-time"
            ref={atRef}
            type="datetime-local"
            value={form.at}
            required
            aria-invalid={Boolean(fieldErrors.at) || undefined}
            aria-describedby={fieldErrors.at ? 'task-time-error' : undefined}
            onChange={(e) => {
              if (fieldErrors.at) setFieldErrors((prev) => ({...prev, at: undefined}));
              setForm({...form, at: e.target.value});
            }}
          />
          <FieldError id="task-time-error" message={fieldErrors.at} />
        </div>

        <div className="field-group">
          <div className="field-head">
            <label htmlFor="task-note">{t('task.note')}</label>
            <span className="required" aria-hidden="true">{t('report.required')}</span>
          </div>
          <textarea
            id="task-note"
            ref={noteRef}
            value={form.note}
            required
            minLength={1}
            maxLength={2000}
            rows={4}
            aria-invalid={Boolean(fieldErrors.note) || undefined}
            aria-describedby={fieldErrors.note ? 'task-note-error' : undefined}
            onChange={(e) => {
              if (fieldErrors.note) setFieldErrors((prev) => ({...prev, note: undefined}));
              setForm({...form, note: e.target.value});
            }}
          />
          <FieldError id="task-note-error" message={fieldErrors.note} />
        </div>

        <Photos files={files} onChange={setFiles} />

        {nativeApp ? (
          <div className="field-group">
            <span className="field-label">
              {t('task.photos')}{' '}
              <span className="optional">
                {t('task.photoLimits')}{task.kind === 'mitigation' ? t('task.photoOrException') : ''}
              </span>
            </span>
            <PhotoSources onCamera={addTaskPhotos} onGallery={addTaskPhotos} />
          </div>
        ) : (
          <label>
            {t('task.photos')}{' '}
            <span className="optional">
              {t('task.photoLimits')}{task.kind === 'mitigation' ? t('task.photoOrException') : ''}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png"
              multiple
              onChange={(e) => {
                try {
                  const next = [...files, ...toFiles(e.target.files)];
                  validatePhotos(next);
                  setFiles(next);
                  setError('');
                  if (fieldErrors.exception) setFieldErrors((prev) => ({...prev, exception: undefined}));
                } catch (err) {
                  setError((err as Error).message);
                }
                e.target.value = '';
              }}
            />
          </label>
        )}

        {task.kind === 'mitigation' && (
          <div className="field-group">
            <div className="field-head">
              <label htmlFor="task-exception">{t('task.exception')}</label>
              <span className="required" aria-hidden="true">{t('report.conditionalProof')}</span>
            </div>
            <textarea
              id="task-exception"
              ref={exceptionRef}
              rows={2}
              value={form.exception}
              aria-invalid={Boolean(fieldErrors.exception) || undefined}
              aria-describedby={fieldErrors.exception ? 'task-exception-error' : undefined}
              onChange={(e) => {
                if (fieldErrors.exception) setFieldErrors((prev) => ({...prev, exception: undefined}));
                setForm({...form, exception: e.target.value});
              }}
            />
            <FieldError id="task-exception-error" message={fieldErrors.exception} />
          </div>
        )}

        <div className="location-block">
          <div>
            <h3>{t('task.visitGps')} <span className="optional">{t('task.optionalParen')}</span></h3>
            <p>{t('task.visitGpsText')}</p>
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              if (!window.isSecureContext || !navigator.geolocation) {
                setError(locationFailure());
                return;
              }
              const gen = ++visitGpsGen.current;
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  if (gen !== visitGpsGen.current) return;
                  const loc = {
                    longitude: p.coords.longitude,
                    latitude: p.coords.latitude,
                    accuracy_m: p.coords.accuracy,
                    source: 'device_gps',
                  };
                  if (usableLocation(loc)) setVisitLocation(loc);
                  else setError(locationFailure());
                },
                (error) => {
                  if (gen === visitGpsGen.current) setError(locationFailure(error.code));
                },
                locationOptions,
              );
            }}
          >
            <MapPin size={17} aria-hidden="true" />
            {t('task.captureGps')}
          </button>
        </div>
        {visitLocation && (
          <Notice>
            {t('task.visitLocation', {m: Math.round(visitLocation.accuracy_m)})}{' '}
            <button
              type="button"
              onClick={() => {
                visitGpsGen.current += 1;
                setVisitLocation(null);
              }}
            >
              {t('task.removeGps')}
            </button>
          </Notice>
        )}

        <Notice>
          {t('task.pendingIntent')}
          {task.kind === 'inspection' && t('task.notObserved')}
        </Notice>
        {!actionable && <p className="small">{t('task.locked')}</p>}
        <button type="submit" className="button primary" disabled={busy || !actionable || Boolean(versionPrompt)}>
          {busy ? t('report.saving') : t('task.save')}
        </button>
      </form>
    </div>
  );
}

function Queue({user, onSiteChange}: {user: User; onSiteChange?: (name: string) => void}) {
  const reviewerMemberships = sitesFor(user, 'case.review');
  const [site, setSite] = useState(reviewerMemberships[0].site_id);
  const [status, setStatus] = useState('active');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshed, setRefreshed] = useState('');
  const sequence = useRef(0);
  const priorityTime=useRef('');
  const prioritySnapshot=useRef('');
  const priorityEnabled=Boolean(reviewerMemberships.find(m=>m.site_id===site)?.features?.priority_rules);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const load = async (cursor?: string, initialError = '') => {
    const request = ++sequence.current;
    if (!cursor) {
      priorityTime.current = '';
      prioritySnapshot.current = '';
      setItems([]);
      setNext(null);
    }
    setBusy(true);
    setError(initialError);
    try {
      const p = new URLSearchParams({
        site_id: site,
        ...(status ? {status} : {}),
        ...(from ? {received_from: from} : {}),
        ...(to ? {received_to: to} : {}),
        ...(from || to ? {tz} : {}),
        ...(cursor ? {cursor} : {}),
        ...(cursor&&priorityEnabled&&priorityTime.current?{as_of:priorityTime.current}:{}),
        ...(cursor&&priorityEnabled&&prioritySnapshot.current?{snapshot:prioritySnapshot.current}:{}),
      });
      const r = await api(priorityEnabled ? '/sites/'+site+'/priority-queue?'+p.toString().replace('site_id='+site+'&','').replace('site_id='+site,'') : '/cases?' + p);
      if (request !== sequence.current) return;
      if (r.as_of) priorityTime.current = r.as_of;
      if (r.snapshot) prioritySnapshot.current = r.snapshot;
      const activeSite = reviewerMemberships.find((m) => m.site_id === site);
      if (activeSite && onSiteChange) onSiteChange(activeSite.site_name);
      setItems((previous) =>
        cursor ? [...new Map([...previous, ...r.data].map((c) => [c.id, c])).values()] : r.data,
      );
      setNext(r.next_cursor);
      setRefreshed(new Date().toISOString());
     } catch (e) {
      if (request !== sequence.current) return;
      if (cursor && e instanceof ApiError && e.status === 409) {
        priorityTime.current = '';
        prioritySnapshot.current = '';
        setNext(null);
        void load(undefined, 'Queue order changed while paging. Reloaded from page 1.');
        return;
      }
      setError((e as Error).message);
    } finally {
      if (request === sequence.current) setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [site, status, from, to,priorityEnabled]);

  return (
    <>
      <Heading
        title="Needs-review queue"
        sub="Check the observation, assign an owner, and preserve the action trail."
      >
        <button type="button" className="button" disabled={busy} onClick={() => void load()}>
          <RefreshCw size={16} aria-hidden="true" />
          {busy ? 'Refreshing…' : 'Refresh'}
        </button>
      </Heading>
      <LiveCorridorSensors siteId={site} onEvent={()=>void load()}/>
      <div className="queue-tools">
        {reviewerMemberships.length > 1 && (
          <label>
            Site
            <select value={site} onChange={(e) => setSite(e.target.value)}>
              {reviewerMemberships.map((m) => (
                <option key={m.site_id} value={m.site_id}>
                  {m.site_name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Case state
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active cases</option>
            <option value="all">All states</option>
            {[
              'received',
              'under_review',
              'needs_information',
              'assigned',
              'inspected',
              'mitigation_pending',
              'closure_review',
              'closed',
              'unsupported',
            ].map((s) => (
              <option key={s} value={s}>
                {text(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Received from
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Received to
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {error && <Notice error>{error}</Notice>}
      <div className="queue-note">
        <span>{priorityEnabled?'Inspection rule band, overdue work, received time / ID; unknown inputs remain needs review':'Needs review first, then received time / ID'}</span>
        <span role="status">{busy ? 'Updating queue…' : refreshed ? 'Updated ' + time(refreshed) : 'Waiting for server'}</span>
      </div>
      {busy && !items.length ? (
        <p>Loading your authorized site queue…</p>
      ) : !items.length ? (
        <Empty
          title="No reports match these filters"
          text="This says nothing about pollution. Adjust filters or wait for a received observation."
        />
      ) : (
        <div className="queue-list" aria-label="Cases in this view" aria-busy={busy}>
          <div className="queue-header">
            <span>Observation / evidence</span>
            <span>Time received</span>
            <span>State / next action</span>
            <span>Owner / due</span>
          </div>
          {items.map((c) => (
            <Link to={'/console/cases/' + c.id} key={c.id} className="queue-row">
              <div>
                <strong>{c.landmark_text || 'Approximate location; review needed'}</strong>
                <small>
                  {c.id.slice(0, 8)} · {c.category_label||text(c.category)}
                  {c.priority&&<span className="small"> · {c.priority.override_band||c.priority.band} · {c.priority.score??`${c.priority.lower}–${c.priority.upper}`} · {c.priority.rule_version}</span>}
                </small>
                <div className="tags">
                  {!c.media.length ? (
                    <span className="tag">No photo supplied</span>
                  ) : (
                    c.media.map((m: any) => <Tag key={m.id} value={m.state} />)
                  )}
                </div>
              </div>
              <div>
                <p>{time(c.received_at)}</p>
                <small>Observed {time(c.observed_at)}</small>
              </div>
              <div>
                <Tag value={c.status} />
                <small>Open evidence and permitted next action</small>
              </div>
              <div>
                {c.tasks.length ? (
                  <>
                    <small>{c.tasks.at(-1).assignee_name || c.tasks.at(-1).assignee_id.slice(0, 8)}</small>
                    <p>{time(c.tasks.at(-1).due_at)}</p>
                  </>
                ) : (
                  <span className="unassigned">Not assigned</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
      {next && (
        <button type="button" className="button" disabled={busy} onClick={() => void load(next)}>
          Load next cases
        </button>
      )}
    </>
  );
}

function RemoteImage({id}: {id: string}) {
  const [url, setUrl] = useState('');
  const [original, setOriginal] = useState('');
  const [error, setError] = useState('');
  const activeId=useRef(id);

  useEffect(() => {
    let active=true;activeId.current=id;
    setUrl('');setOriginal('');setError('');
    api('/media/' + id + '/download')
      .then((r) => {if(active)setUrl(r.data.url)})
      .catch((e) => {if(active)setError(e.message)});
    return ()=>{active=false;activeId.current=''};
  }, [id]);
  useEffect(()=>()=>{if(original.startsWith('blob:'))URL.revokeObjectURL(original)},[original]);

  return (
    <div>
      {error && <Notice>{error}</Notice>}
      {url ? (
        <>
          <a href={url} target="_blank" rel="noopener noreferrer">
            <img loading="lazy" className="evidence-image" src={url} alt="Accepted evidence derivative; open full size" />
          </a>
          {original ? (
            <a className="button" href={original} download={'shield-original-'+id}>
              Download original photo
            </a>
          ) : (
            <button
              type="button"
              className="button"
              onClick={() =>
                originalPhotoURL(id)
                  .then((value) => {if(activeId.current===id)setOriginal(value);else if(value.startsWith('blob:'))URL.revokeObjectURL(value)})
                  .catch((e) => {if(activeId.current===id)setError(e.message)})
              }
            >
              Get original photo
            </button>
          )}
        </>
      ) : (
        !error && <p>Loading permitted photo…</p>
      )}
    </div>
  );
}

function CaseDetail({user, id}: {user: User; id: string}) {
  const [c, setC] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(signal?:AbortSignal) {
    setError('');
    try {
      const result=await api('/cases/' + id,{signal});
      if(!signal?.aborted){setC(result.data);return true}
      return false;
    } catch (e) {
      if(!signal?.aborted)setError((e as Error).message);
      return false;
    }
  }

  useEffect(() => {
    const controller=new AbortController();setC(null);
    void load(controller.signal);
    return ()=>controller.abort();
  }, [id]);

  async function act(route: string, data: any) {
    setBusy(true);
    setError('');
    try {
      await post('/cases/' + id + '/' + route, {...data, expected_version: c.version});
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!c) {
    return (
      <>
        <Heading title="Case detail" />
        {error ? <Notice error>{error} <button className="button" onClick={()=>void load()}>Retry loading case</button></Notice> : <p>Loading authorized evidence…</p>}
      </>
    );
  }

  const r = c.report;
  return (
    <>
      <Link to="/console/review" className="back">
        <ArrowLeft size={16} aria-hidden="true" />
        Review queue
      </Link>
      <Heading
        title={r.landmark_text || 'Location needs clarification'}
        sub={'Case ' + id.slice(0, 8) + ' · current version ' + c.version}
      >
        <Tag value={c.status} />
      </Heading>
      {error && (
        <Notice error>
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Refresh current facts
          </button>
        </Notice>
      )}
      <CaseJourney status={c.status} />
      <ReviewExtensions user={user} caseData={c} onChanged={()=>void load()} onNavigate={go}/>
      <div className="case-columns">
        <div>
          <section className="panel evidence-panel">
            <div className="panel-title">
              <h2>Source evidence</h2>
              <span>Human review first</span>
            </div>
            {r.media
              .filter((m: any) => m.purpose === 'source' && m.state === 'ready')
              .map((m: any) => (
                <RemoteImage key={m.id} id={m.id} />
              ))}
            {!r.media.some((m: any) => m.purpose === 'source') && (
              <div className="no-evidence">
                <Camera size={30} aria-hidden="true" />
                <p>No source photo supplied. Inspect the recorded facts.</p>
              </div>
            )}
            {r.media
              .filter((m: any) => m.purpose === 'source' && m.state !== 'ready')
              .map((m: any) => (
                <div className="media-line" key={m.id}>
                  <span>{text(m.purpose)}</span>
                  <Tag value={m.state} />
                </div>
              ))}
            <div className="facts">
              <Fact label="Observed" value={time(r.observed_at)} />
              <Fact label="Received" value={time(r.received_at)} />
              <Fact label="Location source" value={text(r.location_source)} />
              <Fact
                label="Reported coordinates"
                value={
                  r.location
                    ? `${r.location.latitude.toFixed(5)}, ${r.location.longitude.toFixed(5)}`
                    : 'Landmark only; uncertainty retained'
                }
              />
              <Fact label="Accuracy" value={r.accuracy_m ? `±${Math.round(r.accuracy_m)} m` : 'Unknown / landmark'} />
              <Fact
                label="Geofence"
                value={
                  text(r.geofence_status || 'unconfigured') +
                  (r.boundary_distance_m != null && r.geofence_status !== 'inside_site'
                    ? ` (${Math.round(r.boundary_distance_m)} m from corridor)`
                    : '')
                }
              />
              {r.nearest_sensitive && (
                <Fact
                  label="Nearest sensitive place"
                  value={`${r.nearest_sensitive.name} (${r.nearest_sensitive.kind}) · ${Math.round(r.nearest_sensitive.distance_m)} m · ${r.nearest_sensitive.verified ? 'Verified' : 'Unverified'}`}
                />
              )}
            </div>
            <p className="source-note">{r.description || 'No additional note.'}</p>
            <p className="small">
              Location/source/time are reported facts, not proof of presence. A photo is not a
              concentration measurement.
            </p>
          </section>

          <LocationCorrections key={id} caseId={id} version={c.version} onChanged={load}/>
          {c.information_requests?.length > 0 && (
            <section className="panel information-requests" aria-labelledby="information-requests-title">
              <div className="panel-title">
                <h2 id="information-requests-title">Questions to the reporter</h2>
                <span>In-app only</span>
              </div>
              {c.information_requests.map((q: any) => (
                <div className="information-request" key={q.id}>
                  <p><strong>Question</strong> · {time(q.asked_at)} · <Tag value={'information_' + q.status} /></p>
                  <p>{q.question}</p>
                  {q.reply ? (
                    <p><strong>Reporter reply</strong> · {time(q.replied_at)}<br />{q.reply}</p>
                  ) : q.status === 'open' ? (
                    <p className="small">Waiting for the reporter. You can still record a review decision; the question will then be closed.</p>
                  ) : (
                    <p className="small">Closed without a reply by a later review decision.</p>
                  )}
                </div>
              ))}
            </section>
          )}

          <section className="panel timeline">
            <div className="panel-title">
              <h2>Recorded history</h2>
              <span>{c.events.length} events</span>
            </div>
            {c.events.map((e: any) => (
              <div className="timeline-row" key={e.version}>
                <span className="event-dot" />
                <div>
                  <strong>{text(e.event_type)}</strong>
                  <small>
                    {time(e.occurred_at)} · v{e.version}
                  </small>
                  {(e.payload.note || e.payload.reason) && <p>{e.payload.note || e.payload.reason}</p>}
                  {e.payload.exception_reason && (
                    <Notice>Evidence exception for review: {e.payload.exception_reason}</Notice>
                  )}
                </div>
              </div>
            ))}
          </section>
        </div>

        <div className="case-side">
          <section className="panel action-panel">
            <div className="panel-title">
              <h2>Next permitted action</h2>
              <LockKeyhole size={17} aria-hidden="true" />
            </div>
            {c.allowed_actions?.includes('review') && (
              <ReviewForm busy={busy} informationEnabled={Boolean(c.information_requests_enabled)} waitingForReporter={c.status === 'needs_information'} onSubmit={(d) => act('review', d)} />
            )}
            {c.allowed_actions?.includes('assign') && (
              <AssignmentForm configuration={c.configuration?.configuration} users={c.assignees} mitigation={false} busy={busy} onSubmit={(d) => act('assign', d)} />
            )}
            {c.allowed_actions?.includes('mitigation-tasks') && (
              <AssignmentForm
                users={c.assignees}
                configuration={c.configuration?.configuration}
                mitigation
                busy={busy}
                onSubmit={(d) => act('mitigation-tasks', d)}
              />
            )}
            {c.allowed_actions?.includes('closure-decision') && (
              <DecisionForm
                self={c.proof_actor_id === user.id}
                busy={busy}
                onSubmit={(d) => act('closure-decision', d)}
              />
            )}
            {c.status === 'closure_review' && c.proof_actor_id === user.id && <Notice>A different authorized reviewer must review your proof.</Notice>}
            {c.allowed_actions?.includes('reopen') && (
              <ReopenForm disposition={c.disposition} busy={busy} onSubmit={(reason) => act('reopen', {reason})} />
            )}
            {['assigned', 'mitigation_pending'].includes(c.status) && (
              <Notice>
                Waiting for the assigned actor’s result. Submission alone does not close this case.
              </Notice>
            )}
            {!navigator.onLine && (
              <p className="small offline-action-hint">
                You are offline. Reconnect to submit reviewer actions.
              </p>
            )}
            <p className="small">
              Final reviewer decisions require connectivity. Every mutation checks the current version
              and role.
            </p>
          </section>

          <section className="panel task-summary">
            <div className="panel-title">
              <h2>Assigned work</h2>
            </div>
            {!c.tasks.length && <p>No task assigned.</p>}
            {c.tasks.map((task: any) => (
              <div className="task-line" key={task.id}>
                <strong>{text(task.kind)}</strong>
                <Tag value={task.status} label={taskStatusLabel(task.kind, task.status)} />
                <p>{task.instructions}</p>
                <small>
                  Assignee {task.assignee_name || task.assignee_id.slice(0, 8)} · due {time(task.due_at)}
                </small>
              </div>
            ))}
          </section>

          <section className="panel result-summary">
            <div className="panel-title">
              <h2>Visit / action records</h2>
            </div>
            {c.results.map((v: any) => (
              <div key={v.id}>
                <h3>{text(v.payload.finding || v.payload.action_type)}</h3>
                <p>{v.payload.note}</p>
                <small>
                  {time(v.payload.visited_at || v.payload.occurred_at)}
                  {v.visit_distance_m != null ? ` · visit proximity ${Math.round(v.visit_distance_m)} m from report` : ''}
                </small>
                {v.payload.evidence_media_ids.map((mid: string) => (
                  <RemoteImage key={mid} id={mid} />
                ))}
              </div>
            ))}
            {!c.results.length && <p>No result recorded yet.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function ReviewForm({busy, waitingForReporter, informationEnabled, onSubmit}: {busy: boolean; waitingForReporter: boolean; informationEnabled:boolean; onSubmit: (v: any) => void}) {
  const [noteError, setNoteError] = useState('');
  const [questionError, setQuestionError] = useState('');
  const [decision, setDecision] = useState('accept_for_inspection');
  useEffect(() => {
    if ((waitingForReporter||!informationEnabled) && decision === 'needs_information') setDecision('accept_for_inspection');
  }, [waitingForReporter, informationEnabled, decision]);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const asking = decision === 'needs_information';

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const data: Record<string, FormDataEntryValue> = Object.fromEntries(new FormData(e.currentTarget));
        if (!String(data.note ?? '').trim()) {
          setNoteError('Enter a review note or location clarification.');
          focusInvalid(noteRef.current);
          return;
        }
        setNoteError('');
        if (asking) {
          if (!String(data.question_for_reporter ?? '').trim()) {
            setQuestionError('Write the question the reporter will see.');
            focusInvalid(questionRef.current);
            return;
          }
          setQuestionError('');
        } else delete data.question_for_reporter;
        onSubmit(data);
      }}
    >
      <h3>Review the observation</h3>
      <label>
        Decision
        <select name="decision" value={decision} onChange={(e) => setDecision(e.target.value)}>
          <option value="accept_for_inspection">Accept for inspection</option>
          <option value="unsupported">Unsupported (reason required)</option>
          {informationEnabled&&!waitingForReporter && <option value="needs_information">Ask the reporter for more information</option>}
        </select>
      </label>
      {waitingForReporter && (
        <p className="small">A question is waiting for the reporter. Recording a decision now closes that question.</p>
      )}
      {asking && (
        <div className="field-group">
          <div className="field-head">
            <label htmlFor="review-question">Question for the reporter</label>
            <span className="required" aria-hidden="true">{en('report.required')}</span>
          </div>
          <textarea
            id="review-question"
            ref={questionRef}
            name="question_for_reporter"
            required
            maxLength={1000}
            aria-invalid={Boolean(questionError) || undefined}
            aria-describedby={questionError ? 'review-question-error review-question-help' : 'review-question-help'}
            onChange={() => {
              if (questionError) setQuestionError('');
            }}
          />
          <p className="small" id="review-question-help">
            The reporter sees this text on their own report in SHIELD and can reply there. Do not ask for identity documents or health details.
          </p>
          <FieldError id="review-question-error" message={questionError} />
        </div>
      )}
      <label>
        Visual relevance
        <select name="visual_relevance">
          <option value="relevant">Relevant</option>
          <option value="uncertain">Uncertain</option>
          <option value="not_relevant">Not relevant</option>
        </select>
      </label>
      <div className="field-group">
        <div className="field-head">
          <label htmlFor="review-note">Review note / location clarification</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <textarea
          id="review-note"
          ref={noteRef}
          name="note"
          required
          maxLength={2000}
          aria-invalid={Boolean(noteError) || undefined}
          aria-describedby={noteError ? 'review-note-error' : undefined}
          onChange={() => {
            if (noteError) setNoteError('');
          }}
        />
        <FieldError id="review-note-error" message={noteError} />
      </div>
      <button type="submit" className="button primary" disabled={busy || !navigator.onLine}>
        Save human review
      </button>
    </form>
  );
}

function AssignmentForm({
  configuration,
  users,
  mitigation,
  busy,
  onSubmit,
}: {
  configuration?:{action_types:{code:string;label:string}[];inspection_due_hours:number;mitigation_due_hours:number;response_contact:string};
  users: any[];
  mitigation: boolean;
  busy: boolean;
  onSubmit: (v: any) => void;
}) {
  const [errors, setErrors] = useState<{assignee?: string; due?: string; instructions?: string}>({});
  const assigneeRef = useRef<HTMLSelectElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const instructionsRef = useRef<HTMLTextAreaElement>(null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        const nextErrors: {assignee?: string; due?: string; instructions?: string} = {};
        if (!String(data.assignee_id ?? '').trim()) nextErrors.assignee = 'Choose an authorized staff member.';
        if (!String(data.due_at ?? '').trim() || Number.isNaN(new Date(String(data.due_at)).getTime())) {
          nextErrors.due = 'Enter a valid due date and time.';
        }
        if (!String(data.instructions ?? '').trim()) {
          nextErrors.instructions = 'Enter clear instructions for the assigned actor.';
        }
        if (nextErrors.assignee || nextErrors.due || nextErrors.instructions) {
          setErrors(nextErrors);
          focusInvalid(
            nextErrors.assignee
              ? assigneeRef.current
              : nextErrors.due
                ? dueRef.current
                : instructionsRef.current,
          );
          return;
        }
        setErrors({});
        onSubmit({
          ...data,
          due_at: toIso(data.due_at as string),
          ...(!mitigation ? {task_kind: 'inspection'} : {}),
        });
      }}
    >
      <h3>{mitigation ? 'Assign approved mitigation' : 'Assign inspection'}</h3>
      <div className="field-group">
        <div className="field-head">
          <label htmlFor={mitigation ? 'mit-assignee' : 'insp-assignee'}>Named assignee</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <select
          id={mitigation ? 'mit-assignee' : 'insp-assignee'}
          ref={assigneeRef}
          name="assignee_id"
          required
          aria-invalid={Boolean(errors.assignee) || undefined}
          aria-describedby={errors.assignee ? 'assign-assignee-error' : undefined}
          onChange={() => {
            if (errors.assignee) setErrors((prev) => ({...prev, assignee: undefined}));
          }}
        >
          <option value="">Choose authorized staff</option>
          {users
            .filter((u) => mitigation || u.role === 'inspector')
            .map((u) => (
              <option key={u.id + u.role} value={u.id}>
                {u.display_name} · {u.role}
              </option>
            ))}
        </select>
        <FieldError id="assign-assignee-error" message={errors.assignee} />
      </div>
      {configuration?.response_contact && <p className="notice">Response instructions: {configuration.response_contact}</p>}
      {mitigation && (
        <label>
          Approved action
          <select name="action_type">
            {(configuration?.action_types||['road_cleaning_recorded','suppression_activity_recorded','monitoring_requested','referral_recorded'].map(code=>({code,label:text(code)}))).map(a=><option key={a.code} value={a.code}>{a.label}</option>)}
          </select>
        </label>
      )}
      <div className="field-group">
        <div className="field-head">
          <label htmlFor={mitigation ? 'mit-due' : 'insp-due'}>Due time</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <input
          id={mitigation ? 'mit-due' : 'insp-due'}
          ref={dueRef}
          name="due_at"
          defaultValue={localDate(new Date(Date.now()+(configuration?(mitigation?configuration.mitigation_due_hours:configuration.inspection_due_hours):24)*3600000).toISOString())}
          type="datetime-local"
          required
          aria-invalid={Boolean(errors.due) || undefined}
          aria-describedby={errors.due ? 'assign-due-error' : undefined}
          onChange={() => {
            if (errors.due) setErrors((prev) => ({...prev, due: undefined}));
          }}
        />
        <FieldError id="assign-due-error" message={errors.due} />
      </div>
      <div className="field-group">
        <div className="field-head">
          <label htmlFor={mitigation ? 'mit-instructions' : 'insp-instructions'}>Instructions</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <textarea
          id={mitigation ? 'mit-instructions' : 'insp-instructions'}
          ref={instructionsRef}
          name="instructions"
          required
          maxLength={2000}
          aria-invalid={Boolean(errors.instructions) || undefined}
          aria-describedby={errors.instructions ? 'assign-instructions-error' : undefined}
          onChange={() => {
            if (errors.instructions) setErrors((prev) => ({...prev, instructions: undefined}));
          }}
        />
        <FieldError id="assign-instructions-error" message={errors.instructions} />
      </div>
      <button type="submit" className="button primary" disabled={busy || !navigator.onLine}>
        {mitigation ? 'Create mitigation task' : 'Assign inspector'}
      </button>
    </form>
  );
}

function DecisionForm({self, busy, onSubmit}: {self: boolean; busy: boolean; onSubmit: (v: any) => void}) {
  const [reasonError, setReasonError] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        if (!String(data.reason ?? '').trim()) {
          setReasonError('Enter a reason for the closure or rework decision.');
          focusInvalid(reasonRef.current);
          return;
        }
        setReasonError('');
        onSubmit(data);
      }}
    >
      <h3>Independent closure review</h3>
      {self && <Notice error>You submitted this proof. A different authorized reviewer must decide.</Notice>}
      <label>
        Decision
        <select name="decision">
          <option value="approve">Approve reviewed disposition</option>
          <option value="request_rework">Request rework</option>
        </select>
      </label>
      <div className="field-group">
        <div className="field-head">
          <label htmlFor="closure-reason">Reason</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <textarea
          id="closure-reason"
          ref={reasonRef}
          name="reason"
          required
          maxLength={2000}
          aria-invalid={Boolean(reasonError) || undefined}
          aria-describedby={reasonError ? 'closure-reason-error' : undefined}
          onChange={() => {
            if (reasonError) setReasonError('');
          }}
        />
        <FieldError id="closure-reason-error" message={reasonError} />
      </div>
      <button type="submit" className="button primary" disabled={self || busy || !navigator.onLine}>
        Record closure decision
      </button>
    </form>
  );
}

function ReopenForm({
  disposition,
  busy,
  onSubmit,
}: {
  disposition: string;
  busy: boolean;
  onSubmit: (reason: string) => void;
}) {
  const [reasonError, setReasonError] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
        if (!reason) {
          setReasonError('Enter a reason to reopen this case.');
          focusInvalid(reasonRef.current);
          return;
        }
        setReasonError('');
        onSubmit(reason);
      }}
    >
      <p>Disposition: {disposition}</p>
      <div className="field-group">
        <div className="field-head">
          <label htmlFor="reopen-reason">Reason to reopen</label>
          <span className="required" aria-hidden="true">{en('report.required')}</span>
        </div>
        <textarea
          id="reopen-reason"
          ref={reasonRef}
          name="reason"
          required
          maxLength={2000}
          aria-invalid={Boolean(reasonError) || undefined}
          aria-describedby={reasonError ? 'reopen-reason-error' : undefined}
          onChange={() => {
            if (reasonError) setReasonError('');
          }}
        />
        <FieldError id="reopen-reason-error" message={reasonError} />
      </div>
      <button type="submit" className="button" disabled={busy || !navigator.onLine}>
        Reopen for review
      </button>
    </form>
  );
}

// Ported from Ankit Sahoo's #53 (71253eb): recover from render crashes and stale lazy chunks.
class AppErrorBoundary extends Component<{children: ReactNode}, {hasError: boolean; isChunkError: boolean}> {
  state = {hasError: false, isChunkError: false};

  static getDerivedStateFromError(error: Error) {
    const msg = error?.message || '';
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk');
    return {hasError: true, isChunkError};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AppErrorBoundary] Uncaught render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="reading" role="alert">
        <div className="page-heading">
          <div>
            <h1>{this.state.isChunkError ? 'App update required' : 'Something went wrong'}</h1>
            <p>
              {this.state.isChunkError
                ? 'A newer version of SHIELD was deployed while this tab was open. Reload to continue on this screen.'
                : 'An unexpected error interrupted this screen. Your saved local drafts remain on this device.'}
            </p>
          </div>
        </div>
        <button type="button" className="button primary" onClick={() => window.location.reload()}>
          Reload application
        </button>
      </div>
    );
  }
}

window.addEventListener('unhandledrejection', (event) => {
  console.error('[UnhandledRejection]', event.reason);
  // Only failures the user can act on become a notice: a stale deploy's missing chunk.
  const msg = event.reason instanceof Error ? event.reason.message : '';
  if (
    !/Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/.test(msg)
  )
    return;
  window.dispatchEvent(
    new CustomEvent('shield-runtime-warning', {
      detail: 'A newer version of SHIELD was deployed. Reload the page to continue.',
    }),
  );
});

// Script load errors do not bubble, so listen in the capture phase.
window.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLScriptElement) {
      console.error('[ScriptLoadError]', event.target.src);
      window.dispatchEvent(
        new CustomEvent('shield-runtime-warning', {
          detail: 'A newer version of SHIELD was deployed. Reload the page to continue.',
        }),
      );
    }
  },
  true,
);

// The Android app's own chrome is styled before first paint; the website never loads this sheet.
if (import.meta.env.MODE === 'native') await import('./native.css');

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);

if (import.meta.env.MODE === 'native') {
  void import('./native').then((shell) => shell.startNativeShell());
} else if ('serviceWorker' in navigator) {
  // A new worker now waits instead of evicting the shell under open tabs; the user chooses
  // when to switch, and only that explicit switch reloads the page.
  navigator.serviceWorker
    .register('/sw.js', {updateViaCache: 'none'})
    .then((reg) => {
      const announce = (worker: ServiceWorker) =>
        window.dispatchEvent(new CustomEvent('shield-sw-update', {detail: worker}));
      if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nextWorker = reg.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener('statechange', () => {
          if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) announce(nextWorker);
        });
      });
    })
    .catch((err) => console.error('[SW Registration]', err));
}
