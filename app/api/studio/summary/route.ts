import {readStudioSummary} from '../../../../lib/server/studio-summary';

export const dynamic = 'force-dynamic';

const errors = {
 401: 'Sign in to LV Zion.',
 403: 'Studio is available to the LV Zion owner.',
 503: 'Studio status is temporarily unavailable.',
} as const;

export async function GET() {
 const result = await readStudioSummary();
 const body = result.status === 200 ? result.summary : {error: errors[result.status]};
 return Response.json(body, {
  status: result.status,
  headers: {'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow'},
 });
}
