export const bestOfThree = Object.freeze({ pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, slotMinutes: 30 });
export const oneGame = Object.freeze({ pointsPerGame: 31, winBy: 2, cap: 31, gamesPerMatch: 1, slotMinutes: 20 });

export function stageRules(category, tournament, match) {
  const format = category?.stageFormats?.[match.stage === 'group' ? 'bracket' : 'knockout'];
  const historical = category?.legacyRoundFormats?.find(r => r.round === match.round);
  if (historical) return historical;
  if (format) return format;
  const legacy = tournament?.scoringSettings ?? {};
  const override = legacy.roundOverrides?.find(item => item.round === match.round) ?? {};
  const rules = Object.fromEntries(Object.keys(bestOfThree).map(key => [key, override[key] ?? legacy[key] ?? bestOfThree[key]]));
  rules.slotMinutes = rules.gamesPerMatch === 1 ? 20 : 30;
  return rules;
}

export async function scoringLockReason(models, tournament, categoryId, session = null) {
  if (tournament.schedulePublishedAt) return 'The schedule is published.';
  const started = await models.matches.exists({ categoryId, $or: [
    { status: { $in: ['live', 'completed', 'walkover'] } }, { startedAt: { $type: 'date' } },
    { scoreState: { $ne: null } },
  ] }).session(session);
  return started ? 'A match in this category has started.' : null;
}
