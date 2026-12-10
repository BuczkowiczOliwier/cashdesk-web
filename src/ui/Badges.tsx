import type { Engagement, PipelineStage } from '../domain/model'
import { ENGAGEMENT_BADGE, STAGE_INFO } from '../domain/model'
import { daysBetween } from '../lib/dates'
import { capitalize, format } from '../lib/format'
import { Icon, type IconName } from './Icon'

export function Tinted({ text, color, icon, title }: { text: string; color: string; icon?: IconName; title?: string }) {
  return (
    <span className="badge" title={title} style={{ color, background: `color-mix(in srgb, ${color} 13%, transparent)` }}>
      {icon ? <Icon name={icon} size={11} /> : <span className="dot" />}
      {text}
    </span>
  )
}

export const StageBadge = ({ stage }: { stage: PipelineStage }) => <Tinted text={STAGE_INFO[stage].title} color={STAGE_INFO[stage].color} />

export const ENGAGEMENT_COLOR: Record<Engagement, string> = { prospect: 'var(--upcoming)', realization: 'var(--stage-progress)', care: 'var(--stage-done)' }

/** „REALIZACJA” / „OPIEKA” capsule shown next to the client everywhere. Nothing for prospects. */
export function EngagementBadge({ engagement }: { engagement: Engagement }) {
  if (engagement === 'prospect') return null
  const color = ENGAGEMENT_COLOR[engagement]
  return (
    <span className="eng-badge" style={{ color, background: `color-mix(in srgb, ${color} 13%, transparent)`, boxShadow: `inset 0 0 0 0.5px ${color}` }}>
      {ENGAGEMENT_BADGE[engagement]}
    </span>
  )
}

/** Next-step date: red when overdue, orange for today. */
export function DateBadge({ date, now = new Date() }: { date: Date; now?: Date }) {
  const days = daysBetween(now, date)
  const color = days < 0 ? 'var(--overdue)' : days === 0 ? 'var(--today)' : 'var(--upcoming)'
  return <Tinted text={format.relativeDay(date, now)} color={color} icon="calendar" title={`${capitalize(format.longDate(date))} · ${format.daysDistance(date, now)}`} />
}

const AVATAR_COLORS = ['#C2410C', '#7C3AED', '#0369A1', '#B45309', '#047857', '#BE123C', '#1D4ED8', '#4D7C0F', '#9333EA', '#0E7490']

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 9973
  const color = AVATAR_COLORS[hash % AVATAR_COLORS.length]
  const initials = name.replace(/[„”"]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'
  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, color, background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
      {initials}
    </div>
  )
}
