import assert from 'node:assert/strict';
import { it } from 'node:test';
import { stageRules,bestOfThree,oneGame } from '../src/services/category-formats.js';
import { changeDay,plannerDays } from '../src/services/court-planner.js';
import { planSchedule } from '../src/services/schedule-plan.js';
import { scoringSettingsInput } from '../src/validators/scheduling.js';
import { manilaDateTime } from '../src/services/manila-time.js';

const date='2028-04-01', tomorrow='2028-04-02';
const day={date,count:2,startTime:'08:00',endTime:'10:00'};
const tournament={startsAt:manilaDateTime(date,'08:00'),endsAt:manilaDateTime(tomorrow,'18:00')};
it('uses independent category stage slots and rejects obsolete court-count input',()=>{
  const c={stageFormats:{bracket:oneGame,knockout:bestOfThree}};
  assert.deepEqual(stageRules(c,tournament,{stage:'group'}),{pointsPerGame:31,winBy:2,cap:31,gamesPerMatch:1,slotMinutes:20});
  assert.equal(stageRules(c,tournament,{stage:'knockout'}).slotMinutes,30);
  const settings={youreNextMinutes:15,umpireSettings:{wrongAttemptLimit:5,cooldownMinutes:15,startEarlyMinutes:5},walkoverPointCredit:null};
  assert.ok(scoringSettingsInput.safeParse(settings).success);
  assert.equal(scoringSettingsInput.safeParse({...settings,courtsUsed:2}).success,false);
});
it('maintains fewer or more courts on day two, accounting for breaks in capacity',()=>{
  for(const count of [1,3]){
    const courts=changeDay(changeDay([],day),{...day,date:tomorrow,count,breakStart:'09:00',breakEnd:'09:20'});
    assert.deepEqual(plannerDays({tournament,courts}).map(d=>d.count),[2,count]);
    const fit=planSchedule({tournament,courts,matches:[],categories:[],players:new Map()});
    assert.equal(fit.availableMinutes,240+count*100);
  }
});
it('shares courts across brackets and enforces the preceding slot for doubles partners across categories',()=>{
  const categories=['a','b'].map(_id=>({_id,stageFormats:{bracket:oneGame,knockout:bestOfThree}}));
  const matches=['a','b','c'].map((_id,i)=>({_id,categoryId:i?'b':'a',stage:i===0?'knockout':'group',entryA:'entry'+i,entryB:'other'+i,position:i,groupKey:i?'B':'A'}));
  const players=new Map([['a',['partner','x']],['b',['partner','y']],['c',['z']]]);
  const courts=changeDay([],{...day,count:1});
  const fit=planSchedule({tournament,categories,matches,courts,players});
  const [first,second]=fit.assignments.filter(m=>['a','b'].includes(m._id)).sort((a,b)=>a.scheduledAt-b.scheduledAt);
  assert.ok(+second.scheduledAt>=+first.scheduledEndAt+(first.scheduledEndAt-first.scheduledAt));
  assert.equal(new Set(fit.assignments.map(m=>m.courtId)).size,1);
  assert.equal(fit.shortMatches,0);
});

it('keeps a doubles partner out of concurrent matches on two available courts even when rest is disabled',()=>{
  const matches=['a','b'].map(_id=>({_id,categoryId:_id,stage:'group',entryA:_id,entryB:'other'+_id}));
  const courts=changeDay([],day);
  const players=new Map([['a',['one','partner']],['b',['two','partner']]]);
  const fit=planSchedule({tournament:{...tournament,scoringSettings:{restRequired:false}},categories:[],matches,courts,players});
  const [first,second]=fit.assignments;
  assert.equal(+second.scheduledAt,+first.scheduledEndAt);
});
