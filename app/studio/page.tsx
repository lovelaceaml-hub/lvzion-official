import {FrameControls} from '../../components/app-frame';
import {MANAGE, PROFILE} from '../../lib/home/member-area';
import {PageHeading, Row, SectionHeader} from '../../components/ui-kit';
import {STATUS_ORDER, STATUS_WORDS} from '../../lib/module-switches';
import {readStudioSummary, type StudioSummary} from '../../lib/server/studio-summary';
import {signInTo} from '../../lib/sign-in-return';
import CopyStatus from './copy-status';
import StudioJobHealth from './job-health';
import styles from './studio.module.css';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'LVZ Studio | LV Zion Official', robots: {index: false, follow: false}};

const dateFormat = new Intl.DateTimeFormat('en-US', {
 dateStyle: 'medium', timeZone: 'UTC',
});
const dateLabel = (day: string) => dateFormat.format(new Date(day + 'T00:00:00Z'));

function Operations({summary}: {summary: StudioSummary}) {
 const {members, matching, worshipDuty, studyRooms, workMission, mothersLove, talk, mediaTeam, concert} = summary;
 const matchingTracked = matching.confirmed + matching.open + matching.exceptions + matching.skipped;
 return <section aria-labelledby="studio-operations">
  <Row title="Workbench" href="/studio/workbench" detail="See any page at any size, change it, and send it to be built" />
  <SectionHeader id="studio-operations" title="Operations" />
  <Row title="Member sign-in and matching" href="/members/manage" detail={<>
   <span>{members.active ? `${members.withSignIn} of ${members.active} active members can sign in` : 'No active members'}</span>
   <span>{matchingTracked
    ? `Worship Duty matches · ${matching.confirmed} confirmed · ${matching.open} open · ${matching.exceptions} exceptions · ${matching.skipped} skipped`
    : 'No Worship Duty matches listed'}</span>
  </>} className={styles.row} />
  <Row title="Worship Duty" href="/modules/worship-duty" className={styles.row} detail={<>
   <span>{worshipDuty.unfilledAssignments
    ? `${worshipDuty.unfilledAssignments} vacant upcoming ${worshipDuty.unfilledAssignments === 1 ? 'slot' : 'slots'}`
    : 'No vacant upcoming slots'}</span>
   {worshipDuty.pendingMatches > 0 ? <span>{worshipDuty.pendingMatches} occupied {worshipDuty.pendingMatches === 1 ? 'slot' : 'slots'} awaiting a match</span> : null}
  </>} />
  <Row title="Study Rooms" href="/modules/study-rooms" detail={studyRooms.nextBookingDate
   ? `${studyRooms.upcomingBookings} bookings from today · Next ${dateLabel(studyRooms.nextBookingDate)}`
   : 'No confirmed bookings from today'} />
  {workMission.length ? workMission.map(team => <Row key={team.team} className={styles.row}
   title={team.team === 'brothers' ? 'Work Mission · Brothers' : 'Work Mission · Sisters'}
   href={process.env.LVZ_WORK_MISSION_TEAMS_ENABLED === 'true'
    ? '/modules/work-mission-prayer?team=' + team.team : '/modules/work-mission-prayer'}
   detail={<>
    <span>{team.nextGatheringDate
     ? `${team.upcomingGatherings} verified upcoming gatherings · Next ${dateLabel(team.nextGatheringDate)}`
     : 'No upcoming verified gatherings'}</span>
    <span>{team.readyLeaders === 1 ? '1 ready leader' : `${team.readyLeaders} ready leaders`} · {team.seriesLinkConfigured ? 'Series link on file' : 'Series link missing'}{team.enabled ? '' : ' · Series off'}</span>
   </>} />) : <Row title="Work Mission" href="/modules/work-mission-prayer" detail="No team schedules configured" />}
  <Row title="Mother’s Love" href="/modules/mothers-love/manage" detail={`${mothersLove.held} held · ${mothersLove.published} published`} />
  <Row title="Talk" href="/talk/reports" detail={talk.openReports ? `${talk.openReports} open reports` : 'No open reports'} />
  <Row title="Media Department" href="/modules/media-team" detail={mediaTeam.tasksInReview ? `${mediaTeam.tasksInReview} tasks in review` : 'No tasks in review'} />
  <Row title="Concert" href="/modules/concert" detail={concert.nextEventDate
   ? `${concert.activeEvents} active events from today · Next ${dateLabel(concert.nextEventDate)}` : 'No active events from today'} />
  <StudioJobHealth />
 </section>;
}

function AppStatus({modules}: {modules: StudioSummary['modules']}) {
 return <section aria-labelledby="studio-app-status">
  <SectionHeader id="studio-app-status" title="App status" />
  <Row title="Manage app status" href="/settings/apps" />
  {modules.length ? STATUS_ORDER.map(status => {
   const group = modules.filter(module => module.status === status);
   if (!group.length) return null;
   return <div className={styles.group} key={status}>
    <SectionHeader level={3} title={STATUS_WORDS[status].label} />
    <ul>{group.map((module, index) => <li key={index}>{module.name}</li>)}</ul>
   </div>;
  }) : <p>No apps configured.</p>}
 </section>;
}

export default async function StudioPage() {
 const result = await readStudioSummary();
 return <div className={styles.page}>
  {result.status === 200 ? <FrameControls title="LVZ Studio" module={null}
   left={{label: 'Back to Manage', icon: 'people', href: MANAGE}}
   right={{label: 'Profile', icon: 'user', href: PROFILE}}
  /> : null}
  <PageHeading title="LVZ Studio">
   {result.status === 200 ? <CopyStatus checkedAt={new Date().toISOString()} summary={result.summary} /> : null}
  </PageHeading>
  {result.status === 200 ? <div className={styles.panes}>
   <Operations summary={result.summary} />
   <AppStatus modules={result.summary.modules} />
  </div> : result.status === 401 ? (
   <Row title="Sign in to LV Zion" href={signInTo('studio')} />
  ) : result.status === 403 ? <p>Studio is available to the LV Zion owner.</p> : <>
   <p role="status">Studio status is temporarily unavailable.</p>
   <Row title="Try again" href="/studio" />
  </>}
 </div>;
}
