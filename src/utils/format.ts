import { HoursSchedule } from '../types/restaurant';

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function generateOrderCode(): { orderNsu: string; orderNumber: string } {
  const num = Math.floor(1000 + Math.random() * 9000);
  const ts = Date.now().toString(36).toUpperCase();
  return {
    orderNsu: `PED_${ts}_${num}`,
    orderNumber: `#${num}`,
  };
}

export function getBeloHorizonteOpenStatus(schedule?: HoursSchedule): {
  isOpen: boolean;
  label: string;
  todayHours: string;
} {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Thu';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || 12);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const currentMinutes = hour * 60 + minute;

    const mapDay: Record<string, keyof HoursSchedule> = {
      Mon: 'seg',
      Tue: 'ter',
      Wed: 'qua',
      Thu: 'qui',
      Fri: 'sex',
      Sat: 'sab',
      Sun: 'dom',
    };

    const key = mapDay[weekday] || 'qui';
    const todayHours = schedule?.[key] || '11:00 – 23:00';
    if (!todayHours || /fechado/i.test(todayHours)) {
      return { isOpen: false, label: 'Fechado hoje', todayHours: todayHours || 'Fechado' };
    }

    const match = todayHours.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (!match) {
      return { isOpen: true, label: 'Consulte o horário', todayHours };
    }

    const startMin = Number(match[1]) * 60 + Number(match[2]);
    let endMin = Number(match[3]) * 60 + Number(match[4]);
    if (endMin === 0) endMin = 24 * 60;

    const isOpen = currentMinutes >= startMin && currentMinutes < endMin;
    return {
      isOpen,
      label: isOpen ? 'Aberto agora' : `Abre às ${match[1]}:${match[2]}`,
      todayHours,
    };
  } catch {
    return { isOpen: true, label: 'Aberto hoje', todayHours: '11:00 – 23:00' };
  }
}

export function playReadyChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 warm chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // Ignore audio context restrictions
  }
}
