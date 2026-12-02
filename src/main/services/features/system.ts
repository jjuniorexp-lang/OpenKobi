/**
 * Área de transferência, anotações, arquivos, energia, fechar app, lixeira, senha e textos rápidos
 * (features.js:22-41, 234-277, 790-978, 1061-1078).
 */
import path from 'node:path';
import { norm } from '../../../shared/util/text';
import { confirmDestructive } from '../ai/context';
import type { FeatEnv, FeatMap } from './env';

/** Procura arquivos pelo nome nas pastas do usuário (até 4 níveis, 40 mil entradas, `max` achados). */
export function searchFiles(x: Pick<FeatEnv, 'fs' | 'homedir'>, q: unknown, max = 10): string[] {
  const home = x.homedir();
  const roots = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'Music', 'OneDrive']
    .map((d) => path.join(home, d))
    .filter((d) => x.fs.existsSync(d));
  const k = norm(q).split(' ').filter(Boolean);
  const out: string[] = [];
  let seen = 0;
  const walk = (dir: string, depth: number): void => {
    if (depth > 4 || out.length >= max || seen > 40000) return;
    let ents: { name: string; isDirectory(): boolean }[];
    try {
      ents = x.fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // pasta sem acesso
    }
    for (const e of ents) {
      seen++;
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'AppData') continue;
      const p = path.join(dir, e.name);
      const n = norm(e.name);
      if (k.every((w) => n.includes(w))) out.push(p);
      if (out.length >= max) return;
      if (e.isDirectory()) walk(p, depth + 1);
    }
  };
  roots.forEach((r) => walk(r, 0));
  return out;
}

const PROTECTED = ['explorer', 'kobi', 'openkobi', 'csrss', 'winlogon', 'system', 'svchost', 'lsass', 'dwm'];
const PW_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';

export const systemTools: FeatMap = {
  area_de_transferencia(a, x) {
    const ac = norm(a['acao']);
    if (ac.startsWith('cop')) {
      const t = a['numero'] ? x.st.clips[(a['numero'] as number) - 1] : a['texto'];
      if (!t) return 'Nada para copiar.';
      x.clipboard.writeText(String(t));
      x.st.lastClip = String(t);
      return 'Copiei para a área de transferência ✅';
    }
    if (ac.startsWith('hist'))
      return x.st.clips.length
        ? x.st.clips
            .slice(0, 8)
            .map((c, i) => `${i + 1}. ${c.replace(/\s+/g, ' ').slice(0, 80)}`)
            .join('\n')
        : 'O histórico está vazio.';
    const t = x.clipboard.readText();
    return t
      ? `Texto copiado (${t.length} caracteres):\n${t.slice(0, 6000)}`
      : 'Não tem texto copiado agora.';
  },

  anotar(a, x) {
    const C = x.C();
    if (a['listar'] || !a['texto']) {
      const n = (C.getState().notes || []).slice(-10);
      return n.length ? n.map((y) => `- ${y.text}`).join('\n') : 'Nenhuma anotação ainda.';
    }
    C.apply('note.add', { text: a['texto'] });
    return `Anotado: "${a['texto']}" 📝`;
  },

  procurar_arquivo(a, x) {
    const i = (a['abrir'] as number) - 1;
    if (a['abrir'] && x.st.lastFound[i]) {
      x.shell.openPath(x.st.lastFound[i] as string);
      return 'Abri ' + path.basename(x.st.lastFound[i] as string);
    }
    const r = searchFiles(x, a['nome'] || '');
    x.st.lastFound = r;
    return r.length
      ? 'Achei:\n' +
          r
            .map(
              (p, j) =>
                `${j + 1}. ${path.basename(p)} — ${path.dirname(p).replace(x.homedir(), '~')}`,
            )
            .join('\n')
      : `Não achei arquivos com "${a['nome']}".`;
  },

  ultimo_download(a, x) {
    const d = path.join(x.homedir(), 'Downloads');
    let best: { f: string; t: number } | null = null;
    try {
      for (const f of x.fs.readdirSync(d)) {
        if (/\.(tmp|crdownload|part)$/i.test(f)) continue;
        const st = x.fs.statSync(path.join(d, f));
        if (st.isFile() && (!best || st.mtimeMs > best.t)) best = { f, t: st.mtimeMs };
      }
    } catch {
      // sem pasta Downloads
    }
    if (!best) return 'A pasta Downloads está vazia.';
    if (a['abrir'] !== false) x.shell.showItemInFolder(path.join(d, best.f));
    return `Último download: ${best.f} (${new Date(best.t).toLocaleString('pt-BR')}).`;
  },

  async energia(a, x) {
    const ac = norm(a['acao']);
    const m = Math.max(0, Number(a['minutos']) || 0);
    if (x.isMac) {
      if (ac.startsWith('cancel')) {
        x.clearTimeout(x.st.macPowerT);
        return 'Desligamento cancelado.';
      }
      const what = ac.startsWith('deslig') ? 'off' : ac.startsWith('reinic') ? 'restart' : 'sleep';
      if (
        !(await confirmDestructive(x.C(), {
          tool: 'energia',
          title: 'Confirmar ação de energia',
          detail: `${ac}${m ? ' em ' + m + ' minutos' : ' agora'}?`,
        }))
      )
        return 'Ação cancelada pelo usuário.';
      x.clearTimeout(x.st.macPowerT);
      x.st.macPowerT = x.setTimeout(() => x.mac.power(what), Math.max(3000, m * 60000));
      return (
        {
          off: 'Desligando o Mac',
          restart: 'Reiniciando o Mac',
          sleep: 'Colocando o Mac para dormir',
        }[what] + (m ? ` em ${m} minutos.` : ' em instantes.')
      );
    }
    if (x.platform === 'linux') {
      // 4.9.21 (features.js:883-916): systemctl; o desligamento agendado fica num timer do próprio Kobi
      if (ac.startsWith('cancel')) {
        x.clearTimeout(x.st.macPowerT);
        return 'Desligamento cancelado.';
      }
      if (
        !(await confirmDestructive(x.C(), {
          tool: 'energia',
          title: 'Confirmar ação de energia',
          detail: `${ac}${m ? ' em ' + m + ' minutos' : ' agora'}?`,
        }))
      )
        return 'Ação cancelada pelo usuário.';
      const what = ac.startsWith('deslig')
        ? 'poweroff'
        : ac.startsWith('reinic')
          ? 'reboot'
          : 'suspend';
      x.clearTimeout(x.st.macPowerT);
      x.st.macPowerT = x.setTimeout(
        () => {
          try {
            x.spawn('systemctl', [what], { detached: true, stdio: 'ignore' })
              .on('error', () => undefined) // sem systemctl: nada acontece, como o original
              .unref();
          } catch {
            // spawn lançou: segue sem desligar
          }
        },
        Math.max(3000, m * 60000),
      );
      return (
        {
          poweroff: 'Desligando o PC',
          reboot: 'Reiniciando o PC',
          suspend: 'Suspendendo o PC',
        }[what] + (m ? ` em ${m} minutos.` : ' em instantes.')
      );
    }
    if (ac.startsWith('cancel')) {
      x.spawn('shutdown', ['/a'], { windowsHide: true });
      return 'Desligamento cancelado.';
    }
    if (
      !ac.startsWith('deslig') &&
      !ac.startsWith('reinic') &&
      !ac.startsWith('susp') &&
      !ac.startsWith('dorm')
    )
      return 'Ação de energia desconhecida.';
    if (
      !(await confirmDestructive(x.C(), {
        tool: 'energia',
        title: 'Confirmar ação de energia',
        detail: `${ac}${m ? ' em ' + m + ' minutos' : ' agora'}?`,
      }))
    )
      return 'Ação cancelada pelo usuário.';
    if (ac.startsWith('deslig')) {
      x.spawn('shutdown', ['/s', '/t', String(m * 60 || 30)], { windowsHide: true });
      return m
        ? `O PC vai desligar em ${m} minutos. Diga "cancela o desligamento" se mudar de ideia.`
        : 'Desligando em 30 segundos…';
    }
    if (ac.startsWith('reinic')) {
      x.spawn('shutdown', ['/r', '/t', String(m * 60 || 30)], { windowsHide: true });
      return 'Reiniciando em ' + (m ? m + ' minutos' : '30 segundos') + '.';
    }
    if (ac.startsWith('susp') || ac.startsWith('dorm')) {
      x.setTimeout(
        () =>
          x.spawn('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { windowsHide: true }),
        Math.max(3000, m * 60000),
      );
      return m ? `Vou suspender o PC em ${m} minutos.` : 'Suspendendo…';
    }
    return 'Ação de energia desconhecida.';
  },

  async fechar_app(a, x) {
    const n = norm(a['app'])
      .replace(/\.exe$/, '')
      .replace(/[^a-z0-9_.-]/g, '');
    if (!n) return 'Qual app?';
    if (PROTECTED.includes(n)) return 'Esse eu não posso fechar.';
    if (
      !(await confirmDestructive(x.C(), {
        tool: 'fechar_app',
        title: 'Fechar aplicativo',
        detail: `Fechar "${n}"? Alterações não salvas podem ser perdidas.`,
      }))
    )
      return 'Ação cancelada pelo usuário.';
    if (x.isMac)
      return (await x.mac.quitApp(n)) ? `Fechei o ${n}.` : `Não encontrei "${n}" aberto.`;
    if (x.platform === 'linux')
      return await new Promise<string>((res) =>
        x.execFile('pkill', ['-x', n], {}, (e) =>
          res(e ? `Não encontrei "${n}" aberto.` : `Fechei o ${n}.`),
        ),
      );
    return await new Promise<string>((res) =>
      x.execFile('taskkill', ['/IM', n + '.exe', '/F'], { windowsHide: true }, (e) =>
        res(e ? `Não encontrei "${n}" aberto.` : `Fechei o ${n}.`),
      ),
    );
  },

  async esvaziar_lixeira(_a, x) {
    if (
      !(await confirmDestructive(x.C(), {
        tool: 'esvaziar_lixeira',
        title: 'Esvaziar Lixeira',
        detail: 'Os arquivos na Lixeira serão apagados permanentemente.',
      }))
    )
      return 'Ação cancelada pelo usuário.';
    if (x.isMac) {
      await x.mac.emptyTrash();
      return 'Lixeira esvaziada 🗑️';
    }
    if (x.platform === 'linux')
      return await new Promise<string>((res) =>
        x.execFile('gio', ['trash', '--empty'], {}, () => res('Lixeira esvaziada 🗑️')),
      );
    return await new Promise<string>((res) =>
      x.execFile(
        'powershell.exe',
        ['-NoProfile', '-Command', 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue'],
        { windowsHide: true },
        () => res('Lixeira esvaziada 🗑️'),
      ),
    );
  },

  gerar_senha(a, x) {
    const n = Math.max(8, Math.min(64, Number(a['tamanho']) || 16));
    let p = '';
    const b = x.randomBytes(n);
    for (let i = 0; i < n; i++) p += PW_CHARS[(b[i] as number) % PW_CHARS.length];
    x.clipboard.writeText(p);
    x.st.lastClip = p;
    return `Gerei uma senha de ${n} caracteres e copiei para a área de transferência 🔐 (não vou dizer em voz alta).`;
  },

  texto_rapido(a, x) {
    const C = x.C();
    const L = C.getState().snippets || [];
    if (a['salvar'] && a['nome'] && a['texto']) {
      C.apply('snippet.save', { name: a['nome'], text: a['texto'] });
      return `Salvei "${a['nome']}". É só pedir "copia ${a['nome']}".`;
    }
    const k = norm(a['nome']).replace(/^(meu|minha|o|a) /, '');
    const s =
      L.find((y) => norm(y.name).replace(/^(meu|minha|o|a) /, '') === k) ||
      L.find((y) => norm(y.name).includes(k));
    if (!s)
      return L.length
        ? `Não achei "${a['nome']}". Tenho: ${L.map((y) => y.name).join(', ')}.`
        : 'Nenhum texto rápido salvo. Crie em Configurações → Funções.';
    x.clipboard.writeText(s.text);
    x.st.lastClip = s.text;
    return `Copiei "${s.name}" ✅`;
  },
};

/** Guarda o histórico da área de transferência (até 30 textos, checa a cada 1,5 s). */
export function watchClipboard(
  x: Pick<FeatEnv, 'C' | 'st' | 'clipboard'>,
  every: (fn: () => void, ms: number) => unknown,
): void {
  every(() => {
    let t: string;
    try {
      t = x.clipboard.readText();
    } catch {
      return; // área de transferência ocupada
    }
    if (!t || t === x.st.lastClip || t.length > 20000) return;
    x.st.lastClip = t;
    const clips = x.st.clips;
    const i = clips.indexOf(t);
    if (i >= 0) clips.splice(i, 1);
    clips.unshift(t);
    if (clips.length > 30) clips.pop();
    const C = x.C();
    if (C.onClips) C.onClips(clips.slice(0, 30));
  }, 1500);
}
