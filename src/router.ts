import { useSyncExternalStore } from 'react';
import type { Entity } from './api';

export type Route =
  | { page: 'home' }
  | { page: 'namespace'; id: string; tab: 'overview' | 'queues' | 'topics' }
  | { page: 'topic'; id: string; topic: string }
  | { page: 'entity'; id: string; entity: Entity; tab: 'overview' | 'explorer' | 'properties' };

export const link = {
  home: '#/',
  namespace: (id: string, tab = 'overview') => `#/${encodeURIComponent(id)}/${tab}`,
  topic: (id: string, topic: string) => `#/${encodeURIComponent(id)}/topic/${encodeURIComponent(topic)}`,
  entity: (id: string, e: Entity, tab = 'explorer') => ('queue' in e
    ? `#/${encodeURIComponent(id)}/queue/${encodeURIComponent(e.queue)}/${tab}`
    : `#/${encodeURIComponent(id)}/topic/${encodeURIComponent(e.topic)}/subscription/${encodeURIComponent(e.subscription)}/${tab}`),
};

export function parseRoute(hash: string): Route {
  let p: string[];
  try {
    p = hash.replace(/^#?\/?/, '').split('/').map(decodeURIComponent);
  } catch {
    return { page: 'home' };
  }
  const [id, kind, name, a, b, c] = p;
  if (!id) return { page: 'home' };
  const tab = (t?: string) => (t === 'overview' || t === 'properties' ? t : 'explorer');
  if (kind === 'queue' && name) return { page: 'entity', id, entity: { queue: name }, tab: tab(a) };
  if (kind === 'topic' && name && a === 'subscription' && b) return { page: 'entity', id, entity: { topic: name, subscription: b }, tab: tab(c) };
  if (kind === 'topic' && name) return { page: 'topic', id, topic: name };
  return { page: 'namespace', id, tab: kind === 'queues' || kind === 'topics' ? kind : 'overview' };
}

const subscribe = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash);
export const go = (to: string) => { window.location.hash = to; };