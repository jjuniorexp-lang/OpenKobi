/** Resumo do dia (4.9.21, ai.js:1867-1977): personalizável em Funções → Resumo do dia (cada parte liga/desliga). */
import { hm } from '../../../../shared/util/text';
import { ms, type ToolMap } from './env';

export const summaryTools: ToolMap = {
  async resumo_do_dia(_a, x) {
    const C = x.C();
    const S = C.getState();
    const R: Record<string, unknown> = {
      saudacao: true,
      tarefas: true,
      ontem: true,
      agenda: true,
      clima: true,
      emails: true,
      noticias: true,
      tratamento: 'senhor',
      temaNoticias: '',
      ...(S.settings.resumo || {}),
    };
    const now = new Date();
    const hojeS = now.toDateString();
    const ini = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    // cada parte que depende da internet tem até 9 s; se não vier, fica de fora
    const wait = x.wait ?? ((t: number) => new Promise<void>((ok) => setTimeout(ok, t)));
    const comTempo = (p: Promise<unknown>, t = 9000): Promise<unknown> =>
      Promise.race([Promise.resolve(p).catch(() => ''), wait(t).then(() => '')]);
    const out: string[] = [];
    if (R['saudacao']) {
      const h = now.getHours();
      const g = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
      const quem =
        R['tratamento'] === 'nome'
          ? S.settings.userName || ''
          : R['tratamento'] === 'senhora'
            ? 'senhora'
            : R['tratamento'] === 'nenhum'
              ? ''
              : 'senhor';
      out.push(`${g}${quem ? ', ' + quem : ''}!`);
    }
    if (R['tarefas']) {
      const pend = S.tasks.filter((t) => !t.done);
      const hoje = pend.filter((t) => t.due && new Date(t.due).toDateString() === hojeS);
      const rem = S.reminders.filter(
        (r) => ms(r.when) > now.getTime() && new Date(r.when).toDateString() === hojeS,
      );
      out.push(
        hoje.length
          ? `Para hoje: ${hoje
              .slice(0, 5)
              .map((t) => t.text)
              .join(', ')}.`
          : `Nenhuma tarefa marcada para hoje${pend.length ? `, ${pend.length} pendente(s) no total` : ''}.`,
      );
      if (rem.length)
        out.push(
          `Lembretes: ${rem
            .slice(0, 4)
            .map((r) => r.text + ' às ' + hm(new Date(r.when)))
            .join(', ')}.`,
        );
    }
    if (R['ontem']) {
      const atras = S.tasks.filter((t) => !t.done && t.due && new Date(t.due).getTime() < ini);
      if (atras.length)
        out.push(
          `Ficou de antes: ${atras
            .slice(0, 4)
            .map((t) => t.text)
            .join(', ')}${atras.length > 4 ? ` e mais ${atras.length - 4}` : ''}.`,
        );
    }
    const extra = await Promise.all([
      R['agenda'] ? comTempo(x.features.run('agenda', { quando: 'hoje' })) : '',
      R['clima'] ? comTempo(x.features.run('clima', {})) : '',
      R['emails'] ? comTempo(x.features.run('emails', { quantos: 10 })) : '',
      R['noticias'] ? comTempo(x.features.run('noticias', { tema: R['temaNoticias'] || '' })) : '',
    ]);
    const [agenda, clima, emails, news] = extra.map((v) => String(v || '')) as [
      string,
      string,
      string,
      string,
    ];
    if (agenda && !/n[aã]o (tem|h[aá]|conectad)|conecte/i.test(agenda))
      out.push(agenda.split('\n').slice(0, 5).join(' '));
    if (clima && !/n[aã]o (consegui|achei)/i.test(clima)) out.push(clima.split('\n')[0] as string);
    if (emails && !/conecte|n[aã]o (est[aá]|consegui)/i.test(emails)) {
      const L = emails
        .split('\n')
        .filter((l) => l.trim())
        .slice(0, 4);
      out.push('E-mails: ' + L.join(' · ').slice(0, 400));
    }
    if (news && !/n[aã]o consegui/i.test(news))
      out.push(
        'Notícias: ' +
          news
            .split('\n')
            .filter((l) => l.trim())
            .slice(0, 4)
            .join(' · ')
            .slice(0, 400),
      );
    return out.filter(Boolean).join(' ');
  },
};
