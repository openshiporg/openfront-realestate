import { LocalDateTime } from '@/features/platform/showings/components/LocalDateTime'
import { showingTimeText } from '../lib/showing-time'

/** A showing's time in the home's time zone; the viewer's own zone only when the home's is unknown. */
export function ShowingTime({ value, timeZone, options, className }: { value: string | null | undefined; timeZone?: string | null; options: Intl.DateTimeFormatOptions; className?: string }) {
  const text = showingTimeText(value, timeZone, options)
  return text ? <time dateTime={new Date(String(value)).toISOString()} className={className}>{text}</time> : <LocalDateTime value={value} options={options} className={className} />
}
