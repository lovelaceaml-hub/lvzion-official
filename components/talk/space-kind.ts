import {spaceTitle,type SpaceKind} from '../../lib/talk/contract';

// The room can arrive from a newer database while the client still uses the earlier Talk contract.
export const isGroupLeaderSpace=(kind:string)=>kind==='group_leaders';
export const talkSpaceTitle=(kind:SpaceKind,name:string)=>isGroupLeaderSpace(kind)?name:spaceTitle(kind,name);
