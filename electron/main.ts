import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, protocol, shell, Tray, type MenuItemConstructorOptions } from 'electron';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { CaptureState } from '../src/capture/api';
import { contentType, parseRange, route } from '../capture/routes';
import { createCapture } from '../capture/setup';
import { trayIconPng, type IconState } from './icons';

/**
 * Hexline as a tray app. The main process runs the capture service (ffmpeg,
 * the game-process watcher, Riot match linking) for as long as Hexline is in
 * the tray; the window is only a view onto it and can be closed freely.
 *
 * The page is served from hexline://app/ (the built dist/ folder plus the
 * capture API), so nothing listens on a network port.
 */

const SCHEME = 'hexline';
const ROOT = app.getAppPath();
const DIST = path.join(ROOT, 'dist');
const launchedHidden = process.argv.includes('--hidden');

protocol.registerSchemesAsPrivileged([
  // stream: lets <video> seek through range requests; supportFetchAPI: lets the page fetch /api and /data.
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) {
  // Hexline is already in the tray: that instance opens its window (second-instance below).
  app.quit();
} else {
  void app.whenReady().then(start);
}

let tray: Tray | undefined;
let win: BrowserWindow | undefined;
let quitting = false;

function fileResponse(file: string, rangeHeader: string | null): Response {
  if (!existsSync(file) || !statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const size = statSync(file).size;
  const headers: Record<string, string> = { 'Content-Type': contentType(file), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const range = parseRange(rangeHeader, size);
  if (range === 'invalid') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const body = (r?: { start: number; end: number }) => Readable.toWeb(createReadStream(file, r)) as ReadableStream;
  if (!range) return new Response(body(), { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
  return new Response(body(range), {
    status: 206,
    headers: { ...headers, 'Content-Length': String(range.end - range.start + 1), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` },
  });
}

function iconImage(state: IconState) {
  const image = nativeImage.createFromBuffer(trayIconPng(state, 16), { scaleFactor: 1 });
  for (const scale of [1.25, 1.5, 2]) image.addRepresentation({ scaleFactor: scale, dataURL: `data:image/png;base64,${trayIconPng(state, Math.round(16 * scale)).toString('base64')}` });
  return image;
}

function loginItem(open?: boolean) {
  // Unpackaged, Electron needs the app folder as its first argument.
  const args = app.isPackaged ? ['--hidden'] : [ROOT, '--hidden'];
  if (open !== undefined) app.setLoginItemSettings({ openAtLogin: open, path: process.execPath, args });
  return app.getLoginItemSettings({ path: process.execPath, args }).openAtLogin;
}

async function start() {
  nativeTheme.themeSource = 'dark';
  const capture = await createCapture(ROOT).catch((error: Error) => { dialog.showErrorBox('Hexline can’t start', error.message); });
  if (!capture) return app.quit();
  const { service, store, chats } = capture;

  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'app') return new Response('Not found', { status: 404 });
    if (url.pathname.startsWith('/api/')) {
      const result = await route(capture, request.method, url.pathname, async () => {
        const text = await request.text();
        return text ? JSON.parse(text) as Record<string, unknown> : {};
      });
      if ('file' in result) return fileResponse(result.file, request.headers.get('range'));
      return new Response(JSON.stringify(result.json), { status: result.status, headers: { 'Content-Type': 'application/json' } });
    }
    const file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 });
    return fileResponse(file, request.headers.get('range'));
  });

  // The page asks for a snapshot when it opens, then gets one per burst of changes.
  ipcMain.handle('capture:snapshot', () => ({ state: service.state(), recordings: service.recordings() }));
  let pending: NodeJS.Timeout | undefined;
  service.on('change', () => {
    pending ??= setTimeout(() => {
      pending = undefined;
      win?.webContents.send('capture:snapshot', { state: service.state(), recordings: service.recordings() });
      updateTray();
    }, 150);
  });

  const openWindow = () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    if (!existsSync(path.join(DIST, 'index.html'))) {
      void shell.openPath(ROOT);
      return;
    }
    win = new BrowserWindow({
      width: 1440, height: 940, minWidth: 980, minHeight: 640, show: false,
      title: 'Hexline', backgroundColor: '#17122e', autoHideMenuBar: true, icon: iconImage('idle'),
      // The page's header is the title bar. Clear buttons take on its colour, which changes with the round on screen.
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#fbf1ee', height: 46 },
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.once('ready-to-show', () => win?.show());
    // Stay inside the app: links to the web open in the browser.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(`${SCHEME}://app/`)) event.preventDefault();
    });
    // Closing the window frees it; recording carries on from the tray.
    win.on('closed', () => { win = undefined; });
    void win.loadURL(`${SCHEME}://app/index.html`);
  };

  const describe = (state: CaptureState): { icon: IconState; label: string } => {
    if (state.phase === 'recording') {
      const since = state.current ? new Date(state.current.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      return { icon: 'recording', label: `Recording since ${since}` };
    }
    if (state.phase === 'saving') return { icon: 'busy', label: 'Saving the last game' };
    if (state.phase === 'starting') return { icon: 'off', label: 'Starting' };
    if (!state.checks.ffmpeg || !state.checks.encoder) return { icon: 'off', label: 'Not ready: open Hexline to finish setup' };
    if (!state.settings.autoRecord) return { icon: 'off', label: 'Automatic recording is off' };
    return { icon: 'idle', label: state.skipping ? 'Not recording this game' : state.gameRunning ? 'In a game' : 'Waiting for a game' };
  };

  let lastIcon: IconState | undefined;
  const updateTray = () => {
    if (!tray) return;
    const state = service.state();
    const { icon, label } = describe(state);
    if (icon !== lastIcon) {
      tray.setImage(iconImage(icon));
      lastIcon = icon;
    }
    tray.setToolTip(`Hexline: ${label}`);
    const waiting = service.recordings().filter((r) => r.status === 'linking').length;
    const recording = state.phase === 'recording';
    const items: MenuItemConstructorOptions[] = [
      { label, enabled: false },
      ...(waiting ? [{ label: `${waiting} ${waiting === 1 ? 'game' : 'games'} waiting for Riot to publish the match`, enabled: false }] : []),
      { type: 'separator' },
      { label: 'Open Hexline', click: openWindow },
      recording
        ? { label: 'Stop recording', click: () => void service.stop() }
        : { label: 'Start recording', enabled: state.phase === 'watching' || state.phase === 'paused', click: () => void service.start('manual').catch(() => openWindow()) },
      { type: 'separator' },
      { label: 'Record games automatically', type: 'checkbox', checked: state.settings.autoRecord, click: (item) => void service.updateSettings({ autoRecord: item.checked }) },
      { label: 'Start with Windows', type: 'checkbox', checked: loginItem(), click: (item) => { loginItem(item.checked); updateTray(); } },
      { label: 'Open recordings folder', click: () => void shell.openPath(store.dir) },
      { type: 'separator' },
      { label: 'Quit Hexline', click: () => app.quit() },
    ];
    tray.setContextMenu(Menu.buildFromTemplate(items));
  };

  tray = new Tray(iconImage('off'));
  tray.on('click', openWindow);
  updateTray();

  app.on('second-instance', openWindow);
  // The tray keeps Hexline alive with no windows open.
  app.on('window-all-closed', () => {});
  app.on('before-quit', (event) => {
    if (quitting) return;
    // Finish any recording cleanly (ffmpeg writes its index on stop), then quit for real.
    event.preventDefault();
    quitting = true;
    void Promise.all([service.close(), chats.close()]).finally(() => { tray?.destroy(); app.quit(); });
  });

  await service.init();
  service.run();
  updateTray();
  if (!launchedHidden) openWindow();
}
