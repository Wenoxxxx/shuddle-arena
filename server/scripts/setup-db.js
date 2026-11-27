import { stageRules } from '../src/services/category-formats.js';
import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { createModels, setupDatabase } from '../src/models/index.js';

const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
try {
  await setupDatabase(connection);
  // Older data fix-ups go through the models, which write the normalized collections.
  const models = createModels(connection);
  for (const tournament of await models.tournaments.find({}).lean()) {
    const format = stageRules(null, tournament, {});
    const overrides = (tournament.scoringSettings?.roundOverrides ?? []).map(({ round }) => ({
      round, ...stageRules(null, tournament, { round }),
    }));
    await models.tournament_categories.updateMany({ tournamentId: tournament._id, stageFormats: { $exists: false } }, { $set: {
      stageFormats: { bracket: format, knockout: format }, ...(overrides.length ? { legacyRoundFormats: overrides } : {}),
    } });
    if (tournament.scoringSettings) {
      const retired = ['pointsPerGame', 'winBy', 'cap', 'gamesPerMatch', 'roundOverrides'].filter(key => tournament.scoringSettings[key] !== undefined);
      if (retired.length) {
        await models.tournaments.updateOne({ _id: tournament._id }, { $unset: Object.fromEntries(retired.map(key => [`scoringSettings.${key}`, ''])) });
      }
    }
  }
  console.log(`Database validators and indexes ready: ${connection.name}`);
  const verifiedIds = await models.users.updateMany(
    { 'profile.verificationStatus': 'verified', 'profile.idStatus': { $ne: 'verified' } },
    { $set: { 'profile.idStatus': 'verified' } },
  );
  if (verifiedIds.modifiedCount) console.log(`Marked ${verifiedIds.modifiedCount} verified Tournament Player(s) as ID verified`);
} finally {
  await connection.close();
}
