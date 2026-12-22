import 'server-only';
import type {CronOutcome} from '../cron-outcomes';
import {userClient} from './supabase';

export type StudioJobHealth = {
 job: 'talk-maintenance' | 'concert-outreach';
 started_at: string | null;
 finished_at: string | null;
 outcome: CronOutcome | null;
 completed: number | null;
 failed: number | null;
 waiting: number | null;
 last_success_at: string | null;
 stale: boolean;
};

type StudioJobResult = {status: 200; jobs: StudioJobHealth[]} | {status: 401 | 403 | 503};

export async function readStudioJobHealth(): Promise<StudioJobResult> {
 try {
  const client = await userClient();
  const {data, error} = await client.auth.getUser();
  if (error || !data.user) {
   return {status: error && (error.status === 0 || (error.status ?? 0) >= 500) ? 503 : 401};
  }

  const result = await client.rpc('studio_owner_job_health').abortSignal(AbortSignal.timeout(3_000));
  if (result.error?.code === '42501') return {status: 403};
  if (result.error || !Array.isArray(result.data)) return {status: 503};
  return {status: 200, jobs: result.data as StudioJobHealth[]};
 } catch {
  return {status: 503};
 }
}
