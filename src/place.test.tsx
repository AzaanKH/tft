// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { resetPlace, usePlace, visit } from './place';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetPlace(); });

const settle = () => act(async () => { await new Promise((done) => setTimeout(done)); });
async function back() {
  await act(async () => {
    const moved = new Promise((done) => window.addEventListener('popstate', done, { once: true }));
    history.back();
    await moved;
  });
}

it('goes back through the pages of the app, tabs of Learn included', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  vi.stubGlobal('EventSource', class { close() {} addEventListener() {} });
  Element.prototype.scrollIntoView = () => {};
  render(<App />);
  const page = () => document.querySelector('[aria-label=Primary] [aria-current]')?.textContent;
  const open = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
  await screen.findByRole('button', { name: 'Line guides' });
  await open('Line guides');
  await open('Match report');
  await open('Capture');
  expect(page()).toBe('Capture');
  await back();
  expect(page()).toBe('Match report');
  await back();
  expect(page()).toBe('Learn');
  expect(screen.getByRole('button', { name: 'Line guides' }).getAttribute('aria-pressed')).toBe('true');
  await back();
  expect(screen.getByRole('button', { name: 'Line guides' }).getAttribute('aria-pressed')).toBe('false');
});

it('makes one step of one click, none of a correction, and keeps what did not change', async () => {
  const seen = new Set<unknown>();
  function Watch() {
    seen.add(usePlace('page'));
    return <p>{usePlace<number>('step') ?? 'none'}</p>;
  }
  render(<Watch />);
  act(() => { visit({ page: { section: 'film' } }); visit({ step: 1 }); });
  await settle();
  act(() => { visit({ step: 2 }, true); });
  act(() => { visit({ step: 3 }); });
  await settle();
  const before = seen.size;
  await back();
  expect(screen.getByText('2')).toBeTruthy();
  expect(seen.size).toBe(before);
  await back();
  expect(screen.getByText('none')).toBeTruthy();
});
