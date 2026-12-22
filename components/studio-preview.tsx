'use client';

import {useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {subscribeToAppearance} from '../lib/appearance';
import {applyStudioScheme, parseStudioPreview, type StudioPreview} from '../lib/studio/preview';
import {X} from './home-icons';
import './studio-preview.css';

const ownerCheckInterval = 30_000;

async function verifyOwner(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch('/api/studio/owner', {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    return response.ok && (await response.json())?.owner === true;
  } catch {
    return false;
  }
}

function unrelatedDialogOpen() {
  return Boolean(document.querySelector('dialog[open]:not(.lvz-switcher)'));
}

export function useStudioPreview(path: string, enabled: boolean) {
  const [active, setActive] = useState<StudioPreview | null>(null);
  const dismiss = useRef<() => void>(() => {});
  const preview = enabled && active?.path === path ? active : null;

  useLayoutEffect(() => {
    if (!enabled) return;
    let pending: AbortController | undefined;
    let activeUrl: string | undefined;
    let attemptedUrl: string | undefined;

    function exit() {
      pending?.abort();
      pending = undefined;
      activeUrl = undefined;
      setActive(null);
    }

    async function launch() {
      const url = window.location.href;
      if (url === activeUrl || url === attemptedUrl) return;
      exit();
      attemptedUrl = url;
      const {hash, pathname} = window.location;
      const afterAppsShortcut = new URL(url);
      // AppFrame consumes ?apps=1 independently when it opens the real Apps sheet.
      if (afterAppsShortcut.searchParams.get('apps') === '1') afterAppsShortcut.searchParams.delete('apps');
      const request = parseStudioPreview(hash, path);
      if (!request || path !== pathname || unrelatedDialogOpen()) return;

      const controller = new AbortController();
      pending = controller;
      const owner = await verifyOwner(controller.signal);
      if (pending === controller) pending = undefined;
      const current = window.location.href;
      if (!owner || controller.signal.aborted ||
          (url !== current && afterAppsShortcut.href !== current) || unrelatedDialogOpen()) return;
      try {
        window.history.replaceState(window.history.state, '', pathname + window.location.search);
      } catch {
        return; // A launch is valid only if its hash can be consumed.
      }
      activeUrl = window.location.href;
      attemptedUrl = undefined;
      setActive(request);
    }

    async function recheck() {
      if (!activeUrl) return;
      if (activeUrl !== window.location.href) {
        exit();
        return;
      }
      if (pending && !pending.signal.aborted) return;
      const controller = new AbortController();
      pending = controller;
      const owner = await verifyOwner(controller.signal);
      if (controller.signal.aborted) return;
      pending = undefined;
      if (!owner || activeUrl !== window.location.href) exit();
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') void recheck();
    };
    const onNavigation = () => { void launch(); };

    dismiss.current = exit;
    onNavigation();
    window.addEventListener('hashchange', onNavigation);
    window.addEventListener('popstate', onNavigation);
    window.addEventListener('pagehide', exit);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(recheck, ownerCheckInterval);
    return () => {
      exit();
      dismiss.current = () => {};
      window.removeEventListener('hashchange', onNavigation);
      window.removeEventListener('popstate', onNavigation);
      window.removeEventListener('pagehide', exit);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [path, enabled]);

  return {preview, dismissPreview: () => dismiss.current()};
}

const blockedEvents = [
  'click', 'auxclick', 'keydown', 'keypress', 'keyup', 'submit',
  'beforeinput', 'input', 'change', 'paste', 'cut', 'drop',
] as const;

export function StudioPreviewChip({preview, dismiss, apps}: {
  preview: StudioPreview;
  dismiss: () => void;
  apps: boolean;
}) {
  const [appsHeading, setAppsHeading] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setAppsHeading(apps ? document.querySelector('.app-frame .lvz-switcher-heading') : null);
  }, [apps]);
  useLayoutEffect(() => {
    const scheme = preview.theme === 'inherit' ? null :
      applyStudioScheme(document.documentElement, preview.theme);
    const unsubscribe = scheme && subscribeToAppearance(scheme.refresh);
    function blockAction(event: Event) {
      if (event.target instanceof Element && event.target.closest('.studio-preview-chip')) return;
      // Custom controls handle keys directly. Preserve native Tab traversal, Escape
      // for a modal, and document scrolling without delivering keys to the app.
      const nativeKeyBehavior = event instanceof KeyboardEvent &&
        (event.key === 'Tab' || event.key === 'Escape' ||
          event.target === document.body || event.target === document.documentElement);
      if (!nativeKeyBehavior) event.preventDefault();
      event.stopImmediatePropagation();
    }
    for (const event of blockedEvents) window.addEventListener(event, blockAction, true);
    return () => {
      for (const event of blockedEvents) window.removeEventListener(event, blockAction, true);
      unsubscribe?.();
      scheme?.restore();
    };
  }, [preview.theme]);

  const chip = <div className="studio-preview-chip">
    <button type="button" aria-label="Exit read-only Studio preview"
      onClick={dismiss}>
      <span role="status">Read-only preview</span><X size={16} aria-hidden="true"/>
    </button>
  </div>;
  return appsHeading ? createPortal(chip, appsHeading) : chip;
}
