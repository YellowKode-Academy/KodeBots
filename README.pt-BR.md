# KodeBots

[English](README.md) · [Español](README.es.md) · **Português**

Um escritório de bots para empresas de uma pessoa só. Você é o dono, os bots são a equipe: cada um tem a sua função, as suas regras, as suas conexões e a sua pasta. Você pede, eles trabalham à vista, e você confere.

O KodeBots é uma página local que conversa com o **Claude Code que já está instalado e logado no seu computador**. Ele não faz login por você, não guarda a sua conta e não modifica o Claude Code: só o chama em modo sem tela (`claude -p`), com as permissões que você escolheu.

Código aberto, gratuito, licença MIT. Os dados ficam no seu computador. A interface está em inglês (padrão), espanhol e português: troque em **Ajustes → Idioma do KodeBots** ou no primeiro passo do guia.

**[⬇ Baixar o KodeBots](https://github.com/YellowKode-Academy/KodeBots/releases/latest)** para Windows, Mac ou Linux. Um arquivo só, e você não instala o Node.js. [Como instalar](#instalar).

**[Visite o site](https://yellowkode-academy.github.io/KodeBots/)**: conheça os bots, veja os filmes, jogue e leve um papel de parede.

https://github.com/user-attachments/assets/ace76127-c369-4e96-a1f3-4b74e91613be

**Made of Code**, um filme de 91 segundos com os quatro bots iniciais, com som e textos em inglês. A imagem é 3D desenhado por código que o Claude Code escreveu; a música foi gerada.

E este é o KodeBots trabalhando de verdade:

https://github.com/user-attachments/assets/e3336818-af4b-4718-bc28-f61d5616abd8

A demonstração tem 73 segundos, com som e narração em inglês. Se o vídeo não aparecer acima, [abra o arquivo do vídeo](docs/media/kodebots-demo.mp4).

As tarefas do vídeo são reais: cada uma rodou em um Claude Code de verdade, e a etiqueta na tela diz quanto cada espera foi acelerada. Um bot constrói um jogo pequeno para o navegador, o coordenador reparte um lançamento entre dois bots, um relatório semanal sai das notas, um bot grava um vídeo narrado com a voz do Estúdio local, e a dona responde os pedidos de acesso. A empresa, Aurora Bakery, é inventada, e os números dela também; a narradora é uma voz gerada, a música e os efeitos sonoros também foram gerados, e as três imagens que o bot transforma em vídeo foram desenhadas para a demonstração.

<p align="center"><img src="docs/media/kodebots-team.gif" alt="O coordenador entrega o trabalho a dois bots, e cada um começa a trabalhar na sua mesa" width="720"></p>

| | |
|---|---|
| <img src="docs/screenshots/office.webp" alt="O escritório, com um bot respondendo"><br>**Escritório.** Você pede, o bot trabalha onde você vê, e a resposta fica na lista de atividade. | <img src="docs/screenshots/approval.webp" alt="Um bot pedindo acesso à dona"><br>**Você decide.** Um bot que precisa de um acesso novo para e pergunta. Você aprova ou nega. |
| <img src="docs/screenshots/notebook.webp" alt="Um relatório semanal escrito por um bot, no caderno"><br>**Caderno.** As notas da empresa, em Markdown. Os bots leem e escrevem ali, e você também. | <img src="docs/screenshots/routines.webp" alt="Quatro rotinas com os seus horários"><br>**Rotinas.** Trabalho que se repete sozinho, na hora que você escolheu. |
| <img src="docs/screenshots/bots.webp" alt="Os quatro bots iniciais"><br>**Bots.** Cada um com um trabalho, instruções, conexões e uma pasta própria. | <img src="docs/screenshots/connections.webp" alt="A tela de conexões com o Estúdio local"><br>**Conexões.** As ferramentas que a sua empresa já usa, e um estúdio de voz e vídeo no seu computador. |

## Instalar

Baixe o arquivo do seu sistema na [versão mais recente](https://github.com/YellowKode-Academy/KodeBots/releases/latest). Ele vem com tudo o que o KodeBots precisa para abrir: você não instala o Node.js.

| Sistema | Arquivo | O que fazer |
|---|---|---|
| Windows 10 ou 11 | `KodeBots-Setup-…exe` | Abra. Ele instala só para o seu usuário, não pede senha de administrador e põe o ícone do KodeBots na Área de Trabalho e no menu Iniciar. |
| Mac com chip da Apple (M1 ou mais novo) | `KodeBots-…-macos-arm64.zip` | Abra o zip e arraste o KodeBots para Aplicativos. |
| Linux (Intel ou AMD de 64 bits) | `kodebots-…-linux-x64.tar.gz` | Descompacte e rode `./kodebots/install.sh`. O KodeBots vai para o menu de aplicativos. |

Antes da primeira tarefa, instale o [Claude Code](https://code.claude.com/docs/en/setup) e faça o login na sua conta por ele. O KodeBots nunca faz login por você: ele usa o Claude Code que está no seu computador.

Bom saber:

- **O aviso ao abrir.** Os arquivos ainda não são assinados, então o sistema não sabe quem fez. No Windows aparece uma caixa azul dizendo "O Windows protegeu o computador": clique em **Mais informações** e depois em **Executar assim mesmo**. No Mac o sistema diz que não consegue verificar o aplicativo: abra **Ajustes do Sistema → Privacidade e Segurança** e clique em **Abrir Mesmo Assim**. Para ter certeza de que o arquivo é o publicado aqui, compare com o arquivo `SHA256SUMS` da mesma versão.
- **Se o Windows bloquear sem a opção "Executar assim mesmo".** Alguns computadores com Windows 11 têm o Controle Inteligente de Aplicativos ligado, que barra instaladores sem assinatura e não oferece saída. Tente a versão sem instalar nada, mais abaixo; ainda não conseguimos confirmar em um computador assim.
- **Para abrir e fechar.** O ícone abre o KodeBots em segundo plano e mostra a janela dele; clicar no ícone de novo mostra a janela de novo. O KodeBots continua funcionando depois que você fecha essa janela. Para desligar, clique em **Fechar** no fim do menu lateral, ou abra **Ajustes → Computador → Fechar o KodeBots**.
- **Seus dados ficam.** Bots, notas e histórico moram na pasta `.kodebots` da sua pasta de usuário. Instalar uma versão nova por cima da antiga, ou remover o KodeBots, não mexe nela.
- **Versões novas.** O KodeBots não se atualiza sozinho. Baixe o arquivo novo e instale por cima do antigo.
- **O que vem dentro.** O KodeBots e o [Node.js](https://nodejs.org/) oficial, sem alteração, que é quem o faz rodar. As conexões do catálogo que começam com `npx` continuam precisando do Node.js instalado no computador.
- **Mac e Linux.** Esses dois pacotes são montados e abertos por um teste automático em cada sistema, mas ninguém experimentou ainda em um computador de verdade. Se algo der errado, [conte para a gente](https://github.com/YellowKode-Academy/KodeBots/issues).

O Windows também tem uma versão sem instalar nada: descompacte `KodeBots-…-windows-x64.zip` em qualquer lugar e abra `KodeBots.cmd`.

## O que você precisa ter instalado

| Programa | Para quê | Sem ele |
|---|---|---|
| [Node.js 20 ou mais novo](https://nodejs.org/) | rodar o KodeBots a partir do código-fonte, e as conexões locais que começam com `npx` | pelo código-fonte, o KodeBots não abre. O [aplicativo instalado](#instalar) traz o dele |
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

## Como rodar pelo código-fonte

Para quem quer mexer no KodeBots ou acompanhar o desenvolvimento. Para só usar, veja [Instalar](#instalar).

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
- **Times prontos**: em Bots, escolha um time inteiro para o seu tipo de empresa: consórcios, loja de bairro, escritório de contabilidade, agência de marketing, clínica ou imobiliária. Cada um traz um coordenador, os especialistas, as provas e rotinas sugeridas. Você lê todas as instruções antes de qualquer coisa ser criada, os bots começam sem conexões e com a autonomia padrão, e as rotinas chegam desligadas. A caixa que faz do coordenador do time o coordenador da sua empresa já vem marcada só para um time da galeria, e só quando a empresa não tem coordenador ou ainda tem o Maestro inicial com as instruções como vieram; em qualquer outro caso, e sempre para um time que veio de arquivo, ela vem desmarcada, e a tela diz o que cada escolha significa. Exportar um time salva os seus bots em um arquivo só, e Importar um time de um arquivo traz um time que alguém mandou para você, pelas mesmas regras.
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
- **Aprovar pelo celular**: ligue em Ajustes → Computador, aponte a câmera do celular para o código e responda pelo celular o que os bots pedem, na mesma rede Wi-Fi. Um pedido também sobrevive a fechar e abrir a página. Com as tarefas pelo celular ligadas, um pedido de acesso novo só é respondido no computador (veja "Tarefas pelo celular").
- **Lixeira**: o que você ou um bot exclui vai para a lixeira; Ajustes → Lixeira devolve bots, projetos, notas, tarefas, conversas, conexões e rotinas.
- **Avisos**: versão nova do Claude Code, tarefas esperando você, limite perto do fim, programas faltando.

## Um jogo para a hora do café

**Delega!** é um jogo pequeno com os quatro bots iniciais. O trabalho não para de sair da caixa de entrada que nunca esvazia, direto para a sua mesa: chame o bot que combina com cada tarefa (Lupa para pesquisa, Byte para código, Tinta para texto) antes que ela caia na sua pilha. Planilhas pedem várias chamadas, o Prazo fecha cada dia, e quando o Maestro está carregado ele distribui as próximas seis tarefas de uma vez. Entregue de segunda a sexta e a semana é sua. Uma partida leva uns três minutos.

- **Onde**: o botão 🎮 ao lado de "Ver demo", no Escritório. Abre em outra janela, roda inteiro no seu navegador e não gasta nada do seu plano.
- **Controles**: toque ou clique nos bots. No teclado, `←` `↓` `→` (ou `1` `2` `3`) chamam Lupa, Byte e Tinta, `espaço` chama o Maestro, `P` pausa, `M` desliga o som e `L` troca o idioma. Com o jogo pausado o trabalho fica escondido, e ele volta a andar um instante antes de os bots responderem de novo.
- **Na web**: `npm run build:game` monta o jogo em `dist/game`, uma pasta de arquivos comuns (uns 100 KB) que funciona em qualquer hospedagem, em qualquer endereço. Ele precisa ser aberto por um endereço da web: o navegador não roda o jogo a partir de um arquivo do disco. Ele não faz pedido a lugar nenhum e só guarda o seu recorde e a escolha do som, no seu aparelho. A licença da fonte vai junto na pasta, e [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) diz o que o KodeBots distribui que não é dele.

## Como ele gasta menos e erra menos

- **Tarefa pequena, modelo pequeno**: com o modelo "Automático econômico", regras simples (sem chamar IA) mandam cada tarefa para o Haiku, o Sonnet ou o Opus.
- **Memória por busca de palavras (BM25)**: antes de uma tarefa nova, os trechos mais relevantes das notas da empresa entram no pedido. Roda local e não gasta tokens. Em Ajustes há um teste que mede Recall@K, MRR e Precision@K.
- **Busca por significado (opcional)**: com o Ollama instalado, clique em Preparar em Ajustes → Modelo e empresa para baixar um modelo pequeno (cerca de 620 MB, uma vez só). Daí em diante uma nota é encontrada mesmo sem ter nenhuma palavra em comum com a pergunta, e as duas buscas se somam. Roda no seu computador e não gasta tokens.
- **Conferente (LLM as a judge)**: ao terminar uma tarefa do quadro, uma regra em código confere se o arquivo pedido existe e o modelo pequeno compara o pedido com a entrega, lendo os arquivos salvos. Se você ligar "Aprovar sozinho", o que o conferente aprovar vai direto para Concluído e você só olha o que ele marcou.
- **Modelo reserva**: se o modelo escolhido estiver sobrecarregado, a tarefa continua em outro.
- **Rastro**: cada execução registra modelo, tokens, custo equivalente, tempo, falha e ferramentas usadas.
- **Aprovação humana e menor privilégio**: cada bot só tem as conexões que você marcou; ações recusadas viram um pedido de acesso.

## Tarefas pelo celular

Do sofá, pelo celular: peça algo a um bot ("faça o relatório da semana") e leia a resposta lá mesmo.

- **Sem servidor no meio.** O celular fala direto com o seu computador pela sua rede Wi-Fi. Nada passa pela internet, não há conta para criar nem servidor para alugar. Fora de casa ainda não funciona.
- **Duas chaves, as duas em Ajustes → Computador.** Primeiro "Aprovar pelo celular", que dá o endereço e o código para apontar a câmera. Depois "Pedir tarefas aos bots pelo celular", que fica desligada até você ligar. O celular não consegue ligar essa chave, e desligar a aprovação desliga as tarefas também.
- **O celular só pede; quem trabalha é o computador.** O KodeBots precisa estar aberto no computador. A tarefa roda como uma tarefa digitada lá: o mesmo bot, as mesmas permissões, o mesmo limite diário. O que você escreve no celular chega ao bot como texto simples: uma linha que no computador rodaria um comando ou uma skill, ali é só texto.
- **O que o celular pode fazer**: ver os bots, enviar uma tarefa de até 2.000 caracteres, acompanhar as tarefas que enviou e ler as respostas. A página não tem como abrir as suas notas, arquivos, histórico, conexões nem ajustes. Mas um bot chamado pelo celular trabalha com o que esse bot alcança no computador, e a resposta dele pode levar isso ao celular: um bot que lê as suas notas pode citá-las no que responde.
- **Limites**: 5 tarefas na fila por vez e 12 por hora. Uma tarefa que ninguém pegou em 12 horas não começa depois, de surpresa.
- **Quem consegue usar**: quem tiver o endereço da página e estiver na sua rede consegue pedir trabalho aos bots e responder à pergunta que um bot deixa para uma pessoa. Guarde o endereço só para você; se alguém viu, gere um endereço novo no mesmo painel (a página aberta no endereço antigo avisa e para).
- **Acesso novo só se libera no computador.** Enquanto "Pedir tarefas aos bots pelo celular" está ligado, nenhum pedido de acesso novo aparece no celular nem pode ser respondido de lá, venha de que tarefa vier, também de uma digitada no computador: o celular só diz quantos esperam no computador. Assim, quem tem o endereço consegue pedir trabalho, mas não consegue ser quem deixa um bot alcançar algo novo. A pergunta de um bot para uma pessoa (um login, um código, uma decisão) continua podendo ser respondida pelo celular. Com as tarefas pelo celular desligadas, a aprovação pelo celular funciona como sempre funcionou. No computador, o cartão de um pedido que veio de uma tarefa do celular diz isso e mostra o que foi pedido no celular.

## Onde ficam os dados

Tudo em `~/.kodebots` (mude com a variável `KODEBOTS_HOME`): bots, conversas, projetos, notas da empresa em arquivos Markdown comuns, registro de uso e lixeira. Nada é enviado a servidores do KodeBots, porque eles não existem. A única consulta externa que o KodeBots faz por conta própria é perguntar ao registro público do npm qual é a versão mais recente do Claude Code. Os modelos do Estúdio local e da busca por significado só são baixados quando você clica em Preparar.

As credenciais das conexões (tokens, chaves) ficam guardadas cifradas (AES-256-GCM). No Windows a chave é protegida pela sua conta do Windows, então o arquivo não serve em outra conta nem em outro computador; no macOS e no Linux a chave é um arquivo que só o seu usuário consegue ler. Nenhum bot consegue ler a chave, e uma credencial que apareça no que um bot diz é escondida antes de chegar à tela, ao histórico ou ao diário.

## Limites conhecidos

- Testado principalmente no Windows 11.
- Conexões que pedem login no navegador (OAuth) dependem do login feito pelo próprio Claude Code.
- O isolamento de comandos (sandbox) do Claude Code não existe no Windows nativo.
- No macOS e no Linux a chave do cofre de credenciais é um arquivo que só o seu usuário consegue ler; o chaveiro do sistema ainda não é usado.
- Aprovar e pedir tarefas pelo celular só funcionam dentro da sua rede, por http simples: use em uma rede em que você confia.
- As regras que mantêm um bot longe dos arquivos em que ele não deve mexer são conferências de cada comando. Sem um sandbox elas reduzem o risco, não acabam com ele.
- O instalador foi experimentado por uma pessoa só no Windows 11. Os pacotes do macOS e do Linux são montados e abertos por um teste automático em cada sistema e ainda precisam de gente para experimentar em um computador de verdade.
- Os instaladores não são assinados, então o Windows e o macOS avisam antes de abrir, e não há atualização automática.
- Os modos entregam roteiros, textos, planos e protótipos. Gerar o arquivo de vídeo ou de áudio depende de uma ferramenta conectada.

## Contribuir

Leia o [CLAUDE.md](CLAUDE.md): ele explica a proposta, a arquitetura e as regras do projeto, para pessoas e para o Claude Code. As skills em [.claude/skills](.claude/skills) mostram como testar e como acrescentar uma conexão. Textos novos de tela entram com `t('texto em português')` e a tradução em `src/locales`; `npm run i18n` lista o que ficou sem tradução (esse script precisa do Node.js 22.6 ou mais novo). `npm test` roda a suíte automatizada, que usa um Claude Code falso e uma pasta de dados temporária: não gasta tokens e nunca toca nos seus dados. Para acrescentar um time à galeria, leia [teams/README.md](teams/README.md) (em inglês): um time é uma pasta com um arquivo por idioma, e a suíte confere.
