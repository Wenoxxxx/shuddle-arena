export const SCHEDULED_TOURNAMENT_STATUSES = ['open', 'closed'];

export function tournamentBadgeStatus({ status, startsAt, endsAt }, now = Date.now()) {
  if (SCHEDULED_TOURNAMENT_STATUSES.includes(status) && startsAt
    && new Date(startsAt).getTime() <= now && (!endsAt || now < new Date(endsAt).getTime())) {
    return 'ongoing';
  }
  return status;
}
