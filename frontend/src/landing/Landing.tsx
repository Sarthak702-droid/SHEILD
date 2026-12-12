import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowRight, ArrowUpRight, Check, Menu, Pause, Play, RotateCcw, X} from 'lucide-react';
import {Mark} from '../brand';
import {access, boundaries, capabilities, evidence, footer, hero, nav, navMore, problem, roles, site, stages, steps} from './content';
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

const REDUCED = '(prefers-reduced-motion: reduce)';
const mq = (query: string) => typeof matchMedia !== 'undefined' && matchMedia(query).matches;
const reduced = () => mq(REDUCED);
/* Phones and tablets: no hover, so nothing may rotate content under a reader's thumb. */
const coarse = () => mq('(pointer: coarse)');
const narrow = () => mq('(max-width: 1023px)');
/* Ambient footage is a desktop nicety. Phones, metered connections and reduced-data users get the poster only. */
const allowFootage = () => {
  if (mq('(max-width: 767px)') || mq('(prefers-reduced-data: reduce)')) return false;
  const conn = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  if (conn?.saveData || (conn?.effectiveType && /2g/.test(conn.effectiveType))) return false;
  return true;
};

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

/* Browser or phone frame around a rendered view. The chrome shows the product route, never a host name. */
function Screen({shot, kind, route = '/console', caption, eager = false}: {shot: Shot; kind: 'desktop' | 'phone'; route?: string; caption?: string; eager?: boolean}) {
  return (
    <figure className={'frame frame-' + kind}>
      {kind === 'desktop' && (
        <div className="frame-bar" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>{route}</span>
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
            {navMore.map((item) => (
              <li key={item.href} className="nav-more">
                <a href={item.href} onClick={() => setOpen(false)}>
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
            <a href="/signup" className="nav-text" onClick={onRoute}>
              Sign up
            </a>
          </div>
        </nav>
      </div>
      <span className="site-progress" aria-hidden="true" />
    </header>
  );
}

/* ---------------- Hero backdrop ----------------
   Full-bleed ambient footage of a haul road, graded towards the slate UI and held behind two
   directional scrims plus a film-grain overlay. The video is decorative: muted, inert to the
   pointer, hidden from assistive tech, and it never autoplays under reduced motion. It also
   pauses while the hero is off screen so a long read costs nothing. */
function useAmbientVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [enabled] = useState(() => allowFootage());
  const [motion, setMotion] = useState(() => !reduced());
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia(REDUCED);
    const onChange = () => setMotion(!mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!motion) {
      video.pause();
      return;
    }
    // A rejected play() (autoplay policy, low-power mode) leaves the poster up; the control must say so.
    // Only a policy refusal flips the control. A pause() while play() is pending (visitor scrolled
    // away) rejects with AbortError and must not disable motion.
    const play = () => video.play().catch((err: unknown) => err instanceof DOMException && err.name === 'NotAllowedError' && setMotion(false));
    if (typeof IntersectionObserver === 'undefined') {
      play();
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) play();
        else video.pause();
      },
      {threshold: 0.05},
    );
    io.observe(video);
    return () => io.disconnect();
  }, [motion]);
  return {ref, enabled, motion, toggle: () => setMotion((m) => !m)};
}

function HeroBackdrop({videoRef, enabled, motion}: {videoRef: React.RefObject<HTMLVideoElement | null>; enabled: boolean; motion: boolean}) {
  const f = hero.footage;
  return (
    <div className="hero-backdrop" aria-hidden="true">
      {!enabled && <img className="hero-video" src={f.poster} alt="" width={1280} height={720} decoding="async" fetchPriority="high" />}
      {enabled && (
      <video
        ref={videoRef}
        className="hero-video"
        autoPlay={motion}
        muted
        loop
        playsInline
        preload="metadata"
        poster={f.poster}
        tabIndex={-1}
        disablePictureInPicture
        disableRemotePlayback>
        <source src={f.webm} type="video/webm" />
        <source src={f.mp4} type="video/mp4" />
      </video>
      )}
      <div className="hero-scrim hero-scrim-x" />
      <div className="hero-scrim hero-scrim-y" />
      <div className="hero-grain" />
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
  const [seen, setSeen] = useState(false);
  // Phones get a one-line summary first; the full card sits far below the fold there.
  const [expanded, setExpanded] = useState(() => !narrow());
  const expandedByUser = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  // The summary button unmounts when it expands the card; keep keyboard focus inside the card.
  useEffect(() => {
    if (expanded && expandedByUser.current) tabsRef.current.find(Boolean)?.focus();
  }, [expanded]);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), {threshold: 0.4});
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (manual || !seen || !expanded || reduced()) return;
    const id = setInterval(() => {
      setActive((i) => {
        if (i + 1 >= LAST_STAGE) clearInterval(id);
        return Math.min(i + 1, LAST_STAGE);
      });
    }, 2600);
    return () => clearInterval(id);
  }, [manual, seen, expanded]);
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
  if (!expanded)
    return (
      <div className="hero-dossier dossier dossier-compact" ref={rootRef}>
        <button
          type="button"
          className="dossier-summary"
          onClick={() => {
            expandedByUser.current = true;
            setExpanded(true);
          }}
          aria-expanded={false}
          aria-controls="dossier-full">
          <span className="dossier-id">
            <strong>{dossier.id}</strong>
          </span>
          <span className="dossier-summary-text">{dossier.summary}</span>
          <ArrowRight size={15} aria-hidden="true" className="dossier-chevron" />
        </button>
      </div>
    );
  return (
    <div className="hero-dossier dossier" id="dossier-full" ref={rootRef}>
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

function Hero() {
  const video = useAmbientVideo();
  const f = hero.footage;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <HeroBackdrop videoRef={video.ref} enabled={video.enabled} motion={video.motion} />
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
          <p className="hero-lede hero-lede-full">{hero.lede}</p>
          <p className="hero-lede hero-lede-short">{hero.ledeShort}</p>
          <div className="hero-actions">
            <a href={hero.primary.href} className="btn btn-primary btn-lg">
              {hero.primary.label}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a href={hero.secondary.href} className="btn btn-frost btn-lg">
              {hero.secondary.label}
            </a>
          </div>
          <ul className="hero-proof" aria-label="How SHIELD works">
            {hero.proof.map((p) => (
              <li key={p}>{p}</li>
            ))}
            <li className="hero-limit">
              <a href={hero.limit.href}>{hero.limit.label}</a>
            </li>
          </ul>
        </div>
        <Dossier />
      </div>
      {video.enabled && (
        <div className="hero-footage">
          <span className="hero-footage-tag">{f.tag}</span>
          <button type="button" className="hero-motion" onClick={video.toggle}>
            {video.motion ? <Pause size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
            <span>{video.motion ? f.pause : f.play}</span>
          </button>
        </div>
      )}
    </section>
  );
}

/* ---------------- Metrics ----------------
   Four recorded verification results on the same rail as the header. The band shares the hero's
   ink so the vertical scrim dissolves into it without a seam. */
function Metrics() {
  return (
    <section id="facts" className="metrics" aria-label="Recorded verification results">
      <div className="container">
        <ul className="metrics-row">
          {evidence.facts.map((f) => (
            <li key={f.label} className="metric" data-reveal>
              <span className="metric-value" data-count={f.value}>
                {f.value}
              </span>
              <span className="metric-label">{f.label}</span>
              <span className="metric-detail">{f.detail}</span>
            </li>
          ))}
        </ul>
        <p className="metrics-note" data-reveal>
          <span>{evidence.factsNote}</span>
          <a href={evidence.factsLink.href} target="_blank" rel="noopener noreferrer">
            {evidence.factsLink.label}
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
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
              <span className="failure-badge">
                <SketchIcon name={failureIcons[i]} size={34} />
              </span>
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

/* ---------------- Journey stage previews ----------------
   Each handoff gets its own view. Steps 01 and 03 are rendered screens; 02, 04 and 05 are
   focused component cards for the moment the step describes, built from sample data. */
function OutboxCard() {
  const o = stages.outbox;
  return (
    <div className="ui-card" role="img" aria-label={`${o.title}: ${o.count}. ${o.rows.map((r) => `${r.name}, ${r.state}`).join('. ')}`}>
      <div className="ui-card-head">
        <strong>{o.title}</strong>
        <span className="ui-mono">{o.count}</span>
      </div>
      <ul className="ui-rows">
        {o.rows.map((r) => (
          <li key={r.name} className={'ui-row is-' + r.kind}>
            <span className="ui-dot" />
            <span className="ui-row-main">
              <span className="ui-row-name">{r.name}</span>
              <span className="ui-row-state">{r.state}</span>
            </span>
            <span className="ui-mono ui-row-time">{r.time}</span>
          </li>
        ))}
      </ul>
      <div className="ui-card-foot">
        <span>{o.footer}</span>
        <span className="ui-sample">{stages.sampleTag}</span>
      </div>
    </div>
  );
}

function ProofCard() {
  const p = stages.proof;
  return (
    <div className="ui-card" role="img" aria-label={`${p.title}, ${p.subtitle}. ${p.checks.join('. ')}. State: ${p.state}`}>
      <div className="ui-card-head">
        <span>
          <strong>{p.title}</strong>
          <span className="ui-sub">{p.subtitle}</span>
        </span>
        <span className="ui-mono">{p.due}</span>
      </div>
      <p className="ui-assignee">
        Assigned to <strong>{p.assignee}</strong>
      </p>
      <ul className="ui-checks">
        {p.checks.map((c) => (
          <li key={c}>
            <Check size={14} aria-hidden="true" />
            <span>{c}</span>
          </li>
        ))}
      </ul>
      <div className="ui-card-foot">
        <span className="ui-state">{p.state}</span>
        <span className="ui-sample">{stages.sampleTag}</span>
      </div>
    </div>
  );
}

function ClosureCard() {
  const c = stages.closure;
  return (
    <div className="ui-card ui-card-closure" role="img" aria-label={`${c.title}. Approver: ${c.approver}. ${c.outcome}. Self-approval: ${c.blocked}`}>
      <div className="ui-card-head">
        <strong>{c.title}</strong>
        <span className="ui-mono">{c.route}</span>
      </div>
      <dl className="ui-pairs">
        <div>
          <dt>Approver</dt>
          <dd>{c.approver}</dd>
        </div>
        <div>
          <dt>Proof actor</dt>
          <dd>{c.actor}</dd>
        </div>
        <div>
          <dt>Outcome</dt>
          <dd className="ui-state is-closed">{c.outcome}</dd>
        </div>
      </dl>
      <p className="ui-blocked">
        <X size={14} aria-hidden="true" />
        <span>{c.blocked}</span>
      </p>
      <div className="ui-card-foot">
        <span>{c.note}</span>
        <span className="ui-sample">{stages.sampleTag}</span>
      </div>
    </div>
  );
}

function StagePreview({stage, route}: {stage: (typeof steps)[number]['stage']; route: string}) {
  if (stage === 'field')
    return (
      <Tilt className="stage-shot is-phone">
        <Screen shot={shots.field} kind="phone" />
      </Tilt>
    );
  if (stage === 'review')
    return (
      <Tilt className="stage-shot is-desktop">
        <Screen shot={shots.review} kind="desktop" route={route} />
      </Tilt>
    );
  if (stage === 'outbox') return <OutboxCard />;
  if (stage === 'proof') return <ProofCard />;
  return <ClosureCard />;
}

/* ---------------- Journey (interactive) ---------------- */
function Journey() {
  const [active, setActive] = useState(0);
  // Never rotates under a thumb (coarse pointer) and stops for good once the visitor picks a step.
  const [paused, setPaused] = useState(() => coarse());
  const [hover, setHover] = useState(false);
  const running = !paused && !hover && !reduced();
  const pick = (i: number) => {
    setPaused(true);
    setActive(i);
  };
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => setActive((a) => (a + 1) % steps.length), 5200);
    return () => clearTimeout(id);
  }, [active, running]);
  const onKey = (e: React.KeyboardEvent) => {
    const next = tabKeyTarget(e.key, active, steps.length);
    if (next === null) return;
    e.preventDefault();
    pick(next);
    document.getElementById('step-tab-' + next)?.focus();
  };
  const step = steps[active];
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
        <div className="journey" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          <svg className="journey-line" aria-hidden="true" viewBox="0 0 2 1000" preserveAspectRatio="none">
            <path d="M1 0V1000" />
          </svg>
          <div className="journey-side">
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
                onClick={() => pick(i)}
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
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            <span>{paused ? 'Play walkthrough' : 'Pause walkthrough'}</span>
          </button>
          </div>
          <div id="step-panel" role="tabpanel" aria-labelledby={'step-tab-' + active} className="journey-panel" key={active}>
            <div className="journey-copy">
              <p className="route">{step.surface}</p>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
            <div className="stage">
              <StagePreview stage={step.stage} route={step.surface} />
            </div>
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
  const nextRef = useRef<HTMLButtonElement>(null);
  const reset = () => {
    setDone(0);
    setBlocked(false);
    // The reset button unmounts with the ledger rows; hand focus to the first action.
    requestAnimationFrame(() => nextRef.current?.focus());
  };
  const current = done === 0 ? 'Uninitialized' : sim[done - 1].state;
  const ledgerRef = useRef<HTMLDivElement>(null);
  // On phones the ledger sits below the buttons; bring the row that just fired into view.
  useEffect(() => {
    if (done === 0 || !narrow()) return;
    ledgerRef.current?.querySelector('.ledger-row.is-new')?.scrollIntoView({block: 'nearest', behavior: reduced() ? 'auto' : 'smooth'});
  }, [done]);
  useEffect(() => {
    if (!blocked || !narrow()) return;
    ledgerRef.current?.querySelector('.ledger-row.is-blocked')?.scrollIntoView({block: 'nearest', behavior: reduced() ? 'auto' : 'smooth'});
  }, [blocked]);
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
                ref={nextRef}
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => {
                  setBlocked(false);
                  setDone((d) => d + 1);
                }}>
                <span className="sim-step">
                  {done + 1} / {sim.length}
                </span>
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
            {blocked && (
              <p className="sim-blocked" role="status">
                <X size={16} aria-hidden="true" /> Blocked (simulated here; the API returns 403). The contractor who submitted proof cannot approve it; a different reviewer must.
              </p>
            )}
          </div>
        </div>
        {/* State-machine ledger: a header bar with the live state, fired events, then ghosted slots for what remains. */}
        <div className="ledger" ref={ledgerRef}>
          <div className="ledger-head">
            <span className="ledger-title">
              Case ledger · State: <strong>{current}</strong> · {done} / {sim.length} transitions
            </span>
            <span className="ledger-model">5 handoffs · {sim.length} recorded state transitions</span>
            {done > 0 && (
              <button type="button" className="ledger-reset" onClick={reset}>
                <RotateCcw size={13} aria-hidden="true" /> Reset simulation
              </button>
            )}
          </div>
          <ol className="ledger-rows" aria-label="Case event history" aria-live="polite">
            {sim.map((s, i) => {
              const fired = i < done;
              return (
                <li
                  key={s.state}
                  className={
                    'ledger-row' +
                    (fired ? ' is-fired' : ' is-pending') +
                    (fired && i === done - 1 ? ' is-new' : '') +
                    (fired && i === 0 ? ' is-local' : '') +
                    (fired && s.state === 'Closed' ? ' is-closed' : '')
                  }
                  aria-hidden={fired ? undefined : true}>
                  <span className="ledger-i">{String(i + 1).padStart(2, '0')}</span>
                  <span className="ledger-state">{s.state}</span>
                  <span className="ledger-actor">{fired ? s.actor : 'pending'}</span>
                  <span className="ledger-note">{fired ? s.note : s.actor + ': ' + s.action.toLowerCase()}</span>
                </li>
              );
            })}
            {/* The one transition the server refuses, visible from the first tap so the payoff is never missed. */}
            <li className={'ledger-row is-blocked' + (blocked ? ' is-new' : '')} aria-hidden={blocked ? undefined : true}>
              <span className="ledger-i">
                <X size={13} aria-hidden="true" />
              </span>
              <span className="ledger-state">Self-approval</span>
              <span className="ledger-actor">{blocked ? 'Contractor' : 'blocked'}</span>
              <span className="ledger-note">{blocked ? 'Rejected by the API with 403: the proof actor cannot approve their own closure.' : 'Contractor: approve own closure → 403, always'}</span>
            </li>
          </ol>
        </div>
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
              <span className="bento-badge">
                <SketchIcon name={capIcons[c.id]} size={30} />
              </span>
              <h3>{c.title}</h3>
              <p className="bento-who">{c.who}</p>
              <p>{c.how}</p>
              <p className="bento-outcome">{c.outcome}</p>
              {'proof' in c && c.proof && <code className="bento-proof">{c.proof}</code>}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Roles (switcher + access matrix) ---------------- */
function Roles() {
  const [active, setActive] = useState(3);
  const [showDenied, setShowDenied] = useState(() => !narrow());
  const tableRef = useRef<HTMLTableElement>(null);
  const r = roles.items[active];
  const revealDenied = () => {
    setShowDenied(true);
    requestAnimationFrame(() => tableRef.current?.focus());
  };
  const caps = new Set<string>(r.caps);
  const notes = r.notes as Record<string, string | undefined>;
  const deniedCount = roles.surfaces.filter((s) => !caps.has(s.cap) && !notes[s.cap]).length;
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
            <div className="role-spec">
              <p className="route role-route">GET {r.route}</p>
              <h3>{r.role}</h3>
              <h4>Permitted</h4>
              <ul>
                {r.can.map((c) => (
                  <li key={c}>
                    <Check size={15} aria-hidden="true" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
              <h4>Blocked by server</h4>
              <ul className="cannot">
                {r.cannot.map((c) => (
                  <li key={c}>
                    <X size={15} aria-hidden="true" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
            <table className="matrix" ref={tableRef} tabIndex={-1}>
              <caption>Server-resolved access for {r.role}. Every row is a capability checked on each request.</caption>
              <thead>
                <tr>
                  <th scope="col">Surface</th>
                  <th scope="col">Route or capability</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {roles.surfaces.map((s) => {
                  const allowed = caps.has(s.cap);
                  const note = notes[s.cap];
                  if (!allowed && !note && !showDenied) return null;
                  return (
                    <tr key={s.cap} className={allowed ? 'is-allowed' : note ? 'is-conditional' : 'is-denied'}>
                      <th scope="row">{s.label}</th>
                      <td className="matrix-route">{s.route}</td>
                      <td className="matrix-result">
                        <span className="matrix-code">{allowed ? '200' : '403'}</span>
                        <span>{note ?? (allowed ? 'Allowed' : 'Denied')}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!showDenied && deniedCount > 0 && (
              <button type="button" className="matrix-more" onClick={revealDenied}>
                Show {deniedCount} denied {deniedCount === 1 ? 'surface' : 'surfaces'}
              </button>
            )}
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
            <Screen shot={shots.case} kind="desktop" route="/console/cases" caption="Case detail and evidence timeline" />
          </Tilt>
          <Tilt className="gallery-item is-desktop">
            <Screen shot={shots.access} kind="desktop" route="/console/access" caption="Role and access governance" />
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
        <p data-reveal>{access.pilot}</p>
        <div className="cta-actions" data-reveal>
          {site.contactEmail ? (
            <a href={'mailto:' + site.contactEmail} className="btn btn-primary btn-lg">
              {access.contact.label}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
          ) : (
            <a href={access.repository.href} className="btn btn-primary btn-lg" target="_blank" rel="noopener noreferrer">
              {access.repository.label}
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
          )}
          <a href={access.signIn.href} className="btn btn-outline-light btn-lg" onClick={onRoute}>
            {access.signIn.label}
          </a>
          <a href={access.tertiary.href} className="nav-text" onClick={onRoute}>
            {access.tertiary.label}
          </a>
        </div>
        {site.contactEmail && (
          <p className="cta-contact" data-reveal>
            {site.contactEmail}
          </p>
        )}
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
          <p className="footer-region">{site.languages}</p>
          {(site.organisation || site.contactEmail) && (
            <p className="footer-contact">
              {site.organisation && <span>{site.organisation}</span>}
              {site.contactEmail && <a href={'mailto:' + site.contactEmail}>{site.contactEmail}</a>}
            </p>
          )}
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
        <Hero />
        <Metrics />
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
