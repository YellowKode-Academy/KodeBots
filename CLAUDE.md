# KodeBots

Escritório visual de bots para empresas de uma pessoa só, em cima do Claude Code que o usuário já tem instalado e logado. Código aberto e gratuito. A interface tem três idiomas: inglês (padrão), espanhol e português do Brasil.

## Para quem é

O dono de uma pequena empresa que **não é técnico**: a dona de uma loja, um contador, um gerente de agência. Toda tela, texto e padrão deve funcionar para essa pessoa sem explicação. Quem é técnico encontra o detalhe a um clique (por exemplo, o settings.json gerado), nunca na frente.

## Regras que não mudam

1. **Usar o binário oficial do Claude Code, sem modificar.** O KodeBots só chama `claude -p` com flags e arquivos de configuração.
2. **Nunca fazer login pelo usuário**, nem ler, guardar ou repassar a conta dele. Se o Claude Code não estiver instalado ou logado, mostrar a mensagem com os links oficiais.
3. **Dados locais.** Nada sai do computador por iniciativa do KodeBots, exceto a consulta da versão mais recente do Claude Code no registro público do npm (pelo npm, ou direto por https quando o computador não tem npm). Os modelos do Estúdio local e o da busca por significado só são baixados quando o dono clica em Preparar, e nunca durante uma tarefa. A página do celular (aprovar pedidos e, com uma segunda chave, pedir tarefas) só responde na rede da casa, e só depois que o dono liga.
4. **Segredos nunca aparecem** em log, resposta de API, tela ou saída de teste. A API devolve conexões com os segredos mascarados, o arquivo das conexões só guarda as credenciais cifradas, e uma credencial que um bot repita é trocada por `•••` antes de chegar à tela, ao histórico ou ao diário.
5. **Nada é destruído sem rastro.** Excluir manda para `~/.kodebots/trash` e anota no diário.
6. **O dono decide.** Ação irreversível, acesso novo e gasto acima do limite pedem aprovação.
7. **Não inventar endpoint de conexão.** Uma entrada só entra no catálogo se a URL ou o comando estiver na página do próprio fabricante.

## Como rodar e verificar

```bash
npm install
npm run dev          # http://127.0.0.1:5179 (Vite + API local no mesmo processo)
npx tsc --noEmit     # checagem de tipos; tem que ficar limpa
npm run i18n         # textos sem tradução; tem que sair limpo
npm run leaks        # credenciais nos arquivos que o git publica; tem que sair limpo
npm test             # suíte automatizada (node:test); tem que passar inteira
npm run build        # tipos + build de produção
npm run build:app    # o aplicativo: telas + servidor em um arquivo (dist/server/standalone.js)
npm start            # abre o aplicativo montado (bin/kodebots.mjs)
npm run build:release  # o pacote que a pessoa baixa, para este sistema, em release/ (depois de build:app)
node scripts/release/try-package.mjs  # instala o pacote em uma pasta temporária, abre, fecha e remove
```

Uma mudança só está pronta com a suíte passando **e** depois de exercitada no navegador (veja a skill `testar-no-navegador`). Para não mexer nos dados reais, rode com `KODEBOTS_HOME` apontando para uma pasta temporária.

### Testes

`npm test` roda `tests/**/*.test.mjs` com o `node:test`, sem dependência extra. Cada arquivo é um processo com a sua própria pasta de dados temporária; nenhum teste toca em `~/.kodebots`, chama o Claude Code de verdade ou acessa a internet.

- `tests/unit/`: funções puras (`buildSettings`, i18n, dicionários, busca, notas, Markdown, catálogo, automações).
- `tests/api/`: todas as rotas da API com um Claude Code falso (`tests/helpers/fake-claude/`), que grava o que recebeu e responde conforme um roteiro. Use `boot()` de `tests/helpers/api/harness.mjs`.
- `tests/security/`: origem dos pedidos, linha de comando no Windows, migração, protocolo dos blocos, credenciais, automações de proteção, caminhos.
- Todo arquivo de teste começa com padrões seguros (`tests/helpers/app.mjs`): a chave do cofre em arquivo comum (`KODEBOTS_KEYRING=file`), a página do celular só em `127.0.0.1` (`KODEBOTS_PHONE_HOST`) e um endereço do Ollama onde ninguém responde (`KODEBOTS_OLLAMA_URL`). Para ler uma credencial guardada num teste use `app.connections()`, que abre o cofre; o `mcps.json` nunca tem credencial em texto.
- `scripts/check-leaks.mjs` (`npm run leaks`): procura credenciais nos arquivos que o git publica e diz onde e qual regra, nunca o valor. Um valor inventado de teste só é aceito se o arquivo e a regra estiverem em `ALLOWED`, com o motivo no comentário.
- `tests/release/`: o empacotamento. O Node.js que vai dentro só é aceito com o checksum escrito no repositório, o pacote de cada sistema tem o que precisa e nada da máquina que o montou, e os scripts do Linux são rodados de verdade (no Linux e no macOS). `two-owners.test.mjs` abre o lançador de verdade para duas pessoas no mesmo computador e para cliques ao mesmo tempo. Os testes que abrem o aplicativo montado precisam de `npm run build:app`; sem ele é pulado, e com `KODEBOTS_RELEASE_TEST=1` a falta vira falha.
- Todo teste também fica sem internet para a consulta da versão do Claude Code: `KODEBOTS_REGISTRY_URL` aponta para onde ninguém responde, a não ser que o teste suba um registro falso.
- `tests/local/`: o Estúdio local. Os testes com modelos de verdade só rodam se os modelos já estiverem baixados (`KODEBOTS_MEDIA_TEST_MODELS`); sem eles, são pulados.

Rota nova ou regra nova de segurança entra com teste. Um teste que falha por causa de um defeito do produto é corrigido no produto, não no teste.

## Arquitetura

- **Vite 6 + TypeScript sem framework.** A cena do escritório é Canvas 2D; as telas são DOM criado com o helper `h` de `src/dom.ts`.
- **`server/api.ts`**: a API local, montada como middleware do Vite (`vite.config.ts`). Guarda tudo em `~/.kodebots` (ou `KODEBOTS_HOME`) em JSON e Markdown. Monta os arquivos de cada bot (`CLAUDE.md`, `settings.json`, `.mcp.json`, skills) e dispara o Claude Code em modo `stream-json`, repassando os eventos ao navegador como NDJSON.
- **`server/safe.ts`**: as barreiras que não dependem do resto: quem pode chamar a API (`gate`), a linha de comando segura para lançadores `.cmd` (`cmdLine`), caminhos (`realInside`), o envelope de conteúdo externo (`asData`) e a leitura dos blocos do protocolo só no fim da resposta (`tailBlock`).
- **Onde ficam os dados**: o que um bot pode ler e escrever fica em `bots/<id>/` e em `vault/` (notas, projetos, diário). O que decide o que um bot pode fazer fica fora do alcance dele, em `config/`: `config/bots/<id>.json`, `config/projects/<id>/{projeto,tarefas}.json` e `config/company.md` (o texto da empresa que o dono aprovou). Também ficam em `config/`: a chave do cofre (`vault-key.json`), os pedidos ao dono (`requests.json`), as rotinas (`routines.json`), o endereço do celular (`phone.json`), as tarefas pedidas pelo celular (`phone-tasks.json`), a porta e a vez do aplicativo aberto (`app.json`, `app.lock`), o índice da lixeira (`trash.jsonl`), os vetores das notas (`vectors.json`), as provas de cada bot (`golden/<id>.json`) e as cópias aprovadas das instruções e da memória de cada bot (`bots/<id>.soul.md`, `bots/<id>.memory.md`). As credenciais das conexões ficam cifradas em `mcps.json` e só são escritas em claro em `run/` enquanto o bot trabalha.
- **`server/local/`**: o Estúdio local, uma conexão própria (`media.mjs`, Node puro) com voz (Kokoro), transcrição (Whisper), leitura de imagem (Ollama) e vídeo (FFmpeg), tudo neste computador. No catálogo o comando é a palavra `kodebots-media`, que o servidor troca pelo caminho real. `GET studio` diz o que está pronto; `POST studio` baixa o que falta, a pedido do dono.
- **`server/keyring.ts`**: o cofre das credenciais. AES-256-GCM; no Windows a chave é embrulhada pela conta do usuário (DPAPI), nos outros sistemas é um arquivo só do usuário. Uma chave que este computador não abre nunca é substituída sozinha: as conexões ficam marcadas e o dono decide recomeçar o cofre (`POST keyring`).
- **Instruções e memória aprovadas**: o bot trabalha com o texto que o dono salvou, não com o que está na pasta dele. Se o `SOUL.md` mudar fora do aplicativo, a tela do bot mostra o texto encontrado e o dono escolhe; `MEMORIA.md` escrito à mão é desfeito, e arquivos de instrução plantados (`CLAUDE.local.md`, `.claude/skills|agents|commands` sem o prefixo `kb-`) vão para a lixeira com registro no diário.
- **Pedidos ao dono**: aprovação de acesso e pedido de ajuda ficam guardados no servidor (`GET/POST requests`), então sobrevivem a recarregar a página. A tela que executa a resposta retira o pedido antes (`DELETE requests/:id`), para só uma tela agir.
- **`server/phone.ts`**: a página do celular. Uma segunda porta, na rede local, que só conhece uma página e poucas chamadas, todas com o segredo que está no endereço (`shared/qr.ts` desenha o código): ler e responder os pedidos dos bots e, com a segunda chave, pedir uma tarefa e ler o resultado (`GET/POST tasks`, `GET tasks/:id`). Desligada até o dono ligar em Ajustes → Computador. Não alcança nenhuma rota da API nem arquivo, e o que um bot ou uma pessoa escreveu chega à página como dado e entra com `textContent`. A pausa depois de dez segredos errados vale só para segredo errado: quem tem o endereço certo nunca fica de fora, e a página aberta em um endereço que foi trocado para de perguntar e avisa.
- **Tarefas pelo celular** (`server/phone-tasks.ts`, `GET/PUT phone-tasks`, `POST phone-tasks/:id/claim`, `tickPhone` em `src/main.ts`): o celular só pede; quem executa é o computador, pelo mesmo caminho das rotinas. O servidor guarda a fila em `config/phone-tasks.json`, entrega cada tarefa a uma janela só (`claim`), a janela executa pela fila normal e a própria execução conta ao celular como foi (`phoneTask` no corpo de `POST run`), então a tarefa tem os poderes da mesma tarefa digitada no computador. Uma chave própria, desligada por padrão, que só a tela do computador liga (`PUT phone-tasks`, nunca um campo de `PUT settings`) e que cai junto com a aprovação. Limites em código: tamanho da tarefa, quantas esperam, quantas por hora, quantos envios por minuto. Uma tarefa começa uma vez só (`begin`); a que estava em andamento quando o aplicativo fechou termina como interrompida, e a que nenhuma janela pegou em 12 horas não começa depois. Quem tem o endereço pede trabalho, mas não libera o que esse trabalho pedir: um pedido de acesso de uma conversa que começou pelo celular (`phone` na conversa e a fila em `config/`) fica marcado (`computer` em `requests.json`), não aparece no celular e não é respondido por lá; o pedido de ajuda de um bot continua podendo ser respondido pelo celular. A tarefa do celular só volta a andar na execução que cumpre uma resposta do dono (`answered` no corpo de `POST run`, conferido com o pedido que a janela retirou), nunca em um pedido digitado na mesma conversa, e a janela não adota essa conversa como a atual. O texto do celular chega ao Claude Code depois de uma linha de contexto, então um `/comando` no começo é só texto. Uma falha que não é uma das frases do KodeBots vira uma frase só no celular; o detalhe fica na conversa. Um arquivo da fila que não pode ser lido vai para a lixeira com registro no diário. A escolha do que a janela pede (`pickForWindow` em `shared/phone-pick.ts`) é uma tarefa por bot livre.
- **`server/vectors.ts`**: busca por significado. Vetores do `embeddinggemma` no Ollama deste computador, somados ao BM25 por posição (RRF). Sem Ollama ou sem o modelo, a busca funciona só por palavras, como antes. Os limites `SIM_SHOWN` e `SIM_SURE` em `server/api.ts` foram medidos com o modelo de verdade.
- **Provas de um bot** (`GET/PUT/POST bots/:id/golden`, `src/proofs.ts`): pedidos de exemplo e o que uma boa resposta precisa ter. O bot responde sem ferramentas, o Haiku confere, e as dez últimas rodadas ficam guardadas com a marca das instruções, para comparar antes e depois.
- **Rotinas** (`server/routines.ts`, `GET/POST routines`, `PUT/DELETE routines/:id`, `POST routines/:id/claim`, `src/pages-routines.ts`): trabalho que se repete sozinho. As regras de horário são código puro (`lastSlot`, `nextSlot`, `dueSlot`), sempre no relógio do dono. O servidor guarda as rotinas em `config/routines.json` e entrega cada horário a uma janela só (`claim`); a janela aberta executa pela fila normal (`tickRoutines` em `src/main.ts`), e a própria execução conta à rotina como foi (`routine` no corpo de `POST run`). Só o horário mais recente é devido, e uma rotina nova, reagendada ou religada não deve nada de antes.
- **Bot em arquivo** (`GET bots/:id/export`, `POST bot-import`): o arquivo diz quem o bot é e como trabalha (instruções aprovadas, ajudantes, provas e só o nome das conexões). Nunca leva memória, conversas, autonomia, conexões ou credenciais, e o que entra por arquivo não ganha poder nenhum: a tela mostra as instruções antes, e o bot começa sem conexões e com a autonomia padrão.
- **Lixeira** (`GET/POST trash`): o índice diz o que cada item era; bots, projetos, notas, tarefas, conversas, conexões e rotinas voltam para o lugar pela tela, sem nunca sobrescrever o que existe hoje.
- **`server/standalone.ts`, `bin/kodebots.mjs`, `scripts/build-app.mjs`, `scripts/make-shortcut.mjs`**: o KodeBots como aplicativo. Um servidor só, em `127.0.0.1`, entrega as telas montadas e responde a API; o lançador abre uma janela sem barra de endereço e o atalho põe o ícone na Área de Trabalho.
- **Instalador sem Node.js** (`scripts/build-release.mjs`, `scripts/release/`, `installer/`, `.github/workflows/release.yml`, `docs/RELEASING.md`): o aplicativo montado mais o Node.js oficial, sem alteração, conferido pelo SHA-256 escrito em `scripts/release/runtime.mjs`. No Windows é um instalador do Inno Setup só para o usuário (sem administrador) e um zip; no macOS, `KodeBots.app`; no Linux, uma pasta com `install.sh` e `uninstall.sh`. Nenhum deles toca em `~/.kodebots`, nem ao remover. O instalador do Windows pergunta e fecha ele mesmo um KodeBots aberto (só os programas que rodam do Node.js de dentro da instalação). O fluxo de release só lê o repositório e guarda os pacotes como arquivos da execução: quem publica é uma pessoa, do computador dela. `scripts/release/smoke.mjs` abre um pacote sem nenhum outro Node.js por perto e confere telas, API, proteções e fechamento.
- **Rodar sem Node.js no computador**: a pasta do Node.js que roda o KodeBots vai no fim do caminho de busca do Claude Code (`runtimeLast` em `server/safe.ts`), para uma automação escrita como "node script" ainda achar um; o Claude Code também é procurado na pasta do instalador oficial dele (`~/.local/bin`), que no Windows não entra no caminho de busca sozinha; aberto pelo ícone no macOS e no Linux (`--from-icon`), o lançador acrescenta as pastas de costume ao caminho curto da área de trabalho; e a versão mais nova do Claude Code é perguntada direto ao registro público quando não há npm.
- **Aberto pelo ícone** (`--from-icon` em `bin/kodebots.mjs`): o lançador sobe o KodeBots em segundo plano (uma cópia dele mesmo com `--serve`), espera responder, abre a janela e sai. Só existe um KodeBots por dono: quem vai abrir pega a vez em `config/app.lock` (dois cliques ao mesmo tempo viram um só, e a vez de um programa que já não existe é liberada), o que está aberto anota a porta em `config/app.json`, e outro clique no ícone só mostra a janela de novo (vale o KodeBots cuja pasta de dados é a deste dono, nunca o de outra pessoa no mesmo computador). Se não subir, o motivo aparece em uma página, com o que ficou em `config/app.log`. Pelo terminal, sem `--from-icon`, ele continua no terminal, como antes.
- **Fechar o KodeBots** (`POST quit`, botão Fechar no menu lateral e Ajustes → Computador): aberto pelo ícone, o aplicativo não tem janela própria para fechar, então a tela pede ao servidor que pare. Só existe no aplicativo montado (`canClose` no estado), só a própria tela pode pedir, e com um bot trabalhando o dono precisa confirmar.
- **`server/smart.ts`**: busca BM25 nas notas, teste de Recall@K e a regra que escolhe o modelo pela tarefa. Código puro, sem chamada de modelo.
- **`shared/build.ts`**: `buildSettings`, função pura que transforma as escolhas da tela no `settings.json` do Claude Code. Usada pelo servidor e pela prévia ao vivo dos Ajustes.
- **`server/hooks/`**: scripts das automações prontas (bloqueio de comandos perigosos, arquivos protegidos, cópia de segurança, diário). O `guard.mjs` também fecha aos bots os arquivos do próprio KodeBots (`judgeOwnFiles`) e não deixa ferramenta nem comando alterar o diário (`vault/Registro`) ou a lixeira (`judgeTrace`): ler pode, escrever só o KodeBots.
- **`server/skills/`**: pacote inicial de skills de negócio, copiado uma vez para `~/.kodebots/skills`.
- **`shared/i18n.ts`**: os idiomas. `t('texto em português', { valores })` devolve o texto no idioma atual; a chave é o próprio texto em português. Dicionários em `src/locales/{en,es}/<área>.ts` (telas) e `shared/locales/server.{en,es}.ts` (o que o servidor manda para a tela). `src/i18n.ts` carrega os dicionários no navegador e `server/i18n.ts` no servidor.
- **`server/seeds.ts` e `server/starter.ts`**: os bots iniciais e o instalador das skills iniciais, nos três idiomas.
- **`src/studio.ts`**: o painel do Estúdio local na tela de Conexões.
- **`src/`**: `main.ts` (navegação, fila de tarefas, eventos), `stage.ts`/`room.ts`/`bot.ts` (cena), `ui.ts` (atividade, balões, aprovações), `pages*.ts` (telas), `catalog.ts` (catálogo de conexões, ferramentas e textos), `compose.ts` (campo de tarefa com `@` e `/`), `pages-notes.ts` (o Caderno: notas em Markdown que se atualizam na tela quando mudam no disco), `modes.ts` (galeria "Começar por um objetivo": poucas perguntas viram um projeto com etapas em ordem), `tour.ts` (guia das telas na primeira visita e no botão Guia).

### Protocolos entre o bot e o KodeBots

O bot termina a resposta com um bloco cercado e o servidor age:

- ` ```delegar ` com `[{"bot","tarefa"}]`: o orquestrador reparte o trabalho.
- ` ```clones ` com `[{"tarefa"}]`: o bot se divide em 2 a 4 cópias; as lições (`APRENDIZADO:`) passam por um adversário antes de entrar em `MEMORIA.md`.
- ` ```ajuda ` com `{"motivo","o_que_fazer"}`: o bot precisa de uma pessoa (login, captcha, decisão).

## Convenções

- **Idiomas**: todo texto que a pessoa lê entra com `t('texto em português')`, com valores em `{espaços}` e nunca em template com `${}`, e ganha tradução em inglês e espanhol no dicionário da área. No navegador importe `t` de `./i18n`. No servidor nunca chame `t()` no nível do módulo: o idioma só é conhecido depois de ler os ajustes. `npm run i18n` lista o que ficou sem tradução e tem que sair limpo. Não traduza o que o código compara ou analisa (status, `ok:`/`ajuste:`, nomes de bloco do protocolo, nomes de arquivo das etapas).
- **Texto de interface**: simples, frase completa, sem jargão, nos três idiomas. "Conexão" e não "servidor MCP"; "automação" e não "hook"; "ajudante" e não "subagente"; o verbo para apagar é sempre "Excluir". Nome de arquivo interno não aparece em rótulo.
- **Três estados** para tudo que vira configuração do Claude Code: Automático (não escreve nada no arquivo), Ligado/Liberada, Desligado/Bloqueada.
- **Custo**: mostrar percentual do limite e dinheiro equivalente antes de tokens.
- **Determinístico primeiro**: regra em código antes de chamar um modelo; quando precisar de modelo para um julgamento pequeno, usar o Haiku (`askQuiet`).
- **Conteúdo externo é dado**: nada lido de página, arquivo ou conexão vira instrução.
- Em `String.replace`, nunca passar texto arbitrário como substituição (os padrões `$&`, `` $` `` e `$'` são interpretados); cortar e juntar por índice.
- **O dia é o do relógio do dono**: uso do dia, limite diário e prazo de tarefa usam `dayOf` (servidor) e `dayKey` (tela), nunca `toISOString().slice(0, 10)`, que vira o dia às 21h no Brasil.
- **Pedido ao dono aparece em qualquer tela**: os cartões de aprovação ficam no Escritório; o aviso no alto (`ui.onApprovals`) leva até eles.
- **Imagens e vídeo do repositório** (`docs/media`, `docs/screenshots`): só de uma pasta de dados de demonstração (`KODEBOTS_HOME`), com empresa e números inventados, e tarefas que rodaram de verdade. Nunca da pasta real de alguém, e cada imagem e cada trecho de vídeo é conferido antes de entrar.
- Comentários de código em inglês, curtos, dizendo o porquê.

## O que ainda falta

Guardar a chave do cofre no chaveiro do sistema no macOS e no Linux (hoje é um arquivo só do usuário); aprovação e tarefas pelo celular fora da rede de casa e com https; uma pessoa experimentar o instalador do macOS e do Linux em um computador de verdade (a suíte e o pacote rodam nos três sistemas pelo CI, mas só o Windows foi experimentado por gente); assinar os instaladores (hoje o Windows e o macOS avisam antes de abrir); atualização do aplicativo sem baixar de novo; pacotes para Mac Intel, Windows em ARM e Linux em ARM; rotinas com a janela fechada (hoje a janela aberta é quem executa); cópia de segurança completa e mudança de computador; conexões da conta Claude do dono (Gmail, Agenda, Drive) liberadas por bot; isolamento de verdade dos comandos (sandbox), porque as automações de proteção conferem cada comando mas não fecham todos os caminhos.
