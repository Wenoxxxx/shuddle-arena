import { manilaParts } from './manila-time';

/** Local calendar day key (not UTC) so the schedule matches the user's day. */
export const dateKey = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export const formatScheduleDate = value => value.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: '2-digit' });

/** Day key (YYYY-MM-DD) in the arena's timezone, so a booking lands on the right calendar day. */
export const arenaDateKey = value => {
  const parts = manilaParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** 12-hour label for an HH:mm clock value, e.g. '13:30' becomes '1:30 pm'. */
export const clock12 = clock => {
  const [hour, minute] = clock.split(':');
  return `${hour % 12 || 12}:${minute} ${hour % 24 < 12 ? 'am' : 'pm'}`;
};

/** Time (h:mm am/pm) in the arena's timezone. */
export const formatArenaTime = value => {
  const parts = manilaParts(value);
  return clock12(`${parts.hour}:${parts.minute}`);
};

/** Move a YYYY-MM-DD key by whole days; UTC arithmetic keeps it free of timezone drift. */
export const shiftDateKey = (key, days) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};
