/**
 * As definições das ferramentas da IA (ai.js:193-369), geradas a partir do original e conferidas por teste:
 * `[nome, descrição, {campo: tipo}, permissão]`. As do features.js ficam em `services/features`.
 */
import type { ToolDef } from '../providers/types';

export const TOOLS: ToolDef[] = [
  [
    'musica',
    'Controla a música (Spotify). acao: tocar, pausar, proxima, anterior, aumentar_volume, diminuir_volume, buscar. Para tocar algo específico use acao=buscar e busca=nome da música/artista.',
    { acao: 'string', busca: 'string' },
    'music',
  ],
  [
    'volume',
    'Volume do PC. Para AUMENTAR use mudar="mais"; para DIMINUIR use mudar="menos" (NUNCA invente uma porcentagem). Use porcentagem só quando o usuário disser o número. mutar=true muta/desmuta.',
    { mudar: 'string', porcentagem: 'number', mutar: 'boolean' },
    'pc',
  ],
  [
    'youtube',
    'Abre e já TOCA um vídeo no YouTube (o melhor resultado). Use quando pedir para abrir/colocar/tocar/assistir um vídeo, clipe ou "no YouTube". busca = o que procurar. pesquisar=true só se ele pedir a LISTA de resultados. monitor = 2, 3, "left" ou "right" se ele pedir em outro monitor/tela.',
    { busca: 'string', pesquisar: 'boolean', monitor: 'string' },
    'apps',
  ],
  [
    'ensinar_atalho',
    'Ensina o OpenKobi a abrir algo por um nome que o usuário escolhe (ex.: "painel da TV" = um site ou um programa). alvo = endereço do site ou caminho do programa/arquivo.',
    { nome: 'string', alvo: 'string' },
    'apps',
  ],
  [
    'criar_pdf',
    'Cria um PDF bonito e abre para o usuário (salva em Documentos/OpenKobi). Escreva VOCÊ o conteúdo completo em conteudo: use "# " para títulos, "## " para subtítulos, "• " para listas e linhas em branco entre parágrafos. Se precisar de informação da internet, pesquise antes.',
    { titulo: 'string', conteudo: 'string' },
    'organize',
  ],
  [
    'apelido_musica',
    'Guarda um apelido de música/artista: quando o usuário pedir "apelido", tocar "nome" (ex.: apelido "Natanzinho", nome "Natanzinho Lima"). Use quando ele disser "toda vez que eu pedir X é Y".',
    { apelido: 'string', nome: 'string' },
    'music',
  ],
  [
    'verificar_pc',
    'Abre a verificação do PC com animação: vê o que está travando, memória, programas pesados, programas que abrem com o Windows e arquivos temporários.',
    {},
    'pc',
  ],
  [
    'limpar_pc',
    'Limpa arquivos temporários do PC para liberar espaço e deixar mais leve. Primeiro chame com confirmar=false para ver quanto libera; só use confirmar=true depois que o usuário concordar (ou se ele pediu claramente para limpar).',
    { confirmar: 'boolean' },
    'pc',
  ],
  [
    'criar_tarefa',
    'Cria uma tarefa. quando é opcional (data/hora ISO local, ex 2026-11-14T15:00). prioridade 0-3.',
    { texto: 'string', quando: 'string', prioridade: 'number' },
    'tasks',
  ],
  [
    'criar_lembrete',
    'Cria um lembrete com aviso. Use minutos (daqui a X min) ou quando (ISO local).',
    { texto: 'string', minutos: 'number', quando: 'string', alarme: 'boolean' },
    'tasks',
  ],
  [
    'criar_timer',
    'Inicia um timer com nome e minutos, ou um cronômetro (cronometro=true).',
    { nome: 'string', minutos: 'number', cronometro: 'boolean' },
    'tasks',
  ],
  [
    'cancelar_timer',
    'Cancela/para timers. Sem nome cancela o último; todos=true cancela todos.',
    { nome: 'string', todos: 'boolean' },
    'tasks',
  ],
  [
    'mostrar',
    'Abre o entalho na aba pedida para o usuário VER: lembretes, tarefas, timers ou habitos. Use quando ele pedir para mostrar/ver.',
    { o_que: 'string' },
    'tasks',
  ],
  [
    'listar',
    'Lista itens do usuário: tarefas, lembretes, timers ou habitos.',
    { o_que: 'string' },
    'tasks',
  ],
  [
    'concluir_tarefa',
    'Marca como concluída a tarefa cujo texto mais parece com "texto".',
    { texto: 'string' },
    'tasks',
  ],
  [
    'habito',
    'Registra um hábito feito hoje (ex.: agua, ler, exercicio).',
    { nome: 'string', quantidade: 'number' },
    'tasks',
  ],
  [
    'abrir',
    'Abre um aplicativo do PC (pelo nome) ou um site (url). monitor = 2, 3, "left" ou "right" para abrir um SITE em outro monitor.',
    { app: 'string', url: 'string', monitor: 'string' },
    'apps',
  ],
  ['status_pc', 'Mostra CPU, memória, disco e bateria do PC.', {}, 'pc'],
  [
    'controle_pc',
    'Ações do PC: bloquear, captura_tela, area_de_trabalho, brilho (valor 0-100).',
    { acao: 'string', valor: 'number' },
    'pc',
  ],
  [
    'organizar_area_de_trabalho',
    'Organiza arquivos soltos da Área de Trabalho em pastas por tipo. Primeiro chame com confirmar=false para ver o plano; só chame com confirmar=true depois que o usuário concordar. desfazer=true desfaz a última organização.',
    { confirmar: 'boolean', desfazer: 'boolean' },
    'organize',
  ],
  [
    'pesquisar_web',
    'Pesquisa rápida na internet: só os títulos e trechos dos resultados. Para respostas rápidas (placar, data, fato simples).',
    { consulta: 'string' },
    'web',
  ],
  [
    'estudar_web',
    'Pesquisa a fundo para o usuário SEM abrir nada na tela dele: busca, abre e LÊ os melhores sites escondido e devolve o conteúdo para você estudar e resumir. Use para "pesquisa sobre…", "estuda…", "me explica…", "compara…", "o que dizem sobre…", "resume este site". url = um site específico para ler (opcional).',
    { pergunta: 'string', url: 'string' },
    'web',
  ],
  [
    'gerar_imagem',
    'Gera uma imagem/arte/desenho a partir de uma descrição (usa o ChatGPT). Escreva a descrição detalhada em descricao.',
    { descricao: 'string' },
    'web',
  ],
  [
    'memorizar',
    'Guarda uma memória duradoura sobre o usuário (gostos, nomes de pessoas, rotina, preferências, informações importantes). Use quando ele contar algo pessoal útil ou pedir para lembrar/guardar algo. Escreva o fato curto, em 3ª pessoa (ex.: "Gosta de pagode").',
    { fato: 'string' },
    'memory',
  ],
  [
    'buscar_memoria',
    'Procura na memória do usuário (coisas que ele já contou). Use quando ele perguntar algo pessoal que você não lembra de cara.',
    { consulta: 'string' },
    'memory',
  ],
  [
    'esquecer',
    'Apaga memórias guardadas que contenham o texto informado.',
    { texto: 'string' },
    'memory',
  ],
  [
    'criar_pasta',
    'Cria uma pasta nova. onde: area_de_trabalho (padrão), documentos ou downloads.',
    { nome: 'string', onde: 'string' },
    'organize',
  ],
  [
    'fazer_no_pc',
    'Só para tarefas de computador COMPLEXAS (programação, automações, editar vários arquivos) que nenhuma outra ferramenta resolve. Nunca use para criar pasta, abrir app ou organizar.',
    { pedido: 'string' },
    'claude',
  ],
  [
    'rotina',
    'Executa uma rotina salva pelo nome (ex.: modo estudo, bom dia, pausa).',
    { nome: 'string' },
    'routines',
  ],
  // 4.9.21 (ai.js:384-407)
  [
    'criar_rotina',
    'Cria (ou substitui) uma rotina com vários passos. passos = frases separadas por vírgula, cada uma começando com: abre X | coloca X no monitor 2 [na esquerda/direita] | minimiza X | minimiza tudo | traz X pra frente | conecta a VPN nome | toca X | diz texto | espera N segundos | timer de N minutos | volume N | pausa a música | resumo do dia.',
    { nome: 'string', passos: 'string' },
    'routines',
  ],
  [
    'adicionar_na_rotina',
    'Acrescenta passos no fim de uma rotina existente (mesmo formato de passos de criar_rotina).',
    { nome: 'string', passos: 'string' },
    'routines',
  ],
  ['apagar_rotina', 'Apaga uma rotina pelo nome.', { nome: 'string' }, 'routines'],
  ['listar_rotinas', 'Lista as rotinas salvas.', {}, 'routines'],
  [
    'navegador',
    'Faz uma tarefa DENTRO do Google Chrome do usuário (extensão OpenKobi no Chrome): abrir sites, pesquisar, clicar, preencher campos simples, baixar um programa do site oficial. Use quando o usuário pedir para fazer algo "no navegador/no Chrome/no site". tarefa = o pedido completo em português.',
    { tarefa: 'string' },
    'web',
  ],
  ['resumo_do_dia', 'Resumo do dia: tarefas, lembretes, timers, hábitos e música.', {}, 'tasks'],
];
