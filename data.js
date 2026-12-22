'use strict';
const lower=[['Glute Bridge','2×12'],['Band Walk','2×10 pro Seite'],['Leg Swings','2×10 pro Bein'],['Walking Lunge mit Rotation','2×6 pro Bein'],['A-Skips','2×15 m']],upper=[['Arm Circles','2×10 je Richtung'],['Band Pull-Apart','2×15'],['Scapula Push-Up','2×10'],['Liegestütze','2×8'],['Brustwirbel-Rotation','2×8 pro Seite']];
// Stable exercise indices preserve original logs. Replacements use separate keys.
const D=[{t:'Mo',n:'Lower Strength',e:[['Box Jump',5,'4',120,'','Leise landen, jede Wiederholung einzeln.'],['Beinpresse',4,'8',150,'','Kontrolliert absenken, Becken bleibt an der Lehne.'],['Romanian Deadlift',3,'8',180,'','Hüfte nach hinten, Rücken neutral.'],['Bulgarian Split Squat',3,'8 pro Bein',120,'','Kurzhanteln seitlich halten, kontrolliert und nur schmerzfrei trainieren.'],['Beinbeuger Maschine',3,'10',90,'','Langsam ablassen, Hüfte stabil.',1],['Standing Calf Raise',3,'12',60],['Plank',3,'40 Sek',60]]},{t:'Di',n:'Upper Strength',e:[['Medizinball-Brustwurf',3,'5',120],['Bankdrücken',4,'5',180,'bp'],['Klimmzüge',4,'6–8',150],['Schrägbankdrücken mit Kurzhanteln',3,'8',120],['Vorgebeugtes Rudern',3,'8',120],['Face Pull',3,'15',60],['Bizepscurl und Trizepsdrücken (Superset)',2,'12',60]]},{t:'Do',n:'Upper Power',e:[['Push Press',4,'5',180,'pp','Kurzer Dip, explosiver Beinantrieb.'],['Dips oder Schrägbankdrücken',3,'8',120],['Einarm-Kurzhantelrudern',3,'10 pro Seite',120],['Latzug',3,'10',90],['Seitheben',3,'15',60],['Nackentraining',2,'15',60,'','Leichter kontrollierter Widerstand, keine ruckartigen Bewegungen.'],['Farmer’s Carry',3,'30 m',120]]},{t:'Sa',n:'Lower Power',note:'Nach Platztraining Sprünge und Würfe nur bei frischen Beinen. Bei Müdigkeit reduzieren oder auslassen.',e:[['Box Jump',3,'3',120],['Medizinball Scoop Toss',3,'5',120,'','Explosiv aus der Hüfte nach vorne/oben werfen, freie Wurfzone.',1],['Broad Jump',3,'3',120],['Lateral Bound',3,'5 pro Seite',120],['Hip Thrust',4,'8',120],['Walking Lunge',3,'10 pro Bein',120],['Sled Push',5,'15 m',180],['Copenhagen Plank',3,'20 Sek pro Seite',60],['Pallof Press',3,'10 pro Seite',60]]}];
// Display order only: values are original storage indices, never positions in the UI.
const EXERCISE_DISPLAY_ORDER = [[0,2,1,3,4,5,6],[0,1,2,3,4,5,6],[0,2,1,3,6,4,5],[0,2,3,1,6,4,5,7,8]];
const UPPER_WARMUP_DISPLAY_ORDER = [0,4,1,2,3];
const ART={"Box Jump": ["crouch", "stand", "box"], "Beinpresse": ["pressBent", "pressStraight", "press"], "Romanian Deadlift": ["stand", "hinge", "weight"], "Bulgarian Split Squat": ["split", "splitLow", "bench"], "Beinbeuger Maschine": ["prone", "curl", "bench"], "Standing Calf Raise": ["stand", "toe", ""], "Plank": ["plank", "plank", ""], "Medizinball-Brustwurf": ["chest", "reach", "ball"], "Bankdrücken": ["benchBent", "benchUp", "bench weight"], "Klimmzüge": ["hang", "pull", "bar"], "Schrägbankdrücken mit Kurzhanteln": ["inclineBent", "inclineUp", "bench weight"], "Vorgebeugtes Rudern": ["hinge", "row", "weight"], "Face Pull": ["reach", "face", "cable"], "Bizepscurl und Trizepsdrücken (Superset)": ["stand", "bicep", "weight"], "Push Press": ["chest", "overhead", "weight"], "Dips oder Schrägbankdrücken": ["dipUp", "dipLow", "dip"], "Einarm-Kurzhantelrudern": ["hinge", "row", "weight"], "Latzug": ["seatedUp", "seatedPull", "bar"], "Seitheben": ["stand", "reach", "weight"], "Nackentraining": ["stand", "neck", ""], "Farmer’s Carry": ["stand", "stride", "weight"], "Medizinball Scoop Toss": ["crouch", "overhead", "ball"], "Broad Jump": ["crouch", "stride", ""], "Lateral Bound": ["splitLow", "stride", ""], "Hip Thrust": ["bridgeLow", "bridge", "bench weight"], "Walking Lunge": ["stride", "splitLow", "weight"], "Sled Push": ["sled", "sled2", "sled"], "Copenhagen Plank": ["side", "side", "bench"], "Pallof Press": ["chest", "reach", "cable"], "Glute Bridge": ["bridgeLow", "bridge", ""], "Band Walk": ["crouch", "split", ""], "Leg Swings": ["stand", "stride", ""], "Walking Lunge mit Rotation": ["stride", "splitLow", ""], "A-Skips": ["stand", "skip", ""], "Arm Circles": ["reach", "overhead", ""], "Band Pull-Apart": ["reach", "face", ""], "Scapula Push-Up": ["plank", "plank", ""], "Liegestütze": ["plank", "pushLow", ""], "Brustwirbel-Rotation": ["splitLow", "reach", ""]};const POSES={"stand": [50, 15, 50, 29, 50, 57, 50, 76, 50, 96, 53, 43, 53, 58], "crouch": [55, 35, 49, 48, 37, 67, 62, 78, 50, 96, 39, 60, 30, 72], "hinge": [76, 39, 65, 47, 36, 61, 43, 79, 40, 96, 67, 63, 68, 82], "row": [76, 39, 65, 47, 36, 61, 43, 79, 40, 96, 45, 48, 53, 61], "split": [49, 15, 49, 29, 49, 57, 64, 76, 69, 96, 50, 44, 50, 59, 31, 77, 20, 83], "splitLow": [49, 30, 49, 44, 49, 70, 70, 73, 70, 96, 50, 58, 50, 73, 32, 91, 17, 83], "toe": [50, 10, 50, 24, 50, 52, 50, 71, 50, 90, 53, 38, 53, 53], "stride": [50, 15, 50, 29, 50, 57, 69, 72, 78, 96, 35, 40, 30, 55, 32, 77, 20, 96], "skip": [50, 15, 50, 29, 50, 57, 73, 58, 73, 79, 35, 40, 30, 55, 48, 76, 48, 96], "chest": [50, 15, 50, 29, 50, 57, 50, 76, 50, 96, 62, 45, 70, 30], "reach": [50, 15, 50, 29, 50, 57, 50, 76, 50, 96, 68, 29, 85, 29], "face": [50, 15, 50, 29, 50, 57, 50, 76, 50, 96, 68, 42, 58, 23], "bicep": [50, 15, 50, 29, 50, 57, 50, 76, 50, 96, 53, 46, 65, 30], "overhead": [50, 19, 50, 33, 50, 60, 50, 78, 50, 96, 50, 19, 50, 3], "neck": [58, 17, 50, 29, 50, 57, 50, 76, 50, 96, 65, 35, 61, 17], "plank": [83, 58, 72, 66, 43, 75, 25, 84, 10, 96, 72, 82, 72, 96], "pushLow": [83, 77, 72, 84, 43, 87, 25, 91, 10, 96, 57, 78, 72, 96], "side": [83, 48, 72, 58, 43, 69, 25, 72, 10, 72, 72, 80, 72, 96, 25, 88, 10, 96], "bridgeLow": [15, 86, 27, 89, 51, 90, 70, 65, 84, 96, 40, 94, 53, 94], "bridge": [15, 86, 27, 89, 54, 64, 73, 64, 84, 96, 40, 84, 53, 70], "prone": [15, 55, 27, 62, 52, 62, 73, 62, 94, 62, 25, 76, 12, 76], "curl": [15, 55, 27, 62, 52, 62, 73, 62, 76, 39, 25, 76, 12, 76], "benchBent": [15, 55, 28, 62, 56, 62, 75, 73, 75, 96, 42, 77, 42, 50], "benchUp": [15, 55, 28, 62, 56, 62, 75, 73, 75, 96, 29, 43, 29, 25], "inclineBent": [24, 25, 34, 38, 55, 65, 75, 74, 75, 96, 51, 48, 51, 25], "inclineUp": [24, 25, 34, 38, 55, 65, 75, 74, 75, 96, 34, 20, 34, 3], "hang": [50, 37, 50, 50, 50, 72, 50, 84, 50, 96, 50, 28, 50, 8], "pull": [50, 10, 50, 23, 50, 50, 50, 68, 50, 86, 67, 32, 67, 8], "dipUp": [50, 15, 50, 29, 50, 57, 55, 76, 40, 86, 52, 44, 52, 60], "dipLow": [50, 32, 50, 46, 50, 73, 55, 86, 40, 96, 35, 48, 52, 60], "seatedUp": [50, 25, 50, 39, 50, 65, 72, 65, 72, 96, 50, 22, 50, 5], "seatedPull": [50, 25, 50, 39, 50, 65, 72, 65, 72, 96, 68, 51, 68, 32], "pressBent": [15, 67, 26, 75, 43, 85, 62, 57, 79, 62, 30, 88, 43, 88], "pressStraight": [15, 67, 26, 75, 43, 85, 62, 63, 81, 40, 30, 88, 43, 88], "sled": [73, 29, 62, 40, 39, 62, 27, 79, 12, 96, 78, 42, 92, 45, 53, 77, 48, 96], "sled2": [73, 29, 62, 40, 39, 62, 60, 75, 65, 96, 78, 42, 92, 45, 27, 79, 12, 96]};

// V7.0 seasonal templates reference the original V6.23 day/exercise IDs.
// Tuples: [source day, source exercise, sets, reps]. Pauses and technique are inherited.
const WEEKDAY_NAMES = ['Mo','Di','Mi','Do','Fr','Sa','So'];
const SEASON_NAMES = {off:'Off-Season',pre:'Pre-Season',in:'In-Season'};
const SEASON_TEMPLATES = {
  pre: [
    {n:'Lower Strength',warm:'lower',rows:[[0,0,3,'3'],[0,2,3,'6'],[0,1,3,'6–8'],[0,3,2,'6 pro Bein'],[0,4,2,'8–10'],[0,5,2,'10–12'],[3,7,2,'20 Sek pro Seite']]},
    {n:'Upper Strength',warm:'upper',rows:[[1,0,3,'4'],[1,1,3,'5'],[1,2,3,'6'],[1,3,2,'8'],[1,4,2,'8'],[1,5,2,'12'],[2,5,2,'12–15']]},
    {n:'Full Body Power',warm:'mixed',rows:[[3,2,3,'3'],[3,3,2,'3 pro Seite'],[3,1,2,'4'],[2,0,3,'3'],[3,6,2,'15 m'],[2,2,2,'8 pro Seite'],[2,6,2,'30 m'],[3,8,2,'8 pro Seite']]}
  ],
  in: [
    {n:'Strength Maintenance',warm:'mixed',rows:[[0,0,2,'3'],[0,2,2,'5'],[0,1,2,'6'],[1,1,3,'4'],[1,2,2,'5–6'],[0,4,2,'8'],[1,5,2,'12'],[3,7,2,'15 Sek pro Seite']]},
    {n:'Game Week Power',warm:'mixed',rows:[[3,2,2,'3'],[1,0,2,'3'],[2,0,2,'3'],[2,2,2,'8 pro Seite'],[3,8,2,'8 pro Seite'],[2,5,1,'12']]}
  ]
};
function seasonWorkouts(plan) {
  if(plan.phase==='off') return D.map((day,d)=>({
    n:day.n,t:day.t,note:day.note,legacy:true,warm:d===0||d===3?'lower':'upper',
    rows:EXERCISE_DISPLAY_ORDER[d].map(i=>({sourceDay:d,sourceIndex:i,exercise:D[d].e[i]}))
  }));
  return SEASON_TEMPLATES[plan.phase].map((template,slot)=>{
    const rows=template.rows.slice();
    if(plan.phase==='in'&&slot===1&&plan.extra) rows.splice(3,0,[3,4,2,'6']);
    return {...template,rows:rows.map(([d,i,sets,reps])=>{
      const exercise=D[d].e[i].slice();
      exercise[1]=sets;exercise[2]=reps;
      return {sourceDay:d,sourceIndex:i,exercise};
    })};
  });
}
function workoutWarmup(workout) {
  if(workout.warm==='lower') return lower.map((exercise,i)=>({id:i,exercise}));
  if(workout.warm==='upper') return UPPER_WARMUP_DISPLAY_ORDER.map(i=>({id:i,exercise:upper[i]}));
  // New mixed sessions get their own stable warm-up IDs, not legacy day IDs.
  return [lower[0],lower[1],lower[2],lower[4],upper[0],upper[4],upper[1],upper[2]].map((exercise,i)=>({id:i,exercise}));
}
function seasonalSetCount(phase, exercise, deload) {
  return !deload?exercise[1]:phase==='off'?Math.min(2,exercise[1]):Math.max(1,Math.round(exercise[1]*.6));
}
// Recommendations only. A null date means no suitable independent gym day;
// the athlete may omit the session rather than overriding team or game loads.
function suggestedGymDays(plan, previousGame='unset') {
  if(plan.phase==='off'){
    // Keep the four workouts and their original slot IDs. Only their calendar labels move.
    // Unknown games do not restrict Off-Season; confirmed games reserve match/recovery time.
    const preferred=[0,1,3,5],team=new Set(plan.team);
    const game=plan.game==='sa'?5:plan.game==='so'?6:null;
    const available=WEEKDAY_NAMES.map((_,i)=>i).filter(i=>!team.has(i)&&(game===null||i<=game-2));
    let best=null,score=Infinity;
    function assign(days,last,cost){
      const slot=days.length;
      if(slot===4){
        if(cost<score){score=cost;best=days.slice();}
        return;
      }
      // A skipped slot is explicit; do not force a conflict when the week is full.
      for(const day of available){
        if(day<=last)continue;
        const upperConsecutive=slot===2&&days[1]!==null&&day-days[1]===1;
        const threeConsecutive=slot>=2&&days[slot-2]!==null&&days[slot-1]!==null&&day-days[slot-2]===2;
        assign([...days,day],day,cost+Math.abs(day-preferred[slot])+(upperConsecutive?4:0)+(threeConsecutive?2:0));
      }
      assign([...days,null],last,cost+100+(4-slot)*10);
    }
    assign([],-1,0);
    return best;
  }
  const game=plan.game==='so'?6:plan.game==='none'?null:5;
  const team=new Set(plan.team);
  const available=Array.from({length:7},(_,i)=>i).filter(i=>!team.has(i)&&(game===null||i<=game-2));
  if(plan.phase==='pre'){
    let best=null,score=Infinity;
    for(const a of available) for(const b of available) for(const c of available){
      if(a>=b||b>=c)continue;
      const s=Math.abs(a-0)+Math.abs(b-1)+Math.abs(c-3)+(c-b<2?2:0);
      if(s<score){score=s;best=[a,b,c];}
    }
    if(best)return best;
    return Array.from({length:3},(_,i)=>available[i]??null);
  }
  const earliest=previousGame==='sa'||previousGame==='so'?1:0;
  let best=null,score=Infinity;
  for(const a of available)for(const b of available){
    if(a<earliest||a>=b||b-a<2||(game!==null&&a>game-3))continue;
    const s=Math.abs(a-1)+Math.abs(b-3);
    if(s<score){score=s;best=[a,b];}
  }
  if(best)return best;
  const a=available.filter(i=>i>=earliest&&(game===null||i<=game-3)).sort((x,y)=>Math.abs(x-1)-Math.abs(y-1))[0]??null;
  return [a,null];
}
