// Times are offered in Dubai, which is UTC+4 all year.
const OFFSET = 4 * 3_600_000, MINUTE = 60_000, DAY = 86_400_000;
export const CALL_MINUTES = 30, MEETING_MINUTES = 60;
const NOTICE = 2 * 60 * MINUTE, DAYS_AHEAD = 7;
// Dubai hours [from, to) in which Farhan takes calls: Sunday to Saturday.
export const CALL_HOURS = [[11, 18], [18, 21], [18, 21], [18, 21], [18, 21], [18, 21], [11, 18]];

/** Every call time still on offer, as ISO strings. `busy` holds {starts_at, ends_at}. */
export function openTimes(now = new Date(), busy = []) {
  const taken = busy.map(item => [new Date(item.starts_at).getTime(), new Date(item.ends_at).getTime()]);
  const midnight = Math.floor((now.getTime() + OFFSET) / DAY) * DAY;
  const times = [];
  for (let day = 0; day <= DAYS_AHEAD; day++) {
    const date = midnight + day * DAY, [from, to] = CALL_HOURS[new Date(date).getUTCDay()];
    for (let minute = from * 60; minute + CALL_MINUTES <= to * 60; minute += CALL_MINUTES) {
      const start = date + minute * MINUTE - OFFSET, end = start + CALL_MINUTES * MINUTE;
      if (start >= now.getTime() + NOTICE && !taken.some(([a, b]) => start < b && end > a)) times.push(new Date(start).toISOString());
    }
  }
  return times;
}

/** End of the current Dubai day. */
export const dubaiDayEnd = now => new Date((Math.floor((now.getTime() + OFFSET) / DAY) + 1) * DAY - OFFSET);

const format = (value, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', ...options }).format(new Date(value));
export const dubaiTime = value => format(value, { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
export const dubaiDay = value => format(value, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
export const dubaiWhen = value => `${dubaiDay(value)}, ${dubaiTime(value)} Dubai time`;
