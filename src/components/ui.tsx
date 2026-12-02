import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import type { AgentRuntime } from '../../shared/types';
import { AGENT_MAP, CEO_PALETTE, type AgentId } from '../../shared/agents';

/** Smooth 24×24 stroked icon set. */
const ICON_PATHS: Record<string, string> = {
  dashboard: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  office: 'M4 20V6l8-3 8 3v14M9 20v-5h6v5M8 9h1.2M14.8 9H16M8 12.4h1.2M14.8 12.4H16',
  command: 'M4 5.5h16v13H4zM8 10l3 2.5L8 15M13 15h3.5',
  chat: 'M5 4.8h14v10.4H9.2L5 19z',
  agents: 'M9.2 11.4a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM3 20c0-3.2 2.8-5.3 6.2-5.3S15.4 16.8 15.4 20M17.4 8.6a2.6 2.6 0 100-5.2M17.4 19.8c0-2.7-1-4.6-2.8-5.6',
  tasks: 'M4 6.5l1.8 1.8L9 5M4 16l1.8 1.8L9 14.5M12 7.4h8M12 17h8',
  archive: 'M3.2 7.6L5 4h14l1.8 3.6v11.2H3.2zM3.2 7.6h17.6M9.4 11.4h5.2',
  activity: 'M3 12h4l2.2-6.4L12 18.4l2.2-6.4H21',
  meeting: 'M3.6 9.2h16.8v3.4H3.6zM6 12.6V20M18 12.6V20M7.4 5.6a2.2 2.2 0 104.4 0 2.2 2.2 0 00-4.4 0zM14.4 5.2a1.9 1.9 0 103.8 0 1.9 1.9 0 00-3.8 0z',
  ai: 'M8 8h8v8H8zM12 3.2v3M12 17.8v3M3.2 12h3M17.8 12h3M6 6l1.8 1.8M18 6l-1.8 1.8M6 18l1.8-1.8M18 18l-1.8-1.8',
  settings: 'M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7',
  bell: 'M6.2 16.4V11a5.8 5.8 0 1111.6 0v5.4l1.8 2H4.4zM9.6 21h4.8',
  close: 'M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6',
  send: 'M3.4 12L20.6 4l-7.2 16.4-2.6-6.4zM10.8 14l4.4-4.4',
  play: 'M8.4 5.4l10.4 6.6-10.4 6.6z',
  pause: 'M9.2 5.4v13.2M14.8 5.4v13.2',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20.2 12a8.2 8.2 0 11-2.4-5.8M20.2 4.2v5h-5',
  arrow: 'M12 4.4v15.2M6 13.6l6 6 6-6',
};

export function Icon({
  name,
  size = 16,
  color = 'currentColor',
  strokeWidth = 1.7,
}: {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const d = ICON_PATHS[name] ?? ICON_PATHS.dashboard;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flex: '0 0 auto' }}
    >
      <path d={d} />
    </svg>
  );
}


export function Logo({ compact = false }: { compact?: boolean }) {
  const gid = `logo-grad-${useId().replace(/[:]/g, '')}`;
  return (
    <div className={`logo ${compact ? 'logo--compact' : ''}`}>
      <div className="logo-mark">
        <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4cf0ff" />
              <stop offset="100%" stopColor="#a06bff" />
            </linearGradient>
          </defs>
          <path
            d="M11 25V8h8.4a6 6 0 010 12H11"
            fill="none"
            stroke={`url(#${gid})`}
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="logo-text">
          <strong>PANGID</strong>
          <span>CORPORATION</span>
        </div>
      )}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = '',
  flush = false,
  style,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
  style?: CSSProperties;
}) {
  return (
    <section className={`panel ${className}`} style={style}>
      {(title || actions) && (
        <header className="panel-head">
          <div>
            {title && <h2 className="panel-title">{title}</h2>}
            {subtitle && <p className="panel-sub">{subtitle}</p>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </header>
      )}
      <div className={flush ? 'panel-body panel-body--flush' : 'panel-body'}>{children}</div>
    </section>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  type = 'button',
  icon,
  title,
  className = '',
}: {
  children?: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'soft';
  disabled?: boolean;
  type?: 'button' | 'submit';
  icon?: string;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type={type}
      className={`btn btn--${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {icon && <Icon name={icon} size={13} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warn' | 'danger' | 'info' | 'violet';
}) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export const STATUS_META: Record<AgentRuntime['status'], { label: string; tone: string }> = {
  idle: { label: 'Idle', tone: '#5b6a82' },
  working: { label: 'Working', tone: '#3ef2a4' },
  reviewing: { label: 'Reviewing', tone: '#38e8ff' },
  thinking: { label: 'Thinking', tone: '#ffd24a' },
  talking: { label: 'Talking', tone: '#b479ff' },
  resting: { label: 'Resting', tone: '#8bf0c6' },
  completed: { label: 'Completed', tone: '#7c8cff' },
  failed: { label: 'Failed', tone: '#ff5c6e' },
};

export function StatusDot({ status }: { status: AgentRuntime['status'] }) {
  const meta = STATUS_META[status] ?? STATUS_META.idle;
  return <span className="status-dot" style={{ background: meta.tone, boxShadow: `0 0 8px ${meta.tone}` }} />;
}

export function CharacterPortrait({
  agentId,
  isCeo = false,
  size = 64,
  outfit = 'polo',
}: {
  agentId?: AgentId;
  isCeo?: boolean;
  size?: number;
  outfit?: 'polo' | 'hoodie';
}) {
  const uid = useId().replace(/[:]/g, '');
  const def = agentId ? AGENT_MAP[agentId] : null;
  const pal = !def || isCeo ? CEO_PALETTE : def.palette;
  const accent = !def || isCeo ? '#38e8ff' : def.color;
  const glasses = !isCeo && !!def?.glasses;
  const headphones = !isCeo && !!def?.headphones;
  const pony = !isCeo && (def?.hair === 'ponytail' || def?.hair === 'bun');
  const bgId = `por-bg-${uid}`;
  const clipId = `por-clip-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className="portrait portrait--smooth"
      role="img"
      aria-label={def?.name ?? 'PANGID'}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.42" />
          <stop offset="52%" stopColor="#0b1220" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#070b12" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect width="64" height="64" rx="14" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="14" fill="#080d15" />
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill={`url(#${bgId})`} />

        {pony && <circle cx="48" cy="32" r="6" fill={pal.hair} />}

        <path d="M7 64c1-12 11-19 25-19s24 7 25 19z" fill={pal.top} />
        <path d="M26 45h12v6c0 3-2.7 5-6 5s-6-2-6-5z" fill={pal.skinDark} />
        <rect x="28.5" y="39" width="7" height="8" rx="3" fill={pal.skinDark} />

        <ellipse cx="32" cy="28.5" rx="12" ry="13" fill={pal.skin} />
        {isCeo ? (
          <>
            {/* low taper fade — short sides, thick textured top */}
            <path
              d="M20.2 31.2c-.5-9 4.4-15 11.8-15s12.3 6 11.8 15c-1.2-.3-2.4-1-3.4-2.2-.9-3.7-2.7-6-5.1-7.2-1.6 1.3-3.7 2-5.9 2-2.4 0-4.6.7-6.4 2.2-1.4-.4-2.4-1-2.8-1.8z"
              fill={pal.hairDark}
            />
            <path
              d="M21.8 27.4c1-5.8 4.8-10 10.2-10 5.6 0 9.4 4.1 10.2 10.1-2.6-2.4-6-3.8-10.2-3.8-4.3 0-7.7 1.3-10.2 3.9z"
              fill={pal.hair}
            />
            <path
              d="M22.4 25.6c1.6-3.6 4.9-5.6 9.4-5.6 4.6 0 7.9 2 9.5 5.7-2.4-1.7-5.6-2.6-9.5-2.6-3.8 0-6.9.9-9.4 2.5z"
              fill={pal.hairDark}
              opacity="0.55"
            />
            <path d="M36.6 18.6c2.8 1.4 4.6 4.2 5.1 8.2" stroke={pal.hairDark} strokeWidth="0.9" fill="none" strokeLinecap="round" />
            <path d="M20.3 28.6c-.2-2.3.4-4 1.4-5.1M43.7 28.6c.2-2.3-.4-4-1.4-5.1" stroke={pal.hairDark} strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
          </>
        ) : (
          <>
            <path d="M20 27.5c0-8.6 5.4-13.5 12-13.5s12 4.9 12 13.5c0-2.6-1.6-4-4-4.6-2-.5-3.4.6-5.4.6-3.2 0-5.2-1.6-7-.6-2.4 1.3-4.4 2-5.6 4.6z" fill={pal.hair} />
            <path d="M20.5 26.5c1.6-7 6.4-10.5 12-10.5 5.4 0 9.6 3.2 11.4 9.2-3-2.6-7-4-11.4-4-4.6 0-8.6 1.6-12 5.3z" fill={pal.hairDark ?? pal.hair} opacity="0.75" />
          </>
        )}

        <ellipse cx="27.2" cy="29.6" rx="1.5" ry="2.1" fill="#0f1620" />
        <ellipse cx="36.8" cy="29.6" rx="1.5" ry="2.1" fill="#0f1620" />
        <path d="M29.5 35c1.6 1 3.4 1 5 0" stroke={pal.skinDark} strokeWidth="1.2" fill="none" strokeLinecap="round" />

        {glasses && (
          <>
            <rect x="21.5" y="26" width="9" height="7" rx="3" fill="none" stroke="#0d1520" strokeWidth="1.5" />
            <rect x="33.5" y="26" width="9" height="7" rx="3" fill="none" stroke="#0d1520" strokeWidth="1.5" />
            <path d="M30.5 29.5h3" stroke="#0d1520" strokeWidth="1.5" />
          </>
        )}

        {isCeo ? (
          outfit === 'polo' ? (
            <>
              {/* black polo collar + placket */}
              <path d="M25 44.8 31 47l-2.4 4.6-4.8-4.4z" fill="#24242d" />
              <path d="M39 44.8 33 47l2.4 4.6 4.8-4.4z" fill="#24242d" />
              <path d="M30.8 47.4h2.4v9.4h-2.4z" fill="#1d1d25" />
              <circle cx="32" cy="50" r="0.65" fill="#c9ced8" />
              <circle cx="32" cy="52.4" r="0.65" fill="#c9ced8" />
              <path d="M24 45.6 28.6 47" stroke="#3a3a45" strokeWidth="0.7" />
              <path d="M40 45.6 35.4 47" stroke="#3a3a45" strokeWidth="0.7" />
            </>
          ) : (
            <>
              {/* oversized hoodie: hood, strings, kangaroo pocket */}
              <path d="M22.5 45.5c2.4-4 5.7-6 9.5-6s7.1 2 9.5 6c-2.8 2.2-6 3.4-9.5 3.4s-6.7-1.2-9.5-3.4z" fill="#1a1a21" />
              <path d="M24.5 46.5c2-2.6 4.5-3.8 7.5-3.8s5.5 1.2 7.5 3.8c-2.3 1.4-4.8 2-7.5 2s-5.2-.6-7.5-2z" fill="#0c0c10" />
              <path d="M29.4 48.6v9M34.6 48.6v9" stroke="#d9dbe2" strokeWidth="0.9" strokeLinecap="round" />
              <path d="M24 57c2.5-1.6 5.2-2.4 8-2.4s5.5.8 8 2.4" stroke="#000" strokeOpacity="0.35" strokeWidth="1" fill="none" />
            </>
          )
        ) : (
          <>
            <path d="M30 47.5v16" stroke={accent} strokeWidth="1.6" opacity="0.85" />
            <path d="M22 52c5 3 15 3 20 0" stroke={accent} strokeWidth="1.4" opacity="0.5" fill="none" />
          </>
        )}

        {headphones && (
          <>
            <path d="M18.5 38c4 4 23 4 27 0" stroke={accent} strokeWidth="3" fill="none" strokeLinecap="round" />
            <circle cx="17.5" cy="37" r="3.4" fill={pal.topDark} stroke={accent} strokeWidth="1.3" />
            <circle cx="46.5" cy="37" r="3.4" fill={pal.topDark} stroke={accent} strokeWidth="1.3" />
          </>
        )}

        <path d="M20 60c4-8 22-8 26 0" stroke="rgba(255,255,255,0.16)" strokeWidth="1" fill="none" />
      </g>
      <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="rgba(255,255,255,0.08)" />
    </svg>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={onClose} role="presentation">
      <div
        className={`modal ${wide ? 'modal--wide' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <Icon name="close" size={12} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <div className="empty-mark">◫</div>
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
    </div>
  );
}

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${keyPrefix}-b${i}`}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={`${keyPrefix}-c${i}`}>{part.slice(1, -1)}</code>;
    }
    return <span key={`${keyPrefix}-t${i}`}>{part}</span>;
  });
}

/** Lightweight Markdown renderer (headings, lists, code fences, bold, inline code). */
export function Markdown({ text }: { text: string }) {
  const segments = text.split(/```/);
  return (
    <div className="markdown">
      {segments.map((segment, si) => {
        if (si % 2 === 1) {
          const lines = segment.replace(/^[a-zA-Z0-9]+\n/, '').split('\n');
          return (
            <pre key={`code-${si}`} className="code-block">
              <code>{lines.join('\n').trim()}</code>
            </pre>
          );
        }
        const lines = segment.split('\n');
        const blocks: ReactNode[] = [];
        let list: { ordered: boolean; items: string[] } | null = null;
        const flushList = () => {
          if (!list) return;
          const Tag = list.ordered ? 'ol' : 'ul';
          blocks.push(
            <Tag key={`list-${blocks.length}`}>
              {list.items.map((item, i) => (
                <li key={i}>{inline(item, `l${si}-${blocks.length}-${i}`)}</li>
              ))}
            </Tag>,
          );
          list = null;
        };
        let li = 0;
        while (li < lines.length) {
          const raw = lines[li];
          const line = raw.trimEnd();
          const trimmed = line.trim();
          if (!trimmed) {
            flushList();
            li++;
            continue;
          }
          // Markdown tables: consecutive lines starting with |
          if (trimmed.startsWith('|')) {
            flushList();
            const tableLines: string[] = [];
            while (li < lines.length && lines[li].trim().startsWith('|')) {
              tableLines.push(lines[li].trim());
              li++;
            }
            const rows = tableLines.map((l) =>
              l
                .replace(/^\|/, '')
                .replace(/\|$/, '')
                .split('|')
                .map((c) => c.trim()),
            );
            let header = rows[0];
            let body = rows.slice(1);
            if (body.length && body[0].every((c) => /^[-: ]+$/.test(c))) {
              body = body.slice(1);
            }
            blocks.push(
              <div key={`tbl-${si}-${li}`} className="md-table-wrap">
                <table className="md-table">
                  <thead>
                    <tr>
                      {header.map((h, hi) => (
                        <th key={hi}>{inline(h, `th-${si}-${li}-${hi}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {body.map((r, ri) => (
                      <tr key={ri}>
                        {r.map((c, ci) => (
                          <td key={ci}>{inline(c, `td-${si}-${li}-${ri}-${ci}`)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>,
            );
            continue;
          }
          const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
          if (heading) {
            flushList();
            const level = Math.min(4, heading[1].length + 1);
            const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5';
            blocks.push(<Tag key={`h-${si}-${li}`}>{inline(heading[2], `h${si}-${li}`)}</Tag>);
            li++;
            continue;
          }
          const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
          if (bullet) {
            if (!list || list.ordered) flushList();
            if (!list) list = { ordered: false, items: [] };
            list.items.push(bullet[1]);
            li++;
            continue;
          }
          const ordered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
          if (ordered) {
            if (!list || !list.ordered) flushList();
            if (!list) list = { ordered: true, items: [] };
            list.items.push(ordered[1]);
            li++;
            continue;
          }
          if (/^>\s?/.test(trimmed)) {
            flushList();
            blocks.push(
              <blockquote key={`q-${si}-${li}`}>{inline(trimmed.replace(/^>\s?/, ''), `q${si}-${li}`)}</blockquote>,
            );
            li++;
            continue;
          }
          flushList();
          blocks.push(<p key={`p-${si}-${li}`}>{inline(trimmed, `p${si}-${li}`)}</p>);
          li++;
        }
        flushList();
        return <div key={`seg-${si}`}>{blocks}</div>;
      })}
    </div>
  );
}

export function timeAgo(iso: string | null): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Math.max(0, Date.now() - then);
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s lalu`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}j lalu`;
  const d = Math.floor(h / 24);
  return `${d}h lalu`;
}

export function formatClock(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
