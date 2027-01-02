const stamp = value => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = value => String(value).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const fold = line => {
  const parts = [];
  let part = '', size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (size + bytes > 73) { parts.push(part); part = ''; size = 0; }
    part += character; size += bytes;
  }
  return [...parts, part].join('\r\n ');
};

/** A calendar invitation. The same uid with a higher sequence moves or cancels the earlier entry. */
export function calendarInvite({ uid, sequence, startsAt, endsAt, title, details, location, organizer, attendee, cancelled = false, now = new Date() }) {
  const method = cancelled ? 'CANCEL' : 'REQUEST';
  const content = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Finding Stories//Booking//EN', `METHOD:${method}`, 'BEGIN:VEVENT',
    `UID:${uid}@finding-stories.com`, `SEQUENCE:${sequence}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(startsAt)}`, `DTEND:${stamp(endsAt)}`,
    `SUMMARY:${escape(title)}`, `DESCRIPTION:${escape(details)}`, location && `LOCATION:${escape(location)}`,
    `ORGANIZER;CN=Finding Stories:mailto:${organizer}`, `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${attendee}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    ...(cancelled ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'TRIGGER:-PT30M', 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).map(fold).join('\r\n') + '\r\n';
  return { method, content, filename: 'finding-stories.ics' };
}

export const googleCalendarLink = ({ startsAt, endsAt, title, details, location }) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${stamp(startsAt)}/${stamp(endsAt)}`, details, location: location || '' })}`;
