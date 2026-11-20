import { stageRules } from '../src/services/category-formats.js';
import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { setupDatabase } from '../src/models/index.js';

const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
try {
  await setupDatabase(connection);
  const categories = connection.db.collection('tournament_categories');
  const tournaments = connection.db.collection('tournaments');
  for await (const tournament of tournaments.find({})) {
    const format = stageRules(null,tournament,{});
    const overrides = (tournament.scoringSettings?.roundOverrides ?? []).map(({round}) => ({
      round,...stageRules(null,tournament,{round}),
    }));
    await categories.updateMany({tournamentId:tournament._id,stageFormats:{$exists:false}},{$set:{
      stageFormats:{bracket:format,knockout:format},...(overrides.length ? {legacyRoundFormats:overrides} : {}),
    }});
    if (tournament.scoringSettings) {
      const retired = ['pointsPerGame','winBy','cap','gamesPerMatch','roundOverrides','matchDurationMinutes','gaps','minimumRestMinutes','courtsUsed'];
      await tournaments.updateOne({_id:tournament._id},{$unset:Object.fromEntries(retired.map(k=>['scoringSettings.'+k,'']))});
    }
  }
  console.log(`Database validators and indexes ready: ${connection.name}`);
  const verifiedIds = await connection.db.collection('users').updateMany(
    { 'profile.verificationStatus': 'verified', 'profile.idStatus': { $ne: 'verified' } },
    { $set: { 'profile.idStatus': 'verified' } },
  );
  if (verifiedIds.modifiedCount) console.log(`Marked ${verifiedIds.modifiedCount} verified Tournament Player(s) as ID verified`);
} finally {
  await connection.close();
}
