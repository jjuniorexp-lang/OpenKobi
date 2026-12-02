/**
 * IAs de programação instaladas no PC (4.9.21: agents.js, agents-chat.js e main.js:3480-3593). O Kobi descobre
 * quais existem (Claude Code, Codex, Gemini CLI) e conversa com elas pelo "modo sem janela" de cada uma, usando a
 * conta que a pessoa já tem. A IA só cria e edita arquivos em Documentos/Kobi/Projetos; para o resto (e-mail,
 * lembrete, tarefa, abrir site) ela PEDE com um bloco `[[kobi:{…}]]` e a pessoa confirma tocando no botão
 * (`agents:act`). Nada é executado sozinho a partir da resposta.
 */
import type { ChildProcess, ExecFileException } from 'node:child_process';
import nodeFs from 'node:fs';
import path from 'node:path';

type Prog = Record<string, unknown>;
export type OnProg = (p: Prog) => void;

interface AgentDef {
  id: string;
  name: string;
  by: string;
  bin: string;
  color: string;
  login: string[];
  site: string;
}

export interface AgentInfo {
  viaPath: boolean;
  id: string;
  name: string;
  by: string;
  color: string;
  site: string;
  found: boolean;
  path: string;
  logged: boolean;
  /** 4.9.22: o APP do Claude está instalado, mas não a versão de terminal (a tela explica a diferença). */
  desk: boolean;
}

export interface AgentFile {
  path: string;
  name: string;
  web: boolean;
}

/** Ação pedida pela IA (JSON do bloco `[[kobi:…]]`). */
export type AgentAction = Record<string, unknown> & { tipo?: unknown };

export interface AgentsUser {
  email?: string;
  name?: string;
  ctx?: string;
}

export interface AgentsDeps {
  platform: string;
  home: string;
  env: Record<string, string | undefined>;
  tmpdir: string;
  /** `app.getPath('documents')`. */
  documentsPath: () => string;
  spawn: (cmd: string, args: string[], o: Record<string, unknown>) => ChildProcess;
  execFile: (
    cmd: string,
    args: string[],
    o: Record<string, unknown>,
    cb: (err: ExecFileException | null, out: string) => void,
  ) => unknown;
  /** Mata a árvore do processo no Windows (`taskkill /T /F`). */
  killTree: (pid: number) => void;
  /** `reg.exe query <chave> /v Path` (síncrono, 4 s); texto vazio se falhar. Só no Windows. */
  regQuery?: (key: string) => string;
  fs?: typeof nodeFs;
  now?: () => number;
  // --- ações confirmadas (agents:act) ---
  /** SMTP (T18.19). `notConnected` = sem e-mail no Kobi: abre o app de e-mail. */
  sendMail: (m: {
    to: unknown;
    subject: unknown;
    text: unknown;
    attachments: string[];
  }) => Promise<{ ok: boolean; notConnected?: boolean; error?: string }>;
  apply: (type: string, p: unknown) => void;
  openExternal: (url: string) => void;
  openPath: (p: string) => void;
  showItemInFolder: (p: string) => void;
}

export const BIN: Record<string, string> = { claude: 'claude', codex: 'codex', gemini: 'gemini' };

/** Tira as cores do terminal e os espaços das pontas. */
export const clean = (s: unknown): string =>
  String(s || '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .trim();

/** Separa os blocos `[[kobi:{…}]]` (até 5 ações com `tipo`) do texto da resposta. */
export function parseActions(text: unknown): { text: string; actions: AgentAction[] } {
  const acts: AgentAction[] = [];
  const rest = String(text).replace(/\[\[kobi:(\{[\s\S]*?\})\]\]/g, (_m, j: string) => {
    try {
      const a = JSON.parse(j) as AgentAction | null;
      if (a && a.tipo) acts.push(a);
    } catch {
      // bloco com JSON quebrado: some do texto e não vira ação
    }
    return '';
  });
  return { text: rest.trim(), actions: acts.slice(0, 5) };
}

const base = (p: unknown): string => path.basename(String(p || '')) || 'arquivo';

/** Passo de progresso ("📝 Criando index.html") a partir da ferramenta que a IA está usando. */
export function toolStep(name: string, inp?: Record<string, unknown> | null): [string, string] {
  const i = inp || {};
  const f = i['file_path'] || i['path'] || i['notebook_path'];
  if (/^(Write|create_file|write_file)$/i.test(name)) return ['📝', 'Criando ' + base(f)];
  if (/Edit/i.test(name)) return ['✏️', 'Editando ' + base(f)];
  if (/^(Read|read_file)$/i.test(name)) return ['👀', 'Lendo ' + base(f)];
  if (/Glob|Grep|LS|list|search_files/i.test(name)) return ['🔎', 'Olhando os arquivos'];
  if (/Web/i.test(name)) return ['🌐', 'Pesquisando na internet'];
  if (/Todo/i.test(name)) return ['🗒️', 'Planejando os passos'];
  if (/Bash|shell|command/i.test(name)) return ['⚙️', 'Rodando um comando'];
  return ['⚙️', 'Trabalhando'];
}

export function createAgents(d: AgentsDeps) {
  const fs = d.fs ?? nodeFs;
  const now = d.now ?? Date.now;
  const isWin = d.platform === 'win32';
  const H = d.home;
  // no Windows roda pelo cmd: texto com espaço vai entre aspas
  const q = (s: unknown): string => (isWin ? '"' + String(s).replace(/"/g, "'") + '"' : String(s));

  const AGENTS: AgentDef[] = [
    {
      id: 'claude',
      name: 'Claude Code',
      by: 'Anthropic',
      bin: 'claude',
      color: '#D97757',
      login: [path.join(H, '.claude', '.credentials.json'), path.join(H, '.claude.json')],
      site: 'https://claude.com/claude-code',
    },
    {
      id: 'codex',
      name: 'Codex',
      by: 'OpenAI',
      bin: 'codex',
      color: '#10A37F',
      login: [path.join(H, '.codex', 'auth.json')],
      site: 'https://developers.openai.com/codex/cli',
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      by: 'Google',
      bin: 'gemini',
      color: '#4285F4',
      login: [
        path.join(H, '.gemini', 'oauth_creds.json'),
        path.join(H, '.gemini', 'google_accounts.json'),
        path.join(H, '.gemini', 'settings.json'),
      ],
      site: 'https://github.com/google-gemini/gemini-cli',
    },
  ];

  function wsDir(): string {
    let docs: string;
    try {
      docs = d.documentsPath();
    } catch {
      docs = path.join(H, 'Documents'); // sem o Electron (não acontece no app)
    }
    const dir = path.join(docs, 'OpenKobi', 'Projetos');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function which(bin: string): Promise<string> {
    return new Promise((res) => {
      if (isWin)
        // com o PC ocupado o where demora
        d.execFile('where.exe', [bin], { windowsHide: true, timeout: 15000 }, (err, out) =>
          res(
            (!err &&
              String(out)
                .split(/\r?\n/)
                .map((s) => s.trim())
                .find(Boolean)) ||
              '',
          ),
        );
      // Mac/Linux: aberto pelo Dock/Finder o app não tem o PATH do Terminal. Pergunta ao shell de login E
      // interativo (carrega .zprofile e .zshrc, onde ficam Homebrew, nvm, npm…) e pega a última linha que é um caminho.
      else
        d.execFile(
          d.env['SHELL'] || (d.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'),
          ['-ilc', 'command -v ' + bin],
          { timeout: 10000 },
          (_err, out) =>
            res(
              String(out || '')
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter((s) => s.startsWith('/'))
                .pop() || '',
            ),
        );
    });
  }

  // se não está no PATH do Kobi (instalou com o Kobi aberto, ou o Windows não passou a pasta do npm),
  // procura nas pastas onde esses programas costumam ser instalados
  // PATH atual do Windows (do registro), e não o que o Kobi herdou ao abrir: quem instala o Node ou o Gemini com o
  // Kobi aberto não precisa reiniciar o Kobi para ele achar (4.9.22, agents.js:82-122)
  let regPath = { at: -Infinity, dirs: [] as string[] };
  function freshPathDirs(): string[] {
    if (!isWin || !d.regQuery) return [];
    if (now() - regPath.at < 20000) return regPath.dirs;
    const dirs: string[] = [];
    for (const k of [
      'HKCU\\Environment',
      'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
    ]) {
      try {
        const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(d.regQuery(k));
        if (!m) continue;
        for (let dir of (m[1] as string).split(';')) {
          dir = dir
            .trim()
            .replace(/%([^%]+)%/g, (_, v: string) => d.env[v] || d.env[v.toUpperCase()] || '');
          if (dir) dirs.push(dir);
        }
      } catch {
        // chave sem Path
      }
    }
    regPath = { at: now(), dirs };
    return dirs;
  }

  function known(bin: string): string {
    const E = d.env;
    const L: string[] = [];
    if (isWin) {
      for (const dir of freshPathDirs())
        for (const ext of ['.cmd', '.exe', '.bat']) L.push(path.join(dir, bin + ext));
      const ap = E['APPDATA'] || path.join(H, 'AppData', 'Roaming'),
        lap = E['LOCALAPPDATA'] || path.join(H, 'AppData', 'Local');
      L.push(
        path.join(ap, 'npm', bin + '.cmd'),
        path.join(H, '.local', 'bin', bin + '.exe'),
        path.join(lap, 'Microsoft', 'WinGet', 'Links', bin + '.exe'),
        path.join(E['ProgramFiles'] || 'C:\\Program Files', 'nodejs', bin + '.cmd'),
        path.join(H, 'scoop', 'shims', bin + '.cmd'),
        path.join(H, 'scoop', 'shims', bin + '.exe'),
        path.join(lap, 'pnpm', bin + '.cmd'),
        path.join(H, '.bun', 'bin', bin + '.exe'),
        path.join(lap, 'Volta', 'bin', bin + '.cmd'),
      );
    } else {
      L.push(
        '/opt/homebrew/bin/' + bin,
        '/usr/local/bin/' + bin,
        path.join(H, '.local', 'bin', bin),
        path.join(H, '.npm-global', 'bin', bin),
        path.join(H, '.bun', 'bin', bin),
        path.join(H, '.volta', 'bin', bin),
        path.join(H, '.claude', 'local', bin),
        path.join(H, 'Library', 'pnpm', bin),
        path.join(H, '.npm', 'bin', bin),
        '/opt/homebrew/opt/node/bin/' + bin,
      );
      // nvm: uma pasta por versão do Node (a mais nova primeiro)
      try {
        const nv = path.join(H, '.nvm', 'versions', 'node');
        fs.readdirSync(nv)
          .sort()
          .reverse()
          .forEach((v) => L.push(path.join(nv, v, 'bin', bin)));
      } catch {
        // sem nvm
      }
    }
    return (
      L.find((f) => {
        try {
          return fs.statSync(f).isFile();
        } catch {
          return false;
        }
      }) || ''
    );
  }

  // muita gente tem o APP do Claude (ou só usa o Gemini no navegador) e acha que o Kobi devia achar. O Kobi conversa
  // com as versões de terminal; aqui só detecta o app para explicar a diferença.
  function deskApp(id: string): boolean {
    if (id !== 'claude') return false;
    const lap = d.env['LOCALAPPDATA'] || path.join(H, 'AppData', 'Local');
    const L = isWin
      ? [
          path.join(lap, 'AnthropicClaude'),
          path.join(lap, 'Programs', 'Claude'),
          path.join(lap, 'Programs', 'claude-desktop'),
        ]
      : d.platform === 'darwin'
        ? ['/Applications/Claude.app', path.join(H, 'Applications', 'Claude.app')]
        : [];
    return L.some((f) => {
      try {
        return fs.existsSync(f);
      } catch {
        return false;
      }
    });
  }

  let cache: AgentInfo[] | null = null,
    cacheAt = 0;
  async function detect(force?: unknown): Promise<AgentInfo[]> {
    if (cache && !force && now() - cacheAt < 60e3) return cache;
    // junta ao PATH do Kobi as pastas novas do registro (Node/npm instalados com o Kobi aberto): achar E conseguir rodar
    if (isWin) {
      const cur = (d.env['PATH'] || '').split(';').map((s) => s.toLowerCase());
      const add = freshPathDirs().filter((x) => !cur.includes(x.toLowerCase()));
      if (add.length) d.env['PATH'] = (d.env['PATH'] || '') + ';' + add.join(';');
    }
    cache = await Promise.all(
      AGENTS.map(async (a) => {
        const w = await which(a.bin);
        const p = w || known(a.bin);
        return {
          viaPath: !!w,
          id: a.id,
          name: a.name,
          by: a.by,
          color: a.color,
          site: a.site,
          found: !!p,
          path: p,
          desk: !p && deskApp(a.id),
          logged: a.login.some((f) => {
            try {
              return fs.existsSync(f);
            } catch {
              return false;
            }
          }),
        };
      }),
    );
    cacheAt = now();
    return cache;
  }

  /* ---------------- conversa (agents-chat.js) ---------------- */
  const sessions: Record<string, string> = {};
  const hist: Record<string, { role: string; text: string }[]> = {};
  let running: ChildProcess | null = null,
    stopped = false;

  function run(
    cmd: string,
    args: string[],
    input: string,
    ms: number,
    cwd: string,
    onLine?: (l: string) => void,
  ): Promise<{ code: number | null; out: string; err: string }> {
    return new Promise((res) => {
      let out = '',
        err = '',
        buf = '';
      const env: Record<string, string | undefined> = { ...d.env, NO_COLOR: '1', FORCE_COLOR: '0' };
      // Mac/Linux: aberto pelo Dock o PATH vem curto; a IA (script do Node) precisa achar o "node" e as ferramentas dela
      if (!isWin) {
        const extra = [
          cmd.startsWith('/') ? path.dirname(cmd) : '',
          '/opt/homebrew/bin',
          '/usr/local/bin',
          path.join(H, '.local', 'bin'),
          path.join(H, '.npm-global', 'bin'),
          path.join(H, '.bun', 'bin'),
          path.join(H, '.volta', 'bin'),
        ].filter(Boolean);
        env['PATH'] = [
          ...new Set([...extra, ...String(env['PATH'] || '/usr/bin:/bin').split(':')]),
        ].join(':');
      }
      const p = d.spawn(cmd, args, { cwd, env, windowsHide: true, shell: isWin });
      running = p;
      const tm = setTimeout(() => {
        stop();
        err += '\n(demorou demais)';
      }, ms);
      p.stdout?.on('data', (b: Buffer) => {
        const s = b.toString('utf8');
        out += s;
        if (!onLine) return;
        buf += s;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const l = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (l) {
            try {
              onLine(l);
            } catch {
              // linha de progresso que não deu para mostrar: segue lendo
            }
          }
        }
      });
      p.stderr?.on('data', (b: Buffer) => {
        err += b.toString('utf8');
      });
      p.on('error', (e: Error) => {
        clearTimeout(tm);
        running = null;
        res({ code: -1, out, err: String(e.message || e) });
      });
      p.on('close', (code: number | null) => {
        clearTimeout(tm);
        running = null;
        res({ code, out, err });
      });
      try {
        p.stdin?.end(input, 'utf8');
      } catch {
        // o programa fechou a entrada antes: a resposta (ou o erro) vem pelo close
      }
    });
  }

  function sys(u: AgentsUser): string {
    return [
      'Contexto: a pessoa está falando com você pela aba "Inteligência Artificial" do OpenKobi, um assistente de PC independente (o OpenKobi não é feito por você nem usa você por trás; não diga isso).',
      'Responda em português do Brasil, curto e claro (texto simples).',
      'A pessoa vê o seu progresso ao vivo: antes de cada etapa de um trabalho maior, diga numa frase curta o que vai fazer agora (ex.: "Vou montar a página principal.").',
      `Sua pasta de trabalho é ${wsDir()}. Crie e edite arquivos SÓ dentro dela (cada projeto numa subpasta com nome simples, ex.: site-salao). Para sites, faça um index.html completo e bonito (CSS dentro do arquivo, responsivo). Não rode comandos nem instale nada.`,
      'Para pedir ao OpenKobi algo fora da pasta, escreva no FIM da resposta uma linha por ação, exatamente assim (JSON numa linha só):',
      '[[kobi:{"tipo":"email","para":"endereço","assunto":"…","texto":"…","anexo":"caminho de um arquivo da pasta (opcional)"}]]',
      '[[kobi:{"tipo":"lembrete","texto":"…","minutos":30}]]   [[kobi:{"tipo":"tarefa","texto":"…"}]]   [[kobi:{"tipo":"abrir","url":"https://…"}]]',
      'Cada mensagem pode vir com um bloco [Do OpenKobi, agora: …] com as tarefas e lembretes da pessoa: use para responder sobre a agenda dela.',
      'O OpenKobi mostra um botão e a PESSOA confirma; então diga "é só tocar em Enviar/Criar" em vez de dizer que já fez.',
      u.email
        ? `Quando a pessoa disser "para mim"/"meu e-mail", use: ${u.email}.`
        : 'Se ela pedir e-mail "para mim", pergunte o endereço.',
      u.name ? `O nome da pessoa é ${u.name}.` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // arquivos criados/alterados na pasta durante a resposta
  function changed(dir: string, since: number): AgentFile[] {
    const out: string[] = [];
    const walk = (dd: string, depth: number): void => {
      if (depth > 4 || out.length > 40) return;
      let ents: nodeFs.Dirent[];
      try {
        ents = fs.readdirSync(dd, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of ents) {
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        const p = path.join(dd, e.name);
        if (e.isDirectory()) walk(p, depth + 1);
        else {
          try {
            if (fs.statSync(p).mtimeMs >= since - 1000) out.push(p);
          } catch {
            // apagado no meio da leitura
          }
        }
      }
    };
    walk(dir, 0);
    return out.slice(0, 20).map((p) => ({
      path: p,
      name: path.relative(dir, p).replace(/\\/g, '/'),
      web: /\.html?$/i.test(p),
    }));
  }

  // arquivos que a IA só CITOU na resposta ("está em …\landing-teste\index.html"): também ganham o botão Abrir
  // (só os que existem de verdade dentro da pasta de projetos)
  function withMentioned(files: AgentFile[], text: string, dir: string): AgentFile[] {
    const out = files.slice();
    const seen = new Set(out.map((f) => f.path.toLowerCase()));
    const cands =
      String(text || '').match(
        /(?:[A-Za-z]:[\\/][^\n*?"<>|]+?|[\w.-]+(?:[\\/][\w .-]+)+?)\.(?:html?|pdf|txt|md|png|jpe?g|svg|css|js|json|csv|docx?|xlsx?)\b/gi,
      ) || [];
    for (const c of cands) {
      let p = c.trim().replace(/^[`'"(\s]+/, '');
      p = path.isAbsolute(p) ? path.resolve(p) : path.resolve(dir, p);
      if (
        (p + path.sep).toLowerCase().indexOf((dir + path.sep).toLowerCase()) !== 0 &&
        p.toLowerCase().indexOf(dir.toLowerCase() + path.sep) !== 0
      )
        continue;
      if (seen.has(p.toLowerCase())) continue;
      try {
        if (!fs.statSync(p).isFile()) continue;
      } catch {
        continue;
      }
      seen.add(p.toLowerCase());
      out.push({
        path: p,
        name: path.relative(dir, p).replace(/\\/g, '/'),
        web: /\.html?$/i.test(p),
      });
      if (out.length >= 8) break;
    }
    return out;
  }

  async function chatWith(
    a: AgentInfo & { bin: string },
    text: string,
    u: AgentsUser,
    onProg?: OnProg,
  ) {
    const id = a.id;
    if (running) return { ok: false, error: 'Espere a resposta anterior terminar.' };
    const dir = wsDir();
    const t0 = now();
    let r: { code: number | null; out: string; err: string },
      reply: string;
    stopped = false;
    // achou o programa só pela pasta de instalação (fora do PATH): roda pelo caminho completo
    // Windows: pelo nome quando está no PATH (roda pelo cmd). Mac/Linux: sempre pelo caminho completo (o PATH do app é curto)
    const exe = isWin
      ? a.viaPath || !a.path
        ? BIN[id] || id
        : q(a.path)
      : a.path || BIN[id] || id;
    const prog = (o: Prog): void => {
      if (onProg) {
        try {
          onProg(o);
        } catch {
          // a janela que pediu fechou: segue sem mostrar o progresso
        }
      }
    };
    // vigia a pasta: cada arquivo novo aparece na hora (dá para abrir a prévia antes de terminar)
    const seen = new Set<string>();
    const parsed = id === 'claude' || id === 'codex';
    const watch = setInterval(() => {
      for (const f of changed(dir, t0)) {
        if (seen.has(f.path)) continue;
        seen.add(f.path);
        prog({ file: f });
        if (!parsed) prog({ step: ['📝', 'Salvou ' + f.name] });
      }
    }, 1500);
    prog({ step: ['💭', 'Pensando'] });
    try {
      if (id === 'claude') {
        const args = [
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--include-partial-messages',
          '--permission-mode',
          'acceptEdits',
        ];
        if (sessions['claude']) args.push('--resume', sessions['claude']);
        let fin: Record<string, unknown> | null = null;
        const said: string[] = [];
        let blk: { name: string; buf: string; file: string } | null = null,
          lastP = 0,
          streamed = false;
        const input =
          (sessions['claude'] ? '' : sys(u) + '\n\n---\n') +
          (u.ctx ? u.ctx + '\n\n' : '') +
          'Mensagem da pessoa: ' +
          text;
        type Ev = {
          type?: string;
          content_block?: { type?: string; name?: string };
          delta?: { type?: string; partial_json?: string };
        };
        type Line = {
          type?: string;
          event?: Ev;
          session_id?: string;
          message?: {
            content?: {
              type?: string;
              name?: string;
              input?: Record<string, unknown>;
              text?: string;
            }[];
          };
          result?: string;
          is_error?: boolean;
        };
        const onLine = (l: string): void => {
          let j: Line;
          try {
            j = JSON.parse(l) as Line;
          } catch {
            return;
          }
          // enquanto ele escreve um arquivo grande: "Escrevendo index.html… 120 linhas"
          if (j.type === 'stream_event' && j.event) {
            const ev = j.event;
            streamed = true;
            if (
              ev.type === 'content_block_start' &&
              ev.content_block &&
              ev.content_block.type === 'tool_use'
            ) {
              blk = { name: String(ev.content_block.name), buf: '', file: '' };
              if (!/Write|Edit/i.test(blk.name)) prog({ step: toolStep(blk.name, {}) });
            } else if (
              ev.type === 'content_block_delta' &&
              blk &&
              ev.delta &&
              ev.delta.type === 'input_json_delta'
            ) {
              blk.buf += ev.delta.partial_json || '';
              if (!blk.file) {
                const m = blk.buf.match(/"(?:file_path|path)"\s*:\s*"((?:[^"\\]|\\.)*)"/);
                if (m) blk.file = (m[1] as string).replace(/\\\\/g, '\\');
              }
              if (now() - lastP > 900 && /Write|Edit/i.test(blk.name) && blk.file) {
                lastP = now();
                const n = (blk.buf.match(/\\n/g) || []).length;
                prog({
                  step: [
                    /Write/i.test(blk.name) ? '📝' : '✏️',
                    (/Write/i.test(blk.name) ? 'Escrevendo ' : 'Editando ') +
                      base(blk.file) +
                      (n > 3 ? '… ' + n + ' linhas' : ''),
                  ],
                });
              }
            } else if (ev.type === 'content_block_stop') blk = null;
            return;
          }
          if (j.session_id && j.type === 'system') sessions['claude'] = j.session_id;
          if (j.type === 'assistant' && j.message && Array.isArray(j.message.content))
            for (const c of j.message.content) {
              if (c.type === 'tool_use') {
                if (!streamed || !/Write|Edit/i.test(String(c.name)))
                  prog({ step: toolStep(String(c.name), c.input) });
              } else if (c.type === 'text' && c.text && c.text.trim()) {
                said.push(c.text.trim());
                prog({ say: c.text.trim() });
              }
            }
          if (j.type === 'result') fin = j as Record<string, unknown>;
        };
        r = await run(exe, args, input, 8 * 60e3, dir, onLine);
        if (!fin && /unknown option|include-partial/i.test(r.err))
          r = await run(
            exe,
            args.filter((x) => x !== '--include-partial-messages'),
            input,
            8 * 60e3,
            dir,
            onLine,
          ); // versão antiga do Claude Code
        const f = fin as Line | null;
        if (f) {
          if (f.session_id) sessions['claude'] = f.session_id;
          reply = f.result || said.slice(-1)[0] || '';
          if (f.is_error) return { ok: false, error: clean(reply) || 'O Claude Code deu erro.' };
        } else {
          try {
            const j = JSON.parse(r.out.slice(r.out.indexOf('{'))) as Line;
            if (j.session_id) sessions['claude'] = j.session_id;
            reply = j.result || '';
          } catch {
            reply = said.slice(-1)[0] || '';
          }
        }
      } else {
        const h = (hist[id] || []).slice(-8);
        const prompt =
          sys(u) +
          '\n\n' +
          (u.ctx ? u.ctx + '\n\n' : '') +
          (h.length
            ? 'Conversa até agora:\n' +
              h.map((m) => (m.role === 'user' ? 'Pessoa: ' : 'Você: ') + m.text).join('\n') +
              '\n\nNova mensagem da pessoa: '
            : 'Mensagem da pessoa: ') +
          text;
        if (id === 'codex') {
          const f = path.join(d.tmpdir, 'kobi-codex-' + now() + '.txt');
          const onLine = (l: string): void => {
            let j: Record<string, unknown>;
            try {
              j = JSON.parse(l) as Record<string, unknown>;
            } catch {
              return;
            }
            const it = (j['item'] || j['msg'] || {}) as Record<string, unknown>;
            const t = String(it['type'] || j['type'] || '');
            if (/agent_message/.test(t) && (it['text'] || it['message']))
              prog({ say: String(it['text'] || it['message']).trim() });
            else if (/file_change|patch/.test(t)) {
              const ch = (it['changes'] || []) as { path?: string }[] | Record<string, unknown>;
              const p0 = Array.isArray(ch) ? (ch[0] || {}).path : Object.keys(ch)[0];
              prog({ step: ['📝', 'Mexendo em ' + base(p0)] });
            } else if (/command/.test(t) && /started|begin/.test(String(j['type'] || t)))
              prog({ step: ['⚙️', 'Rodando um comando'] });
            else if (/reasoning/.test(t)) prog({ step: ['💭', 'Pensando'] });
          };
          const cargs = [
            'exec',
            '--skip-git-repo-check',
            '--color',
            'never',
            '-s',
            'workspace-write',
            '-o',
            q(f),
          ];
          r = await run(exe, [...cargs, '--json', '-'], prompt, 8 * 60e3, dir, onLine);
          if (/unexpected argument|--json/i.test(r.err) && !fs.existsSync(f))
            r = await run(exe, [...cargs, '-'], prompt, 8 * 60e3, dir); // versão antiga do Codex
          try {
            reply = fs.readFileSync(f, 'utf8');
            fs.unlinkSync(f);
          } catch {
            reply = clean(r.out)
              .split('\n')
              .filter((l) => !l.startsWith('{'))
              .slice(-12)
              .join('\n');
          }
        } else {
          r = await run(exe, ['--approval-mode', 'auto_edit'], prompt, 8 * 60e3, dir);
          if (/unknown|approval-mode/i.test(r.err) && !clean(r.out))
            r = await run(exe, [], prompt, 8 * 60e3, dir); // versão antiga do Gemini
          reply = clean(r.out);
        }
      }
    } finally {
      clearInterval(watch);
    }
    if (stopped) {
      const fs2 = changed(dir, t0);
      return {
        ok: true,
        text:
          '⏹️ Cancelado. ' +
          (fs2.length
            ? 'O que já tinha ficado pronto está nos arquivos abaixo.'
            : 'Não ficou nada pela metade.'),
        actions: [],
        files: fs2,
        dir,
      };
    }
    reply = clean(reply);
    if (!reply) {
      const e = clean(r.err);
      if (/login|auth|sign in|not logged|unauthori|api key|credential/i.test(e))
        return {
          ok: false,
          error: `O ${a.name} não está conectado na sua conta. Abra o terminal, digite "${a.bin}" e faça o login uma vez.`,
        };
      return {
        ok: false,
        error:
          `O ${a.name} não respondeu.` +
          (e ? ' ' + e.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 240) : ''),
      };
    }
    const pa = parseActions(reply);
    (hist[id] = hist[id] || []).push({ role: 'user', text }, { role: 'ai', text: pa.text });
    return {
      ok: true,
      text: pa.text || 'Pronto.',
      actions: pa.actions,
      files: withMentioned(changed(dir, t0), pa.text, dir),
      dir,
    };
  }

  async function chat(id: unknown, text0: unknown, u?: AgentsUser, onProg?: OnProg) {
    const text = String(text0 || '').trim();
    if (!text) return { ok: false, error: 'Mensagem vazia.' };
    const a = (await detect()).find((x) => x.id === id);
    if (!a) return { ok: false, error: 'IA desconhecida.' };
    if (!a.found) return { ok: false, error: `O ${a.name} não está instalado neste PC.` };
    return chatWith(
      { ...a, bin: (AGENTS.find((x) => x.id === id) || ({} as AgentDef)).bin },
      text,
      u || {},
      onProg,
    );
  }

  function reset(id: unknown): boolean {
    Reflect.deleteProperty(sessions, String(id));
    Reflect.deleteProperty(hist, String(id));
    return true;
  }

  // no Windows a IA roda dentro de um cmd: matar só ele deixava a IA trabalhando por trás. Mata a árvore toda.
  function stop(): boolean {
    const p = running;
    if (!p) return true;
    stopped = true;
    if (isWin && p.pid) {
      try {
        d.killTree(p.pid);
      } catch {
        // taskkill indisponível: o kill abaixo ainda fecha o cmd
      }
    }
    try {
      p.kill();
    } catch {
      // já tinha terminado
    }
    return true;
  }

  /* ---------------- canais do main.js (:3536-3591) ---------------- */

  /** Abrir um arquivo/pasta que a IA criou: só dentro de Documentos/Kobi/Projetos. */
  function open(p: unknown, folder?: unknown): boolean {
    const ws = wsDir();
    const full = path.resolve(String(p || ws));
    if (full !== ws && !full.startsWith(ws + path.sep)) return false;
    if (folder) d.showItemInFolder(full);
    else d.openPath(full);
    return true;
  }

  /** Ação pedida pela IA, executada SÓ quando a pessoa confirma (botão ou voz) e o renderer chama `agents:act`. */
  async function act(a0: unknown): Promise<{ ok: boolean; msg?: string; error?: string }> {
    const a = (a0 || {}) as Record<string, unknown>;
    const ws = wsDir();
    if (a['tipo'] === 'email') {
      const anexo = a['anexo'] ? path.resolve(ws, String(a['anexo'])) : '';
      // anexo só de dentro da pasta de projetos
      const att = anexo && anexo.startsWith(ws + path.sep) && fs.existsSync(anexo) ? [anexo] : [];
      const r = await d.sendMail({
        to: a['para'],
        subject: a['assunto'],
        text: a['texto'],
        attachments: att,
      });
      if (r.ok) return { ok: true, msg: 'E-mail enviado ✅' };
      if (r.notConnected) {
        const enc = (v: unknown) => encodeURIComponent(String(v || ''));
        d.openExternal(
          `mailto:${enc(a['para'])}?subject=${enc(a['assunto'])}&body=${enc(a['texto'])}`,
        );
        return {
          ok: true,
          msg: 'Abri o seu app de e-mail com a mensagem pronta (conecte o e-mail no OpenKobi para enviar direto).',
        };
      }
      return r;
    }
    if (a['tipo'] === 'lembrete') {
      d.apply('reminder.add', {
        text: String(a['texto'] || 'Lembrete'),
        when: new Date(now() + (Number(a['minutos']) || 30) * 60000).toISOString(),
      });
      return { ok: true, msg: 'Lembrete criado ⏰' };
    }
    if (a['tipo'] === 'tarefa') {
      d.apply('task.add', { text: String(a['texto'] || '') });
      return { ok: true, msg: 'Tarefa criada ✅' };
    }
    if (a['tipo'] === 'abrir' && /^https?:\/\//i.test(String(a['url'] || ''))) {
      d.openExternal(String(a['url']));
      return { ok: true, msg: 'Abri no navegador 🌐' };
    }
    return { ok: false, error: 'Não sei fazer essa ação ainda.' };
  }

  return {
    AGENTS,
    detect,
    chat,
    reset,
    stop,
    wsDir,
    open,
    act,
    parseActions,
    toolStep,
    sys,
    changed,
    withMentioned,
  };
}
export type Agents = ReturnType<typeof createAgents>;

/** O bloco "[Do OpenKobi, agora …]" com as tarefas e lembretes da pessoa (main.js:3488-3514). */
export function agentsCtx(
  st: {
    tasks?: { done?: boolean; title?: string; text?: string; due?: unknown }[] | undefined;
    reminders?: { notified?: boolean; text?: string; when?: unknown }[] | undefined;
  },
  now: number,
): string {
  const dt = (v: unknown): string => {
    try {
      return new Date(v as string).toLocaleString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return ''; // data inválida
    }
  };
  const tk = (st.tasks || [])
    .filter((t) => !t.done)
    .slice(0, 20)
    .map((t) => '- ' + (t.title || t.text || '') + (t.due ? ' (prazo ' + dt(t.due) + ')' : ''));
  const rm = (st.reminders || [])
    .filter((r) => !r.notified)
    .slice(0, 10)
    .map((r) => '- ' + (r.text || '') + ' (' + dt(r.when) + ')');
  return `[Do OpenKobi, agora (${dt(now)}): tarefas pendentes${tk.length ? ':\n' + tk.join('\n') : ': nenhuma'}\nLembretes${rm.length ? ':\n' + rm.join('\n') : ': nenhum'}]`;
}

/** O e-mail e o nome que a IA usa ("para mim"), como no main.js:3519-3524. */
export function agentsUser(st: {
  mail?: { user?: string };
  accountEmail?: string;
  userName?: string;
}): { email: string; name: string } {
  return {
    email: (st.mail || {}).user || st.accountEmail || '',
    name: st.userName || '',
  };
}
