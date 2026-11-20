import assert from 'node:assert/strict';
import { it } from 'node:test';
import { stageRules,bestOfThree,oneGame } from '../src/services/category-formats.js';
import { changeDay,fitOptions,plannerDays } from '../src/services/court-planner.js';
import { planSchedule } from '../src/services/schedule-plan.js';
import { dayPlan, scoringSettingsInput } from '../src/validators/scheduling.js';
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
    const courts=changeDay(changeDay([],day),{...day,date:tomorrow,count,lunchStart:'09:00',lunchEnd:'09:20'});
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
it('validates lunch and dinner breaks inside the window in order',()=>{
  const base={date,count:1,startTime:'08:00',endTime:'18:00',lunchStart:'12:00',lunchEnd:'13:00',dinnerStart:'18:00',dinnerEnd:''};
  assert.equal(dayPlan.safeParse({...base,dinnerStart:'',dinnerEnd:''}).success,true);
  assert.equal(dayPlan.safeParse(base).success,false);
  assert.equal(dayPlan.safeParse({...base,dinnerStart:'',dinnerEnd:'',lunchStart:'13:00',lunchEnd:'12:00'}).success,false);
  assert.equal(dayPlan.safeParse({...base,dinnerStart:'11:00',dinnerEnd:'11:30',endTime:'20:00'}).success,false);
  assert.equal(dayPlan.safeParse({...base,dinnerStart:'12:30',dinnerEnd:'13:30',endTime:'20:00'}).success,false);
});
it('keeps a one-slot buffer between a feeder and the knockout match it feeds',()=>{
  const categories=[{_id:'k',stageFormats:{bracket:oneGame,knockout:bestOfThree}}];
  const matches=[
    {_id:'semi',categoryId:'k',stage:'group',groupKey:'A',entryA:'e1',entryB:'e2',roundNo:1,position:1,sourceGroupA:null,sourceGroupB:null},
    {_id:'final',categoryId:'k',stage:'knockout',roundNo:2,position:1,entryA:null,entryB:null,sourceGroupA:'A',sourceGroupB:null,nextMatchId:null},
  ];
  matches[1].nextMatchId=null;
  const withFeed=[{...matches[0]},{...matches[1],sourceGroupA:'A'}];
  const courts=changeDay([],{...day,endTime:'18:00'});
  const fit=planSchedule({tournament:{...tournament,scoringSettings:{restRequired:false}},categories,matches:withFeed,courts,players:new Map([['semi',['p1','p2']],['final',[]]])});
  const semi=fit.assignments.find(m=>m._id==='semi'), final=fit.assignments.find(m=>m._id==='final');
  assert.ok(semi.scheduledAt && final.scheduledAt);
  assert.ok(+final.scheduledAt>=+semi.scheduledEndAt+20*60000);
});
it('schedules a bye-fed match right after its feeder plus one slot',()=>{
  const categories=[{_id:'k',stageFormats:{bracket:oneGame,knockout:bestOfThree}}];
  const matches=[
    {_id:'feeder',categoryId:'k',stage:'group',groupKey:'A',entryA:'e1',entryB:'e2',roundNo:1,position:1},
    {_id:'byeFed',categoryId:'k',stage:'knockout',roundNo:1,position:1,entryA:'byeEntry',entryB:null,sourceGroupA:'A',sourceGroupB:null},
  ];
  const courts=changeDay([],{...day,endTime:'18:00'});
  const fit=planSchedule({tournament:{...tournament,scoringSettings:{restRequired:false}},categories,matches,courts,players:new Map([['feeder',['p1','p2']],['byeFed',['byePlayer']]])});
  const feeder=fit.assignments.find(m=>m._id==='feeder'), child=fit.assignments.find(m=>m._id==='byeFed');
  assert.ok(feeder.scheduledAt && child.scheduledAt);
  assert.ok(+child.scheduledAt>=+feeder.scheduledEndAt+20*60000);
});
it('offers lunch and dinner removal and copies breaks to added days',()=>{
  const busyDay={...day,date:'2028-04-01',count:1,startTime:'08:00',endTime:'10:00',lunchStart:'09:00',lunchEnd:'09:40',dinnerStart:'',dinnerEnd:''};
  const courts=changeDay([],busyDay);
  const categories=[{_id:'c',stageFormats:{bracket:bestOfThree,knockout:bestOfThree}}];
  const matches=Array.from({length:8},(_,i)=>({_id:'m'+i,categoryId:'c',stage:'group',entryA:'e'+i,entryB:'f'+i,roundNo:1,position:i}));
  const players=new Map(matches.map(m=>[m._id,['solo'+m._id]]));
  const input={tournament:{...tournament,scheduleRevision:0},categories,matches,courts,players,external:[]};
  const fit=fitOptions(input);
  assert.ok(fit.shortMatches>0);
  const remove=fit.options.find(o=>o.key==='break-lunch-2028-04-01');
  assert.ok(remove);
  const shorten=fit.options.find(o=>o.key==='shorten-lunch-2028-04-01');
  assert.ok(shorten);
  const added=fit.options.find(o=>o.key.startsWith('day-'));
  assert.equal(added.change.day.lunchStart,'09:00');
});
