import {isUuid} from './contract.ts';

export const REPORT_REASON_LIMIT=500;
export type ReportOutcome='dismissed'|'removed';
export type ReportSubmission={messageId:string;reason:string};
export type ReportResolution={outcome:ReportOutcome;confirmed:true};
export type ReportReceipt={id:string};
export type ReportResolutionReceipt=ReportReceipt&{outcome:ReportOutcome};
export type ReportCase={id:string;createdAt:string;closedAt:string|null;outcome:ReportOutcome|null};
export type ReportQueue={openCount:number;cases:ReportCase[]};
export type ReportCount=Pick<ReportQueue,'openCount'>;
export type ReportDetail=
 |{id:string;createdAt:string;closedAt:null;outcome:null;text:string|null;reason:string;canRemove:boolean;reporter:{id:string;name:string}}
 |{id:string;createdAt:string;closedAt:string;outcome:ReportOutcome;reporter:{id:string;name:string}};

const record=(value:unknown):Record<string,unknown>|null=>
 value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const outcome=(value:unknown):value is ReportOutcome=>value==='dismissed'||value==='removed';
const date=(value:unknown):value is string=>typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value));
const count=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const controls=/[\u0000-\u0009\u000b-\u001f\u007f]/;

export function parseReportSubmission(value:unknown):ReportSubmission|null{
 const input=record(value);
 if(!input||Object.keys(input).length!==2||!isUuid(input.messageId)||typeof input.reason!=='string'||controls.test(input.reason))return null;
 const reason=input.reason.trim();
 return reason&&[...reason].length<=REPORT_REASON_LIMIT?{messageId:input.messageId.toLowerCase(),reason}:null;
}

export function parseReportResolution(value:unknown):ReportResolution|null{
 const input=record(value);
 return input&&Object.keys(input).length===2&&outcome(input.outcome)&&input.confirmed===true?
  {outcome:input.outcome,confirmed:true}:null;
}

export function reportReceipt(value:unknown):ReportReceipt|null{
 const row=record(value);
 return row&&isUuid(row.id)?{id:row.id}:null;
}

export function reportResolutionReceipt(value:unknown,id:string,expected:ReportOutcome):ReportResolutionReceipt|null{
 const row=record(value);
 return row?.id===id&&row.outcome===expected?{id,outcome:expected}:null;
}

export function reportCount(value:unknown):ReportCount|null{
 const row=record(value);
 return row&&count(row.openCount)?{openCount:row.openCount}:null;
}

function reportCase(value:unknown):ReportCase|null{
 const row=record(value);
 if(!row||!isUuid(row.id)||!date(row.createdAt))return null;
 if(row.outcome===null&&row.closedAt===null)return {id:row.id,createdAt:row.createdAt,outcome:null,closedAt:null};
 if(!outcome(row.outcome)||!date(row.closedAt))return null;
 return {id:row.id,createdAt:row.createdAt,outcome:row.outcome,closedAt:row.closedAt};
}

export function reportQueue(value:unknown):ReportQueue|null{
 const total=reportCount(value);
 const row=record(value);
 if(!total||!Array.isArray(row?.cases))return null;
 const cases:ReportCase[]=[];
 for(const item of row.cases){
  const metadata=reportCase(item);
  if(!metadata)return null;
  cases.push(metadata);
 }
 return {...total,cases};
}

export function reportDetail(value:unknown,id:string):ReportDetail|null{
 const row=record(value);
 const metadata=reportCase(value);
 const reporter=record(row?.reporter);
 if(!row||metadata?.id!==id||!reporter||!isUuid(reporter.id)||typeof reporter.name!=='string')return null;
 const identity={id:reporter.id,name:reporter.name};
 if(metadata.outcome!==null&&metadata.closedAt!==null)return {...metadata,outcome:metadata.outcome,closedAt:metadata.closedAt,reporter:identity};
 if(typeof row.reason!=='string'||typeof row.canRemove!=='boolean'||(row.text!==null&&typeof row.text!=='string'))return null;
 return {...metadata,outcome:null,closedAt:null,text:row.text,reason:row.reason,canRemove:row.canRemove,reporter:identity};
}
