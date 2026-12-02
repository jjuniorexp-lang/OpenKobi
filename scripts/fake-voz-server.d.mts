export interface FakeVozState {
  licencas: Set<string>;
  saldo: number;
  fala: number;
  modo: string;
  vozes: Set<string>;
  pacotes: Record<string, number>;
  log: unknown[][];
  textos: string[];
}
export interface FakeVoz {
  url: string;
  state: FakeVozState;
  close(): Promise<void>;
}
export function fakeMp3(text: string, voice?: string, speed?: number): Buffer;
export function startFakeVoz(opts?: Record<string, unknown>): Promise<FakeVoz>;
