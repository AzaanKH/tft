import { useCallback, useEffect, useState } from 'react';
import type { Chat, ChatApp, ChatAppId, Lesson } from '../capture/api';

const POLL_MS = 400;
const APP_KEY = 'hexline.chat.app';

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch(`/api/${path}`, method === 'GET' ? undefined : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? `Hexline answered ${response.status}.`);
  return result;
}

const remembered = () => { try { return localStorage.getItem(APP_KEY); } catch { return null; } };

/** The review conversation about one recording, the apps that can hold it, and the lessons kept from all of them. */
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

  const path = `recordings/${recording}/chat`;
  const findApps = useCallback(() => attempt(async () => { setApps(undefined); setApps(await request<ChatApp[]>('chat/apps')); }), [attempt]);
  useEffect(() => {
    void attempt(async () => setChat(await request<Chat>(path)));
    void attempt(async () => setLessons(await request<Lesson[]>('lessons')));
    void findApps();
  }, [attempt, findApps, path]);

  // Asking again and again works the same in the desktop app and the browser, and an answer goes on while nobody looks.
  useEffect(() => {
    if (!chat?.answering) return;
    let live = true;
    const timer = setTimeout(() => {
      request<Chat>(path).then((next) => { if (live) setChat(next); }, () => { if (live) setChat({ ...chat }); });
    }, POLL_MS);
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
    send: (text: string, second: number, hiddenFrom?: number) => attempt(async () => setChat(await request<Chat>(path, 'POST', { app, text, second, hiddenFrom }))),
    retry: (hiddenFrom?: number) => attempt(async () => setChat(await request<Chat>(path, 'POST', { app, hiddenFrom }))),
    stop: () => attempt(async () => setChat(await request<Chat>(`${path}/stop`, 'POST'))),
    clear: () => attempt(async () => setChat(await request<Chat>(path, 'DELETE'))),
    addLesson: (text: string) => attempt(async () => setLessons(await request<Lesson[]>('lessons', 'POST', { recording, text }))),
    removeLesson: (id: string) => attempt(async () => setLessons(await request<Lesson[]>(`lessons/${id}`, 'DELETE'))),
  };
}
