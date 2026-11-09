'use client';

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'revora.sidebar.collapsed';
const CHANGE_EVENT = 'revora:sidebar';

function subscribe(cb: () => void) {
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether the desktop sidebar is collapsed to icons. Expanded by default; the choice is remembered per browser. */
export function useSidebarCollapsed(): [boolean, () => void] {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const toggle = () => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? '0' : '1');
    } catch {
      /* storage blocked: the toggle does nothing */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  return [collapsed, toggle];
}
