/** Local calendar day key (not UTC) so the schedule matches the user's day. */
export const dateKey = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export const formatScheduleDate = value => value.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: '2-digit' });
