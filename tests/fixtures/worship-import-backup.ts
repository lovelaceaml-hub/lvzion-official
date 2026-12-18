// A made-up duty app backup for the import and side by side tests (thread A1). Fictional people only (the
// "Example" names of supabase/seed/fictional_members.sql plus two who are not members); dates move with today.
const vegas=(days:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+days*86400000));
export const PAST=vegas(-40),PAST2=vegas(-33),SOON=vegas(10),LATER=vegas(17),FAR=vegas(24);
export function backup(){
 return{projectId:'fictional',capturedAt:new Date().toISOString(),documentCount:0,documents:{
  [`schedule/${PAST}_morning`]:{date:PAST,time:'09:00',service:'Morning',worship:'Sabbath Day',assignments:{'Usher #1':'Ava Example','Usher #2':'Zed Nobody','Lobby Security':'Ben  example'}},
  [`schedule/${PAST2}_evening`]:{date:PAST2,time:'19:30',service:'Evening',worship:'Third Day',assignments:{'Usher #1':'Gina Example','Sermon':'Hugo Example'}},
  [`schedule/${SOON}_morning`]:{date:SOON,time:'09:00',service:'Morning',worship:'Sabbath Day',assignments:{'Usher #1':'Ava Example','Usher #2':'Cara Example','Not A Duty':'Ava Example'}},
  [`schedule/${LATER}_morning`]:{date:LATER,time:'09:00',service:'Morning',worship:'Sabbath Day',status:'cancelled',assignments:{'Usher #1':'Ava Example'}},
  'departments/usher-brothers/members/u1':{memberUid:'u1',departmentId:'usher-brothers',memberName:'Ava Example',duties:['Usher #1','Usher #2'],active:true,
   availability:{recurring:{evening:'unavailable','early-morning':'unavailable','tuesday':'unavailable'},exceptions:{[LATER]:{'*':'unavailable'},[SOON]:{'*':'unavailable',morning:'available'},[FAR]:{afternoon:'unavailable'}}}},
  'departments/usher-brothers/members/u2':{memberUid:'u2',departmentId:'usher-brothers',memberName:'Cara Example',duties:['Usher #2'],active:true},
  'departments/usher-brothers/members/u3':{memberUid:'u3',departmentId:'usher-brothers',memberName:'Finn Example',duties:['Usher #1'],active:false},
  'app/settings':{dutyDefaults:{'Usher #1':'Ava Example'},okPairs:['Usher #1 + Lobby Security'],manualOnly:{'usher-brothers':['Cara Example']}},
  [`setlists/${PAST}_morning`]:{id:`${PAST}_morning`,date:PAST,serviceLabel:'Morning',worship:'Sabbath Day',songs:['001','002','001'],status:'sung'},
  [`setlists/${SOON}_morning`]:{id:`${SOON}_morning`,date:SOON,serviceLabel:'Morning',songs:['003'],status:'planned'},
  'requests/r1':{status:'pending'},'coverAsks/c1':{status:'asking'},'notifyPrefs/p1':{morning:true}
 }};
}
