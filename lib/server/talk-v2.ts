import 'server-only';

/** Server gate for the approved Talk redesign. */
export const talkV2Enabled=()=>process.env.LVZ_TALK_V2_ENABLED==='true';
