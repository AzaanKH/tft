import { lazy } from 'react';

const load = {
  learn: () => import('./learn/LearnView').then((m) => ({ default: m.LearnView })),
  explorer: () => import('./explorer/ExplorerView').then((m) => ({ default: m.ExplorerView })),
  lobby: () => import('./explorer/RankLobby').then((m) => ({ default: m.RankLobby })),
  film: () => import('./film/FilmRoom').then((m) => ({ default: m.FilmRoom })),
  report: () => import('./report/MatchReport').then((m) => ({ default: m.MatchReport })),
  capture: () => import('./capture/CaptureView').then((m) => ({ default: m.CaptureView })),
};

/** Each page is a file of its own, so that the first one does not wait for the others. */
export const LearnView = lazy(load.learn);
export const ExplorerView = lazy(load.explorer);
export const RankLobby = lazy(load.lobby);
export const FilmRoom = lazy(load.film);
export const MatchReport = lazy(load.report);
export const CaptureView = lazy(load.capture);

/** Gets the rest once the first page is up. Opening one is then instant, and a new build cannot take it away from an open window. */
export const loadPages = () => { for (const page of Object.values(load)) void page().catch(() => {}); };
