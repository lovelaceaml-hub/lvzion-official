import 'server-only';
import {userClient} from './supabase';
import type {ModuleStatus} from '../module-switches';

export type StudioSummary = {
 modules: {name: string; status: ModuleStatus}[];
 members: {active: number; withSignIn: number};
 matching: {confirmed: number; open: number; exceptions: number; skipped: number};
 worshipDuty: {unfilledAssignments: number; pendingMatches: number};
 studyRooms: {nextBookingDate: string | null; upcomingBookings: number};
 workMission: {
  team: 'brothers' | 'sisters';
  enabled: boolean;
  nextGatheringDate: string | null;
  upcomingGatherings: number;
  seriesLinkConfigured: boolean;
  readyLeaders: number;
 }[];
 mothersLove: {held: number; published: number};
 talk: {openReports: number};
 mediaTeam: {tasksInReview: number};
 concert: {activeEvents: number; nextEventDate: string | null};
};

type StudioResult =
 | {status: 200; summary: StudioSummary}
 | {status: 401 | 403 | 503};

export async function readStudioSummary(): Promise<StudioResult> {
 try {
  const client = await userClient();
  const {data, error} = await client.auth.getUser();
  if (error || !data.user) {
   return {status: error && (error.status === 0 || (error.status ?? 0) >= 500) ? 503 : 401};
  }

  const summary = await client.rpc('studio_owner_summary');
  if (summary.error?.code === '42501') return {status: 403};
  if (summary.error || !summary.data) return {status: 503};
  return {status: 200, summary: summary.data as StudioSummary};
 } catch {
  return {status: 503};
 }
}
