import 'server-only';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {studioOwnerStatus} from '../studio/preview-owner';
import {requireMember} from './supabase';

export type StudioMap = {
  v: 1; commit: string; at: string;
  pages: {route: string; file: string; uses: number[]}[];
  components: {file: string; name: string; exports: string[]; pages: string[]; everywhere?: boolean}[];
  classes: Record<string, number[]>;
  rules: Record<string, string[]>;
  strings: Record<string, number[]>;
  tokens: {name: string; light: string; dark: string}[];
};
let map: Promise<StudioMap> | undefined;
/** The map of the app's source, written by scripts/studio-map.mjs with every build. */
export function readStudioMap(): Promise<StudioMap> {
  map ??= readFile(join(process.cwd(), '.studio', 'map.json'), 'utf8').then(text => JSON.parse(text) as StudioMap);
  map.catch(() => { map = undefined; });
  return map;
}
export const studioOwner = () => studioOwnerStatus(requireMember, client => client.rpc('module_switches'));
