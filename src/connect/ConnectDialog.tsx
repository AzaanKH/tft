import { useEffect, useRef, useState } from 'react';
import { Unplug, X } from 'lucide-react';
import type { AiApp, AiAppId, AiApps } from '../capture/api';
import { useCapture } from '../capture/useCapture';
import { CopyButton } from '../CopyButton';
import './connect.css';

const REQUEST = 'Review my latest TFT game with the Hexline tools.';

/** The header button and the dialog it opens. */
export function ConnectAi() {
  const [open, setOpen] = useState(false);
  return <>
    <button className="connect-open" aria-label="Connect an AI" title="Connect an AI" onClick={() => setOpen(true)}><Unplug size={18} /><span>Connect an AI</span></button>
    {open && <ConnectDialog onClose={() => setOpen(false)} />}
  </>;
}

/** Hexline's mark as a plug: its halves are apart until the app is connected. */
function Link({ connected }: { connected: boolean }) {
  return (
    <svg className="connect-link" data-connected={connected || undefined} width="30" height="30" viewBox="-4 -2 40 40" aria-hidden="true">
      <path d="M1 9 16 0l15 9-6 4-9-5-9 5v10l-6 4Z" />
      <path d="M31 27 16 36 1 27l6-4 9 5 9-5V13l6-4Z" />
    </svg>
  );
}

function ConnectDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { call } = useCapture();
  const [state, setState] = useState<AiApps>();
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<AiAppId>();
  const [failed, setFailed] = useState<{ id: AiAppId; message: string }>();

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let live = true;
    fetch('/api/apps')
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const body = await response.json() as AiApps;
        if (live) setState(body);
      })
      .catch(() => { if (live) setOffline(true); });
    return () => { live = false; };
  }, []);

  const change = async (app: AiApp) => {
    setBusy(app.id);
    setFailed(undefined);
    try { setState(await call<AiApps>(app.connected ? 'DELETE' : 'POST', `apps/${app.id}`)); }
    catch (error) { setFailed({ id: app.id, message: error instanceof Error ? error.message : String(error) }); }
    finally { setBusy(undefined); }
  };

  return (
    <dialog ref={dialog} className="connect" aria-labelledby="connect-title" onClose={onClose}
      // The dialog has no padding, so only a click on the backdrop lands on the element itself.
      onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div className="connect-head">
        <h2 id="connect-title">Connect an AI app</h2>
        <button className="connect-close" aria-label="Close" onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      <div className="connect-body">
        <p>An AI app you already use can go over your games with you. It sees each round, your gold, level and health, and any moment of the video it asks for.</p>

        {offline && <p className="connect-problem" role="alert">This page can't reach Hexline. Open the Hexline app (<code>npm run app</code>) and connect from there, or run <code>npm run capture</code> and open this again.</p>}
        {!offline && !state && <p role="status">Looking for AI apps on this computer…</p>}
        {state && <>
          <ul>
            {state.apps.map((app) => {
              const problem = failed?.id === app.id ? failed.message : app.problem;
              return (
                <li key={app.id} data-missing={!app.installed || undefined}>
                  <Link connected={app.connected} />
                  <div aria-live="polite">
                    <strong>{app.name}</strong>
                    <span>{!app.installed ? 'Not found on this computer' : app.connected ? 'Connected. Restart it if it was open.' : 'Not connected'}</span>
                    {problem && <span className="connect-problem" role="alert">{problem}</span>}
                  </div>
                  {app.installed && (
                    <button className={`button ${app.connected ? '' : 'button--primary'}`} disabled={busy !== undefined} onClick={() => void change(app)}
                      aria-label={`${app.connected ? 'Disconnect' : 'Connect'} ${app.name}`}>
                      {busy === app.id ? 'Working…' : app.connected ? 'Disconnect' : 'Connect'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {state.apps.some((app) => app.connected) && (
            <div className="connect-ask">
              <p>After a game, ask it: <q>{REQUEST}</q></p>
              <CopyButton label="Copy" text={REQUEST} />
            </div>
          )}

          <details>
            <summary>Use a different app</summary>
            <p>Any app on this computer that can run local MCP servers will work. Add this to its MCP settings; if they use another format, copy the command and its two arguments. Chat websites can't connect, because Hexline only runs on this computer.</p>
            <pre>{state.config}</pre>
            <CopyButton label="Copy settings" text={state.config} />
          </details>
        </>}

        <p className="connect-privacy">Whatever the AI looks at goes to the company that runs it, including video frames with everything on your screen, such as other players' names or a Discord overlay. That only happens when the app uses Hexline's tools. Hexline is not made or endorsed by Anthropic or OpenAI.</p>
      </div>
    </dialog>
  );
}
