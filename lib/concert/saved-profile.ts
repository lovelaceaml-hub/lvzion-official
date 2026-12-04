// The registrant's own details, kept only in this device's browser so the
// next registration or invitation starts filled in. Every field stays editable.
export type SavedProfile = {fullName: string; email: string; leader: string};

const KEY = 'lvz.concert.me.v1';
const clean = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 254) : '';

export function loadProfile(): SavedProfile | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown>;
    const profile = {fullName: clean(data.fullName), email: clean(data.email), leader: clean(data.leader)};
    return profile.fullName || profile.email || profile.leader ? profile : null;
  } catch { return null; }
}

export function saveProfile(update: Partial<SavedProfile>) {
  try {
    const current = loadProfile() ?? {fullName: '', email: '', leader: ''};
    const next = {...current};
    for (const key of ['fullName', 'email', 'leader'] as const) {
      const value = clean(update[key]);
      if (value) next[key] = value;
    }
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage unavailable: nothing to remember */ }
}

export function forgetProfile() {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing stored */ }
}
