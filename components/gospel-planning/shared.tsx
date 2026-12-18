/**
 * Groups & Gospel Planning joined Our Group in the group merge (one app plan, build thread B1); its screens
 * are components/group-goals/gospel-plan.tsx and gospel-roles.tsx. Only this helper stays here, because
 * Talk imports it.
 */
export function newRequestId():string{return crypto.randomUUID();}
