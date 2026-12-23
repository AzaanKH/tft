import { useEffect, useRef, useState } from 'react';
import { Check, Clipboard } from 'lucide-react';

export function CopyButton({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const fallback = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setState('idle');
  }, [text]);
  useEffect(() => {
    if (state === 'manual') fallback.current?.select();
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('idle'), 2200);
    return () => clearTimeout(timer);
  }, [state]);
  return <>
    <button type="button" className="text-button" title={label} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState('copied'); }
      catch { setState('manual'); }
    }}>
      {state === 'copied' ? <Check size={15}/> : <Clipboard size={15}/>}
      {state === 'copied' ? 'Copied' : label}
    </button>
    {state === 'manual' && <textarea aria-label={`Copy manually — ${label}`} readOnly ref={fallback} value={text} />}
  </>;
}
