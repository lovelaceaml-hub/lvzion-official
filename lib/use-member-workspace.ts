'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import type {Workspace} from './contracts';
import {emptyModuleFeed, parseModuleFeed, type ModuleFeed} from './app-runtime';

export function useMemberWorkspace() {
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const response = await fetch('/api/members', {cache: 'no-store', signal: controller.signal});
      const payload = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(payload?.error ?? 'Member workspace unavailable.');
      if (!payload?.self?.id || !payload.permissions) throw new Error('Member workspace unavailable.');
      setData(payload);
      setError('');
    } catch (cause) {
      if (controller.signal.aborted) return;
      setData(null);
      const problem = cause instanceof Error ? cause : new Error('Member workspace unavailable.');
      setError(problem.message);
      throw problem;
    }
  }, []);

  useEffect(() => {
    // The hook displays read failures. Mutation callers also receive a rejected refresh.
    const onFocus = () => { void refresh().catch(() => {}); };
    onFocus();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      active.current?.abort();
    };
  }, [refresh]);

  return {data, error, refresh};
}

export function useMemberFeed(workspace: Workspace | null) {
  const [feed, setFeed] = useState<ModuleFeed>(emptyModuleFeed);
  // True once the feed really loaded; an empty feed after a failure is not an answer (the sheep count waits for it).
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!workspace) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/members/experience', {cache: 'no-store', signal: controller.signal});
        const next = response.ok ? parseModuleFeed(await response.json()) : emptyModuleFeed();
        if (!controller.signal.aborted) {setFeed(next); setReady(response.ok); setFailed(!response.ok);}
      } catch {
        if (!controller.signal.aborted) {setFeed(emptyModuleFeed()); setReady(false); setFailed(true);}
      }
    }
    void load();
    return () => controller.abort();
  }, [workspace]);
  return [feed, setFeed, ready, failed] as const;
}
