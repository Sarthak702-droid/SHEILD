import {useEffect, useState, type RefObject} from 'react';
import {Check, CheckCircle2, ClipboardCheck, HardDrive, LockKeyhole, RefreshCw, ShieldCheck} from 'lucide-react';
import {db, readMeta} from './offline';
import {t} from './i18n';

const stamp = (value: string) => new Date(value).toLocaleString('en-IN', {dateStyle: 'medium', timeStyle: 'short'});

/** Local evidence only: preparation never represents a current server login. */
export function FieldReadiness({
  owner,
  ready,
  tick,
  showTasks = true,
  onPrepare,
}: {
  owner: string;
  ready: boolean;
  tick: number;
  showTasks?: boolean;
  onPrepare: () => Promise<void>;
}) {
  const [state, setState] = useState<{
    oldest?: string;
    last?: string;
    until?: number;
    tasks: number;
    free?: number;
    persistent?: boolean;
  }>({tasks: 0});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [operations, last, actor, tasks, estimate, persistent] = await Promise.all([
          db.outbox.where('owner').equals(owner).sortBy('created_at'),
          readMeta('last-sync:' + owner),
          readMeta('actor'),
          db.tasks.where('owner').equals(owner).count(),
          navigator.storage?.estimate?.().catch(() => undefined),
          navigator.storage?.persisted?.().catch(() => undefined),
        ]);
        if (active) {
          setState({
            oldest: operations[0]?.created_at,
            last,
            until: actor?.id === owner ? actor.offline_until : undefined,
            tasks,
            free:
              estimate?.quota !== undefined && estimate?.usage !== undefined
                ? Math.max(0, estimate.quota - estimate.usage)
                : undefined,
            persistent,
          });
          setError('');
        }
      } catch {
        if (active) setError(t('ready.storageError'));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [owner, tick]);

  return (
    <div className="field-preparation">
      <div className="field-preparation-overview">
        <details className="field-checklist">
          <summary>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{t('ready.title')}</span>
            <span className={'tag ' + (ready ? 'complete' : 'attention')}>
              {ready ? t('ready.prepared') : t('ready.needed')}
            </span>
          </summary>
          <div className="readiness-body">
            {error && <p role="alert">{error}</p>}
            <dl className="readiness-facts">
              <div>
                <dt>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {t('ready.shell')}
                </dt>
                <dd>{ready ? t('ready.shellOk') : t('ready.shellNo')}</dd>
              </div>
              <div>
                <dt>
                  <LockKeyhole size={16} aria-hidden="true" />
                  {t('ready.window')}
                </dt>
                <dd>
                  {t('ready.windowText', {
                    window:
                      state.until && state.until > Date.now()
                        ? t('ready.until', {when: stamp(new Date(state.until).toISOString())})
                        : t('ready.renew'),
                  })}
                </dd>
              </div>
              {showTasks && (
                <div>
                  <dt>
                    <ClipboardCheck size={16} aria-hidden="true" />
                    {t('ready.tasks')}
                  </dt>
                  <dd>{t('ready.tasksCount', {n: state.tasks})}</dd>
                </div>
              )}
              <div>
                <dt>
                  <HardDrive size={16} aria-hidden="true" />
                  {t('ready.storage')}
                </dt>
                <dd>
                  {state.free !== undefined
                    ? t('ready.headroom', {mb: Math.floor(state.free / 1048576).toLocaleString('en-IN')})
                    : t('ready.estimateNo')}{' '}
                  ·{' '}
                  {state.persistent === true
                    ? t('ready.persistYes')
                    : state.persistent === false
                      ? t('ready.persistNo')
                      : t('ready.persistUnknown')}
                </dd>
              </div>
            </dl>
            <div className="sync-freshness">
              <span>{t('sync.last', {when: state.last ? stamp(state.last) : t('common.notYet')})}</span>
              <span>{t('sync.oldest', {when: state.oldest ? stamp(state.oldest) : t('common.none')})}</span>
            </div>
            <p className="small">{t('ready.loss')}</p>
          </div>
        </details>
        <button
          type="button"
          className="button field-prepare-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onPrepare();
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {busy ? t('action.preparing') : t('ready.prepare')}
        </button>
      </div>
    </div>
  );
}

const phases = ['Received', 'Human review', 'Inspection', 'Action', 'Closure review'];
const current: Record<string, number> = {
  received: 0,
  under_review: 1,
  needs_information: 1,
  assigned: 2,
  inspected: 2,
  mitigation_pending: 3,
  closure_review: 4,
  closed: 4,
};
export function CaseJourney({status}: {status: string}) {
  // Unsupported is a disposition, not evidence that inspection/action occurred.
  if (status === 'unsupported')
    return (
      <div className="case-journey-note">
        Review recorded an unsupported disposition. The original observation and history are retained.
      </div>
    );
  const index = current[status];
  if (index === undefined) return null;
  return (
    <ol className="case-journey" aria-label="Current case stage">
      {phases.map((phase, i) => (
        <li key={phase} className={i === index ? 'current' : ''} aria-current={i === index ? 'step' : undefined}>
          <span className="journey-marker">
            {i === index && status === 'closed' ? <Check size={14} /> : i + 1}
          </span>
          <span>
            {phase}
            {i === index && status === 'closed' ? ' · closed' : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Routing and logout consult the same guard as closing the tab. */
export function mayLeavePage() {
  return window.dispatchEvent(new Event('shield:before-navigate', {cancelable: true}));
}
export function commitLeavingPage() {
  window.dispatchEvent(new Event('shield:leaving'));
}
export function useUnsavedWork(unsaved: RefObject<boolean>) {
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (unsaved.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const navigate = (event: Event) => {
      if (!unsaved.current) return;
      if (
        !window.confirm(t('confirm.unsaved'))
      )
        event.preventDefault();
    };
    const leaving = () => {
      unsaved.current = false;
    };
    window.addEventListener('shield:leaving', leaving);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('shield:before-navigate', navigate);
    return () => {
      window.removeEventListener('shield:leaving', leaving);
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('shield:before-navigate', navigate);
    };
  }, [unsaved]);
}
