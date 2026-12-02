<div align="center">

<img src="resources/icon.png" alt="OpenKobi" width="92" />

# OpenKobi

**Um assistente desktop open-source com avatar estilo Grok Bot que mora no topo da sua tela.**

Diga **"Ei, OpenKobi"**, use o atalho global ou abra o entalho para controlar música, tarefas, rotinas, widgets, IA local/nuvem, WhatsApp, celular por QR Code e conexões MCP — tudo 100% gratuito, local e sem sistema de licença ou mensalidade.

![Electron](https://img.shields.io/badge/Electron-33.2.1-191B24?style=flat-square&logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-191B24?style=flat-square&logo=typescript&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-287%20Testes-191B24?style=flat-square&logo=vitest&logoColor=white)
![Versão](https://img.shields.io/badge/Vers%C3%A3o-4.9.25-F2F4F8?style=flat-square&labelColor=191B24)

<br />

<img src="docs/assets/home.png" alt="Painel Inicial do OpenKobi no tema Grok Mono" width="900" />

</div>

---

## Sumário

- [Sobre o OpenKobi](#sobre-o-openkobi)
- [Avatares Grok Bot e Temas Unificados](#avatares-grok-bot-e-temas-unificados)
- [Entalho no Topo da Tela](#entalho-no-topo-da-tela)
- [Voz Offline e Cérebro de IA](#voz-offline-e-cérebro-de-ia)
- [Conexões MCP, Celular e Automação](#conexões-mcp-celular-e-automação)
- [Tudo em um só lugar](#tudo-em-um-só-lugar)
- [Privacidade e Controle Local](#privacidade-e-controle-local)
- [Captura Automática de Telas](#captura-automática-de-telas)
- [Arquitetura do Projeto](#arquitetura-do-projeto)
- [Como Rodar e Compilar](#como-rodar-e-compilar)
- [Requisitos do Sistema](#requisitos-do-sistema)

---

## Sobre o OpenKobi

O **OpenKobi** é a evolução aberta do Kobi em **Electron + TypeScript**, redesenhada sem login obrigatório, sem tela de ativação e sem servidor proprietário acoplado. Seus dados, memórias, rotinas e chaves de API ficam criptografados exclusivamente no seu computador.

- **Gratuito e sem assinaturas:** instale ou compile direto do código-fonte.
- **Multi-janela reativa:** barra flutuante no topo (*Entalho* / *Ilha* / *Cantos*), painel completo, app de Tarefas, tela de Boas-vindas, Modo Imersivo em tela cheia, tela de proteção por rosto/PIN e PWA para celular na rede local.
- **Comandos naturais em português:**
  - *"Ei, OpenKobi, toca Henrique e Juliano"*
  - *"Timer de 10 minutos para a pizza"*
  - *"Me lembra de ligar pro cliente às 15h"*
  - *"Organiza minha área de trabalho"* *(sempre pede confirmação e permite desfazer)*
  - *"Como está meu PC?"* / *"Quanto está o dólar?"* / *"Abre o YouTube"*

---

## Avatares Grok Bot e Temas Unificados

Toda a identidade visual foi recriada com **motor SVG procedural 3D** em [kobi-mascot.ts](src/renderer/shared/kobi-mascot.ts) e **sistema unificado de temas** em [themes.ts](src/shared/themes.ts) e [app-theme.ts](src/renderer/shared/app-theme.ts):

<div align="center">
  <img src="docs/assets/avatars-themes.png" alt="Personalização OpenKobi: Temas e Avatares Grok Bot" width="880" />
</div>

### Sistema de Avatares Grok Bot
- **12 silhuetas esculturais 3D:** `Mochi`, `Cápsula`, `Esfera`, `Seixo`, `Gota`, `Abóbora`, `Flor`, `Nuvem`, `Prisma`, `Estrela`, `Gatinho` e `Coelho`.
- **4 acabamentos:** `Clay 3D` (sombreamento radial esférico e base extrudada), `Vinil 3D`, `Aurora` e `Néon`.
- **6 estilos de olho com proteção automática de contraste:** `Cápsula` (padrão 3:1), `Redondo`, `Oval`, `Grande`, `Fenda` e `Pixel`.
- **13 humores animados:** `Normal`, `Ouvindo`, `Pensando`, `Falando`, `Feliz`, `Rindo`, `Apaixonado`, `Descolado`, `Surpreso`, `Bravo`, `Triste`, `Dormindo` e `Sucesso`.
- **12 acessórios** + antena opcional + rastreio suave do ponteiro do mouse e piscada natural.

### 4 Temas Completos em Todo o Aplicativo
Ao trocar o tema em **Meu OpenKobi**, o Painel, a barra de título do Windows, o Entalho, a tela de Boas-vindas, o Onboarding, o Bloqueio Facial, o Modo Imersivo e os Widgets atualizam juntos:

| Tema | Estilo | Destaque padrão |
| :--- | :--- | :--- |
| **Grok Mono** *(padrão)* | Preto obsidiana `#090A0D` e cartões limpos | `#F2F4F8` (alto contraste automático) |
| **Midnight Glass** | Azul-ardósia noturno `#080D18` com vidro sutil | `#5AD8FF` (ciano elétrico) |
| **Porcelana Claro** | Modo claro quente `#F4F3EF` e cartões brancos | `#181A22` (tinta escura) |
| **Lareira** | Madeira escura `#110E0C` inspirada no tema Cabin | `#F2A24A` (brasa âmbar) |

---

## Entalho no Topo da Tela

O assistente fica acoplado discretamente no topo do monitor (ou como ilha flutuante / canto esquerdo ou direito) e se recolhe automaticamente durante jogos ou vídeos em tela cheia.

<div align="center">
  <img src="docs/assets/notch.png" alt="Configurações do Entalho: Estilo, Aurora e Layouts" width="880" />
</div>

- **Estilos:** `Entalho`, `Ilha flutuante`, `Canto esquerdo` e `Canto direito`, além do visual **Aurora** (borda iluminada) e seleção de tom **Preto** ou **Branco**.
- **9 layouts iniciais dentro do entalho:** `Clássico`, `Bento`, `Conversa no centro`, `Faixa compacta`, `Minimalista`, `Painel`, `Atalhos`, `Música em destaque` e `Relógio`.
- **Atividades ao vivo ao lado do avatar:** timers em contagem, música tocando, próximo lembrete e relógio.
- **Notificações:** exibe e permite responder/transcrever áudios de mensagens do WhatsApp direto no topo da tela.

---

## Voz Offline e Cérebro de IA

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/voice.png" alt="Aba Voz do OpenKobi" />
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/chat.png" alt="Conversa por texto no OpenKobi" />
    </td>
  </tr>
</table>

### Voz Offline e Síntese Local
- **Palavra de ativação local (Vosk WASM):** reconhece `"Ei, OpenKobi"` (e variantes ensinadas por você em Voz → *Gravar meu chamado*, mantendo compatibilidade com `"Ei, Kobi"`).
- **Vozes neurais gratuitas sem internet:** `Cadu`, `Faber`, `Jeff`, `Edresson`, `Tuga` e vozes do sistema Windows/macOS.
- **Dois modos de conversa:** *Apertar e falar* ou *Segurar para falar* (captura desde o primeiro segundo e cancela com um toque rápido).

### Cérebro Híbrido (Local + Nuvem + Agentes)
- **IA local com 1 clique via Ollama:** suporte a modelos como `qwen2.5:3b`, `qwen2.5:1.5b`, `qwen2.5:7b` e `llama3.2:3b` para funcionar 100% offline.
- **Automático grátis & chaves próprias (BYO Key):** Groq, Gemini, Claude, OpenAI (ChatGPT) ou Perplexity.
- **Modo Híbrido e Delegação:** usa a IA local para velocidade/privacidade e encaminha pesquisas complexas ou tarefas de código para agentes instalados (**Claude Code**, **Codex**, **Gemini CLI**) com progresso ao vivo no entalho.

---

## Conexões MCP, Celular e Automação

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/mcp.png" alt="Conexões MCP do OpenKobi" />
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/phone.png" alt="Celular por QR Code, WhatsApp Web, Google Agenda e E-mail" />
    </td>
  </tr>
</table>

- **Conectores MCP nativos:** `WhatsApp`, `E-mail` (leitura por senha de app), `Zapier`, `GitHub`, `Notion`, `Home Assistant`, `Arquivos do PC`, `Context7`, `DeepWiki` e servidores MCP personalizados via `https` ou `npx`.
- **Celular como controle na mesma rede Wi-Fi:** escaneie o QR Code para conversar com o OpenKobi, acionar microfone pelo navegador do celular (`phone.html`) e acompanhar agenda/música.
- **Automações e Rotinas:** crie rotinas encadeadas acionadas por uma frase (*Modo estudo*, *Bom dia*, *Pausa*) ou conecte `Todoist`, `Smart Life / Tuya`, `Telegram` e `Webhooks`.

---

## Tudo em um só lugar

- **🎵 Música no topo da tela:** integração com `Spotify`, `YouTube Music`, `Deezer`, `YouTube` e navegador, com capa do álbum, fila, volume e troca de dispositivo.
- **🧩 12 Widgets na área de trabalho:** `Relógio`, `Calendário`, `Clima`, `Tarefas`, `Lembretes`, `Atalhos`, `Notas`, `Sistema (CPU/RAM/Bateria)`, `Contagem`, `Foto`, `Notificações` e `Música` com ajuste de transparência, escala, raio e encaixe magnético.
- **🧠 Memória em grafo (`MemGraph`):** mapa visual interativo de fatos, pessoas, gostos e rotinas aprendidos nas conversas.
- **🌌 Modo Imersivo:** tela cheia reativa à voz com anéis animados, música, agenda, clima e uso do PC.
- **🔐 Proteção por rosto e PIN:** janela multi-monitor usando reconhecimento facial via `face-api.js` (webcam) + senha numérica criptografada localmente.

---

## Captura Automática de Telas

<div align="center">
  <img src="docs/assets/settings.png" alt="Ajustes e botão de captura automática de telas" width="860" />
</div>

Para agilizar inspeções visuais e revisão de layout, o OpenKobi inclui captura nativa por **1 clique** ([screen-capture.ts](src/main/services/screen-capture.ts)):

- Clique em **`📸 Prints`** no topo do painel ou vá em **Ajustes → Captura automática de telas** (`Tema atual` ou `Todos os 4 temas`).
- O aplicativo percorre todas as abas automaticamente, rola cada página do topo ao fim, **costura o scroll em 1 único PNG contínuo por aba** sem repetir o cabeçalho fixo, gera uma galeria `index.html` e abre a pasta salva em `Imagens/OpenKobi-Prints/`.

---

## Privacidade e Controle Local

- **Zero contas obrigatórias:** seus dados residem localmente (criptografia via `safeStorage` / `secrets.bin` para chaves e credenciais).
- **Ações destrutivas com confirmação:** desligar o PC, fechar programas ou organizar arquivos da área de trabalho exigem confirmação explícita e oferecem desfazer quando aplicável.
- **Escuta transparente:** a escuta contínua do microfone é opcional, roda offline e aciona apenas mediante a palavra de ativação configurada.

---

## Arquitetura do Projeto

```text
OpenKobi/
├── src/
│   ├── main/                 # Processo principal Electron, janelas, serviços, IPC e store
│   │   ├── ipc/              # Contratos IPC, schemas Zod e registro por domínio
│   │   ├── platform/         # Integrações de SO (Windows FFI/PS, macOS, Linux)
│   │   ├── services/         # IA, Voz (TTS/STT), MCP, Música, Celular, Prints PNG
│   │   ├── state/            # Store imutável, migrações, histórico e persistência
│   │   └── windows/          # Janelas do Painel, Entalho, Widgets, Bloqueio e Auxiliares
│   ├── preload/              # Exposição tipada de window.api via contextBridge
│   ├── renderer/             # Telas do app (Painel, Entalho, Tarefas, Celular, Widgets)
│   │   └── shared/           # Motor SVG Grok Bot (kobi-mascot.ts), app-theme.ts, Voz
│   └── shared/               # Tipos compartilhados, padrões, definições de temas e IPC
├── resources/                # Vosk WASM (pt-BR), modelos faciais, amostras e scripts
├── scripts/                  # Utilitários de build, Electron fix e E2E
├── docs/                     # Documentação, ADRs (adr/), segurança e imagens
└── tests/                    # Suítes unitárias, contrato IPC e integração (Vitest)
```

---

## Como Rodar e Compilar

### Pré-requisitos
- **Node.js** 20+ e **npm**
- **Windows 10/11** (x64 — suporte completo a widgets desktop, notificações WhatsApp, FFI/volume e voz neural; builds parciais disponíveis para macOS e Linux)

### Desenvolvimento

```bash
# Instalar dependências
npm install

# Caso o binário do Electron 33.2.1 não tenha sido baixado no Windows:
powershell -ExecutionPolicy Bypass -File scripts/fix-electron.ps1

# Subir em modo desenvolvimento
npm run dev
```

### Qualidade, Testes e Build

```bash
# Checagem estrita de tipos TypeScript (main + renderer)
npm run typecheck

# Linter ESLint
npm run lint

# Suíte de testes Vitest
npm test

# Compilar para produção (out/)
npm run build

# Gerar pasta desempacotada / instalador Windows NSIS
npm run pack
npm run dist
```

---

## Requisitos do Sistema

| Item | Mínimo / Recomendado |
| :--- | :--- |
| **Sistema** | Windows 10 ou 11 (64 bits) · suporte parcial no macOS e Linux |
| **Memória RAM** | 4 GB mínimo · 8 GB+ recomendados para IA local via Ollama |
| **Armazenamento** | ~300 MB para o app · +2 GB caso baixe modelos locais Ollama |
| **Microfone** | Opcional (para chamadas e comandos por voz) |

---

<div align="center">
  Feito com Electron, TypeScript, Vosk, Piper e avatares procedurais estilo Grok Bot.
</div>
