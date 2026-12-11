import {handleAssistantRequest} from '../../../../lib/assistant/handler';
import {assistantDependencies} from '../../../../lib/assistant/route-support';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:Request){return handleAssistantRequest(request,'ask',assistantDependencies);}
