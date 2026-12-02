/** Tarefas, lembretes, timers e hábitos (ai.js:959-1124). */
import type { Habit, Reminder, Task, Timer } from '../../../../shared/types/state';
import { hm, norm } from '../../../../shared/util/text';
import { parseDateInput, todayKey } from '../../../../shared/util/time';
import { ms, type ToolMap } from './env';

const byWhen = (x: Reminder, y: Reminder): number => ms(x.when) - ms(y.when);
const valid = (v: unknown): boolean => !!v && !isNaN(ms(v));

export const taskTools: ToolMap = {
  criar_tarefa(a, x) {
    if (!a['texto']) return 'Faltou o texto da tarefa.';
    // 4.9.22: a IA às vezes chama a ferramenta várias vezes seguidas com o mesmo pedido: não duplica
    {
      const k = norm(a['texto']);
      const dup = (x.C().getState().tasks || []).find(
        (y) => !y.done && norm(y.text) === k && Date.now() - ((y as { created?: number }).created || 0) < 120000,
      );
      if (dup) return `Tarefa criada: "${dup.text}".`;
    }
    let due: string | null = null;
    if (valid(a['quando'])) due = parseDateInput(a['quando']).toISOString();
    x.C().apply('task.add', {
      text: a['texto'],
      due,
      dueTime: !!(a['quando'] && /T\d/.test(a['quando'] as string)),
      priority: Math.max(0, Math.min(3, Number(a['prioridade']) || 0)),
    });
    return `Tarefa criada: "${a['texto']}"${due ? ' para ' + new Date(due).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}.`;
  },

  criar_lembrete(a, x) {
    if (!a['texto']) return 'Faltou o texto do lembrete.';
    const when = a['minutos']
      ? new Date(Date.now() + Number(a['minutos']) * 60000)
      : valid(a['quando'])
        ? parseDateInput(a['quando'])
        : null;
    if (!when) return 'Faltou dizer quando (minutos ou horário).';
    x.C().apply('reminder.add', {
      text: a['texto'],
      when: when.toISOString(),
      alarm: !!a['alarme'],
    });
    const sameDay = when.toDateString() === new Date().toDateString();
    return `Combinado! Vou te lembrar de "${a['texto']}" ${sameDay ? 'hoje' : when.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })} às ${when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ⏰`;
  },

  mostrar(a, x) {
    const C = x.C();
    const S = C.getState();
    const w = norm(a['o_que']);
    const v = w.startsWith('lembr')
      ? 'reminders'
      : w.startsWith('timer')
        ? 'timers'
        : w.startsWith('habit')
          ? 'habits'
          : 'tasks';
    if (v !== 'tasks' && C.showView) C.showView(v); // tarefas: aparecem num cartão no entalho
    if (v === 'reminders') {
      const L = S.reminders.filter((r) => ms(r.when) > Date.now());
      return L.length
        ? `Você tem ${L.length} lembrete(s). O próximo: "${(L.sort(byWhen)[0] as Reminder).text}".`
        : 'Você não tem lembretes. Diga "me lembra de… às…" para criar.';
    }
    if (v === 'tasks') {
      const P = S.tasks.filter((t) => !t.done);
      x.turn.listNow = P.slice(0, 12).map(
        (t) =>
          t.text +
          (t.due
            ? ' · ' +
              new Date(t.due).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
            : ''),
      );
      return P.length
        ? `Você tem ${P.length} tarefa${P.length > 1 ? 's' : ''} pendente${P.length > 1 ? 's' : ''}. Olha aqui:`
        : 'Nenhuma tarefa pendente! 🎉';
    }
    return 'Aqui está.';
  },

  cancelar_timer(a, x) {
    const C = x.C();
    const T = C.getState().timers || [];
    if (!T.length) return 'Não tem nenhum timer ativo.';
    let L: Timer[] = a['todos']
      ? T
      : a['nome']
        ? T.filter((t) => norm(t.name).includes(norm(a['nome'])))
        : [T[T.length - 1] as Timer];
    if (!L.length) L = [T[T.length - 1] as Timer];
    L.forEach((t) => C.apply('timer.remove', { id: t.id }));
    return L.length > 1
      ? `Cancelei ${L.length} timers ⏱`
      : `Timer "${(L[0] as Timer).name}" cancelado ⏱`;
  },

  criar_timer(a, x) {
    const C = x.C();
    if (a['cronometro']) {
      C.apply('timer.add', { name: a['nome'] || 'Cronômetro', stopwatch: true });
      x.turn.cardNow = {
        type: 'timer',
        name: a['nome'] || 'Cronômetro',
        stopwatch: true,
        startAt: Date.now(),
      };
      return 'Cronômetro iniciado.';
    }
    const m = Number(a['minutos']) || 5;
    x.turn.cardNow = {
      type: 'timer',
      name: a['nome'] || '',
      total: m * 60000,
      endAt: Date.now() + m * 60000,
    };
    C.apply('timer.add', {
      name: a['nome'] || (m < 1 ? Math.round(m * 60) + ' s' : Math.round(m * 10) / 10 + ' min'),
      minutes: m,
    });
    return `Timer "${a['nome'] || m + ' min'}" de ${m} minutos iniciado.`;
  },

  listar(a, x) {
    const S = x.C().getState();
    const w = norm(a['o_que']);
    if (w.startsWith('lembr')) {
      const L = S.reminders
        .filter((r) => ms(r.when) > Date.now())
        .sort(byWhen)
        .slice(0, 8);
      return L.length
        ? L.map(
            (r) =>
              `- ${r.text} (${new Date(r.when).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })})`,
          ).join('\n')
        : 'Nenhum lembrete futuro.';
    }
    if (w.startsWith('timer'))
      return S.timers.length
        ? S.timers
            .map(
              (t) =>
                `- ${t.name} (${t.type === 'timer' ? (t.done ? 'terminou' : 'termina ' + hm(new Date(t.endAt))) : 'cronômetro'})`,
            )
            .join('\n')
        : 'Nenhum timer.';
    if (w.startsWith('habit'))
      return S.habits
        .map((h) => `- ${h.name}: ${(h.log || {})[todayKey()] || 0}/${h.goal}`)
        .join('\n');
    const L = S.tasks.filter((t) => !t.done).slice(0, 12);
    return L.length
      ? L.map(
          (t) =>
            `- ${t.text}${t.due ? ' (' + new Date(t.due).toLocaleDateString('pt-BR') + ')' : ''}`,
        ).join('\n')
      : 'Nenhuma tarefa pendente.';
  },

  concluir_tarefa(a, x) {
    const C = x.C();
    const q = norm(a['texto']);
    const t = C.getState()
      .tasks.filter((t) => !t.done)
      .find((t) => norm(t.text).includes(q) || q.includes(norm(t.text)));
    if (!t) return 'Não achei essa tarefa.';
    C.apply('task.toggle', { id: t.id });
    return `Concluí: "${(t as Task).text}" ✅`;
  },

  habito(a, x) {
    const C = x.C();
    const S = C.getState();
    const q = norm(a['nome']);
    const h =
      S.habits.find((h) => norm(h.name).startsWith(q.slice(0, 3)) || norm(h.id) === q) ||
      S.habits[0];
    if (!h) return 'Nenhum hábito encontrado.';
    C.apply('habit.inc', { id: h.id, delta: Number(a['quantidade']) || 1 });
    const n =
      ((C.getState().habits.find((y) => y.id === h.id) as Habit).log || {})[todayKey()] || 0;
    return `${h.name}: ${n}/${h.goal} hoje.`;
  },
};
