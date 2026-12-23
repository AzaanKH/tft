import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { SessionManifest } from '../src/overwolf/manifest';

export interface SessionSummary {
  id: string;
  createdAt: number;
  status: SessionManifest['status'];
  rounds: number;
  hasVideo: boolean;
}

export class SessionStore {
  constructor(readonly root: string) {
    mkdirSync(root, { recursive: true });
  }

  dir(id: string) {
    return path.join(this.root, id);
  }

  /** Recorder output path without extension; the recorder appends its own. */
  videoBasePath(id: string) {
    mkdirSync(this.dir(id), { recursive: true });
    return path.join(this.dir(id), 'match');
  }

  write(manifest: SessionManifest) {
    const dir = this.dir(manifest.id);
    mkdirSync(dir, { recursive: true });
    const target = path.join(dir, 'session.json');
    const tmp = `${target}.tmp`;
    writeFileSync(tmp, JSON.stringify(manifest));
    renameSync(tmp, target);
  }

  read(id: string): SessionManifest | undefined {
    if (path.basename(id) !== id) return undefined;
    try {
      return JSON.parse(readFileSync(path.join(this.dir(id), 'session.json'), 'utf8'));
    } catch {
      return undefined;
    }
  }

  list(): SessionSummary[] {
    return readdirSync(this.root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => this.read(entry.name))
      .filter((manifest): manifest is SessionManifest => !!manifest)
      .map((manifest) => ({
        id: manifest.id,
        createdAt: manifest.createdAt,
        status: manifest.status,
        rounds: manifest.session.rounds.length,
        hasVideo: !!manifest.video?.path && !manifest.video.error,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }
}
