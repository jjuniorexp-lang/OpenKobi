/**
 * As ferramentas do features.js (features.js:280-454), geradas a partir do original e conferidas por teste.
 * As das integrações (`services/integrations`) entram depois delas, como no `...INT.TOOLS` do original.
 */
import type { ToolDef } from '../ai/providers/types';

export const FEATURE_TOOLS: ToolDef[] = [
  [
    'clima',
    'Previsão do tempo agora e dos próximos dias (cidade opcional).',
    { cidade: 'string' },
    'web',
  ],
  [
    'calcular',
    'Faz contas, porcentagens e raízes. Ex.: "15% de 230", "12 vezes 7".',
    { expressao: 'string' },
    'tasks',
  ],
  ['cotacao', 'Cotação do dólar, euro, libra ou bitcoin em reais.', { moeda: 'string' }, 'web'],
  [
    'traduzir',
    'Traduz um texto para outro idioma (codigo: en, es, fr, it, de, ja, pt).',
    { texto: 'string', para: 'string' },
    'web',
  ],
  ['noticias', 'Principais notícias do dia (tema opcional).', { tema: 'string' }, 'web'],
  [
    'placar',
    'Placar/resultado de jogo de futebol de um time (hoje, ao vivo ou ontem) e o próximo jogo. Use SEMPRE para resultado de jogo (não pesquise na web).',
    { time: 'string', quando: 'string' },
    'web',
  ],
  [
    'area_de_transferencia',
    'Lê o texto copiado (acao=ler), lista o histórico (acao=historico) ou copia um texto (acao=copiar, texto=...). Use ler para resumir, corrigir ou traduzir o que o usuário copiou.',
    { acao: 'string', texto: 'string', numero: 'number' },
    'pc',
  ],
  [
    'anotar',
    'Salva uma anotação rápida, ou lista as notas (listar=true).',
    { texto: 'string', listar: 'boolean' },
    'tasks',
  ],
  [
    'procurar_arquivo',
    'Procura arquivos no PC pelo nome (Área de Trabalho, Documentos, Downloads, Imagens…). abrir=número abre um resultado.',
    { nome: 'string', abrir: 'number' },
    'apps',
  ],
  ['ultimo_download', 'Abre (ou mostra) o último arquivo baixado.', { abrir: 'boolean' }, 'apps'],
  [
    'energia',
    'Desliga, reinicia, suspende o PC ou cancela um desligamento agendado. acao: desligar, reiniciar, suspender, cancelar. minutos opcional. SEMPRE peça confirmação e só envie confirmar=true depois.',
    { acao: 'string', minutos: 'number', confirmar: 'boolean' },
    'pc',
  ],
  [
    'fechar_app',
    'Fecha um programa travado pelo nome (ex.: chrome). Peça confirmação antes (confirmar=true).',
    { app: 'string', confirmar: 'boolean' },
    'pc',
  ],
  [
    'esvaziar_lixeira',
    'Esvazia a Lixeira do Windows. Peça confirmação antes (confirmar=true).',
    { confirmar: 'boolean' },
    'pc',
  ],
  [
    'gerar_senha',
    'Gera uma senha forte e copia para a área de transferência.',
    { tamanho: 'number' },
    'tasks',
  ],
  [
    'sorteio',
    'Joga moeda, dado, sorteia número (min,max) ou escolhe entre opções separadas por vírgula.',
    { tipo: 'string', min: 'number', max: 'number', opcoes: 'string' },
    'tasks',
  ],
  [
    'diversao',
    'Conta uma piada ou uma curiosidade (tipo: piada, curiosidade).',
    { tipo: 'string' },
    'tasks',
  ],
  [
    'jogo',
    'Pedra, papel e tesoura com o usuário (escolha do usuário).',
    { escolha: 'string' },
    'tasks',
  ],
  [
    'data_hora',
    'Diz a hora, a data ou quantos dias faltam para uma data (ate=AAAA-MM-DD ou natal/ano novo/carnaval).',
    { ate: 'string' },
    'tasks',
  ],
  [
    'foco',
    'Inicia uma sessão de foco (Pomodoro): pausa a música e cria um timer.',
    { minutos: 'number' },
    'tasks',
  ],
  [
    'bem_estar',
    'Liga/desliga lembretes automáticos de beber água ou de pausa para alongar (tipo: agua, pausa; ligar; minutos).',
    { tipo: 'string', ligar: 'boolean', minutos: 'number' },
    'tasks',
  ],
  [
    'texto_rapido',
    'Copia um texto salvo pelo nome (ex.: meu pix, meu email) ou salva um novo (salvar=true, texto=...).',
    { nome: 'string', texto: 'string', salvar: 'boolean' },
    'tasks',
  ],
  [
    'dispositivos_spotify',
    'Lista os dispositivos do Spotify ou passa a tocar em um deles (nome).',
    { nome: 'string' },
    'music',
  ],
  [
    'agenda',
    'Mostra os compromissos da agenda do usuário (Google Agenda, Outlook ou iCloud conectados no OpenKobi). quando: hoje, amanha, semana, proximos ou uma data AAAA-MM-DD.',
    { quando: 'string' },
    'tasks',
  ],
  [
    'criar_evento',
    'Cria um evento no Google Agenda: abre a tela do Google já preenchida para o usuário só clicar em Salvar. quando = data/hora ISO local (ex 2026-11-20T15:00); duracao_min opcional (padrão 60).',
    { titulo: 'string', quando: 'string', duracao_min: 'number', local: 'string' },
    'tasks',
  ],
  [
    'emails',
    'Lê a caixa de entrada do e-mail do usuário (Gmail, Yahoo, iCloud, Outlook conectados no OpenKobi) e devolve remetente, assunto, data e um trecho. Use para "tenho e-mail novo?", "resume meus e-mails", "e-mail do banco". quantos (padrão 8), nao_lidos=true só os não lidos, de = remetente, busca = palavra no texto. Depois RESUMA para o usuário.',
    { quantos: 'number', nao_lidos: 'boolean', de: 'string', busca: 'string' },
    'email',
  ],
  [
    'ler_email',
    'Abre o texto completo de um e-mail da última lista (numero = posição na lista, 1 = o primeiro) para resumir ou responder dúvidas sobre ele.',
    { numero: 'number' },
    'email',
  ],
  [
    'whatsapp',
    'Manda mensagem no WhatsApp. para = nome de um contato salvo ou o número com DDD; mensagem = o texto exato. ANTES de enviar, sempre diga para quem e o texto e pergunte se pode mandar; só chame com confirmar=true depois que o usuário disser sim. Sem o número da pessoa, peça o número e use salvar_contato.',
    { para: 'string', mensagem: 'string', confirmar: 'boolean' },
    'messages',
  ],
  [
    'salvar_contato',
    'Salva ou atualiza o número de WhatsApp de uma pessoa pelo nome (ex.: Mãe, João do trabalho). remover=true apaga o contato.',
    { nome: 'string', telefone: 'string', remover: 'boolean' },
    'messages',
  ],
  ['contatos', 'Lista os contatos de WhatsApp salvos no OpenKobi.', {}, 'messages'],
  ['nivel_kobi', 'Mostra o nível e a experiência do OpenKobi (bichinho virtual).', {}, 'tasks'],
];
