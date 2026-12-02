// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { accelOf } from '../../src/renderer/shared/ui/hotkey-capture';
import { esc } from '../../src/renderer/shared/ui/esc';
import { toast } from '../../src/renderer/shared/ui/toast';

const press = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', init);

describe('esc no DOM (T11.6)', () => {
  test('texto escapado entra como texto, nunca como elemento', () => {
    const div = document.createElement('div');
    div.innerHTML = esc('<img src=x onerror="alert(1)"><b>oi</b> & "a" \'b\'');
    expect(div.querySelector('img,b')).toBeNull();
    expect(div.textContent).toBe('<img src=x onerror="alert(1)"><b>oi</b> & "a" \'b\'');
  });
  test('valor de atributo com aspas não escapa do atributo', () => {
    const div = document.createElement('div');
    div.innerHTML = `<input value="${esc('x" onfocus="alert(1)')}">`;
    const input = div.querySelector('input') as HTMLInputElement;
    expect(input.getAttributeNames()).toEqual(['value']);
    expect(input.value).toBe('x" onfocus="alert(1)');
  });
});

describe('toast no DOM (T11.6)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="toast"></div>';
  });
  afterEach(() => vi.useRealTimers());

  test('usa o #toast da página, mostra e some em 2 s', () => {
    toast('Salvo!');
    const el = document.getElementById('toast') as HTMLElement;
    expect(el.textContent).toBe('Salvo!');
    expect(el.classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(1999);
    expect(el.classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(2);
    expect(el.classList.contains('show')).toBe(false);
    expect(el.textContent).toBe('Salvo!');
  });
  test('um segundo aviso troca o texto e reinicia a contagem', () => {
    toast('um');
    vi.advanceTimersByTime(1500);
    toast('dois');
    vi.advanceTimersByTime(1500);
    const el = document.getElementById('toast') as HTMLElement;
    expect(el.textContent).toBe('dois');
    expect(el.classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(600);
    expect(el.classList.contains('show')).toBe(false);
  });
  test('elemento próprio, tempo próprio; sem elemento não faz nada', () => {
    const mine = document.createElement('span');
    toast('x', mine, 500);
    expect(mine.classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(501);
    expect(mine.classList.contains('show')).toBe(false);
    document.body.innerHTML = '';
    expect(() => toast('sem elemento')).not.toThrow();
  });
});

describe('captura de atalho com eventos de teclado reais (T11.6)', () => {
  test('modificador sozinho espera a tecla principal', () => {
    for (const key of ['Control', 'Alt', 'Shift', 'Meta'])
      expect(accelOf(press({ key, code: key + 'Left', ctrlKey: key === 'Control' }))).toBe('');
  });
  test('combinações viram o nome do Electron, na ordem Ctrl, Alt, Shift, Super', () => {
    expect(accelOf(press({ key: 'k', code: 'KeyK', ctrlKey: true, altKey: true }))).toBe(
      'Ctrl+Alt+K',
    );
    expect(
      accelOf(
        press({
          key: ' ',
          code: 'Space',
          ctrlKey: true,
          altKey: true,
          shiftKey: true,
          metaKey: true,
        }),
      ),
    ).toBe('Ctrl+Alt+Shift+Super+Space');
    expect(accelOf(press({ key: '1', code: 'Digit1', altKey: true }))).toBe('Alt+1');
    expect(accelOf(press({ key: 'F8', code: 'F8' }))).toBe('F8');
    expect(accelOf(press({ key: '5', code: 'Numpad5', ctrlKey: true }))).toBe('Ctrl+num5');
    expect(accelOf(press({ key: 'ArrowUp', code: 'ArrowUp', shiftKey: true }))).toBe('Shift+Up');
  });
  test('letra ou número sozinhos são recusados; tecla sem nome devolve null', () => {
    expect(accelOf(press({ key: 'a', code: 'KeyA' }))).toBe(false);
    expect(accelOf(press({ key: '7', code: 'Digit7' }))).toBe(false);
    expect(accelOf(press({ key: 'Enter', code: 'Enter', ctrlKey: true }))).toBeNull();
    expect(accelOf(press({ key: 'Tab', code: 'Tab' }))).toBeNull();
  });
  test('ouvinte no document, como o do onboarding: grava a combinação e cancela com Esc', () => {
    let captured: string | null = null;
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      if (e.key === 'Escape') return void (captured = null);
      const acc = accelOf(e);
      if (acc) captured = acc;
    };
    document.addEventListener('keydown', onKey);
    const ev = new KeyboardEvent('keydown', {
      key: 'F9',
      code: 'F9',
      ctrlKey: true,
      cancelable: true,
    });
    document.dispatchEvent(ev);
    expect(captured).toBe('Ctrl+F9');
    expect(ev.defaultPrevented).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
    expect(captured).toBeNull();
    document.removeEventListener('keydown', onKey);
  });
});

describe('página do alarme (T11.4) no DOM', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  async function open(search: string) {
    document.body.innerHTML =
      '<div id="kind"></div><div id="title"></div><div id="when"></div><button id="snooze"></button><button id="done"></button><button id="stop"></button>';
    window.history.pushState({}, '', '/alarm.html' + search);
    const api = { closeAlarm: vi.fn(), action: vi.fn() };
    (window as unknown as { api: unknown }).api = api;
    vi.stubGlobal('AudioContext', undefined); // sem áudio: o ramo do catch
    await import('../../src/renderer/pages/alarm/main');
    return api;
  }
  const click = (id: string): void => (document.getElementById(id) as HTMLElement).click();

  test('lembrete: textos, Soneca e Concluir chamam a ação certa e fecham', async () => {
    const api = await open('?kind=reminder&id=r1&title=Dentista&when=2026-03-14T15:07:00');
    expect(document.getElementById('kind')?.textContent).toBe('Lembrete');
    expect(document.getElementById('title')?.textContent).toBe('Dentista');
    expect(document.getElementById('when')?.textContent).toBe('Agora · 15:07');
    click('snooze');
    expect(api.action).toHaveBeenLastCalledWith('reminder.snooze', { id: 'r1', minutes: 5 });
    click('done');
    expect(api.action).toHaveBeenLastCalledWith('reminder.complete', { id: 'r1' });
    expect(api.closeAlarm).toHaveBeenCalledTimes(2);
  });
  test('timer: título "Timer terminou", botão OK, soneca e remoção do timer', async () => {
    const api = await open('?kind=timer&id=t1&title=Macarr%C3%A3o');
    expect(document.getElementById('kind')?.textContent).toBe('Timer terminou');
    expect(document.getElementById('done')?.textContent).toBe('OK');
    click('snooze');
    expect(api.action).toHaveBeenLastCalledWith('timer.snooze', { id: 't1', minutes: 5 });
    click('done');
    expect(api.action).toHaveBeenLastCalledWith('timer.remove', { id: 't1' });
  });
  test('tarefa e Esc/Parar: Parar só fecha; Esc também', async () => {
    const api = await open('?kind=task&id=k1&title=x');
    expect(document.getElementById('kind')?.textContent).toBe('Tarefa');
    click('done');
    expect(api.action).toHaveBeenLastCalledWith('task.toggle', { id: 'k1' });
    api.action.mockClear();
    api.closeAlarm.mockClear();
    click('stop');
    expect(api.closeAlarm).toHaveBeenCalledTimes(1);
    api.closeAlarm.mockClear();
    // os ouvintes de Esc das páginas importadas antes ficam no document (todos falam com o mesmo window.api)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(api.closeAlarm).toHaveBeenCalled();
    expect(api.action).not.toHaveBeenCalled();
  });
});
