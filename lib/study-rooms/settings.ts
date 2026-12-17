import {validDate} from '../las-vegas-time.ts';
import {isPlainObject,uuidPattern} from './domain.ts';
/** The owner's Study Rooms settings. PostgreSQL decides who the owner is. */
export type StudyPerson={id:string;name:string};
export type StudySettings={bookingsOpen:boolean;startGrace:number;managers:StudyPerson[];candidates:StudyPerson[];/** Absent until the database has the first-day setting. */firstDay?:string|null;/** Confirmed, unfinished bookings dated before firstDay. */earlyBookings?:number};
export type StudySettingsCommand={action:'booking.set'|'grace.set';on:boolean}|{action:'manager.add'|'manager.remove';memberId:string}|{action:'firstDay.set';day:string|null};

export function parseStudySettings(value:unknown):StudySettingsCommand{
 if(!isPlainObject(value))throw Error('Invalid settings change.');
 const {action,on,memberId,day}=value,only=(field:string)=>Object.keys(value).every(k=>k==='action'||k===field);
 if((action==='booking.set'||action==='grace.set')&&typeof on==='boolean'&&only('on'))return {action,on};
 if((action==='manager.add'||action==='manager.remove')&&typeof memberId==='string'&&uuidPattern.test(memberId)&&only('memberId'))return {action,memberId};
 if(action==='firstDay.set'&&(day===null||(typeof day==='string'&&validDate(day)))&&only('day'))return {action,day};
 throw Error('Invalid settings change.');
}
