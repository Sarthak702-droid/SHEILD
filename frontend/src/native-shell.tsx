/* Android app chrome: a one-row app bar, bottom tabs, the account sheet and the home screen.
   The website keeps its own header and navigation; nothing here renders outside the native build. */
import {type ReactNode, useEffect, useRef, useState} from 'react';
import {
  Camera,
  ChevronRight,
  ClipboardCheck,
  FilePlus2,
  FileText,
  CircleHelp,
  House,
  Image as ImageIcon,
  ListChecks,
  LockKeyhole,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {User} from './api';
import {Mark} from './brand';
import {statusText, t} from './i18n';
import {db, type Draft} from './offline';
import {roleLabels} from './permissions';

type Go = (path: string) => void;

const initials = (name: string) =>
  name
    .split(/[\s·.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('') || 'S';

export function NativeAppBar({
  site,
  user,
  online,
  pending,
  go,
  onMenu,
}: {
  site: string;
  user: User;
  online: boolean;
  pending: number;
  go: Go;
  onMenu: () => void;
}) {
  return (
    <header className="nbar">
      <button type="button" className="nbar-brand" onClick={() => go('/dashboard')} aria-label={t('nav.home')}>
        <Mark size={28} />
        <span>
          <strong>SHIELD</strong>
          <small>{site}</small>
        </span>
      </button>
      <button
        type="button"
        className={'nbar-status' + (online ? '' : ' offline') + (pending ? ' waiting' : '')}
        onClick={() => go('/app/sync')}
      >
        <i aria-hidden="true" />
        {online ? t('shell.connected') : t('shell.offline')}
        {pending > 0 && <b>{pending}</b>}
        <span className="sr-only"> · {t('shell.pending', {n: pending})}</span>
      </button>
      <button type="button" className="nbar-account" onClick={onMenu} aria-label={t('menu.title')} aria-haspopup="dialog">
        {initials(user.display_name)}
      </button>
    </header>
  );
}

export function NativeTabs({
  path,
  go,
  pending,
  canReport,
  hasTasks,
}: {
  path: string;
  go: Go;
  pending: number;
  canReport: boolean;
  hasTasks: boolean;
}) {
  const tabs = [
    {to: '/dashboard', label: t('nav.home'), icon: <House size={22} aria-hidden="true" />, on: path === '/dashboard'},
    hasTasks && {to: '/app/tasks', label: t('tasks.title'), icon: <ListChecks size={22} aria-hidden="true" />, on: path.startsWith('/app/tasks')},
    canReport && {to: '/app/report', label: t('nav.report'), icon: <FilePlus2 size={22} aria-hidden="true" />, on: path === '/app/report'},
    {to: '/app/reports', label: t('nav.reports'), icon: <FileText size={22} aria-hidden="true" />, on: path.startsWith('/app/reports')},
    {to: '/app/sync', label: t('nav.sync'), icon: <RefreshCw size={22} aria-hidden="true" />, on: path === '/app/sync', badge: pending},
  ].filter(Boolean) as {to: string; label: string; icon: ReactNode; on: boolean; badge?: number}[];
  return (
    <nav className="ntabs" aria-label={t('nav.field')}>
      {tabs.map((tab) => (
        <a
          key={tab.to}
          href={tab.to}
          aria-current={tab.on ? 'page' : undefined}
          onClick={(event) => {
            event.preventDefault();
            go(tab.to);
          }}
        >
          <span className="ntabs-icon">
            {tab.icon}
            {tab.badge ? <b>{tab.badge}</b> : null}
          </span>
          <span>{tab.label}</span>
        </a>
      ))}
    </nav>
  );
}

/** Account sheet. Android back closes it: opening adds a history entry and closing takes it back. */
export function NativeMenu({
  user,
  site,
  go,
  language,
  onSignOut,
  onClose,
}: {
  user: User;
  site: string;
  go: Go;
  language: ReactNode;
  onSignOut: () => void;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  useEffect(() => {
    history.pushState({sheet: true}, '', location.href);
    const back = () => {
      closing.current = true;
      onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') history.back();
    };
    addEventListener('popstate', back);
    addEventListener('keydown', key);
    sheet.current?.focus();
    return () => {
      removeEventListener('popstate', back);
      removeEventListener('keydown', key);
    };
  }, []);
  const close = () => history.back();
  // Leave the sheet's history entry first, then act, so a destination never sits on top of it.
  const leave = (action: () => void) => {
    const run = () => {
      removeEventListener('popstate', run);
      action();
    };
    addEventListener('popstate', run);
    history.back();
  };
  const roles = [...new Set(user.memberships.map((m) => roleLabels[m.role] || m.role))].join(', ');
  return (
    <div className="nsheet-wrap">
      <button type="button" className="nsheet-scrim" aria-label={t('menu.close')} onClick={close} />
      <div className="nsheet" role="dialog" aria-modal="true" aria-label={t('menu.title')} tabIndex={-1} ref={sheet}>
        <div className="nsheet-grip" aria-hidden="true" />
        <div className="nsheet-head">
          <span className="nsheet-avatar" aria-hidden="true">
            {initials(user.display_name)}
          </span>
          <div>
            <strong>{user.display_name}</strong>
            <small>{user.identifier}</small>
            <small>{[roles, site].filter(Boolean).join(' · ')}</small>
          </div>
          <button type="button" className="nsheet-close" onClick={close} aria-label={t('menu.close')}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="nsheet-rows">
          <button type="button" onClick={() => leave(() => go('/account/security'))}>
            <LockKeyhole size={20} aria-hidden="true" />
            <span>{t('shell.accountSecurity')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => leave(() => go('/help'))}>
            <CircleHelp size={20} aria-hidden="true" />
            <span>{t('footer.help')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => leave(() => go('/privacy'))}>
            <ShieldCheck size={20} aria-hidden="true" />
            <span>{t('footer.privacy')}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <div className="nsheet-language">
            <span>{t('menu.language')}</span>
            {language}
          </div>
        </div>
        <button type="button" className="nsheet-signout" onClick={() => leave(onSignOut)}>
          <LogOut size={20} aria-hidden="true" />
          {t('shell.signOut')}
        </button>
      </div>
    </div>
  );
}

const when = (value: string) => new Date(value).toLocaleString('en-IN', {dateStyle: 'medium', timeStyle: 'short'});

/** Home: the next action first, then what is waiting on this phone. Every figure is local data. */
export function NativeHome({
  user,
  go,
  pending,
  online,
  tick,
  canReport,
  hasTasks,
  readiness,
}: {
  user: User;
  go: Go;
  pending: number;
  online: boolean;
  tick: number;
  canReport: boolean;
  hasTasks: boolean;
  readiness: ReactNode;
}) {
  const [recent, setRecent] = useState<Draft[]>([]);
  const [reports, setReports] = useState(0);
  const [tasks, setTasks] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([
      db.drafts.where('owner').equals(user.id).reverse().sortBy('created_at'),
      db.tasks.where('owner').equals(user.id).count(),
    ])
      .then(([drafts, count]) => {
        if (!active) return;
        setRecent(drafts.slice(0, 3));
        setReports(drafts.length);
        setTasks(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user.id, tick]);
  useEffect(() => {
    document.title = t('nav.home') + ' | SHIELD';
  }, []);
  const first = user.display_name.split(/[\s·]+/)[0] || user.display_name;
  return (
    <div className="nhome">
      <div className="nhome-hello">
        <h1>{t('home.hello', {name: first})}</h1>
        <p>{[...new Set(user.memberships.map((m) => roleLabels[m.role] || m.role))].join(', ')}</p>
      </div>

      {hasTasks ? (
        <button type="button" className="nhome-action" onClick={() => go('/app/tasks')}>
          <span className="nhome-action-icon">
            <ClipboardCheck size={26} aria-hidden="true" />
          </span>
          <span>
            <strong>{t('tasks.title')}</strong>
            <small>{t('ready.tasksCount', {n: tasks})}</small>
          </span>
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      ) : null}
      {canReport ? (
        <button type="button" className={'nhome-action' + (hasTasks ? ' quiet' : '')} onClick={() => go('/app/report')}>
          <span className="nhome-action-icon">
            <Camera size={26} aria-hidden="true" />
          </span>
          <span>
            <strong>{t('report.title')}</strong>
            <small>{t('home.reportText')}</small>
          </span>
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      ) : null}

      <div className="nhome-stats">
        <button type="button" onClick={() => go('/app/sync')}>
          <small>{t('home.toSend')}</small>
          <strong className={pending ? 'waiting' : ''}>{pending}</strong>
          <span>{pending ? (online ? t('nav.sync') : t('shell.offline')) : t('home.allSent')}</span>
        </button>
        <button type="button" onClick={() => go('/app/reports')}>
          <small>{t('nav.reports')}</small>
          <strong>{reports}</strong>
          <span>{t('home.onPhone')}</span>
        </button>
      </div>

      {readiness}

      <section className="nhome-recent" aria-labelledby="nhome-recent-title">
        <div className="nhome-section-head">
          <h2 id="nhome-recent-title">{t('home.recent')}</h2>
          {recent.length > 0 && (
            <button type="button" onClick={() => go('/app/reports')}>
              {t('home.seeAll')}
            </button>
          )}
        </div>
        {recent.length ? (
          <ul>
            {recent.map((draft) => (
              <li key={draft.id}>
                <button type="button" onClick={() => go('/app/reports/' + draft.id)}>
                  <span className="nhome-recent-icon">
                    <FileText size={20} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{draft.landmark_text || t('reports.gpsOnly')}</strong>
                    <small>{when(draft.observed_at)}</small>
                  </span>
                  <span className="tag">{statusText(draft.state)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="nhome-empty">{t('reports.emptyText')}</p>
        )}
      </section>
    </div>
  );
}

/** Camera and gallery as two tap targets; the file inputs stay real inputs, visually hidden. */
export function PhotoSources({
  onCamera,
  onGallery,
  disabled,
}: {
  onCamera: (files: FileList | null) => void;
  onGallery: (files: FileList | null) => void;
  disabled?: boolean;
}) {
  return (
    <div className="nphoto">
      <label className={disabled ? 'disabled' : ''}>
        <Camera size={26} aria-hidden="true" />
        <span>{t('capture.camera')}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={disabled}
          onChange={(event) => {
            onCamera(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
      <label className={disabled ? 'disabled' : ''}>
        <ImageIcon size={26} aria-hidden="true" />
        <span>{t('capture.gallery')}</span>
        <input
          type="file"
          accept="image/jpeg,image/png"
          multiple
          disabled={disabled}
          onChange={(event) => {
            onGallery(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
    </div>
  );
}
