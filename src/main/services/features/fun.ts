/** Sorteio, piadas, jogo, foco, bem-estar, dispositivos do Spotify e nível (features.js:207-232, 979-1008, 1037-1101). */
import { levelOf } from '../../../shared/util/level';
import { norm } from '../../../shared/util/text';
import type { FeatMap } from './env';

export const JOKES = [
  'Por que o computador foi ao médico? Porque estava com vírus! 🤒',
  'O que o zero disse pro oito? Que cinto bonito!',
  'Por que a planta não fala? Porque ela é muda!',
  'Qual é o café mais perigoso do mundo? O ex-presso.',
  'O que o robô disse para a namorada? Você é meu download favorito.',
  'Por que o livro de matemática estava triste? Porque tinha muitos problemas.',
  'Qual o contrário de volátil? Vem cá, sobrinho.',
  'O que é um pontinho amarelo no céu? Um yellowcóptero.',
  'Por que o Wi-Fi terminou o namoro? Faltou conexão.',
  'Sabe por que eu não jogo baralho na selva? Porque tem muito guepardo!',
];
export const FACTS = [
  'Os polvos têm três corações e sangue azul. 🐙',
  'O mel nunca estraga — já acharam mel comestível em tumbas egípcias.',
  'Uma nuvem média pesa mais de 500 toneladas.',
  'As bananas são levemente radioativas, por causa do potássio.',
  'O coração de uma baleia-azul é do tamanho de um carro pequeno.',
  'Os flamingos são rosa por causa da comida que comem.',
  'O primeiro bug de computador foi uma mariposa de verdade, em 1947.',
  'Os golfinhos dormem com metade do cérebro de cada vez.',
  'A Torre Eiffel cresce uns 15 cm no verão por causa do calor.',
  'Existem mais estrelas no universo do que grãos de areia em todas as praias da Terra.',
];
export const rand = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)] as T;

export const funTools: FeatMap = {
  sorteio(a) {
    const t = norm(a['tipo']);
    if (a['opcoes']) {
      const o = String(a['opcoes'])
        .split(/,| ou /)
        .map((y) => y.trim())
        .filter(Boolean);
      return o.length ? `Escolhi: ${rand(o)} 🎲` : 'Quais opções?';
    }
    if (t.startsWith('moed')) return `Deu ${Math.random() < 0.5 ? 'cara' : 'coroa'}! 🪙`;
    if (t.startsWith('dad')) return `Tirei ${1 + Math.floor(Math.random() * 6)} no dado 🎲`;
    const mn = Number(a['min']) || 1,
      mx = Number(a['max']) || 100;
    return `Número sorteado: ${mn + Math.floor(Math.random() * (mx - mn + 1))}`;
  },

  diversao: (a) => (norm(a['tipo']).startsWith('cur') ? rand(FACTS) : rand(JOKES)),

  jogo(a) {
    const o = ['pedra', 'papel', 'tesoura'];
    const u = o.find((y) => norm(a['escolha']).includes(y));
    if (!u) return 'Escolha pedra, papel ou tesoura!';
    const k = rand(o);
    const win =
      (u === 'pedra' && k === 'tesoura') ||
      (u === 'papel' && k === 'pedra') ||
      (u === 'tesoura' && k === 'papel');
    return `Eu escolhi ${k}! ${u === k ? 'Empate! 🤝' : win ? 'Você ganhou! 🎉' : 'Eu ganhei! 😎'}`;
  },

  foco(a, x) {
    const C = x.C();
    const m = Number(a['minutos']) || 25;
    const mu = C.music.get();
    if (mu.ok && mu.status === 4) C.musicCmd('toggle');
    C.apply('timer.add', { name: 'Foco 🎯', minutes: m });
    C.apply('settings', { focusUntil: Date.now() + m * 60000 });
    if (C.addXp) C.addXp(5);
    return `Sessão de foco de ${m} minutos iniciada! Pausei a música e vou ficar quietinho. 🤫`;
  },

  bem_estar(a, x) {
    const t =
      norm(a['tipo']).startsWith('pau') || norm(a['tipo']).startsWith('along')
        ? 'stretch'
        : 'water';
    const on = a['ligar'] !== false;
    const every = Math.max(10, Number(a['minutos']) || (t === 'water' ? 60 : 50));
    x.C().apply('settings', { wellness: { [t]: { on, every } } });
    return on
      ? `Pode deixar: vou lembrar você de ${t === 'water' ? 'beber água' : 'fazer uma pausa e alongar'} a cada ${every} minutos.`
      : 'Lembrete desligado.';
  },

  async dispositivos_spotify(a, x) {
    const C = x.C();
    const d = await C.musicDevices();
    if (!d.ok) return d.error;
    if (a['nome']) {
      const k = norm(a['nome']);
      const dev = d.devices.find((y) => norm(y.name).includes(k));
      if (!dev)
        return `Não achei "${a['nome']}". Disponíveis: ${d.devices.map((y) => y.name).join(', ')}.`;
      const r = await C.musicTransfer(dev.id);
      return r.ok ? `Tocando em ${dev.name} 🔊` : r.error;
    }
    return d.devices.length
      ? 'Dispositivos: ' +
          d.devices.map((y) => `${y.name}${y.active ? ' (tocando)' : ''}`).join(', ')
      : 'Nenhum dispositivo do Spotify aberto agora.';
  },

  nivel_kobi(_a, x) {
    const p = x.C().getState().pet || { xp: 0 };
    const lvl = levelOf(p.xp);
    return `Estou no nível ${lvl.level} com ${p.xp} XP! Faltam ${lvl.next - p.xp} XP para o próximo nível. Complete tarefas e hábitos para me ajudar a crescer! ⭐`;
  },
};
