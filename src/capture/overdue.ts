import { READER_VERSION, type Keep, type RecordingMeta } from './api';

/** The games that make room when only the newest few stay whole. Starred games never do, nor one that could still be read. */
export function overdue(recordings: RecordingMeta[], keep: number, older: Keep = 'pictures'): RecordingMeta[] {
  return recordings.filter((r) => r.match || r.read?.status === 'done').slice(keep).filter((r) => !r.keepVideo && r.read?.status === 'done'
    && (r.videoGone ? older === 'nothing' || (older === 'stats' && !r.noPictures) : r.read.version === READER_VERSION));
}
