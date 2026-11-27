import { EventEmitter } from 'node:events';

/**
 * In-process live-score bus. Score-changing umpire actions emit the match id;
 * SSE subscribers receive the fresh snapshot. Single instance only: a second
 * server process would need a shared pub/sub to fan events out.
 */
export const liveScoreBus = new EventEmitter();
liveScoreBus.setMaxListeners(200);

export function emitLiveScore(matchId) {
  liveScoreBus.emit('score', String(matchId));
}
