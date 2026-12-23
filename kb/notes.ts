import type { Db } from './db';

/** Reduce a patch-notes page to readable text. Stored as reference material, never as instructions. */
export function htmlToText(html: string): string {
  const body = /<article[\s\S]*<\/article>/i.exec(html)?.[0] ?? /<body[\s\S]*<\/body>/i.exec(html)?.[0] ?? html;
  return body
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;|&apos;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function ingestNotes(db: Db, patch: string, url: string): Promise<number> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Patch notes HTTP ${response.status} for ${url}`);
  const text = htmlToText(await response.text());
  if (text.length < 500) throw new Error('Page had almost no text; it may render client-side.');
  db.prepare('INSERT OR REPLACE INTO patch_notes VALUES (?, ?, ?, ?)').run(patch, url, Date.now(), text);
  return text.length;
}
