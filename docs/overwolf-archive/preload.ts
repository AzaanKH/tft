import { contextBridge, ipcRenderer } from 'electron';

function subscribe(channel: string) {
  return (listener: (payload: unknown) => void) => {
    const handler = (_event: unknown, payload: unknown) => listener(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld('hexline', {
  listSessions: () => ipcRenderer.invoke('hexline:list-sessions'),
  getSession: (id: string) => ipcRenderer.invoke('hexline:get-session', id),
  status: () => ipcRenderer.invoke('hexline:status'),
  onCaptureStatus: subscribe('hexline:capture-status'),
  onSessionSaved: subscribe('hexline:session-saved'),
  onPackages: subscribe('hexline:packages'),
});
