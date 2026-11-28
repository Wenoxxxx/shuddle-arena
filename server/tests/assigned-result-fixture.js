import mongoose from 'mongoose';
import { manilaDayKey } from '../src/services/manila-time.js';
import { createUmpiresService } from '../src/services/umpires.js';

// Result and withdrawal integration tests start from locked draws without a schedule.
export async function assignedResultFixture(models, connection, tournament) {
  // Two days back so recorded matches never make a player's "last match day" today, which blocks umpire invites.
  const at = new Date(Date.now() - 2 * 86400000);
  const user = { _id:new mongoose.Types.ObjectId(), roles:['player'] };
  const court = await models.tournament_courts.create({ tournamentId:tournament._id,name:'Fixture court',status:'active',
    windows:[{startAt:at,endAt:new Date(+at+3600000)}] });
  const assignment = await models.umpire_assignments.create({ tournamentId:tournament._id,tournamentCourtId:court._id,
    day:manilaDayKey(at),playerId:user._id,invitedBy:tournament.organizerId,status:'active',unlockedAt:at,
    codeHash:'test-hash',codeSalt:'test-salt',wrongAttempts:0,codeExpiresAt:new Date(+at+86400000) });
  const service=createUmpiresService(models,connection,{now:()=>at});
  // Only the umpire the organizer designated for a match may score it.
  return async (matchId,input,options) => {
    await models.matches.updateOne({_id:matchId},{$set:{courtId:court._id,scheduledAt:at,scheduledEndAt:new Date(+at+1800000),designatedUmpireAssignmentId:assignment._id}});
    return service.umpireResult(user,matchId,{...input,assignmentId:assignment._id},options);
  };
}
