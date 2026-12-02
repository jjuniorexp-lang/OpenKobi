/** Aba Música: escolha do app onde o Kobi toca músicas. */
import { esc } from '../../../shared/ui/esc';
import { P, name } from '../ctx';
import { spotifyHTML } from './widgets';

const MUSIC_APPS: [string, string, string][] = [
  ['spotify', '🎧 Spotify', 'Toca direto no app, pelo nome da música ou do artista'],
  ['youtubemusic', '🎵 YouTube Music', 'Abre a música no YouTube Music'],
  ['deezer', '🎶 Deezer', 'Abre no app do Deezer (ou no site, se não tiver o app)'],
  ['youtube', '▶️ YouTube', 'Procura o clipe no YouTube'],
  ['navegador', '🌐 Pesquisar no navegador', 'Pesquisa a música no Google'],
];

export function vMusic(): string {
  const cur = P.S.settings.musicApp || 'spotify';
  const opt = ([v, l, s]: [string, string, string]) =>
    `<button class="opt${cur === v ? ' on' : ''}" data-set="musicApp" data-v="${v}" style="text-align:left;padding:14px 16px;border-radius:14px;border:1px solid ${cur === v ? 'var(--acc,#9BF35A)' : '#ffffff1a'};background:${cur === v ? '#9BF35A14' : 'transparent'};color:inherit;cursor:pointer;display:flex;flex-direction:column;gap:4px"><b style="font-size:15px">${l}${cur === v ? ' <span class="tag ok">✓ Em uso</span>' : ''}</b><span style="opacity:.7;font-size:13px">${s}</span></button>`;
  return `<h1>Música</h1><div class="lead">Escolha onde o ${esc(name())} toca quando você pede <b>“toca …”</b> por voz, nas rotinas e nas funções.</div>
  <h2>Onde você ouve música</h2><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">${MUSIC_APPS.map(opt).join('')}</div>
  ${cur === 'spotify' ? `<h2>Spotify</h2>${spotifyHTML()}` : ''}
  <h2>Dica</h2><div class="group"><div class="row"><div class="lbl"><b>Fale do seu jeito</b><span>“Toca AC/DC”, “toca a playlist de treino”, “pausa”, “próxima”. O ${esc(name())} corrige o nome que a voz entendeu errado e aprende os artistas que você ouve.</span></div></div></div>`;
}
