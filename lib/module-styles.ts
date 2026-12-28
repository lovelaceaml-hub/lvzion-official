/**
 * Which style each module wears. The shared palette and the compact layout are independent. The shared AppFrame sets
 * data-lvz-module from the first matching route prefix; the palette for each
 * key lives in styles/lvz-tokens.css.
 * See docs/design/LVZ-DESIGN-CONTRACT.md.
 */
export type ModuleIconName='room'|'people'|'sun'|'display'|'calendar'|'heart'|'music'|'clipboard'|'target'|'bell'|'chat'|'apps'|'location'|'book'|'film';
/** ownPalette: keeps its own colors (Concert); every other app wears the shared redesign palette. */
export type ModuleStyle={key:string;routes:string[];title:string;icon:ModuleIconName;ownPalette?:boolean;themedLayout?:boolean};
export const moduleStyles:ModuleStyle[]=[
 {key:'study-rooms',routes:['/modules/study-rooms'],title:'Study Rooms',icon:'room'},
 {key:'contacts',routes:['/modules/contacts'],title:'Contacts',icon:'people'},
 {key:'work-mission',routes:['/modules/work-mission-prayer'],title:'Morning Prayer',icon:'sun'},
 {key:'continuous-display',routes:['/modules/continuous-display','/display-operations-review'],title:'Church Display',icon:'display'},
 {key:'members',routes:['/members/manage','/member-preview','/roster-preview','/enrollment-preview'],title:'Members',icon:'people'},
 {key:'gospel-planning',routes:['/modules/gospel-planning'],title:'Gospel Planning',icon:'clipboard'},
 {key:'preaching',routes:['/modules/preaching'],title:'Preaching',icon:'location'},
 {key:'group-goals',routes:['/modules/group-goals'],title:'Our Group',icon:'target'},
 {key:'announcements',routes:['/modules/announcements'],title:'Announcements',icon:'bell'},
 {key:'worship-duty',routes:['/modules/worship-duty'],title:'Worship Duty',icon:'calendar'},
 {key:'media-team',routes:['/modules/media-team'],title:'Media Department',icon:'film'},
 {key:'mothers-love',themedLayout:true,routes:['/modules/mothers-love','/mothers-love'],title:'Mother’s Love',icon:'heart'},
 {key:'concert',routes:['/modules/concert','/concert'],title:'Event Invitation and Registration',icon:'heart',ownPalette:true},
 {key:'talk',routes:['/talk'],title:'Talk',icon:'chat'},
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
