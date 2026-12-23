import { contextBridge, ipcRenderer } from 'electron';

/**
 * What the page can reach in the desktop app: capture snapshots pushed from
 * the main process. Everything else goes through hexline://app/api, which the
 * main process answers; the page gets no Node or file access.
 */
contextBridge.exposeInMainWorld('hexline', {
  desktop: true,
  captureSnapshot: () => ipcRenderer.invoke('capture:snapshot'),
  onCaptureSnapshot(listener: (snapshot: unknown) => void) {
    const handler = (_event: unknown, snapshot: unknown) => listener(snapshot);
    ipcRenderer.on('capture:snapshot', handler);
    return () => { ipcRenderer.removeListener('capture:snapshot', handler); };
  },
});
