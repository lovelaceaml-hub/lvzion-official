// Explicitly allow only one LVZ membership in the initial pilot. Full mode is a separate release decision.
export const PILOT_AREAS = ['worship-duty', 'study-rooms'] as const;
export const pilotAreas = (available: ReadonlySet<string>) => new Set(PILOT_AREAS.filter(id => available.has(id)));
export const pilotCanRead = (id: string, enabled: ReadonlySet<string>) => pilotAreas(enabled).has(id as typeof PILOT_AREAS[number]);
export function assistantAccess(env: Record<string, string | undefined>, memberId: string): 'pilot' | 'full' | 'denied' {
 const mode = env.LVZ_ASSISTANT_ACCESS_MODE?.trim() || 'pilot';
 if (mode === 'full') return 'full';
 const allowed = env.LVZ_ASSISTANT_PILOT_MEMBER_ID?.trim();
 return mode === 'pilot' && !!allowed && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(allowed)
  && memberId.toLowerCase() === allowed.toLowerCase() ? 'pilot' : 'denied';
}
