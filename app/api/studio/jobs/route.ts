import {reply} from '../../../../lib/server/http';
import {readStudioJobHealth} from '../../../../lib/server/studio-job-health';

export const dynamic = 'force-dynamic';

const errors = {
 401: 'Sign in to LV Zion.',
 403: 'Studio is available to the LV Zion owner.',
 503: 'Job health is temporarily unavailable.',
} as const;

export async function GET() {
 const result = await readStudioJobHealth();
 return reply(result.status === 200 ? {jobs: result.jobs} : {error: errors[result.status]}, result.status);
}
