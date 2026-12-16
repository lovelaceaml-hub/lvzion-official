import {isPlainObject,uuidPattern} from './domain.ts';
/** The owner's Study Rooms settings. PostgreSQL decides who the owner is. */
export type StudyPerson={id:string;name:string};
export type StudySettings={bookingsOpen:boolean;startGrace:number;managers:StudyPerson[];candidates:StudyPerson[]};
export type StudySettingsCommand={action:'booking.set'|'grace.set';on:boolean}|{action:'manager.add'|'manager.remove';memberId:string};

export function parseStudySettings(value:unknown):StudySettingsCommand{
 if(!isPlainObject(value))throw Error('Invalid settings change.');
 const {action,on,memberId}=value,only=(field:string)=>Object.keys(value).every(k=>k==='action'||k===field);
 if((action==='booking.set'||action==='grace.set')&&typeof on==='boolean'&&only('on'))return {action,on};
 if((action==='manager.add'||action==='manager.remove')&&typeof memberId==='string'&&uuidPattern.test(memberId)&&only('memberId'))return {action,memberId};
 throw Error('Invalid settings change.');
}
