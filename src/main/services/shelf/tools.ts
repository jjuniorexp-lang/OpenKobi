/**
 * Download verificado do yt-dlp e do ffmpeg da gaveta (T18.14). O original (shelf.js:254-339) baixa e executa sem
 * conferir nada. Aqui, diferença deliberada (ADR 014): o endereço final, depois dos redirecionamentos, precisa ser
 * do GitHub (o do yt-dlp e os servidores de arquivos dele), e o SHA-256 precisa bater com a lista oficial
 * publicada no mesmo release. Sem lista ou sem a linha do arquivo, nada é gravado nem executado.
 */
import crypto from 'node:crypto';

export const TOOL_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
];

const YT = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const FF = 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/';

export const YTDLP: Record<string, string> = {
  win32: 'yt-dlp.exe',
  darwin: 'yt-dlp_macos',
  linux: 'yt-dlp_linux',
};

export interface ToolSource {
  url: string;
  /** Lista de hashes do mesmo release (formato do sha256sum: "<hex>  <arquivo>"). */
  sums: string;
  /** Nome do arquivo na lista. */
  name: string;
}

export const ytdlpSource = (platform: string): ToolSource => {
  const name = YTDLP[platform] || 'yt-dlp_linux';
  return { url: YT + name, sums: YT + 'SHA2-256SUMS', name };
};

export interface FfmpegSource extends ToolSource {
  file: string;
  exe: string;
}
/**
 * ffmpeg do Windows e do Linux: builds do próprio yt-dlp (com `checksums.sha256`). O do Mac no original vem do
 * evermeet.cx, que não publica uma lista de hashes que o Kobi-ts confira: no Mac fica `null` (só música).
 */
export const ffmpegSource = (platform: string): FfmpegSource | null => {
  const f = (
    {
      win32: { name: 'ffmpeg-master-latest-win64-gpl.zip', file: 'ffmpeg.zip', exe: 'ffmpeg.exe' },
      linux: {
        name: 'ffmpeg-master-latest-linux64-gpl.tar.xz',
        file: 'ffmpeg.tar.xz',
        exe: 'ffmpeg',
      },
    } as Record<string, { name: string; file: string; exe: string }>
  )[platform];
  return f ? { ...f, url: FF + f.name, sums: FF + 'checksums.sha256' } : null;
};

/** O hash de `name` numa lista do sha256sum (aceita o `*` do modo binário). `null` se não tiver. */
export function sumFor(list: string, name: string): string | null {
  for (const line of String(list).split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/i.exec(line);
    if (m && m[2] === name) return (m[1] as string).toLowerCase();
  }
  return null;
}

const okHost = (u: string): boolean => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && TOOL_HOSTS.includes(x.hostname);
  } catch {
    return false;
  }
};

/**
 * Baixa `src.url`, confere a origem (inclusive depois dos redirecionamentos) e o SHA-256 contra `src.sums`.
 * Lança com uma mensagem curta se algo não bater (o chamador mostra na gaveta).
 */
export async function fetchVerified(
  src: ToolSource,
  fetchFn: typeof fetch,
  timeoutMs: number,
  what: string,
): Promise<Buffer> {
  if (!okHost(src.url) || !okHost(src.sums))
    throw new Error(`baixar ${what}: origem não permitida`);
  const r = await fetchFn(src.url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`baixar ${what}: ` + r.status);
  if (r.url && !okHost(r.url)) throw new Error(`baixar ${what}: origem não permitida`);
  const buf = Buffer.from(await r.arrayBuffer());
  const s = await fetchFn(src.sums, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!s.ok || (s.url && !okHost(s.url)))
    throw new Error(`conferir ${what}: sem a lista de hashes`);
  const want = sumFor(await s.text(), src.name);
  if (!want) throw new Error(`conferir ${what}: sem o hash do arquivo`);
  const got = crypto.createHash('sha256').update(buf).digest('hex');
  if (got !== want) throw new Error(`conferir ${what}: o arquivo não bate com o hash oficial`);
  return buf;
}
