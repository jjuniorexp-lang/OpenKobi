/**
 * T17.3: importa na primeira execução os dados de uma instalação anterior
 * (Kobi 4.9.8 em `%APPDATA%/Kobi` ou `DeskWidgets`) sem alterar os arquivos de origem.
 */
import fs from 'node:fs';
import path from 'node:path';

export const LEGACY_DATA_FILES = ['data.json', 'secrets.bin', 'spotify.json'] as const;

export interface ImportLegacyOptions {
  targetDir: string;
  appDataDir: string;
  explicitFrom?: string | undefined;
}

export interface ImportLegacyResult {
  from: string;
  files: string[];
}

export function importLegacyData(opts: ImportLegacyOptions): ImportLegacyResult | null {
  const target = path.resolve(opts.targetDir);
  if (fs.existsSync(path.join(target, 'data.json'))) return null;

  const candidates = opts.explicitFrom
    ? [opts.explicitFrom]
    : [path.join(opts.appDataDir, 'Kobi'), path.join(opts.appDataDir, 'DeskWidgets')];

  for (const rawSrc of candidates) {
    if (!rawSrc) continue;
    const src = path.resolve(rawSrc);
    if (src === target) continue;
    if (!fs.existsSync(path.join(src, 'data.json'))) continue;

    fs.mkdirSync(target, { recursive: true });
    const copied: string[] = [];
    for (const file of LEGACY_DATA_FILES) {
      const fromFile = path.join(src, file);
      const toFile = path.join(target, file);
      if (fs.existsSync(fromFile) && !fs.existsSync(toFile)) {
        fs.copyFileSync(fromFile, toFile);
        copied.push(file);
      }
    }
    return { from: src, files: copied };
  }
  return null;
}
