import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowRight, ArrowUpRight, Check, Menu, Pause, Play, RotateCcw, X} from 'lucide-react';
import {Mark} from '../brand';
import {access, boundaries, capabilities, evidence, footer, hero, nav, problem, roles, site, steps} from './content';
import {SketchIcon} from './sketch';
import {useLandingMotion} from './motion';
import reviewDesktop from './media/review-desktop.webp';
import reviewDesktopSmall from './media/review-desktop-720.webp';
import fieldMobile from './media/field-mobile.webp';
import caseDesktop from './media/case-desktop.webp';
import caseDesktopSmall from './media/case-desktop-720.webp';
import accessDesktop from './media/access-desktop.webp';
import accessDesktopSmall from './media/access-desktop-720.webp';
import caseMobile from './media/case-mobile.webp';
import signInMobile from './media/sign-in-mobile.webp';
import './landing.css';

type Navigate = (path: string) => void;
type Shot = {
  src: string;
  small?: string;
  width: number;
  height: number;
  alt: string;
};

const shots: Record<string, Shot> = {
  review: {
    src: reviewDesktop,
    small: reviewDesktopSmall,
    width: 1440,
    height: 960,
    alt: 'Reviewer queue listing received dust-event reports with time received, state, next action and owner',
  },
  field: {
    src: fieldMobile,
    width: 360,
    height: 760,
    alt: 'Field capture screen on a phone showing readiness, the report form and the photo step',
  },
  case: {
    src: caseDesktop,
    small: caseDesktopSmall,
    width: 1440,
    height: 900,
    alt: 'Case detail with the evidence timeline, photo validation states and permitted next actions',
  },
  access: {
    src: accessDesktop,
    small: accessDesktopSmall,
    width: 1280,
    height: 800,
    alt: 'Access console listing site memberships with roles, audit reasons and the invitation form',
  },
  caseMobile: {
    src: caseMobile,
    width: 360,
    height: 760,
    alt: 'Mobile case receipt showing local and server status of a report',
  },
  signIn: {
    src: signInMobile,
    width: 360,
    height: 760,
    alt: 'Mobile sign-in screen for invited accounts',
  },
};

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function useRouteLink(navigate: Navigate) {
  return useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      const href = e.currentTarget.getAttribute('href') || '';
      if (!href.startsWith('/') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(href);
    },
    [navigate],
  );
}

/* Perspective tilt that follows the pointer; inert under reduced motion and on touch. */
function Tilt({children, className = '', max = 6}: {children: React.ReactNode; className?: string; max?: number}) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== 'mouse' || reduced()) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(1100px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateY(-4px)`;
  };
  const reset = () => {
    if (ref.current) ref.current.style.transform = '';
  };
  return (
    <div ref={ref} className={'tilt ' + className} onPointerMove={onMove} onPointerLeave={reset}>
      {children}
    </div>
  );
}

function Screen({shot, kind, caption, eager = false}: {shot: Shot; kind: 'desktop' | 'phone'; caption?: string; eager?: boolean}) {
  return (
    <figure className={'frame frame-' + kind}>
      {kind === 'desktop' && (
        <div className="frame-bar" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>shield-field-evidence.vercel.app</span>
        </div>
      )}
      <img
        src={shot.src}
        srcSet={shot.small ? `${shot.small} 720w, ${shot.src} ${shot.width}w` : undefined}
        sizes={shot.small ? '(min-width: 1024px) 640px, calc(100vw - 32px)' : undefined}
        width={shot.width}
        height={shot.height}
        alt={shot.alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding="async"
      />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function Eyebrow({children}: {children: React.ReactNode}) {
  return <p className="eyebrow">{children}</p>;
}

/* ---------------- Header ---------------- */
function Header({navigate}: {navigate: Navigate}) {
  const [open, setOpen] = useState(false);
  const onRoute = useRouteLink(navigate);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onResize = () => window.innerWidth >= 1024 && setOpen(false);
    addEventListener('keydown', onKey);
    addEventListener('resize', onResize);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', onResize);
    };
  }, [open]);
  return (
    <header className={'site-header' + (open ? ' is-open' : '')}>
      <div className="site-header-inner">
        <a href="/" className="site-logo" onClick={onRoute}>
          <Mark size={30} tone="reverse" className="logo-dark" />
          <Mark size={30} className="logo-light" />
          <span>SHIELD</span>
        </a>
        <button ref={toggleRef} type="button" className="menu-toggle" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((v) => !v)}>
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span>{open ? 'Close' : 'Menu'}</span>
        </button>
        <nav id="site-menu" className="site-nav" aria-label="Site">
          <ul>
            {nav.map((item) => (
              <li key={item.href}>
                <a href={item.href} data-section={item.href.slice(1)} onClick={() => setOpen(false)}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="site-nav-actions">
            <a href="/help" className="nav-text" onClick={onRoute}>
              Help
            </a>
            <a href="/login" className="btn btn-nav" onClick={onRoute}>
              Sign in
            </a>
          </div>
        </nav>
      </div>
      <span className="site-progress" aria-hidden="true" />
    </header>
  );
}

/* ---------------- Hero ---------------- */
/* Faint elevation contours, like a survey sheet of the ore belt. Drawn once, masked to the
   middle of the stage so nothing is clipped hard at the viewport edge. Decorative only. */
const CONTOURS = [
  'M-80 140C210 90 390 250 680 210S1180 60 1520 130',
  'M-80 215C230 165 420 320 710 275S1210 130 1520 205',
  'M-80 295C250 245 450 395 740 345S1230 210 1520 285',
  'M-80 380C260 330 480 470 770 420S1260 295 1520 370',
  'M-80 470C270 420 510 550 800 500S1290 385 1520 460',
  'M-80 565C280 515 540 635 830 585S1310 480 1520 555',
  'M-80 665C290 615 560 720 860 675S1340 580 1520 650',
  'M-80 765C310 720 580 810 890 770S1360 685 1520 750',
];

function TopoBackdrop() {
  return (
    <div className="hero-backdrop" aria-hidden="true">
      <div className="hero-glow" />
      <svg className="hero-contours" viewBox="0 0 1440 860" preserveAspectRatio="xMidYMid slice" focusable="false">
        {CONTOURS.map((d) => (
          <path key={d} d={d} />
        ))}
        <path className="index" d="M-80 425C265 375 495 510 785 460S1275 340 1520 415" />
      </svg>
    </div>
  );
}

const dossier = hero.dossier;
const LAST_STAGE = dossier.stages.length - 1;

/* One case, four custody steps. Advances once through the steps on load and stops on the closed
   state (WCAG 2.2.2: no indefinite auto-updating), or stays put as soon as the visitor picks a step. */
function Dossier() {
  const [active, setActive] = useState(() => (reduced() ? LAST_STAGE : 0));
  const [manual, setManual] = useState(false);
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    if (manual || reduced()) return;
    const id = setInterval(() => {
      setActive((i) => {
        if (i + 1 >= LAST_STAGE) clearInterval(id);
        return Math.min(i + 1, LAST_STAGE);
      });
    }, 2600);
    return () => clearInterval(id);
  }, [manual]);
  const pick = (i: number) => {
    setManual(true);
    setActive(i);
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const moves: Record<string, number> = {ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: LAST_STAGE};
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = (moves[e.key] + dossier.stages.length) % dossier.stages.length;
    pick(next);
    tabsRef.current[next]?.focus();
  };
  const stage = dossier.stages[active];
  return (
    <div className="hero-dossier dossier">
      <div className="dossier-head">
        <p className="dossier-id">
          <strong>{dossier.id}</strong>
        </p>
        <span className="dossier-status">
          <i aria-hidden="true" /> {dossier.status}
        </span>
        <p className="dossier-pos">
          {dossier.corridor} · {dossier.position} · {dossier.sample}
        </p>
      </div>
      <div className="dossier-steps" role="tablist" aria-label={dossier.label} aria-orientation="vertical">
        {dossier.stages.map((st, i) => (
          <button
            key={st.n}
            ref={(el) => {
              tabsRef.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`dossier-tab-${st.n}`}
            aria-selected={i === active}
            aria-controls="dossier-panel"
            tabIndex={i === active ? 0 : -1}
            className={'dossier-step' + (i === active ? ' is-active' : '') + (i < active ? ' is-done' : '')}
            onClick={() => pick(i)}
            onKeyDown={(e) => onKey(e, i)}>
            <span className="dossier-n">{st.n}</span>
            <span className="dossier-text">
              <span className="dossier-title">{st.title}</span>
              <span className="dossier-role">{st.role}</span>
            </span>
            <span className="dossier-time">{st.time}</span>
            <ArrowRight size={15} aria-hidden="true" className="dossier-chevron" />
          </button>
        ))}
      </div>
      <div id="dossier-panel" role="tabpanel" aria-labelledby={`dossier-tab-${stage.n}`} className="dossier-panel" key={stage.n}>
        <p className="dossier-states">{stage.states}</p>
        <p className="dossier-body">{stage.body}</p>
      </div>
      <div className="dossier-foot">
        <span>{dossier.footer}</span>
        <span>{dossier.checksum}</span>
      </div>
    </div>
  );
}

function Hero({navigate}: {navigate: Navigate}) {
  const onRoute = useRouteLink(navigate);
  return (
    <section className="hero" aria-labelledby="hero-title">
      <TopoBackdrop />
      {/* Header and hero share one container rail; copy left, case dossier right. */}
      <div className="container hero-inner">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            <i aria-hidden="true" />
            {hero.eyebrow}
          </p>
          {/* Each sentence is its own block, so the white statement and the teal payoff never share a line. */}
          <h1 id="hero-title" className="hero-title">
            {hero.headline.map((line, li) => (
              <span key={line} className={'hero-line' + (li > 0 ? ' accent' : '')}>
                {line.split(' ').map((w, i) => (
                  <React.Fragment key={i}>
                    <span className="word-wrap">
                      <span className="word">{w}</span>
                    </span>{' '}
                  </React.Fragment>
                ))}
              </span>
            ))}
          </h1>
          <p className="hero-lede">{hero.lede}</p>
          <div className="hero-actions">
            <a href={hero.primary.href} className="btn btn-primary btn-lg" onClick={onRoute}>
              {hero.primary.label}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a href={hero.secondary.href} className="btn btn-outline-light btn-lg">
              {hero.secondary.label}
            </a>
          </div>
          <ul className="hero-proof" aria-label="How SHIELD works">
            {hero.proof.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <Dossier />
      </div>
    </section>
  );
}

/* ---------------- Facts ---------------- */
function Facts() {
  return (
    <section id="facts" className="facts" aria-label="Recorded verification results">
      <div className="container facts-row">
        {evidence.facts.map((f) => (
          <div key={f.label} className="fact" data-reveal>
            <span className="fact-value" data-count={f.value}>
              {f.value}
            </span>
            <span className="fact-label">{f.label}</span>
          </div>
        ))}
        <p className="facts-note" data-reveal>
          {evidence.factsNote}
        </p>
      </div>
    </section>
  );
}

/** Index a tab list should move to for a keyboard event, or null when the key is not a tab-list key. */
function tabKeyTarget(key: string, active: number, count: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (active + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (active - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/* ---------------- Problem ---------------- */
const failureIcons: Array<'review' | 'sync' | 'lock'> = ['review', 'sync', 'lock'];
function Problem() {
  return (
    <section id="problem" className="section problem" aria-labelledby="problem-title">
      <div className="container split">
        <div className="split-sticky">
          <Eyebrow>{problem.eyebrow}</Eyebrow>
          <h2 id="problem-title" data-reveal>
            {problem.heading}
          </h2>
          <p className="lead" data-reveal>
            {problem.intro}
          </p>
          <ul className="sources" data-reveal aria-label="Context sources">
            {problem.sources.map((s) => (
              <li key={s.label}>{s.label}</li>
            ))}
            <li className="sources-note">{problem.sourcesNote}</li>
          </ul>
        </div>
        <ol className="failures">
          {problem.failures.map((f, i) => (
            <li key={f.title} data-reveal>
              <SketchIcon name={failureIcons[i]} size={64} />
              <div>
                <span className="index">0{i + 1}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- Journey (interactive) ---------------- */
const stepShots = [shots.field, shots.caseMobile, shots.review, shots.case, shots.case];
function Journey() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const running = !paused && !hover && !reduced();
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => setActive((a) => (a + 1) % steps.length), 5200);
    return () => clearTimeout(id);
  }, [active, running]);
  const onKey = (e: React.KeyboardEvent) => {
    const next = tabKeyTarget(e.key, active, steps.length);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    document.getElementById('step-tab-' + next)?.focus();
  };
  const shot = stepShots[active];
  return (
    <section id="how-it-works" className="section journey-section" aria-labelledby="how-it-works-title">
      <div className="container">
        <div className="section-head">
          <Eyebrow>02 — How it works</Eyebrow>
          <h2 id="how-it-works-title" data-reveal>
            Five handoffs. Each one recorded.
          </h2>
          <p className="lead" data-reveal>
            The same loop the hosted demonstration runs end to end. Pick a step, or let it play.
          </p>
        </div>
        <div
          className="journey"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}>
          <svg className="journey-line" aria-hidden="true" viewBox="0 0 2 1000" preserveAspectRatio="none">
            <path d="M1 0V1000" />
          </svg>
          <div
            className="journey-tabs"
            role="tablist"
            aria-label="Case steps"
            aria-orientation="vertical"
            onKeyDown={onKey}
            onFocus={() => setHover(true)}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHover(false)}>
            {steps.map((s, i) => (
              <button
                key={s.n}
                role="tab"
                id={'step-tab-' + i}
                aria-selected={active === i}
                aria-controls="step-panel"
                tabIndex={active === i ? 0 : -1}
                className={'journey-tab' + (active === i ? ' is-active' : '')}
                onClick={() => setActive(i)}
                onFocus={() => setActive(i)}>
                <span className="journey-n">{s.n}</span>
                <span className="journey-text">
                  <span className="journey-role">{s.role}</span>
                  <span className="journey-title">{s.title}</span>
                </span>
                {active === i && running && <span className="journey-progress" aria-hidden="true" />}
              </button>
            ))}
          </div>
          <button type="button" className="journey-pause" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
            {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>
          <div id="step-panel" role="tabpanel" aria-labelledby={'step-tab-' + active} className="journey-panel" key={active}>
            <div className="journey-copy">
              <p className="route">{steps[active].surface}</p>
              <h3>{steps[active].title}</h3>
              <p>{steps[active].body}</p>
            </div>
            <Tilt className={'journey-shot ' + (shot.width < 600 ? 'is-phone' : 'is-desktop')}>
              <Screen shot={shot} kind={shot.width < 600 ? 'phone' : 'desktop'} />
            </Tilt>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Simulator ---------------- */
type SimStep = {action: string; actor: string; state: string; note: string};
const sim: SimStep[] = [
  {
    action: 'Save on this device',
    actor: 'Reporter',
    state: 'Saved on this device',
    note: 'Local transaction committed. Not received yet.',
  },
  {
    action: 'Sync now',
    actor: 'Sync engine',
    state: 'Received',
    note: 'Idempotency key accepted. Photo registered separately.',
  },
  {
    action: 'Record human review',
    actor: 'Reviewer',
    state: 'Under review',
    note: 'Visual relevance confirmed. Priority interval resolved.',
  },
  {
    action: 'Assign inspector',
    actor: 'Reviewer',
    state: 'Inspection assigned',
    note: 'Due in 24 h. Assignment recorded as an event.',
  },
  {
    action: 'Record visit',
    actor: 'Inspector',
    state: 'Visit recorded',
    note: 'Visible dust observed. Evidence attached.',
  },
  {
    action: 'Submit mitigation proof',
    actor: 'Contractor',
    state: 'Awaiting independent review',
    note: 'Suppression activity recorded with after-photo.',
  },
  {
    action: 'Approve closure',
    actor: 'Independent reviewer',
    state: 'Closed',
    note: 'Approver differs from the actor who did the work.',
  },
];
function Simulator() {
  const [done, setDone] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const next = sim[done];
  const canSelfApprove = done === sim.length - 1;
  return (
    <section id="simulator" className="section simulator" aria-labelledby="simulator-title">
      <div className="container split">
        <div className="split-sticky">
          <Eyebrow>03 — Try the loop</Eyebrow>
          <h2 id="simulator-title" data-reveal>
            Walk one case through.
          </h2>
          <p className="lead" data-reveal>
            Every button here is a real transition in the product’s state model. The last one shows why separation of duties is enforced by the server, not the interface.
          </p>
          <div className="sim-actions" data-reveal>
            {next ? (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => {
                  setBlocked(false);
                  setDone((d) => d + 1);
                }}>
                {next.actor}: {next.action}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <p className="sim-done">
                <Check size={18} aria-hidden="true" /> Closed with independent approval. Reopening would add an event, never erase one.
              </p>
            )}
            {canSelfApprove && (
              <button type="button" className="btn btn-outline" onClick={() => setBlocked(true)}>
                Contractor: approve own closure
              </button>
            )}
            {done > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setDone(0);
                  setBlocked(false);
                }}>
                <RotateCcw size={16} aria-hidden="true" /> Reset
              </button>
            )}
            {blocked && (
              <p className="sim-blocked" role="status">
                <X size={16} aria-hidden="true" /> Blocked (simulated here; the API returns 403). The contractor who submitted proof cannot approve it; a different reviewer must.
              </p>
            )}
          </div>
        </div>
        <ol className="ledger" aria-label="Case event history" aria-live="polite">
          {sim.slice(0, done).map((s, i) => (
            <li key={s.state} className={'ledger-row' + (i === done - 1 ? ' is-new' : '') + (i === 0 ? ' is-local' : '') + (s.state === 'Closed' ? ' is-closed' : '')}>
              <span className="ledger-i">{String(i + 1).padStart(2, '0')}</span>
              <span className="ledger-state">{s.state}</span>
              <span className="ledger-actor">{s.actor}</span>
              <span className="ledger-note">{s.note}</span>
            </li>
          ))}
          {done === 0 && <li className="ledger-empty">No events yet. Start with the reporter.</li>}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- Capabilities (bento) ---------------- */
const capIcons: Record<string, 'phone' | 'review' | 'pin' | 'lock' | 'doc' | 'sync'> = {
  offline: 'phone',
  priority: 'review',
  geofence: 'pin',
  duties: 'lock',
  media: 'sync',
  export: 'doc',
};
function Capabilities() {
  return (
    <section id="capabilities" className="section caps" aria-labelledby="capabilities-title">
      <div className="container">
        <div className="section-head">
          <Eyebrow>04 — Capabilities</Eyebrow>
          <h2 id="capabilities-title" data-reveal>
            {capabilities.heading}
          </h2>
        </div>
        <div className="bento">
          {capabilities.items.map((c) => (
            <article key={c.id} className={'bento-item bento-' + c.id} data-reveal>
              <SketchIcon name={capIcons[c.id]} size={56} />
              <h3>{c.title}</h3>
              <p className="bento-who">{c.who}</p>
              <p>{c.how}</p>
              <p className="bento-outcome">{c.outcome}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Roles (switcher) ---------------- */
const roleShots = [shots.field, shots.caseMobile, shots.caseMobile, shots.review, shots.access, shots.access];
function Roles() {
  const [active, setActive] = useState(3);
  const r = roles.items[active];
  const shot = roleShots[active];
  return (
    <section id="roles" className="section roles" aria-labelledby="roles-title">
      <div className="container">
        <div className="section-head">
          <Eyebrow>05 — Roles</Eyebrow>
          <h2 id="roles-title" data-reveal>
            Each role sees its job. Nothing more.
          </h2>
          <p className="lead" data-reveal>
            {roles.intro}
          </p>
        </div>
        <div className="role-switch" data-reveal>
          <div className="role-tabs" role="tablist" aria-label="Roles">
            {roles.items.map((item, i) => (
              <button
                key={item.role}
                role="tab"
                id={'role-tab-' + i}
                aria-selected={active === i}
                aria-controls="role-panel"
                tabIndex={active === i ? 0 : -1}
                className={'role-tab' + (active === i ? ' is-active' : '')}
                onClick={() => setActive(i)}
                onKeyDown={(e) => {
                  const next = tabKeyTarget(e.key, active, roles.items.length);
                  if (next === null) return;
                  e.preventDefault();
                  setActive(next);
                  document.getElementById('role-tab-' + next)?.focus();
                }}>
                {item.role}
              </button>
            ))}
          </div>
          <div id="role-panel" role="tabpanel" aria-labelledby={'role-tab-' + active} className="role-panel" key={active}>
            <div className="role-copy">
              <p className="route">Default route · {r.route}</p>
              <h3>{r.role}</h3>
              <h4>Can</h4>
              <ul>
                {r.can.map((c) => (
                  <li key={c}>
                    <Check size={15} aria-hidden="true" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
              <h4>Cannot</h4>
              <ul className="cannot">
                {r.cannot.map((c) => (
                  <li key={c}>
                    <X size={15} aria-hidden="true" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Tilt className={'role-shot ' + (shot.width < 600 ? 'is-phone' : 'is-desktop')}>
              <Screen shot={shot} kind={shot.width < 600 ? 'phone' : 'desktop'} />
            </Tilt>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Evidence (dark) ---------------- */
function Evidence() {
  return (
    <section id="evidence" className="section evidence" aria-labelledby="evidence-title">
      <div className="container">
        <div className="section-head">
          <Eyebrow>06 — Evidence & security</Eyebrow>
          <h2 id="evidence-title" data-reveal>
            {evidence.heading}
          </h2>
          <p className="lead" data-reveal>
            {evidence.intro}
          </p>
        </div>
        <div className="controls">
          {evidence.controls.map((c) => (
            <article key={c.title} className="control" data-reveal>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </article>
          ))}
        </div>
        <div className="gallery">
          <Tilt className="gallery-item is-desktop">
            <Screen shot={shots.case} kind="desktop" caption="Case detail and evidence timeline" />
          </Tilt>
          <Tilt className="gallery-item is-desktop">
            <Screen shot={shots.access} kind="desktop" caption="Role and access governance" />
          </Tilt>
          <Tilt className="gallery-item is-phone">
            <Screen shot={shots.signIn} kind="phone" caption="Invited sign-in" />
          </Tilt>
        </div>
        <p className="gallery-note" data-reveal>
          {evidence.screensNote}
        </p>
      </div>
    </section>
  );
}

/* ---------------- Boundaries ---------------- */
function Boundaries() {
  return (
    <section id="boundaries" className="section bounds" aria-labelledby="boundaries-title">
      <div className="container split">
        <div className="split-sticky">
          <Eyebrow>07 — Boundaries</Eyebrow>
          <h2 id="boundaries-title" data-reveal>
            {boundaries.heading}
          </h2>
          <p className="lead" data-reveal>
            {boundaries.intro}
          </p>
        </div>
        <ul className="bound-list">
          {boundaries.items.map((b) => (
            <li key={b} data-reveal>
              <SketchIcon name="cross" size={40} className="bound-x" />
              <p>{b}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- Access ---------------- */
function Access({navigate}: {navigate: Navigate}) {
  const onRoute = useRouteLink(navigate);
  return (
    <section id="access" className="section cta" aria-labelledby="access-title">
      <div className="container cta-inner">
        <Mark size={72} tone="reverse" className="cta-mark" />
        <h2 id="access-title" data-reveal>
          {access.heading}
        </h2>
        <p data-reveal>{access.body}</p>
        <div className="cta-actions" data-reveal>
          <a href={access.primary.href} className="btn btn-primary btn-lg" onClick={onRoute}>
            {access.primary.label}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a href={access.secondary.href} className="btn btn-outline-light btn-lg" target="_blank" rel="noopener noreferrer">
            {access.secondary.label}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          <a href={access.tertiary.href} className="nav-text" onClick={onRoute}>
            {access.tertiary.label}
          </a>
        </div>
      </div>
    </section>
  );
}

function Footer({navigate}: {navigate: Navigate}) {
  const onRoute = useRouteLink(navigate);
  const ext = (href: string) => (href.startsWith('http') ? {target: '_blank', rel: 'noopener noreferrer'} : {});
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <Mark size={36} />
          <p className="footer-name">
            SHIELD<small>{site.descriptor}</small>
          </p>
          <p className="footer-region">{site.region}</p>
        </div>
        <nav aria-label="Product">
          <h3>Product</h3>
          <ul>
            {footer.product.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Resources">
          <h3>Resources</h3>
          <ul>
            {footer.resources.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={onRoute} {...ext(l.href)}>
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p className="footer-legal">{footer.legal}</p>
      </div>
    </footer>
  );
}

export default function Landing({navigate}: {navigate: Navigate}) {
  const scope = useRef<HTMLDivElement>(null);
  useLandingMotion(scope);
  useEffect(() => {
    const previous = document.title;
    document.title = site.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevDesc = meta?.content;
    if (meta) meta.content = site.description;
    return () => {
      document.title = previous;
      if (meta && prevDesc !== undefined) meta.content = prevDesc;
    };
  }, []);
  return (
    <div className="landing" ref={scope}>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Header navigate={navigate} />
      <main id="main" tabIndex={-1}>
        <Hero navigate={navigate} />
        <Facts />
        <Problem />
        <Journey />
        <Simulator />
        <Capabilities />
        <Roles />
        <Evidence />
        <Boundaries />
        <Access navigate={navigate} />
      </main>
      <Footer navigate={navigate} />
    </div>
  );
}
