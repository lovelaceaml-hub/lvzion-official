/**
 * Window events the shared frame and modules use to talk without importing each other.
 * components/assistant/host.tsx re-exports these for older imports.
 */
/** Open the assistant: a given chat, or a new one. */
export const ASSISTANT_OPEN='lvz:assistant-open';
/** The assistant saved a change (pages reload their data). */
export const ASSISTANT_SAVED='lvz:assistant-saved';
/** A page changed Worship Duty data (the sheep re-reads it). */
export const WORSHIP_CHANGED='lvz:worship-changed';
/** A "What's new" item was chosen while the Worship Duty workspace is on screen. */
export const WORSHIP_GOTO='lvz:worship-goto';
/** Open the assistant on a chat, a new chat, or a new chat that asks `ask` straight away. */
export function openAssistant(chatId?:string,ask?:string){window.dispatchEvent(new CustomEvent(ASSISTANT_OPEN,{detail:{chatId,ask}}));}
/** Home worked out a new Needs you count (lib/frame/needs.ts); the sheep shows it. */
export const NEEDS_CHANGED='lvz:needs-changed';
/** The Apps sheet saved the member's favorites ({favorites, favoriteVersion}); Home's Quick access follows. */
export const FAVORITES_CHANGED='lvz:favorites-changed';
/** Open the one Apps sheet from anywhere in a page. */
export const APPS_OPEN='lvz:apps-open';
export function openAppsSheet(){window.dispatchEvent(new Event(APPS_OPEN));}
