/**
 * The module sign-up point (one app plan hm-p02). The shared frame (drawer, sheep, Home, My Week) reads
 * what modules offer through these shapes only and never imports a module's own code. A module registers
 * by adding one line to lib/frame/modules.ts. Every read goes through the module's own endpoint, which
 * checks access again on the server; a module that is off or not open to the member returns null.
 */
import type {AlertItem} from './sheep.ts';

/** What one module wants on the sheep right now. */
export type SheepSnapshot={
 items:AlertItem[];
 /** The member opened the assistant: remember what was seen and return the items that are left. */
 markSeen():AlertItem[];
 /** Worship Duty only: this member plans songs for a service (the assistant offers song help). */
 canPreside?:boolean;
 /** Worship Duty only: this member manages a department (the assistant offers planning help). */
 canManage?:boolean;
};
export type SheepSource={
 /** Load this member's items; null when the module is off, not set up or not open to them. */
 load():Promise<SheepSnapshot|null>;
 /** Open the place an item is about. */
 goTo(item:AlertItem):void;
 /** Window events after which the sheep reads this module again. */
 changedEvents?:readonly string[];
};
export type FrameModule={
 /** The module key, as in lib/module-styles.ts. */
 id:string;
 sheep?:SheepSource;
};
