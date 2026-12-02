/** Widgets e atalhos (main.js:694-748, 1063-1068). */
import type { Widget, WidgetType } from '../../../shared/types/state';
import { nextNewYear } from '../../../shared/util/time';
import { arrangeWidgets, defaultWidgets, placeNew } from '../layout';
import { followMove, followStart, snapSize, type Follow, type SnapEnv } from '../snap';
import type { Handler, Payload } from './types';
import { assignSafe } from './types';

const list = (S: { widgets: Widget[] | null }): Widget[] => S.widgets as Widget[];
const find = (S: { widgets: Widget[] | null }, id: unknown): Widget | undefined =>
  list(S).find((w) => w.id === id);

export const widgetAdd: Handler = (S, p, { uid, workArea, effects }) => {
  if (!S.settings.showWidgets) {
    S.settings.showWidgets = true;
    effects.push({ kind: 'openMissingWidgets' });
  }
  const data = (p['data'] || {}) as Payload;
  const w = {
    id: uid(),
    type: p['type'] as WidgetType,
    size: (p['size'] || 'small') as Widget['size'],
    style: 'auto',
    data,
  } as Widget;
  if (w.type === 'shortcuts') w.data['items'] = w.data['items'] || [];
  if (w.type === 'countdown' && !w.data['date'])
    Object.assign(w.data, { title: 'Ano Novo', date: nextNewYear() });
  placeNew(w, list(S), workArea(), S.settings.scale);
  list(S).push(w);
  effects.push({ kind: 'openWidget', widget: w });
};

export const widgetUpdate: Handler = (S, p, { effects, snap, workArea }) => {
  const w = find(S, p['id']);
  if (!w) return false;
  const patch = p['patch'] as Payload | undefined;
  // 4.9.22: ímã dos widgets (main.js:1123-1155); `snapWidgets === false` desliga
  const snapOn = S.settings.snapWidgets !== false;
  const env: SnapEnv = {
    widgets: list(S),
    scale: S.settings.scale,
    workAreaAt: snap ? snap.workAreaAt : () => workArea(),
  };
  const follow = snap?.follow ?? new Map<string, Follow>();
  if (patch && ('cw' in patch || 'size' in patch) && snapOn) followStart(w, env, follow); // guarda quem está grudado nele antes de mudar o tamanho
  if (patch && 'cw' in patch && 'ch' in patch && snapOn) snapSize(w, patch, env); // ímã também no tamanho
  if (patch && 'size' in patch && !('cw' in patch)) {
    w.cw = null;
    w.ch = null;
  }
  assignSafe(w, patch, ['id', 'type']); // F16 #7: protege id/type
  // 4.9.25: Tarefas no tamanho grande é mais alto, para caber as abas e a lista
  if (patch?.['size'] === 'large' && !('cw' in patch) && w.type === 'tasks') {
    w.cw = 360;
    w.ch = 540;
  }
  if (p['data']) w.data = { ...w.data, ...(p['data'] as Payload) };
  if (patch && ('size' in patch || 'cw' in patch)) {
    effects.push({ kind: 'resizeWidget', widget: w });
    // os grudados acompanham na hora; no fim, empurra quem ainda ficou embaixo
    for (const o of followMove(w, follow, env)) effects.push({ kind: 'moveWidget', widget: o });
    effects.push({ kind: 'pushAwaySoon', id: w.id });
  }
  if (patch && 'floating' in patch) effects.push({ kind: 'applyFloat', id: w.id });
};

export const widgetRemove: Handler = (S, p, { effects }) => {
  effects.push({ kind: 'closeWidget', id: p['id'] as string });
  S.widgets = list(S).filter((w) => w.id !== p['id']);
};

/** Traz os widgets para a frente; o original retorna sem salvar. */
export const widgetsFront: Handler = (_S, _p, { effects }) => {
  effects.push({ kind: 'bringFront' });
  return false;
};

/** 4.9.22 (main.js:1169, 823): organiza em colunas; o original salva e move as janelas sem difundir o estado. */
export const widgetsArrange: Handler = (S, _p, { workArea, effects }) => {
  arrangeWidgets(list(S), workArea(), S.settings.scale);
  effects.push({ kind: 'saveOnly' }, { kind: 'moveWidgets' });
  return false;
};

export const layoutReset: Handler = (S, _p, { uid, workArea, effects }) => {
  effects.push({ kind: 'closeAllWidgets' });
  S.widgets = defaultWidgets(workArea(), S.settings.scale, uid);
  for (const w of S.widgets) effects.push({ kind: 'openWidget', widget: w });
};

export const shortcutRemove: Handler = (S, p) => {
  const w = find(S, p['id']);
  if (!w) return false;
  w.data['items'] = ((w.data['items'] || []) as { id: unknown }[]).filter((i) => i.id !== p['sid']);
};
