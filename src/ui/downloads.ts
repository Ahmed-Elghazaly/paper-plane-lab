/**
 * Saving a file. In a normal page that's a temporary <a download>. Inside a
 * Claude artifact frame, which blocks page-started downloads, the host offers
 * a `downloads` capability instead; we look for it once at start-up.
 */

interface HostDownloads {
  save(request: { filename: string; data: Blob }): Promise<{ status: string }>;
}

interface HostRuntime {
  use(name: string): Promise<unknown>;
}

let host: HostDownloads | null = null;

/** Look for the host's downloads capability (resolves late, or never, outside an artifact). */
export function detectHostDownloads(win: Window = window): void {
  const runtime = (win as unknown as { claude?: HostRuntime }).claude;
  if (typeof runtime?.use !== 'function') return;
  runtime
    .use('downloads')
    .then((ns) => {
      if (ns && typeof (ns as HostDownloads).save === 'function') host = ns as HostDownloads;
    })
    .catch(() => {
      host = null;
    });
}

export type SaveOutcome = 'saved' | 'declined' | 'failed';

/** Save `blob` as `filename`. Returns how it went, never throws. */
export async function saveFile(filename: string, blob: Blob): Promise<SaveOutcome> {
  if (host) {
    try {
      await host.save({ filename, data: blob });
      return 'saved';
    } catch (error) {
      return (error as { code?: string } | null)?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before releasing the blob.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
  return 'saved';
}
