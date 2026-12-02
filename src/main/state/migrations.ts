/**
 * Migrações e sementes do `load()` (main.js:239-353; AUDITORIA §4.3).
 * T16.8 (D10): usa `schemaVersion` no `data.json`, migrando flags legadas automaticamente.
 */
import {
  DEFAULT_SETTINGS,
  seedHabits,
  seedLists,
  seedRoutines,
  seedTasks,
} from '../../shared/defaults';
import type { Settings } from '../../shared/types/settings';
import type { Routine, State } from '../../shared/types/state';
import type { IdGenerator } from '../../shared/util/id';

type Obj = Record<string, unknown>;

export const CURRENT_SCHEMA_VERSION = 6;

interface MigrationStep {
  version: number;
  /** Flag do original que marcava o passo como feito; o passo 5 do Kobi-ts não tem. */
  legacyFlag?: keyof Pick<Settings, 'kobiMigrated' | 'voice2' | 'fk49' | 'def493' | 'jvRoutine' | 'jvRoutine2'>;
  run: (st: Settings, deps: MigrateDeps, s: Obj) => void;
}

const STEPS: readonly MigrationStep[] = [
  {
    version: 1,
    legacyFlag: 'kobiMigrated',
    run: (st) => {
      st.notch = true;
      if (!st.notchName || st.notchName === 'Bolt') st.notchName = 'OpenKobi';
    },
  },
  {
    version: 2,
    legacyFlag: 'voice2',
    run: (st) => {
      st.voice = { ...st.voice, wakeVariants: [], sens: 'normal', dictation: false };
    },
  },
  {
    version: 3,
    legacyFlag: 'fk49',
    run: (st) => {
      if (st.frontKey === 'Ctrl+Alt+W') st.frontKey = '';
    },
  },
  {
    version: 4,
    legacyFlag: 'def493',
    run: (st, deps) => {
      const v = st.voice;
      if (v.stt === 'offline') v.stt = 'auto';
      v.dictation = true;
      v.learn = true;
      if (!v.neural && (!v.style || v.style === 'robo')) {
        // 4.9.21: só no Windows (o Linux não tem o Piper do Kobi; o Mac usa a voz do sistema)
        if (deps.platform === 'win32') {
          v.neural = 'faber';
          v.style = 'mordomo';
        }
        if (st.ai.personality === 'divertido') st.ai.personality = 'mordomo';
      }
    },
  },
  {
    // 4.9.21 (T18.3): os 8 campos novos (waWeb, mcp, resumo, homeSpace, iaIntroSeen, notchCfg.lockPos/navOff/style)
    // e ai.perms.mcp chegam pelo deepDefaults acima; o que um data.json da 4.9.21 já tiver é mantido.
    // O passo só marca o formato: nada a transformar.
    version: 5,
    run: () => undefined,
  },
  {
    // 4.9.22 (main.js:336-340): rotina pronta "Bom dia, J.A.R.V.I.S" (uma vez). Só entra se já houver lista de
    // rotinas (na primeira execução a lista nasce do seedRoutines).
    version: 6,
    legacyFlag: 'jvRoutine',
    run: (_st, _deps, s) => {
      const routines = s['routines'] as Routine[] | null | undefined;
      if (routines && !routines.some((r) => r.id === JV_ROUTINE_ID))
        routines.unshift(jarvisRoutine());
    },
  },
  {
    // main.js:341-350: troca a música "Back in Black" da rotina (o dono trocou a música)
    version: 6,
    legacyFlag: 'jvRoutine2',
    run: (_st, _deps, s) => {
      const routines = (s['routines'] ?? []) as Routine[];
      const music = routines
        .find((r) => r.id === JV_ROUTINE_ID)
        ?.steps?.find((x) => x.t === 'music' && /back in black/i.test(x.q ?? ''));
      if (music && music.t === 'music') music.q = JV_MUSIC;
    },
  },
];

const JV_ROUTINE_ID = 'jarvis-bomdia';
const JV_MUSIC = 'Shoot to Thrill AC/DC';
const jarvisRoutine = (): Routine => ({
  id: JV_ROUTINE_ID,
  name: 'Bom dia, J.A.R.V.I.S',
  phrase: 'bom dia jarvis',
  steps: [
    { t: 'music', a: 'search', q: JV_MUSIC },
    { t: 'briefing', n: 4 },
  ],
});

/** main.js:186-192: padrões em objetos aninhados; F16 #24 clona arrays padrão para não vazar mutação. */
export function deepDefaults(def: Obj, cur: unknown): Obj {
  const c = cur as Obj | null | undefined;
  const out: Obj = { ...def, ...(c || {}) };
  for (const k of Object.keys(def)) {
    const d = def[k];
    if (Array.isArray(d)) {
      if (out[k] === d) out[k] = structuredClone(d);
    } else if (d && typeof d === 'object') {
      out[k] = deepDefaults(d as Obj, c && c[k]);
    }
  }
  return out;
}

export interface MigrateDeps {
  uid: IdGenerator;
  /** `process.platform` (o def493 só troca a voz no Windows, 4.9.21). */
  platform: string;
}

/**
 * `raw` é o JSON já lido do `data.json`, ou `null` se a leitura/parse falhou (o original trata
 * qualquer erro como primeira execução, §7.2 #8). Muta e devolve o próprio objeto, como o original.
 */
export function migrate(raw: unknown, deps: MigrateDeps): { s: State; first: boolean } {
  const first = !raw;
  const s = (raw || {}) as Obj;
  s['settings'] = deepDefaults(DEFAULT_SETTINGS as unknown as Obj, s['settings']);
  const st = s['settings'] as Settings;
  const schemaVer = typeof s['schemaVersion'] === 'number' ? s['schemaVersion'] : null;
  for (const step of STEPS) {
    const flag = step.legacyFlag;
    const alreadyRan =
      schemaVer !== null ? schemaVer >= step.version : flag ? Boolean(st[flag]) : false;
    if (!alreadyRan) step.run(st, deps, s);
    if (flag) Reflect.deleteProperty(st, flag);
  }
  s['schemaVersion'] = CURRENT_SCHEMA_VERSION;
  const rawKobi = ((raw as Obj | null)?.['settings'] as Obj | undefined)?.['kobi'] as
    | Obj
    | undefined;
  if (
    rawKobi &&
    rawKobi['body'] === '#F4F7FF' &&
    rawKobi['body2'] === '#BFCDF5' &&
    rawKobi['eye'] === '#9BF35A' &&
    rawKobi['eyeStyle'] === 'round' &&
    rawKobi['antenna'] !== false
  ) {
    st.kobi = { ...DEFAULT_SETTINGS.kobi };
    if (st.notchCfg.accent === '#9BF35A') st.notchCfg.accent = DEFAULT_SETTINGS.notchCfg.accent;
  }
  if (!st.notchName) st.notchName = 'OpenKobi'; // 4.9.23: o nome escolhido fica
  s['chat'] = s['chat'] || [];
  s['routines'] = s['routines'] || seedRoutines();
  s['tasks'] = s['tasks'] || seedTasks(deps.uid);
  s['reminders'] = s['reminders'] || [];
  s['lists'] = s['lists'] || seedLists();
  s['focusLog'] = s['focusLog'] || [];
  s['timers'] = s['timers'] || [];
  s['habits'] = s['habits'] || seedHabits();
  s['widgets'] = s['widgets'] || null;
  return { s: s as unknown as State, first };
}

/** Leitura do `data.json`: erro de JSON ou valor não-objeto vira `null`. */
export function parseDataFile(read: () => string): unknown {
  try {
    const v = JSON.parse(read()) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
