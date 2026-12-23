import { useCallback, useEffect, useState } from 'react';
import type { CaptureSnapshot } from './api';

export type Connection =
  | { status: 'connecting' }
  | { status: 'offline' }
  | { status: 'online'; snapshot: CaptureSnapshot };

/** Set by the desktop app's preload script; absent in a plain browser. */
interface DesktopBridge {
  desktop: true;
  captureSnapshot(): Promise<CaptureSnapshot>;
  onCaptureSnapshot(listener: (snapshot: CaptureSnapshot) => void): () => void;
}

declare global {
  interface Window { hexline?: DesktopBridge }
}

const RETRY_MS = 4_000;

/** True inside the Hexline desktop app, where capture runs in the app itself. */
export const inDesktopApp = () => typeof window !== 'undefined' && Boolean(window.hexline?.desktop);

/**
 * Live capture state. In the desktop app it comes from the main process over
 * IPC. In a browser it comes from `npm run capture` over server-sent events,
 * retrying every few seconds, so starting the service brings the page to life
 * without a reload.
 */
export function useCapture() {
  const [connection, setConnection] = useState<Connection>({ status: 'connecting' });

  useEffect(() => {
    const bridge = window.hexline;
    if (bridge?.desktop) {
      let live = true;
      const unsubscribe = bridge.onCaptureSnapshot((snapshot) => setConnection({ status: 'online', snapshot }));
      void bridge.captureSnapshot().then((snapshot) => { if (live) setConnection({ status: 'online', snapshot }); });
      return () => { live = false; unsubscribe(); };
    }

    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      source = new EventSource('/api/capture/events');
      source.onmessage = (event) => setConnection({ status: 'online', snapshot: JSON.parse(event.data) as CaptureSnapshot });
      source.onerror = () => {
        source?.close();
        setConnection({ status: 'offline' });
        retry = setTimeout(connect, RETRY_MS);
      };
    };
    connect();
    return () => { source?.close(); clearTimeout(retry); };
  }, []);

  /** Sends a change to the capture service; throws its error message. State updates arrive by push. */
  const call = useCallback(async <T = unknown>(method: 'POST' | 'PUT' | 'DELETE', path: string, body: object = {}): Promise<T> => {
    const response = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({})) as T & { error?: string };
    if (!response.ok) throw new Error(result.error ?? `The capture service answered ${response.status}.`);
    return result;
  }, []);

  return { connection, call };
}
