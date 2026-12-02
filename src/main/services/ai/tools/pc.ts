/** O PC: verificar, limpar, status, bloquear/captura/brilho, criar pasta e PDF (ai.js:1274-1324, 1339-1425, 1744-1765). */
import path from 'node:path';
import { fmtBytes, norm } from '../../../../shared/util/text';
import { confirmDestructive } from '../context';
import { str, type ToolMap } from './env';

const esc = (s: unknown): string =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const pcTools: ToolMap = {
  verificar_pc(_a, x) {
    const C = x.C();
    if (C.pcScanOpen) C.pcScanOpen();
    return 'Abri a verificação do PC 🔍 Já estou olhando tudo.';
  },

  async limpar_pc(_a, x) {
    const C = x.C();
    if (!C.pcClean) return 'Não consigo limpar neste sistema.';
    const preview = await C.pcClean({ dryRun: true });
    if (preview.bytes <= 0)
      return 'Não tem quase nada de arquivo temporário para limpar. Seu PC já está limpinho!';
    if (
      !(await confirmDestructive(C, {
        tool: 'limpar_pc',
        title: 'Limpar arquivos temporários',
        detail: `Apagar ${fmtBytes(preview.bytes)} de arquivos temporários (${preview.files} arquivos)?`,
      }))
    )
      return 'Ação cancelada pelo usuário.';
    const r = await C.pcClean({ dryRun: false });
    return r.bytes > 0
      ? `Limpei ${fmtBytes(r.bytes)} de arquivos temporários 🧹${r.skipped ? ' (alguns estavam em uso e ficaram)' : ''}.`
      : 'Já estava limpinho, não tinha nada para apagar.';
  },

  async status_pc(_a, x) {
    const s = await x.C().sysInfo();
    x.turn.cardNow = {
      type: 'pc',
      cpu: s.cpu,
      mem: s.mem,
      memUsed: s.memUsed,
      memTotal: s.memTotal,
      diskFree: s.diskFree,
      battery: s.battery || '',
      uptime: s.uptime,
    };
    return `CPU ${s.cpu}% · Memória ${s.mem}% (${s.memUsed} de ${s.memTotal} GB) · Disco C: ${s.diskFree} GB livres${s.battery ? ' · Bateria ' + s.battery : ''} · Ligado há ${s.uptime}`;
  },

  async controle_pc(a, x) {
    const C = x.C();
    const ac = norm(a['acao']);
    if (x.isMac) {
      if (ac.startsWith('bloq')) {
        x.mac.lock();
        return 'Tela bloqueada.';
      }
      if (ac.startsWith('capt')) {
        x.spawn('screencapture', ['-iU'], { detached: true, stdio: 'ignore' }).unref();
        return 'Abri a captura de tela.';
      }
      if (ac.startsWith('area')) {
        C.bringFront();
        return 'Mostrando a mesa.';
      }
      if (ac.startsWith('brilho')) return 'No Mac, ajuste o brilho pelas teclas F1/F2.';
    }
    if (ac.startsWith('bloq')) {
      x.spawn('rundll32.exe', ['user32.dll,LockWorkStation'], {
        detached: true,
        stdio: 'ignore',
      }).unref();
      return 'PC bloqueado.';
    }
    if (ac.startsWith('capt')) {
      x.shell.openExternal('ms-screenclip:');
      return 'Abri a captura de tela.';
    }
    if (ac.startsWith('area')) {
      C.bringFront();
      return 'Mostrando a área de trabalho.';
    }
    if (ac.startsWith('brilho')) {
      const v = Math.max(0, Math.min(100, Math.round(Number(a['valor']) || 50)));
      return await new Promise<string>((res) =>
        x.execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,${v})`,
          ],
          { windowsHide: true },
          (e) =>
            res(
              e
                ? 'Seu monitor não permite ajustar o brilho pelo Windows (só notebooks costumam permitir).'
                : `Brilho em ${v}%.`,
            ),
        ),
      );
    }
    return 'Ação desconhecida.';
  },

  criar_pasta(a, x) {
    const nome = str(a['nome'])
      .replace(/[<>:"/\\|?*]/g, '')
      .trim();
    if (!nome) return 'Qual o nome da pasta?';
    const base =
      (
        {
          documentos: 'documents',
          downloads: 'downloads',
          area_de_trabalho: 'desktop',
          desktop: 'desktop',
        } as Record<string, string>
      )[
        String(a['onde'] || 'area_de_trabalho')
          .toLowerCase()
          .replace(/ /g, '_')
      ] || 'desktop';
    const dir = path.join(x.getPath(base), nome);
    if (x.fs.existsSync(dir)) return `A pasta "${nome}" já existe.`;
    x.fs.mkdirSync(dir, { recursive: true });
    return `Pasta "${nome}" criada em ${base === 'desktop' ? 'Área de Trabalho' : base === 'documents' ? 'Documentos' : 'Downloads'}.`;
  },

  async criar_pdf(a, x) {
    const C = x.C();
    const titulo = String(a['titulo'] || 'Documento').trim();
    const txt = str(a['conteudo']).trim();
    if (!txt) return 'Me diga o que colocar no PDF.';
    if (!C.makePdf) return 'Não consigo criar PDF neste modo.';
    const inl = (s: string): string => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    let body = '',
      list = false;
    for (const raw of txt.split(/\r?\n/)) {
      const l = raw.trim();
      const li = l.match(/^(?:[•\-*]|\d+[.)])\s+(.+)/);
      if (li) {
        if (!list) {
          body += '<ul>';
          list = true;
        }
        body += `<li>${inl(li[1] as string)}</li>`;
        continue;
      }
      if (list) {
        body += '</ul>';
        list = false;
      }
      if (!l) continue;
      if (/^##\s+/.test(l)) body += `<h3>${inl(l.replace(/^##\s+/, ''))}</h3>`;
      else if (/^#\s+/.test(l)) body += `<h2>${inl(l.replace(/^#\s+/, ''))}</h2>`;
      else body += `<p>${inl(l)}</p>`;
    }
    if (list) body += '</ul>';
    const S0 = C.getState();
    const acc = (S0.settings.notchCfg && S0.settings.notchCfg.accent) || '#9BF35A';
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
        body { font-family: "Segoe UI", Arial, sans-serif; color: #1d1f24; font-size: 12.5pt; line-height: 1.55; margin: 0; }
        header { border-bottom: 3px solid ${acc}; padding-bottom: 10px; margin-bottom: 18px; } header small { color: #888; font-size: 9.5pt; }
        h1 { font-size: 24pt; margin: 0 0 4px; } h2 { font-size: 16pt; margin: 22px 0 6px; } h3 { font-size: 13pt; margin: 16px 0 4px; color: #444; }
        p { margin: 0 0 9px; } ul { margin: 4px 0 12px 18px; padding: 0; } li { margin: 3px 0; } b { color: #000; }
        footer { margin-top: 28px; color: #aaa; font-size: 9pt; text-align: right; }
      </style></head><body><header><h1>${esc(titulo)}</h1><small>Feito pelo ${esc(S0.settings.notchName || 'OpenKobi')} · ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}</small></header>${body}<footer>OpenKobi</footer></body></html>`;
    const f = await C.makePdf(titulo, html, true);
    return f
      ? `Pronto! Criei o PDF "${titulo}" e abri para você. Está em Documentos → OpenKobi.`
      : 'Não consegui criar o PDF agora.';
  },
};
