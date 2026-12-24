# KodeBots

[English](README.md) · [Español](README.es.md) · **Português**

Um escritório de bots para empresas de uma pessoa só. Você é o dono, os bots são a equipe: cada um tem a sua função, as suas regras, as suas conexões e a sua pasta. Você pede, eles trabalham à vista, e você confere.

O KodeBots é uma página local que conversa com o **Claude Code que já está instalado e logado no seu computador**. Ele não faz login por você, não guarda a sua conta e não modifica o Claude Code: só o chama em modo sem tela (`claude -p`), com as permissões que você escolheu.

Código aberto, gratuito, licença MIT. Os dados ficam no seu computador. A interface está em inglês (padrão), espanhol e português: troque em **Ajustes → Idioma do KodeBots** ou no primeiro passo do guia.

<p align="center">
  <a href="docs/media/kodebots-demo.mp4"><img src="docs/media/kodebots-demo-poster.jpg" alt="Vídeo de demonstração do KodeBots: a dona de uma padaria pequena entrega trabalho de verdade a uma equipe de bots" width="820"></a>
</p>

**[▶ Ver a demonstração](docs/media/kodebots-demo.mp4)** (73 segundos, com som, narração em inglês).

As tarefas do vídeo são reais: cada uma rodou em um Claude Code de verdade, e a etiqueta na tela diz quanto cada espera foi acelerada. Um bot constrói um jogo pequeno para o navegador, o coordenador reparte um lançamento entre dois bots, um relatório semanal sai das notas, um bot grava um vídeo narrado com a voz do Estúdio local, e a dona responde os pedidos de acesso. A empresa, Aurora Bakery, é inventada, e os números dela também; a narradora é uma voz gerada, a música e os efeitos sonoros também foram gerados, e as três imagens que o bot transforma em vídeo foram desenhadas para a demonstração.

<p align="center"><img src="docs/media/kodebots-team.gif" alt="O coordenador entrega o trabalho a dois bots, e cada um começa a trabalhar na sua mesa" width="720"></p>

| | |
|---|---|
| <img src="docs/screenshots/office.webp" alt="O escritório, com um bot respondendo"><br>**Escritório.** Você pede, o bot trabalha onde você vê, e a resposta fica na lista de atividade. | <img src="docs/screenshots/approval.webp" alt="Um bot pedindo acesso à dona"><br>**Você decide.** Um bot que precisa de um acesso novo para e pergunta. Você aprova ou nega. |
| <img src="docs/screenshots/notebook.webp" alt="Um relatório semanal escrito por um bot, no caderno"><br>**Caderno.** As notas da empresa, em Markdown. Os bots leem e escrevem ali, e você também. | <img src="docs/screenshots/routines.webp" alt="Quatro rotinas com os seus horários"><br>**Rotinas.** Trabalho que se repete sozinho, na hora que você escolheu. |
| <img src="docs/screenshots/bots.webp" alt="Os quatro bots iniciais"><br>**Bots.** Cada um com um trabalho, instruções, conexões e uma pasta própria. | <img src="docs/screenshots/connections.webp" alt="A tela de conexões com o Estúdio local"><br>**Conexões.** As ferramentas que a sua empresa já usa, e um estúdio de voz e vídeo no seu computador. |

## O que você precisa ter instalado

| Programa | Para quê | Sem ele |
|---|---|---|
| [Node.js 20 ou mais novo](https://nodejs.org/) | rodar o KodeBots e as conexões locais | o KodeBots não abre |
| [Claude Code](https://code.claude.com/docs/en/setup), logado na sua conta | é quem executa as tarefas dos bots | o KodeBots abre, mas nenhum bot trabalha |

Opcionais. O KodeBots funciona sem eles e mostra em **Ajustes → Computador** o que está faltando e o que deixa de funcionar:

| Programa | Para quê |
|---|---|
| [Git](https://git-scm.com/downloads) | guardar versões do trabalho dos bots |
| [uv](https://docs.astral.sh/uv/getting-started/installation/) | a voz e a transcrição do Estúdio local, e conexões escritas em Python |
| [pnpm](https://pnpm.io/installation) | projetos de código reaproveitam dependências em vez de baixar de novo |
| [FFmpeg](https://ffmpeg.org/download.html) | o vídeo do Estúdio local (juntar imagens e narração) |
| [Ollama](https://ollama.com/download) | a leitura de imagem do Estúdio local e a busca por significado nas notas, feitas só no seu computador |

### Estúdio local

O KodeBots vem com uma conexão própria para voz (Kokoro), transcrição (Whisper), leitura de imagem (um modelo pequeno de visão no Ollama) e vídeo (FFmpeg). Tudo roda no seu computador: sem conta, sem pagar e sem enviar nada para fora. Abra **Conexões → Estúdio local**, clique em **Preparar** ao lado do que quiser usar (a voz baixa cerca de 400 MB, a transcrição cerca de 590 MB e o modelo de imagem cerca de 3,4 GB, uma vez só) e depois em **Ligar aos bots**. Em uma tarefa, escreva `@estudio` para pedir uma narração, uma transcrição, a descrição de uma imagem ou um vídeo.

Se preferir não instalar nada, a conexão **ElevenLabs** do catálogo faz narração em voz na nuvem deles.

## Como rodar

```bash
git clone https://github.com/YellowKode-Academy/KodeBots.git
cd KodeBots
npm install
npm run dev
```

Abra http://127.0.0.1:5179. Na primeira vez o KodeBots cria quatro bots (Maestro, que coordena, Lupa, Tinta e Byte), um pacote de skills de negócio e mostra um guia de dois minutos pelas telas.

Para usar como um aplicativo, sem as ferramentas de desenvolvimento:

```bash
npm run build:app   # uma vez, e de novo depois de cada atualização
npm start           # abre o KodeBots em uma janela própria
npm run shortcut    # opcional: põe um ícone do KodeBots na sua Área de Trabalho
```

O `npm start` usa o Edge ou o Chrome para a janela quando um deles está instalado, e o seu navegador de sempre se não estiver. O ícone vai para a Área de Trabalho no Windows e no macOS e para o menu de aplicativos no Linux.

Mantenha o Claude Code atualizado (`claude update`). Versões antigas não aceitam os modelos mais novos; o sino de avisos do KodeBots mostra quando há versão nova.

## O que ele faz

- **Escritório**: os bots aparecem trabalhando, pensando, conversando e pedindo ajuda.
- **Começar por um objetivo**: escolha o que quer (vídeo curto, campanha, app, proposta, pesquisa de dores, a semana do negócio, uma decisão difícil, organizar a bagunça), responda poucas perguntas e os bots seguem um plano em etapas.
- **Bots**: crie um bot descrevendo o que ele deve fazer; o Claude Code propõe a personalidade, as regras e os ajudantes.
- **Compartilhar um bot**: Exportar salva um bot em um arquivo com as instruções, os ajudantes e as provas; Importar um bot mostra as instruções para você ler antes de ele entrar. Memória, conversas, permissões, conexões e credenciais nunca vão no arquivo, e um bot importado começa sem conexões e com a autonomia padrão.
- **Orquestrador**: um bot recebe o pedido e reparte o trabalho entre os outros, em paralelo.
- **Clones**: um bot pode se dividir em cópias para uma tarefa; o que as cópias aprendem passa por um revisor adversário antes de virar memória.
- **Rotinas**: trabalho que se repete sozinho. Escolha o bot, o que ele faz e quando (todo dia, de segunda a sexta, uma vez por semana, uma vez por mês); o resultado fica no Histórico como qualquer tarefa. As rotinas funcionam enquanto o KodeBots está aberto no computador, e uma que foi perdida com ele fechado pode ser feita uma vez quando ele abrir.
- **Projetos**: proposta, quadro de tarefas (kanban) com prazos, "Fazer em ordem" para rodar as etapas uma depois da outra, e as entregas.
- **Caderno**: as notas da empresa em arquivos Markdown comuns, com ligações `[[entre notas]]`, busca e edição lado a lado. Quando um bot ou outro programa muda uma nota aberta, ela se atualiza na tela.
- **Conexões**: catálogo de servidores MCP oficiais, com permissão por ferramenta.
- **Permissões e automações**: cada ferramenta em Automático, Liberada ou Bloqueada; automações (hooks) prontas para bloquear comandos perigosos, proteger arquivos, fazer cópia de segurança e manter um diário.
- **Skills**: receitas da empresa e as do seu perfil do Claude Code, chamadas com `/` no campo de tarefa.
- **Uso e custo**: quanto cada bot e cada modelo gastou, limite diário, limite por bot e teto por tarefa.
- **Provas**: para cada bot, alguns pedidos de exemplo e o que uma boa resposta precisa ter. Rode antes e depois de mudar as instruções do bot para ver se ele melhorou ou piorou.
- **Aprovar pelo celular**: ligue em Ajustes → Computador, aponte a câmera do celular para o código e responda pelo celular o que os bots pedem, na mesma rede Wi-Fi. Um pedido também sobrevive a fechar e abrir a página.
- **Lixeira**: o que você ou um bot exclui vai para a lixeira; Ajustes → Lixeira devolve bots, projetos, notas, tarefas, conversas, conexões e rotinas.
- **Avisos**: versão nova do Claude Code, tarefas esperando você, limite perto do fim, programas faltando.

## Como ele gasta menos e erra menos

- **Tarefa pequena, modelo pequeno**: com o modelo "Automático econômico", regras simples (sem chamar IA) mandam cada tarefa para o Haiku, o Sonnet ou o Opus.
- **Memória por busca de palavras (BM25)**: antes de uma tarefa nova, os trechos mais relevantes das notas da empresa entram no pedido. Roda local e não gasta tokens. Em Ajustes há um teste que mede Recall@K, MRR e Precision@K.
- **Busca por significado (opcional)**: com o Ollama instalado, clique em Preparar em Ajustes → Modelo e empresa para baixar um modelo pequeno (cerca de 620 MB, uma vez só). Daí em diante uma nota é encontrada mesmo sem ter nenhuma palavra em comum com a pergunta, e as duas buscas se somam. Roda no seu computador e não gasta tokens.
- **Conferente (LLM as a judge)**: ao terminar uma tarefa do quadro, uma regra em código confere se o arquivo pedido existe e o modelo pequeno compara o pedido com a entrega, lendo os arquivos salvos. Se você ligar "Aprovar sozinho", o que o conferente aprovar vai direto para Concluído e você só olha o que ele marcou.
- **Modelo reserva**: se o modelo escolhido estiver sobrecarregado, a tarefa continua em outro.
- **Rastro**: cada execução registra modelo, tokens, custo equivalente, tempo, falha e ferramentas usadas.
- **Aprovação humana e menor privilégio**: cada bot só tem as conexões que você marcou; ações recusadas viram um pedido de acesso.

## Onde ficam os dados

Tudo em `~/.kodebots` (mude com a variável `KODEBOTS_HOME`): bots, conversas, projetos, notas da empresa em arquivos Markdown comuns, registro de uso e lixeira. Nada é enviado a servidores do KodeBots, porque eles não existem. A única consulta externa que o KodeBots faz por conta própria é perguntar ao registro público do npm qual é a versão mais recente do Claude Code. Os modelos do Estúdio local e da busca por significado só são baixados quando você clica em Preparar.

As credenciais das conexões (tokens, chaves) ficam guardadas cifradas (AES-256-GCM). No Windows a chave é protegida pela sua conta do Windows, então o arquivo não serve em outra conta nem em outro computador; no macOS e no Linux a chave é um arquivo que só o seu usuário consegue ler. Nenhum bot consegue ler a chave, e uma credencial que apareça no que um bot diz é escondida antes de chegar à tela, ao histórico ou ao diário.

## Limites conhecidos

- Testado principalmente no Windows 11.
- Conexões que pedem login no navegador (OAuth) dependem do login feito pelo próprio Claude Code.
- O isolamento de comandos (sandbox) do Claude Code não existe no Windows nativo.
- No macOS e no Linux a chave do cofre de credenciais é um arquivo que só o seu usuário consegue ler; o chaveiro do sistema ainda não é usado.
- Aprovar pelo celular funciona dentro da sua rede, por http simples: use em uma rede em que você confia.
- As regras que mantêm um bot longe dos arquivos em que ele não deve mexer são conferências de cada comando. Sem um sandbox elas reduzem o risco, não acabam com ele.
- O aplicativo (`npm start`) e o ícone foram experimentados no Windows; as formas do macOS e do Linux seguem o formato documentado de cada sistema e ainda precisam de gente para experimentar.
- Os modos entregam roteiros, textos, planos e protótipos. Gerar o arquivo de vídeo ou de áudio depende de uma ferramenta conectada.

## Contribuir

Leia o [CLAUDE.md](CLAUDE.md): ele explica a proposta, a arquitetura e as regras do projeto, para pessoas e para o Claude Code. As skills em [.claude/skills](.claude/skills) mostram como testar e como acrescentar uma conexão. Textos novos de tela entram com `t('texto em português')` e a tradução em `src/locales`; `npm run i18n` lista o que ficou sem tradução (esse script precisa do Node.js 22.6 ou mais novo). `npm test` roda a suíte automatizada, que usa um Claude Code falso e uma pasta de dados temporária: não gasta tokens e nunca toca nos seus dados.
