/** Organizar a Área de Trabalho por tipo, com desfazer (ai.js:685-718, 1426-1481). */
import os from 'node:os';
import path from 'node:path';
import { confirmDestructive } from '../context';
import type { ToolEnv, ToolMap } from './env';

export const ORG_TYPES: [string, RegExp][] = [
  ['Imagens', /\.(png|jpe?g|gif|webp|bmp|svg|heic|ico|tiff?)$/i],
  ['Vídeos', /\.(mp4|mkv|mov|avi|wmv|webm)$/i],
  ['Músicas', /\.(mp3|wav|flac|m4a|ogg|aac)$/i],
  ['PDFs', /\.pdf$/i],
  ['Documentos', /\.(docx?|odt|rtf|txt|md)$/i],
  ['Planilhas', /\.(xlsx?|csv|ods)$/i],
  ['Apresentações', /\.(pptx?|odp)$/i],
  ['Compactados', /\.(zip|rar|7z|tar|gz)$/i],
  ['Instaladores', /\.(exe|msi)$/i],
];

export function desktopDir(x: Pick<ToolEnv, 'getPath' | 'homedir'>): string {
  try {
    return x.getPath('desktop');
  } catch {
    return path.join((x.homedir ?? os.homedir)(), 'Desktop'); // app ainda sem caminho
  }
}

export function organizePlan(x: Pick<ToolEnv, 'getPath' | 'homedir' | 'fs'>) {
  const dir = desktopDir(x);
  const plan: { name: string; folder: string }[] = [];
  for (const e of x.fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile() || /\.(lnk|url|ini)$/i.test(e.name) || e.name.startsWith('.')) continue;
    if (/^(Kobi|DeskWidgets)/i.test(e.name)) continue; // não mexe no próprio app
    const t = ORG_TYPES.find(([, re]) => re.test(e.name));
    plan.push({ name: e.name, folder: t ? t[0] : 'Outros' });
  }
  return { dir, plan };
}

export const organizeTools: ToolMap = {
  async organizar_area_de_trabalho(a, x) {
    const logF = path.join(x.getPath('userData'), 'organize-undo.json');
    if (a['desfazer']) {
      let log: { from: string; to: string }[] = [];
      try {
        log = JSON.parse(String(x.fs.readFileSync(logF, 'utf8'))) as typeof log;
      } catch {
        return 'Não há organização para desfazer.';
      }
      let n = 0;
      for (const m of log) {
        try {
          if (x.fs.existsSync(m.to) && !x.fs.existsSync(m.from)) {
            x.fs.renameSync(m.to, m.from);
            n++;
          }
        } catch {
          // arquivo em uso: fica onde está
        }
      }
      x.fs.unlinkSync(logF);
      return `Desfeito: ${n} arquivo(s) voltaram para a Área de Trabalho.`;
    }
    const { dir, plan } = organizePlan(x);
    if (!plan.length) return 'A Área de Trabalho já está organizada — nenhum arquivo solto.';
    const by: Record<string, number> = {};
    plan.forEach((p) => {
      by[p.folder] = (by[p.folder] || 0) + 1;
    });
    const resumo = Object.entries(by)
      .map(([f, n]) => `${n} → ${f}`)
      .join(', ');
    if (
      !(await confirmDestructive(x.C(), {
        tool: 'organizar_area_de_trabalho',
        title: 'Organizar Área de Trabalho',
        detail: `Mover ${plan.length} arquivo(s) para "Área de Trabalho/OpenKobi Organizado": ${resumo}.`,
      }))
    )
      return 'Ação cancelada pelo usuário.';
    const base = path.join(dir, 'OpenKobi Organizado');
    const log: { from: string; to: string }[] = [];
    for (const p of plan) {
      const fd = path.join(base, p.folder);
      x.fs.mkdirSync(fd, { recursive: true });
      let to = path.join(fd, p.name);
      let i = 1;
      while (x.fs.existsSync(to)) {
        const ext = path.extname(p.name);
        to = path.join(fd, `${path.basename(p.name, ext)} (${i++})${ext}`);
      }
      try {
        x.fs.renameSync(path.join(dir, p.name), to);
        log.push({ from: path.join(dir, p.name), to });
      } catch {
        // arquivo em uso
      }
    }
    x.fs.writeFileSync(logF, JSON.stringify(log));
    return `Pronto! Organizei ${log.length} arquivo(s): ${resumo}. Se quiser, posso desfazer.`;
  },
};
