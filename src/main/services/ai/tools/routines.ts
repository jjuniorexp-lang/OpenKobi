/** Rotinas (4.9.21, ai.js:1981-2034): rodar os passos, e criar/editar por voz (ai.js:2035-2138). */
import type { Routine } from '../../../../shared/types/state';
import { norm } from '../../../../shared/util/text';
import { isUrl } from './apps';
import { briefing, seqOf } from './briefing';
import type { ToolEnv, ToolMap } from './env';

/** Roda uma rotina pelo nome ou pela frase ("modo estudo"), passo a passo. */
export async function runRoutine(x: ToolEnv, name: unknown): Promise<string> {
  const C = x.C();
  const S = C.getState();
  const q = norm(name);
  const r =
    S.routines.find((y) => norm(y.name) === q || rtPhrases(y).includes(q)) ||
    S.routines.find(
      (y) => norm(y.name).includes(q) || rtPhrases(y).some((ph) => q.includes(ph)),
    );
  if (!r) return `Não achei a rotina "${name}".`;
  const said: unknown[] = [];
  const seq = seqOf(x);
  seq.after = null;
  // passa o passo: o volume do PC "no início" já vale na largada; a música não pausa nem abaixa sozinha (é parte do show)
  const bst = (r.steps || []).find((st) => st.t === 'briefing');
  if (bst && C.seqStart) C.seqStart(bst);
  const steps = (r.steps || []) as AStep[];
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i] as AStep;
    // apresentação: o que vem depois dela fica para o fim (roda quando a música sobe, sem segurar a música)
    if (st.t === 'briefing') {
      const rest = steps.slice(i + 1).filter((s) => s.t !== 'briefing');
      seq.now = await briefing(x, st, rest);
      seq.after = rest.length ? { steps: rest, r: r as never } : null;
      break;
    }
    await routineStepRun(x, st, said, r);
  }
  return `Rotina "${r.name}" pronta! ${said.join(' ')}`.trim();
}

type AStep = Routine['steps'][number] & Record<string, unknown>;

/** Frases de ativação de uma rotina: o campo aceita várias, separadas por vírgula ("bom dia jarvis, acorda jarvis"). */
export function rtPhrases(r: { phrase?: unknown } | null | undefined): string[] {
  return String((r && r.phrase) || '')
    .split(/[,;|\n]+/)
    .map((p) => norm(p))
    .filter(Boolean);
}

/** Passos que vêm depois da apresentação: rodam no fim, com a subida da música (o main chama no `seq:done`). */
export function runAfterSeq(x: ToolEnv): void {
  const seq = seqOf(x);
  const a = seq.after;
  seq.after = null;
  if (!a || !a.steps.length) return;
  void (async () => {
    const said: unknown[] = [];
    for (const st of a.steps) {
      try {
        await routineStepRun(x, st as AStep, said, a.r as never);
      } catch {
        // um passo falhou: segue com os outros
      }
    }
  })();
}

async function routineStepRun(
  x: ToolEnv,
  st: AStep,
  said: unknown[],
  r: Routine,
): Promise<void> {
  const C = x.C();
  const wait = x.wait ?? ((t: number) => new Promise<void>((ok) => setTimeout(ok, t)));
  {
    if (st.t === 'timer')
      C.apply('timer.add', { name: st['name'] || r.name, minutes: Number(st['min']) || 25 });
    if (st.t === 'music') {
      const m = C.music.get();
      const playing = m.ok && m.status === 4;
      if ((st['a'] === 'pause' && playing) || (st['a'] === 'play' && !playing))
        C.musicCmd('toggle');
      if (st['a'] === 'next') C.musicCmd('next');
      if (st['a'] === 'search' && st['q']) await C.musicPlay(st['q'] as string);
    }
    if (st.t === 'open' && st['target']) {
      const tg = st['target'] as string;
      if (/^https?:/i.test(tg)) x.shell.openExternal(tg);
      // 4.9.25: "cotasonic.com" sem https: antes não abria nada
      else if (isUrl(tg.trim()) && !/^([a-z]:\\|\\\\|\/)/i.test(tg))
        x.shell.openExternal('https://' + tg.trim());
      else if (/^([a-z]:\\|\\\\|\/)/i.test(tg)) {
        // 4.9.21: caminho de programa/arquivo abre direto
        const err = await x.shell.openPath(tg);
        if (err) said.push(`Não consegui abrir ${tg.split(/[\\/]/).pop()}.`);
      } else await x.runTool('abrir', { app: tg });
    }
    if (st.t === 'habit') C.apply('habit.inc', { id: st['id'] || 'agua', delta: 1 });
    if (st.t === 'say' && st['text']) said.push(st['text']);
    if (st.t === 'summary') said.push(await x.runTool('resumo_do_dia', {}));
    if (st.t === 'volume') await x.runTool('volume', { porcentagem: st['v'] });
    // 4.9.21: organizar janelas, minimizar tudo, VPN e esperar
    if (st.t === 'window' && st['app'] && C.placeWindow) {
      const msg = await C.placeWindow(
        st['app'] as string,
        st['mon'],
        (st['pos'] as string) || 'max',
      );
      if (/^Não/.test(msg)) said.push(msg);
    }
    if (st.t === 'minall' && C.minimizeAll) C.minimizeAll();
    if (st.t === 'vpn' && C.vpnConnect) {
      const msg = await C.vpnConnect(st['name'] as string);
      if (/^Não|^Qual/.test(msg)) said.push(msg);
    }
    if (st.t === 'wait') await wait(Math.min(60, Number(st['s']) || 2) * 1000);
    if (st.t === 'open') await wait(600); // dá tempo do app abrir antes do próximo passo
  }
}

/* ---- rotinas por voz (sem IA e sem internet): "cria uma rotina chamada iniciar meu trabalho: abre o Teams, abre o Chrome e diz tudo pronto" (4.9.21, ai.js:2035-2138) ---- */
type Step = Record<string, unknown> & { t: string };
const NUMMON: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3 };

/** Um passo de rotina a partir de uma frase curta ("abre o Chrome", "espera 5 segundos"); `null` se não entendeu. */
export function routineStep(part: unknown): Step | null {
  const p = String(part || '')
    .trim()
    .replace(/^(e|depois|entao|então)\s+/i, '')
    .replace(/[.!]+$/, '');
  if (!p) return null;
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^(?:conect[ae]r?|lig[ae]r?)\s+(?:a\s+|na\s+)?vpn\s*(.*)$/i)))
    return { t: 'vpn', name: String(m[1]).trim() };
  if (/^minimiz[ae]r?\s+(?:tudo|todas as janelas|as janelas)$/i.test(p)) return { t: 'minall' };
  if ((m = p.match(/^minimiz[ae]r?\s+(?:o\s+|a\s+)?(.+)$/i)))
    return { t: 'window', app: String(m[1]).trim(), pos: 'min' };
  if (
    (m = p.match(
      /^(?:coloc[ae]r?|jog[ae]r?|mov[ae]r?|mand[ae]r?|organiz[ae]r?)\s+(?:o\s+|a\s+)?(.+?)\s+(?:no|na|pro|pra|para o|para a)\s+(?:monitor|tela)\s+(\d|um|uma|dois|duas|tr[eê]s)(?:\s+(?:na\s+|a\s+|à\s+)?(esquerda|direita))?$/i,
    ))
  )
    return {
      t: 'window',
      app: String(m[1]).trim(),
      mon: Number(m[2]) || NUMMON[String(m[2]).toLowerCase()] || 1,
      pos: m[3] ? (m[3].toLowerCase() === 'esquerda' ? 'left' : 'right') : 'max',
    };
  if (
    (m = p.match(
      /^(?:altern[ae]r?|traz(?:er)?|volt[ae]r?|foc[ae]r?|mostr[ae]r?)\s+(?:pro\s+|pra\s+|para o\s+|para a\s+|o\s+|a\s+)?(.+?)(?:\s+(?:pra|para) frente)?$/i,
    ))
  )
    return { t: 'window', app: String(m[1]).trim(), pos: 'front' };
  if ((m = p.match(/^(?:esper[ae]r?|aguard[ae]r?)\s+(\d+)\s*(?:s|seg|segundos?)?$/i)))
    return { t: 'wait', s: Number(m[1]) };
  if ((m = p.match(/timer de (\d+)\s*(?:min|minutos?)/i))) return { t: 'timer', min: Number(m[1]) };
  if ((m = p.match(/volume\s+(?:em\s+|no\s+|para\s+|pra\s+)?(\d+)/i)))
    return { t: 'volume', v: Number(m[1]) };
  if (/^paus[ae]r?\s+(?:a\s+)?m[uú]sica/i.test(p)) return { t: 'music', a: 'pause' };
  if (/resumo do dia/i.test(p)) return { t: 'summary' };
  if ((m = p.match(/^(?:diz|diga|dizer|fal[ae]r?)\s+(?:que\s+)?(.+)$/i)))
    return { t: 'say', text: String(m[1]).trim() };
  if ((m = p.match(/^(?:toc[ae]r?|bot[ae]r?)\s+(?:a\s+|o\s+)?(?:m[uú]sica\s+)?(.+)$/i)))
    return { t: 'music', a: 'search', q: String(m[1]).trim() };
  if (
    (m = p.match(
      /^(?:abr[ae]r?|abre|inici[ae]r?|ligar?)\s+(?:o\s+|a\s+|os\s+|as\s+)?(?:site\s+(?:do\s+|da\s+)?)?(.+)$/i,
    ))
  ) {
    let tg = String(m[1]).trim();
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(tg)) tg = 'https://' + tg;
    return { t: 'open', target: tg };
  }
  return null;
}

/** Os passos de uma frase com vários pedidos; `bad` = pedaços que não viraram passo. */
export function routineSteps(text: unknown): { steps: Step[]; bad: string[] } {
  const parts = String(text || '').split(
    /\s*(?:,|;|\s+e depois\s+|\s+depois\s+|\s+e\s+(?=(?:abr|conect|lig|minimiz|coloc|jog|mov|mand|organiz|altern|traz|volt|foc|most|toc|bot|diz|dig|fal|esper|aguard|timer|volume|paus|resumo|inici)))\s*/i,
  );
  const steps: Step[] = [],
    bad: string[] = [];
  for (const pt of parts) {
    if (!pt.trim()) continue;
    const s = routineStep(pt);
    const last = steps[steps.length - 1];
    if (s) steps.push(s);
    else if (last && last.t === 'say')
      last['text'] += ', ' + pt.trim().replace(/[.]+$/, ''); // "diz Tudo pronto, senhor!" é uma frase só
    else bad.push(pt.trim());
  }
  return { steps, bad };
}

/** Cria (ou substitui/acrescenta) a rotina; devolve se ela já existia. */
function routineSave(x: ToolEnv, nome: string, steps: Step[], add: boolean): boolean {
  const C = x.C();
  const L = (C.getState().routines || []).slice() as (Routine & Record<string, unknown>)[];
  const k = norm(nome);
  const i = L.findIndex((r) => norm(r.name) === k || rtPhrases(r).includes(k));
  if (i >= 0) {
    const r = L[i] as Routine;
    L[i] = { ...r, steps: (add ? [...(r.steps || []), ...steps] : steps) as Routine['steps'] };
  } else
    L.push({
      id: 'r' + Date.now().toString(36),
      name: nome,
      phrase: nome.toLowerCase(),
      steps: steps as Routine['steps'],
    } as Routine & Record<string, unknown>);
  C.saveRoutines?.(L);
  return i >= 0;
}

const createOrAdd =
  (name: 'criar_rotina' | 'adicionar_na_rotina') =>
  (a: Record<string, unknown>, x: ToolEnv): string => {
    const nome = String(a['nome'] || '')
      .trim()
      .replace(/^["“']|["”']$/g, '');
    if (!nome) return 'Qual o nome da rotina?';
    const { steps, bad } = routineSteps(a['passos']);
    if (!steps.length)
      return `Não entendi os passos. Fale assim: "cria uma rotina chamada ${nome}: abre o Chrome, coloca o Chrome no monitor 2 e diz tudo pronto".`;
    const existia = routineSave(x, nome, steps, name === 'adicionar_na_rotina');
    return `${name === 'adicionar_na_rotina' ? 'Adicionei' : existia ? 'Atualizei' : 'Criei'} a rotina "${nome}" com ${steps.length} passo(s). É só dizer "${nome}" para rodar.${bad.length ? ' Não entendi: ' + bad.join('; ') + '.' : ''}`;
  };

export const routineTools: ToolMap = {
  rotina: (a, x) => runRoutine(x, a['nome']),
  criar_rotina: createOrAdd('criar_rotina'),
  adicionar_na_rotina: createOrAdd('adicionar_na_rotina'),
  apagar_rotina: (a, x) => {
    const C = x.C();
    const S0 = C.getState();
    const k = norm(a['nome']);
    const L = (S0.routines || []).filter((r) => norm(r.name) !== k && !rtPhrases(r).includes(k));
    if (L.length === (S0.routines || []).length) return `Não achei a rotina "${a['nome']}".`;
    C.saveRoutines?.(L);
    return `Apaguei a rotina "${a['nome']}".`;
  },
  navegador: async (a, x) => {
    const C = x.C();
    return C.browserTask
      ? await C.browserTask(String(a['tarefa'] || ''))
      : 'O navegador ainda não está disponível.';
  },
  listar_rotinas: (_a, x) => {
    const L = x.C().getState().routines || [];
    return L.length
      ? 'Suas rotinas: ' + L.map((r) => r.name).join(', ') + '.'
      : 'Você ainda não tem rotinas. Diga "cria uma rotina chamada…".';
  },
};
