const launch = /^#lvz-studio=([A-Za-z0-9_-]{1,512})$/;
const themes = ['inherit', 'light', 'dark'] as const;
const densities = ['inherit', 'compact', 'comfortable'] as const;
const scales = [100, 110, 120] as const;
const accents = ['brand', 'blue', 'teal', 'plum', 'amber'] as const;
const layouts = ['auto', 'list', 'split'] as const;

export type StudioPreview = {
  v: 1;
  path: string;
  theme: typeof themes[number];
  density: typeof densities[number];
  scale: typeof scales[number];
  accent: typeof accents[number];
  layout: typeof layouts[number];
};

// Exact, implemented core pages only. In particular, a Talk conversation can mark messages read on load.
const corePages = new Set([
  '/members', '/members/manage', '/appearance',
  '/settings/apps', '/settings/calendar', '/settings/home', '/settings/notifications',
  '/modules/announcements', '/modules/contacts', '/modules/continuous-display',
  '/modules/group-goals', '/modules/media-team', '/modules/preaching',
  '/modules/study-rooms', '/modules/study-rooms/members', '/modules/work-mission-prayer',
  '/modules/worship-duty', '/modules/worship-duty/setup',
  '/talk', '/talk/activity', '/talk/reports', '/talk/saved', '/talk/scheduled',
  '/talk/settings', '/talk/threads',
]);

function isOneOf<T>(values: readonly T[], value: unknown): value is T {
  return values.some(option => option === value);
}

export function parseStudioPreview(hash: string, pathname: string): StudioPreview | null {
  if (!corePages.has(pathname)) return null;
  const match = launch.exec(hash);
  if (!match || match[0] !== hash) return null;
  try {
    const bytes = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    // Reject alternate spellings with nonzero padding bits.
    const canonical = btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (canonical !== match[1]) return null;
    const payload: unknown = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(
      Uint8Array.from(bytes, char => char.charCodeAt(0)),
    ));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const {v, path, theme, density, scale, accent, layout, ...extra} = payload as Record<string, unknown>;
    if (Object.keys(extra).length || v !== 1 || path !== pathname ||
        !isOneOf(themes, theme) || !isOneOf(densities, density) || !isOneOf(scales, scale) ||
        !isOneOf(accents, accent) || !isOneOf(layouts, layout)) return null;
    return {v, path, theme, density, scale, accent, layout};
  } catch {
    return null;
  }
}

/** Reapply an explicit theme after the normal appearance sync, restoring its latest value on exit. */
export function applyStudioScheme(root: HTMLElement, theme: 'light' | 'dark') {
  let normalScheme: string | undefined;
  function write(scheme: string | undefined) {
    if (scheme === undefined) delete root.dataset.lvzScheme;
    else root.dataset.lvzScheme = scheme;
  }
  function refresh() {
    normalScheme = root.dataset.lvzScheme;
    write(theme === 'dark' ? 'dark' : undefined);
  }
  refresh();
  return {refresh, restore: () => write(normalScheme)};
}
