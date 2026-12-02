/**
 * Lembretes de bem-estar (água, alongar; `wellnessTick`, a cada 60 s) e alertas do PC (CPU, memória e disco;
 * `alertsTick`, a cada 30 s), mostrados no entalho pelo Kobi.
 */
export interface AlertsSettings {
  wellness?: Record<string, { on?: boolean; every?: number } | undefined>;
  focusUntil?: number;
  alerts?: { on?: boolean };
}

export interface AlertsDeps {
  settings: () => AlertsSettings;
  /** O entalho está escondido por causa de tela cheia? */
  fsHidden: () => boolean;
  sysInfo: () => Promise<{ cpu: number; mem: number; diskFree: number | string }>;
  notch: (m: { reply: { text: string; mood: string; from: string } }) => void;
  now?: () => number;
}

export function createAlerts(d: AlertsDeps) {
  const clock = d.now ?? Date.now;
  const lastWell: Record<string, number> = { water: clock(), stretch: clock() };
  const alertState: { cpuHigh: number; memHigh?: number; lastAlert: Record<string, number> } = {
    cpuHigh: 0,
    lastAlert: {},
  };

  function wellnessTick(): void {
    const s = d.settings();
    const w = s.wellness || {};
    if ((s.focusUntil || 0) > clock() || d.fsHidden()) return;
    for (const [k, msg, mood] of [
      ['water', '💧 Hora de beber um copo de água!', 'love'],
      [
        'stretch',
        '🧘 Que tal uma pausa? Levanta, alonga e descansa os olhos um pouquinho.',
        'happy',
      ],
    ] as const) {
      const c = w[k];
      if (!c || !c.on) continue;
      if (clock() - (lastWell[k] as number) >= (c.every || 60) * 60000) {
        lastWell[k] = clock();
        d.notch({ reply: { text: msg, mood, from: 'system' } });
      }
    }
  }

  async function alertsTick(): Promise<void> {
    const A = d.settings().alerts || {};
    if (A.on === false) return;
    const s = await d.sysInfo();
    const say = (k: string, t: string, every = 3 * 3600e3): void => {
      if (clock() - (alertState.lastAlert[k] || 0) > every) {
        alertState.lastAlert[k] = clock();
        d.notch({ reply: { text: t, mood: 'surprised', from: 'system' } });
      }
    };
    alertState.cpuHigh = s.cpu >= 90 ? alertState.cpuHigh + 1 : 0;
    if (alertState.cpuHigh >= 4)
      say(
        'cpu',
        `🔥 O processador está em ${s.cpu}% há um tempinho. Quer que eu veja o que está pesado? Diga "como está meu PC".`,
      );
    alertState.memHigh = s.mem >= 95 ? (alertState.memHigh || 0) + 1 : 0;
    if (alertState.memHigh >= 5)
      say(
        'mem',
        `🧠 A memória está em ${s.mem}% faz um tempinho. Diga "verifica meu PC" que eu te mostro o que está pesando.`,
      );
    if (Number(s.diskFree) < 10)
      say(
        'disk',
        `💾 Só ${s.diskFree} GB livres no disco C:. Que tal esvaziar a lixeira ou limpar os downloads?`,
      );
  }

  return { wellnessTick, alertsTick };
}
export type Alerts = ReturnType<typeof createAlerts>;
