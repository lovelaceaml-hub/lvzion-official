import type {AiModelHandle} from './model.ts';

export function mediaAiDispatchUnavailable(handle:AiModelHandle, config:{enabled?:string;apiKey?:string}):string|null {
 if(handle!=='gpt')return `Queued for @${handle} on its matching external worker.`;
 if(config.enabled!=='true')return 'Queued: paid @gpt execution is not enabled.';
 if(!config.apiKey?.trim())return 'Queued: @gpt provider credentials are not configured.';
 return null;
}

