import {Row, SectionHeader, Tag} from '../../components/ui-kit';
import {readStudioJobHealth, type StudioJobHealth} from '../../lib/server/studio-job-health';
import styles from './studio.module.css';

const jobNames = {
 'talk-maintenance': 'Talk maintenance',
 'concert-outreach': 'Concert outreach',
} as const;

const outcomes = {
 succeeded: 'Succeeded',
 partial: 'Partial',
 failed: 'Failed',
} as const;

const dateFormat = new Intl.DateTimeFormat('en-US', {
 dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC',
});

function UtcTime({value}: {value: string}) {
 return <time dateTime={value}>{dateFormat.format(new Date(value))} UTC</time>;
}

function ReceiptDetails({job}: {job: StudioJobHealth}) {
 if (!job.outcome || !job.started_at || !job.finished_at) return <>No run recorded</>;

 const isTalk = job.job === 'talk-maintenance';
 const counts = [
  job.completed === null ? null : `${job.completed} ${isTalk ? 'file queue entries cleared' : 'send attempts accepted'}`,
  job.failed === null ? null : `${job.failed} failed`,
  job.waiting === null ? null : `${job.waiting} ${isTalk ? 'waiting' : 'unsettled'}`,
 ].filter(count => count !== null);

 return <>
  <span>{outcomes[job.outcome]}{job.stale ? <> · <Tag tone="warning">Stale receipt</Tag></> : null}</span>
  <span>Started <UtcTime value={job.started_at} /></span>
  <span>Finished <UtcTime value={job.finished_at} /></span>
  {counts.length ? <span>{counts.join(' · ')}</span> : null}
  {job.outcome !== 'succeeded' || job.last_success_at !== job.started_at
   ? <span>{job.last_success_at ? <>Last successful run started <UtcTime value={job.last_success_at} /></> : 'No success recorded'}</span> : null}
 </>;
}

export default async function StudioJobHealthSection() {
 const result = await readStudioJobHealth();
 if (result.status === 401 || result.status === 403) return null;

 return <section aria-labelledby="studio-job-health">
  <SectionHeader level={3} id="studio-job-health" title="Scheduled jobs" />
  {result.status === 200 ? result.jobs.map(job => <Row key={job.job} className={styles.row}
   title={jobNames[job.job]} detail={<ReceiptDetails job={job} />} />)
   : <p role="status">Job health is temporarily unavailable.</p>}
 </section>;
}
