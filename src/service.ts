import type { RestaurantSettings } from './types/restaurant';
export function accepting(s: RestaurantSettings, now = Date.now()) {
  if (s.serviceMode === 'closed' || (s.pauseUntil || 0) > now) return false;
  if (s.serviceMode !== 'auto') return true;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (t: string) => time.find((p) => p.type === t)!.value;
  const i = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part('weekday'));
  const minute = Number(part('hour')) * 60 + Number(part('minute'));
  return [0, 1].some((offset) => {
    const key = (['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const)[(i + 7 - offset) % 7];
    const value = s.hoursSchedule?.[key] || '';
    if (/^24\s*h(oras)?$/i.test(value.trim())) return !offset;
    return Array.from(value.matchAll(/(\d{1,2}):(\d{2})\s*(?:[-–—]|às)\s*(\d{1,2}):(\d{2})/gi)).some((m) => {
      const [a, b, c, d] = m.slice(1).map(Number);
      if (a > 23 || b > 59 || c > 24 || d > 59 || (c === 24 && d)) return false;
      const start = a * 60 + b,
        end = c * 60 + d;
      return end > start
        ? !offset && minute >= start && minute < end
        : end < start && (offset ? minute < end : minute >= start);
    });
  });
}
