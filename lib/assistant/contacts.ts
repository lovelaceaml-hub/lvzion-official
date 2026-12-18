import {parseDatabaseCommand,parseReceipt} from '../contacts/server-contract.ts';
import type {DatabaseCommand} from '../contacts/server-contract.ts';
import type {RpcCall} from './areas.ts';
import type {RpcClient} from './handler.ts';
import type {Change} from './planner.ts';

export const CONTACTS_COMMAND='contacts_little_command_r1';
export const OPEN_CONTACTS='Open the contact in Contacts to make that change.';

function isCreate(command:unknown):command is Record<string,unknown>{
 return Boolean(command&&typeof command==='object'&&!Array.isArray(command)&&
  (command as Record<string,unknown>).operation==='create');
}

/** Little has no trusted existing-record selection. A new record gets both identifiers from the server. */
export function prepareContact(command:unknown):Record<string,unknown>{
 if(!isCreate(command))throw new Error(OPEN_CONTACTS);
 const data=command.data;
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Enter the new contact details.');
 return {...command,id:crypto.randomUUID(),version:0,data:{preferred:'unknown',...data}};
}

export function contactCall(command:unknown):RpcCall{
 if(!isCreate(command))throw new Error(OPEN_CONTACTS);
 return {rpc:CONTACTS_COMMAND,args:parseDatabaseCommand(command)};
}

const preference:Record<string,string>={unknown:'No preference',phone:'Phone',email:'Email',text:'Text'};
export function contactDetails(command:DatabaseCommand):Change[]{
 const data=command.p_data;
 const line=(label:string)=>({area:'contacts',kind:'change',label});
 return [
  line(`Add ${data.name} to Contacts`),
  line(`Preferred contact method: ${preference[data.preferred??'unknown']}`),
  ...(data.phone?[line(`Phone: ${data.phone}`)]:[]),
  ...(data.met_at?[line(`Where you met: ${data.met_at}`)]:[]),
  ...(data.met_with?[line(`Who was with you: ${data.met_with}`)]:[]),
  ...(data.met_on?[line(`Date you met: ${data.met_on}`)]:[]),
 ];
}

export function isContactReceipt(data:unknown,args:Record<string,unknown>):boolean{
 if(typeof args.p_id!=='string'||typeof args.p_version!=='number')return false;
 try{return parseReceipt(data,args.p_id).version===args.p_version+1;}catch{return false;}
}

/** A status read with the exact validated arguments. It never issues a Contacts command. */
export async function savedContact(client:RpcClient,command:RpcCall):Promise<boolean>{
 if(command.rpc!==CONTACTS_COMMAND)return false;
 try{
  const {data,error}=await client.rpc('contacts_little_receipt_r1',command.args);
  return !error&&data===true;
 }catch{return false;}
}
