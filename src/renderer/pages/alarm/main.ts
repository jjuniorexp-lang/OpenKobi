/** Janela do alarme (conversão de alarm.js): título, horário, som de bipes e os botões Soneca/Concluir/Parar. */
import { api } from '../../shared/api-client';
import { $, p2 } from '../../shared/ui/dom';

const q = new URLSearchParams(location.search);
const kind = q.get('kind'),
  id = q.get('id') as string; // sem id na URL o original manda null (tratado no main)
$('kind').textContent =
  kind === 'task' ? 'Tarefa' : kind === 'timer' ? 'Timer terminou' : 'Lembrete';
if (kind === 'timer') $('done').textContent = 'OK';
$('title').textContent = q.get('title') || '';
const w = q.get('when');
if (w) {
  const d = new Date(w);
  $('when').textContent = `Agora · ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

// som de alarme gerado (sem arquivos): bipes em sequência, repetindo
let ctx: AudioContext | null = null,
  timer: ReturnType<typeof setInterval> | null = null;
const stopAt = Date.now() + 5 * 60e3;
function beepPattern(): void {
  if (!ctx) return;
  const c = ctx;
  const t0 = c.currentTime;
  [0, 0.18, 0.36, 0.72, 0.9, 1.08].forEach((dt, i) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = 'sine';
    o.frequency.value = i % 3 === 2 ? 1320 : 990;
    g.gain.setValueAtTime(0, t0 + dt);
    g.gain.linearRampToValueAtTime(0.35, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dt + 0.16);
    o.connect(g).connect(c.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.18);
  });
}
function start(): void {
  try {
    ctx = new AudioContext();
  } catch {
    return; // sem áudio neste PC: a janela fica só visual
  }
  beepPattern();
  timer = setInterval(() => {
    if (Date.now() > stopAt) return stop();
    beepPattern();
  }, 2000);
}
function stop(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
  if (ctx) {
    void ctx.close();
    ctx = null;
  }
}
function close(): void {
  stop();
  void api.closeAlarm();
}

$('stop').onclick = close;
$('snooze').onclick = () => {
  void api.action(
    kind === 'task' ? 'task.snooze' : kind === 'timer' ? 'timer.snooze' : 'reminder.snooze',
    { id, minutes: 5 },
  );
  close();
};
$('done').onclick = () => {
  void api.action(
    kind === 'task' ? 'task.toggle' : kind === 'timer' ? 'timer.remove' : 'reminder.complete',
    { id },
  );
  close();
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
});
start();
