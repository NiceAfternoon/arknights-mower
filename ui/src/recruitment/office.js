import { countdownText } from './format'

export function officeCurrent(latest, now = Date.now() / 1000) {
  const capacity = Number.isInteger(latest?.capacity) && latest.capacity > 0 ? latest.capacity : 3
  const available =
    Number.isInteger(latest?.available) && latest.available >= 0 && latest.available <= capacity
      ? latest.available
      : null
  const full = available === capacity
  const observedAt = Number.isFinite(latest?.observed_at) ? latest.observed_at : null
  const remaining = Number.isFinite(latest?.remaining_seconds) ? latest.remaining_seconds : null
  const nextAt = Number.isFinite(latest?.next_refresh_at)
    ? latest.next_refresh_at
    : observedAt !== null && remaining !== null
      ? observedAt + remaining
      : null
  const nextText = full
    ? '使用后继续恢复'
    : nextAt === null
      ? '—'
      : nextAt <= now
        ? '预计已恢复'
        : countdownText(nextAt - now)
  const office =
    latest?.source === 'office' || Number.isFinite(latest?.progress_percent)
      ? latest
      : latest?.office_observation
  const progress =
    Number.isFinite(office?.progress_percent) &&
    office.progress_percent >= 0 &&
    office.progress_percent <= 100
      ? office.progress_percent
      : null
  return {
    available,
    capacity,
    full,
    observedAt,
    nextAt,
    nextText,
    progress,
    progressObservedAt: progress === null ? null : office.observed_at
  }
}
