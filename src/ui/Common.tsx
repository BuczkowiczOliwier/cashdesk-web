import { useEffect, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function KPI({ title, value, icon, caption, highlight }: { title: string; value: string; icon: IconName; caption?: ReactNode; highlight?: boolean }) {
  return (
    <div className={`card kpi ${highlight ? 'hi' : ''}`}>
      <div className="kpi-title"><span className="kpi-icon"><Icon name={icon} size={15} /></span>{title}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-caption">{caption}</div>
    </div>
  )
}

export function Empty({ icon, title, message, action }: { icon: IconName; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="big-icon"><Icon name={icon} /></div>
      <h2>{title}</h2>
      <p style={{ maxWidth: 440, margin: '0 auto 16px', lineHeight: 1.5 }}>{message}</p>
      {action}
    </div>
  )
}

export function Modal({ onClose, children, width = 520 }: { onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" style={{ width }} role="dialog" aria-modal="true">{children}</div>
    </div>
  )
}

export function Section({ title, icon, accessory, highlight, children }: { title: string; icon: IconName; accessory?: ReactNode; highlight?: boolean; children: ReactNode }) {
  return (
    <div className={`section ${highlight ? 'highlight' : ''}`}>
      <div className="section-title" style={highlight ? { color: 'var(--overdue)' } : undefined}>
        <Icon name={icon} size={14} />{title}<span className="spacer" />{accessory}
      </div>
      {children}
    </div>
  )
}

/** Progress ring for the daily goal. */
export function Ring({ progress, size = 34 }: { progress: number; size?: number }) {
  const deg = Math.min(1, Math.max(0, progress)) * 360
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: `conic-gradient(var(--brand) 0 ${deg}deg, rgba(127,127,127,.2) ${deg}deg)`, display: 'grid', placeItems: 'center', flex: 'none' }}>
      <div style={{ width: size - 8, height: size - 8, borderRadius: '50%', background: 'var(--card)' }} />
    </div>
  )
}
