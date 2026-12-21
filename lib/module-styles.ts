/**
 * Which style each module wears. The shared palette and the compact layout are independent. The shared AppFrame sets
 * data-lvz-module from the first matching route prefix; the palette for each
 * key lives in styles/lvz-tokens.css (Guidance Teachers has a route-scoped token file).
 * See docs/design/LVZ-DESIGN-CONTRACT.md.
 */
export type ModuleIconName='room'|'people'|'sun'|'display'|'calendar'|'heart'|'music'|'clipboard'|'target'|'bell'|'chat'|'apps'|'location'|'book'|'film';
/** ownPalette: keeps its own colors (Concert); every other app wears the shared redesign palette. */
export type ModuleStyle={key:string;routes:string[];title:string;icon:ModuleIconName;atlas:string;darkByDesign?:boolean;ownPalette?:boolean;themedLayout?:boolean};
export const moduleStyles:ModuleStyle[]=[
 {key:'study-rooms',routes:['/modules/study-rooms'],title:'Study Rooms',icon:'room',atlas:'Redesign 2026, shared palette'},
 {key:'contacts',routes:['/modules/contacts'],title:'Contacts',icon:'people',atlas:'Redesign 2026, shared palette'},
 {key:'work-mission',routes:['/modules/work-mission-prayer'],title:'Morning Prayer',icon:'sun',atlas:'Redesign 2026, shared palette'},
 {key:'continuous-display',routes:['/modules/continuous-display','/display-operations-review'],title:'Church Display',icon:'display',atlas:'Redesign 2026, shared palette'},
 {key:'members',routes:['/members/manage','/member-preview','/roster-preview','/enrollment-preview'],title:'Members',icon:'people',atlas:'Redesign 2026, shared palette'},
 {key:'gospel-planning',routes:['/modules/gospel-planning'],title:'Gospel Planning',icon:'clipboard',atlas:'Redesign 2026, shared palette'},
 {key:'preaching',routes:['/modules/preaching'],title:'Preaching',icon:'location',atlas:'Redesign 2026, shared palette'},
 {key:'group-goals',routes:['/modules/group-goals'],title:'Our Group',icon:'target',atlas:'Redesign 2026, shared palette'},
 {key:'announcements',routes:['/modules/announcements'],title:'Announcements',icon:'bell',atlas:'Redesign 2026, shared palette'},
 {key:'worship-duty',routes:['/modules/worship-duty'],title:'Worship Duty',icon:'calendar',atlas:'Redesign 2026, shared palette'},
 {key:'guidance-teachers',routes:['/modules/guidance-teachers'],title:'Guidance Teachers',icon:'book',atlas:'Redesign 2026, shared palette'},
 {key:'media-team',routes:['/modules/media-team'],title:'Media Team',icon:'film',atlas:'Redesign 2026, shared palette'},
 {key:'mothers-love',themedLayout:true,routes:['/modules/mothers-love','/mothers-love'],title:'Mother’s Love',icon:'heart',atlas:'Redesign 2026, shared palette'},
 {key:'concert',routes:['/modules/concert','/concert'],title:'Event Invitation and Registration',icon:'heart',atlas:'Healing Concert, coral and sky blue',ownPalette:true},
 {key:'talk',routes:['/talk'],title:'Talk',icon:'chat',atlas:'Redesign 2026, shared palette'},
 {key:'song-library',routes:['/modules/song-library'],title:'Song library',icon:'music',atlas:'Redesign 2026, shared palette'},
];
const matches=(path:string,route:string)=>path===route||path.startsWith(route+'/');
export function moduleStyleFor(path:string):ModuleStyle|null{
 return moduleStyles.find(m=>m.routes.some(r=>matches(path,r)))??null;
}

/** An override can change the frame title or icon, but cannot opt a themed route into compact styling. */
export function usesCompactLayout(path:string,moduleKey?:string|null):boolean{
 if(matches(path,'/display')||matches(path,'/qr'))return false;
 return !moduleStyles.some(m=>(m.ownPalette||m.themedLayout)&&
  (m.key===moduleKey||m.routes.some(route=>matches(path,route))));
}
