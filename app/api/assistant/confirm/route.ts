import {handleAssistantRequest} from '../../../../lib/assistant/handler';
import {assistantDependencies} from '../../../../lib/assistant/route-support';
export const dynamic='force-dynamic';
export async function POST(request:Request){return handleAssistantRequest(request,'confirm',assistantDependencies);}
