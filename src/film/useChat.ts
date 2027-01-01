import { useCallback, useEffect, useState } from 'react';
import { ALL_GAMES, type Chat, type ChatApp, type ChatAppId, type Lesson } from '../capture/api';

const POLL_MS = 400;
/** How often to ask whether an answer has been saved by now. */
const UNSAVED_MS = 2_000;
const APP_KEY = 'hexline.chat.app';

export async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch(`/api/${path}`, method === 'GET' ? undefined : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? `Hexline answered ${response.status}.`);
  return result;
}

/** The AI app the player picked last. */
export const remembered = () => { try { return localStorage.getItem(APP_KEY); } catch { return null; } };

/**
 * Whether the player asked to see earlier talk that can give away what is hidden. That was about what had been said by
 * then: whoever hides rounds again may have talked about them since.
 */
export function useUncovered(hiddenFrom?: number): [boolean, () => void] {
  const [uncovered, setUncovered] = useState(false);
  const [before, setBefore] = useState(hiddenFrom);
  if (before !== hiddenFrom) {
    setBefore(hiddenFrom);
    if (hiddenFrom === undefined || hiddenFrom < (before ?? Infinity)) setUncovered(false);
  }
  return [uncovered && hiddenFrom !== undefined, () => setUncovered(true)];
}

/** The review conversation about one recording or about all games, the apps that can hold it, and the lessons kept from all of them. */
export function useChat(recording: string) {
  const [chat, setChat] = useState<Chat>();
  const [apps, setApps] = useState<ChatApp[]>();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [picked, setPicked] = useState<string | null>(remembered);
  const [error, setError] = useState<string>();

  /** Runs a request and says whether it worked. */
  const attempt = useCallback(async (work: () => Promise<void>) => {
    setError(undefined);
    try { await work(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
  }, []);

  const path = recording === ALL_GAMES ? `chat/${ALL_GAMES}` : `recordings/${recording}/chat`;
  const findApps = useCallback(() => attempt(async () => { setApps(undefined); setApps(await request<ChatApp[]>('chat/apps')); }), [attempt]);
  useEffect(() => {
    void attempt(async () => setChat(await request<Chat>(path)));
    void attempt(async () => setLessons(await request<Lesson[]>('lessons')));
    void findApps();
  }, [attempt, findApps, path]);

  // Asking again and again works the same in the desktop app and the browser, and an answer goes on while nobody looks.
  useEffect(() => {
    if (!chat?.answering && !chat?.unsaved) return;
    let live = true;
    const timer = setTimeout(() => {
      request<Chat>(path).then((next) => { if (live) setChat(next); }, () => { if (live) setChat({ ...chat }); });
    }, chat.answering ? POLL_MS : UNSAVED_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [chat, path]);

  const ready = (apps ?? []).filter((a) => !a.problem);
  const app = ready.find((a) => a.id === picked)?.id ?? ready[0]?.id;

  return {
    chat, apps, app, lessons, error, findApps,
    pick(id: ChatAppId) {
      setPicked(id);
      try { localStorage.setItem(APP_KEY, id); } catch { /* remembered until the page closes */ }
    },
    send: (text: string, second?: number, hiddenFrom?: number, uncovered?: true) => attempt(async () => setChat(await request<Chat>(path, 'POST', { app, text, second, hiddenFrom, uncovered }))),
    retry: (hiddenFrom?: number) => attempt(async () => setChat(await request<Chat>(path, 'POST', { app, hiddenFrom }))),
    stop: () => attempt(async () => setChat(await request<Chat>(`${path}/stop`, 'POST'))),
    clear: () => attempt(async () => setChat(await request<Chat>(path, 'DELETE'))),
    addLesson: (text: string) => attempt(async () => setLessons(await request<Lesson[]>('lessons', 'POST', { recording, text }))),
    removeLesson: (id: string) => attempt(async () => setLessons(await request<Lesson[]>(`lessons/${id}`, 'DELETE'))),
  };
}
