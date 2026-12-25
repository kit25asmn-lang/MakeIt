/**
 * Computes MakeIt's weekday batch countdown (Friday 18:00 NPT cutoff)
 * and the upcoming weekend delivery dates.
 */

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getIsoWeekNumber(date) {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  return Math.ceil(((temp - yearStart) / 86400000 + 1) / 7);
}

export function getBatchStatus(now = new Date()) {
  const day = now.getDay(); // 0=Sun, 1=Mon ... 5=Fri, 6=Sat
  const cutoff = new Date(now);

  // Target Friday 18:00 local time
  let daysUntilFriday = (5 - day + 7) % 7;
  cutoff.setDate(now.getDate() + daysUntilFriday);
  cutoff.setHours(18, 0, 0, 0);

  let isWeekendFreeze = false;

  if (now >= cutoff) {
    // Past Friday 18:00 or on Sat/Sun -> roll to next Friday 18:00
    isWeekendFreeze = day === 6 || day === 0 || (day === 5 && now.getHours() >= 18);
    cutoff.setDate(cutoff.getDate() + 7);
  }

  const diffMs = Math.max(0, cutoff.getTime() - now.getTime());
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  // Weekend delivery is the Saturday & Sunday right after the cutoff Friday
  const deliverySat = new Date(cutoff);
  deliverySat.setDate(cutoff.getDate() + 1);
  const deliverySun = new Date(cutoff);
  deliverySun.setDate(cutoff.getDate() + 2);

  const satLabel = `${MONTH_SHORT[deliverySat.getMonth()]} ${deliverySat.getDate()}`;
  const sunLabel = `${MONTH_SHORT[deliverySun.getMonth()]} ${deliverySun.getDate()}`;

  const deliveryWindow = `Sat, ${satLabel} - Sun, ${sunLabel}`;
  const batchNumber = getIsoWeekNumber(cutoff);

  const pad = (n) => String(n).padStart(2, '0');

  return {
    batchNumber,
    isOpen: !isWeekendFreeze,
    statusText: isWeekendFreeze
      ? `Next weekday batch open for pre-order. Closes Friday 6 PM for weekend delivery.`
      : `Weekday batch open. Order by Friday 6 PM for weekend delivery.`,
    countdownLabel: `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`,
    parts: { days, hours: pad(hours), minutes: pad(minutes), seconds: pad(seconds) },
    deliveryWindow,
  };
}
