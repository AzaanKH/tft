import { app, BrowserWindow, ipcMain } from 'electron';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { CaptureController, type CaptureStatus, type GepLike, type RecorderLike } from './capture';
import { SessionStore } from './sessionStore';

let window: BrowserWindow | undefined;
const packages: Record<string, string> = {};

function createLogger() {
  const dir = path.join(app.getPath('userData'), 'logs');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'hexline.log');
  return (message: string, extra?: unknown) => {
    const line = `${new Date().toISOString()} ${message}${extra === undefined ? '' : ` ${JSON.stringify(extra)}`}`;
    console.log(line);
    try {
      appendFileSync(file, `${line}\n`);
    } catch {
      // Logging must never break capture.
    }
  };
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 940,
    backgroundColor: '#101b2a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const devUrl = process.env.HEXLINE_DEV_URL;
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  window.on('closed', () => { window = undefined; });
}

app.overwolf.disableAnonymousAnalytics();

void app.whenReady().then(() => {
  const log = createLogger();
  const store = new SessionStore(
    process.env.HEXLINE_DATA_DIR ?? path.join(app.getPath('userData'), 'sessions'),
  );
  const send = (channel: string, payload: unknown) => window?.webContents.send(channel, payload);
  const capture = new CaptureController({
    store,
    log,
    onStatus: (status: CaptureStatus) => send('hexline:capture-status', status),
    onSessionSaved: (manifest) => send('hexline:session-saved', manifest.id),
  });

  const manager = app.overwolf.packages;
  manager.on('ready', (_event, name, version) => {
    packages[name] = version;
    log('package ready', { name, version });
    if (name === 'gep') capture.attachGep(manager.gep as unknown as GepLike);
    if (name === 'recorder') capture.attachRecorder(manager.recorder as unknown as RecorderLike);
    send('hexline:packages', packages);
  });
  manager.on('failed-to-initialize', (_event, name) => {
    packages[name] = 'failed';
    log('package failed to initialize', { name });
    send('hexline:packages', packages);
  });
  manager.on('crashed', (_event, canRecover) => log('package crashed', { canRecover }));

  ipcMain.handle('hexline:list-sessions', () => store.list());
  ipcMain.handle('hexline:get-session', (_event, id: string) => store.read(id));
  ipcMain.handle('hexline:status', () => ({ capture: capture.status(), packages, sessionsDir: store.root }));

  log('app ready', { sessionsDir: store.root });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
