import path from 'node:path';
import { parseArgs } from 'node:util';
import { ENCODER_LABEL } from './ffmpeg';
import { createCaptureServer } from './server';
import { createCapture } from './setup';

/**
 * npm run capture: watches for the TFT game, records it, and links each
 * recording to its Riot match. The app's Capture tab talks to this process.
 * It only records the screen and reads Riot's public match API afterwards:
 * nothing touches the game client.
 */
async function main() {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: process.env.CAPTURE_PORT || '5174' },
      dir: { type: 'string' },
    },
  });
  const root = process.cwd();
  const capture = await createCapture(root, values.dir ? path.resolve(values.dir) : undefined);
  const { service, store, chats } = capture;

  const log = (message: string) => console.log(`${new Date().toLocaleTimeString()}  ${message}`);
  let lastPhase = '';
  service.on('change', () => {
    const { phase, current } = service.state();
    if (phase === lastPhase) return;
    lastPhase = phase;
    if (phase === 'recording' && current) log(`Recording ${current.trigger === 'auto' ? 'the game' : 'by hand'} to ${store.pathOf(current.file)}`);
    else if (phase === 'saving') log('Saving the recording');
    else if (phase === 'watching') log('Watching for the game');
    else if (phase === 'paused') log('Auto-record is off');
  });

  console.log('Checking ffmpeg and the encoders…');
  await service.init();
  const { checks } = service.state();
  console.log(`ffmpeg ${checks.ffmpeg ?? 'NOT FOUND'}  ·  encoder ${checks.encoder ? ENCODER_LABEL[checks.encoder] : 'none'}  ·  Riot ${checks.riotKey ? 'key loaded' : checks.riotKeyProblem}`);

  const port = Number(values.port);
  const server = createCaptureServer(capture);
  server.listen(port, '127.0.0.1', () => {
    console.log(`Capture service on http://127.0.0.1:${port}. Open the app's Capture tab (npm run dev). Ctrl+C stops it.`);
    service.run();
  });

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    console.log('Stopping: finishing any recording first…');
    await Promise.all([service.close(), chats.close()]);
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
