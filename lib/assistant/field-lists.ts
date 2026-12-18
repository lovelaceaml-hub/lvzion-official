// The model receives these projections of member-scoped RPC results. The module remains responsible
// for access and the planner retains the original result for server-side command validation.
type Project=(value:unknown)=>unknown;
type Json=Record<string,unknown>;

const record=(value:unknown):value is Json=>!!value&&typeof value==='object'&&!Array.isArray(value);
const scalar:Project=value=>value===null||typeof value==='string'||typeof value==='boolean'||
 (typeof value==='number'&&Number.isFinite(value))?value:undefined;

function fields(keys:string,children:Record<string,Project>={}):Project{
 const entries=[...keys.split(' ').filter(Boolean).map(key=>[key,scalar] as const),...Object.entries(children)];
 return value=>{
  if(!record(value))return value===null?null:undefined;
  const result:Json={};
  for(const [key,project] of entries){
   if(!Object.hasOwn(value,key))continue;
   const projected=project(value[key]);
   if(projected!==undefined)result[key]=projected;
  }
  return result;
 };
}

const list=(project:Project=scalar):Project=>value=>Array.isArray(value)
 ?value.flatMap(item=>{const projected=project(item);return projected===undefined?[]:[projected];})
 :value===null?null:undefined;

const group=fields('id name own leader');
const person=fields('id name status groupId unitId');
const entry=fields('id name parentId canManage');
const named=fields('id name');
const totals=fields('preachingTimes preachingMinutes peoplePreached studies fruits');
const reactions=fields('heart amen',{mine:list()});
const goalLog=fields('id memberId memberName unitId date version mine fromPreaching preachingTimes preachingMinutes peoplePreached studies fruits',
 {reactions});
const planText='version review plan nextAction';
const place=fields('id version label region area address kind teamLimit active');
const placeRequest=fields('id version label region area address status createdAt decidedAt placeId from');
const preachingSession=fields('id version start end phase origin needsPartner mine createdBySelf creator leads reviewed',{
 place,participants:list(fields('id name self response responseVersion reconfirm')),
 report:fields('version outcome recordedAt author authorSelf corrected'),
});
const song=fields('id code title category times last');
const occurrence=fields('id date originalDate startsAt endsAt timezone kind host isMine hostConfirmed verified revision readingKey hostIsName eventLabel readingRef readingTitle');
const material=fields('id key kind revision startsOn endsOn sourceState',{body:fields('title summary sourceLabel',{items:list()})});
const slide=fields('id kind style title body duration date time location startsAt endsAt fit rotate serviceDuration',{
 rows:list(fields('time label')),
});
const bookingSlot='resourceId day start end state mine hold';
const ownBooking=fields(bookingSlot+' id version purpose',{resourceIds:list(),resourceNames:list()});
const otherBooking=fields(bookingSlot,{resourceIds:list(),resourceNames:list()});
const talkReply=fields('who at text');
const talkCard=fields('card duty department worship period startsAt state offered canOffer weekStart',{
 services:list(fields('worship period startsAt places open',{mine:list()})),
});

export const AREA_FIELDS={
 apps:fields('',{
  modules:list(fields('id name shortName description route status canManage')),
  activities:list(fields('id moduleId title date startTime endTime location source allDay')),
  notifications:list(fields('moduleId title description createdAt readAt requiresAction route')),
  favorites:list(),
 }),
 members:fields('',{
  self:fields('id name status groupId unitId firstName lastName'),
  permissions:fields('organization memberManagement departmentAdmin technical'),
  directory:list(person),managedMembers:list(person),categories:list(entry),groups:list(entry),units:list(entry),
  departments:list(fields('id name parentId canManage',{members:list(person)})),
  appointments:list(fields('id memberId role unitId groupId departmentId endedAt effective')),
  transfers:list(fields('id memberId name status groupId unitId canDecide')),
  enrollment:fields('state'),
  unassignedMembers:list(fields('id name firstName lastName')),
  onboarding:fields('',{
   requests:list(fields('id name status memberId createdAt')),
   invitations:list(fields('id memberId delivery expiresAt consumedAt revokedAt')),
   accounts:list(fields('memberId enabled')),linkedMemberIds:list(),
  }),
 }),
 'worship-duty':fields('memberId timezone now availabilityVersion',{
  manageDepartments:list(),daysOff:list(),
  services:list(fields('id worship period startsAt endsAt status version canPlan',{
   assignments:list(fields('dutyId filled isMine memberId name availabilityConflict')),
  })),
  requests:list(fields('id serviceId dutyId isMine status stale')),
  programs:list(fields('serviceId status version',{items:list(fields('section position songId'))})),
  duties:list(fields('id label department')),
 }),
 'worship-songs':fields('canEdit songCount note query',{
  categories:list(),sungRecently:list(song),matches:list(song),restedSuggestions:list(song),
 }),
 'worship-planning':fields('department from to note',{
  duties:list(fields('id label')),
  people:list(fields('memberId name manualOnly',{duties:list(),weeklyAway:list(),unavailableServices:list()})),
  services:list(fields('id date startsAt worship period status version',{
   duties:list(),serving:list(fields('dutyId name')),
  })),
 }),
 'worship-feedback':fields('owner today',{
  notes:list(fields('id topic viaLittle status createdAt mine')),
 }),
 'study-rooms':fields('day today nowMinute open close step horizon canManage bookingsOpen startGrace firstDay ready takeover',{
  resources:list(fields('id name kind active version')),
  blocks:list(fields('start end label resourceId')),
  bookings:list(value=>record(value)&&value.mine===true?ownBooking(value):otherBooking(value)),
  notices:list(fields('kind createdAt day start end resources releasedFrom newEnd')),
 }),
 'group-goals':fields('today weekStart weekEnd monthStart monthEnd',{
  me:fields('id name placed ownGroupId inGroup groupId groupName unitId unitName groupLeader canLog'),
  groups:list(group),
  units:list(fields('id name mine leader canChat canSetGoals',{week:totals,month:totals})),
  group:fields('',{week:totals,month:totals}),
  members:list(fields('id name unitId self',{week:totals,month:totals})),
  goals:list(fields('id scope unitId unitName memberId memberName metric target period startsOn endsOn title version periodStart periodEnd progress status canEdit')),
  activity:list(goalLog),myEntries:list(goalLog),
  posts:list(fields('id spaceId unitId kind body pinned authorId authorName createdAt')),
 }),
 'group-hub':fields('groupId canManageServices',{
  students:list(fields('id name stage lessons nextStep nextOn teacherId teacherName unitId version contactLinked mine updatedAt canEdit')),
  care:list(fields('id kind visibility status unitId aboutMemberId aboutName assigneeId assigneeName createdById createdByName createdAt version canEdit canComplete canAssign',{
   leaders:list(named),praying:reactions,
  })),
  churchServices:list(fields('id date title startsAt')),
  services:list(fields('id date title fromChurchList present absent excused mine',{roster:list(fields('memberId status'))})),
  missedRecently:list(fields('memberId name')),
  events:list(fields('id unitId kind title date startTime endTime place details createdByName version canEdit going maybe mine',{goingNames:list()})),
 }),
 'gospel-planning':fields('week today now',{
  me:fields('id name placed groupId groupName ownGroupId inGroup unitId unitName groupLeader unitLeader publisher overseer manager'),
  candidates:list(fields('id name unitId self')),groups:list(group),reviewers:list(named),
  plan:fields('canEdit canPublish',{
   published:fields(planText+' responsible publishedAt'),
   draft:fields(planText+' responsibleId updatedAt publishedVersion'),
  }),
  requests:list(fields('id version week status asAuthor asReviewer groupName author reviewer nextActor',{
   events:list(fields('kind statusAfter recordedAt actor self')),
  })),
  weekSummary:fields('sessions proposed awaiting confirmed resultsRecorded completed resultsNeeded'),
  manage:fields('',{
   grants:list(fields('id capability memberId member group effective grantedAt')),
   members:list(fields('id name groupId group groupLeader')),groups:list(fields('id name category')),
  }),
 }),
 preaching:fields('week today now',{
  me:fields('id name placed groupId groupName leader manager'),
  places:list(place),members:list(fields('id name self')),led:list(named),
  mine:list(preachingSession),review:list(preachingSession),
  schedule:list(fields('id version start end needsPartner mine',{place:fields('id label region'),names:list()})),
  placeLoad:list(fields('id start end',{place:fields('id')})),
  manage:fields('',{places:list(place),requests:list(placeRequest)}),requests:list(placeRequest),
 }),
 'guidance-teachers':fields('date viewerId canView canManage',{
  services:list(fields('id title date startTime endTime version',{slots:list(fields('location position memberId name'))})),
 }),
 'morning-prayer':fields('version timezone setupComplete meetingAccessConfigured joinWindowMinutes',{
  occurrences:list(occurrence),openDates:list(occurrence),upcoming:list(occurrence),ownHosting:list(occurrence),
  requests:list(fields('id occurrenceId kind status revision date isMine requester')),
  capabilities:list(),eligibleHosts:list(fields('id name canSignIn')),pausedHosts:list(named),
  drafts:list(material),materials:list(material),materialCatalog:list(material),
  meetingStates:list(fields('occurrenceId ready configured source')),
 }),
 // The dedicated Contacts RPC already scopes to owned records. Its agenda IDs identify follow-ups.
 contacts:list(value=>record(value)&&typeof value.id==='string'&&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.id)
  ?{id:value.id,title:'Private Contacts activity',href:'/modules/contacts',delivery_enabled:false}
  :undefined),
 talk:fields('',{
  spaces:list(fields('name kind new forYou')),
  space:fields('name kind readUpTo newOnly',{
   messages:list(fields('who mine at text namesYou files replies',{
    poll:fields('closed',{choices:list(fields('text votes'))}),
    card:talkCard,latestReplies:list(talkReply),
   })),
   pinned:list(fields('who text')),
  }),
 }),
 concert:fields('canManage invitedCount',{
  event:fields('title date startTime doorsTime venue details capacity rsvpOpen publicRsvp seatsTaken',{
   program:list(fields('position title performers')),
  }),
  myTicket:fields('name partySize checkedInAt'),
 }),
 display:fields('',{
  screens:list(fields('id label enabled draftVersion startsAt endsAt approvedVersion publishedVersion publishedAt publishedUntil motionMode overrideUntil',{
   items:list(slide),publishedItems:list(slide),operatingHours:list(fields('day enabled start end')),
   history:list(fields('generation publishedAt until')),
  })),
 }),
} satisfies Record<string,Project>;

export type ProjectedArea=keyof typeof AREA_FIELDS;

export function projectArea(area:ProjectedArea,value:unknown):unknown{
 return AREA_FIELDS[area](value)??null;
}

// First pilot sends only own published duties and room availability, not names, notes,
// IDs unrelated to availability, other member assignments, or earlier chat history.
const pilotWorship=fields('timezone now',{
 services:list(value=>{
  if(!record(value)||value.status!=='published'||!Array.isArray(value.assignments))return undefined;
  const mine=value.assignments.filter(a=>record(a)&&a.isMine===true);
  return mine.length?fields('worship period startsAt endsAt',{assignments:list(fields('dutyId'))})({...value,assignments:mine}):undefined;
 }),
 duties:list(fields('id label')),
});
const pilotRooms=fields('day today nowMinute open close step bookingsOpen firstDay ready takeover',{
 resources:list(fields('id name kind active')),
 blocks:list(fields('start end resourceId')),
 bookings:list(fields('resourceId day start end state',{resourceIds:list()})),
});
export function projectPilotArea(id:string,data:unknown):unknown{
 if(id==='worship-duty')return pilotWorship(data)??null;
 if(id==='study-rooms')return pilotRooms(data)??null;
 return null;
}
