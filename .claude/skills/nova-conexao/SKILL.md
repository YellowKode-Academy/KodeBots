---
name: nova-conexao
description: Como acrescentar uma conexão (servidor MCP) ao catálogo do KodeBots. Use quando pedirem um conector novo.
---

# Acrescentar uma conexão ao catálogo

1. Abra a página do **próprio fabricante** e confirme a URL remota ou o comando local, o tipo de login e os pré-requisitos. Se só houver fonte de terceiros, a conexão não entra.
2. Acrescente a entrada em `CATALOG`, em `src/catalog.ts`, seguindo as vizinhas:
   - `type`: `http` para remota, `stdio` para local.
   - `auth`: `none`, `oauth` ou `token`. Para `token`, declare `fields` e o modelo em `secrets` (cabeçalho na remota, variável de ambiente na local).
   - `blurb`: uma frase dizendo o que o bot passa a conseguir fazer, para quem não é técnico.
   - `needs`: o programa que precisa estar instalado (Node.js, uv).
   - `docs`: o link oficial usado na verificação.
3. Conexões que exigem registrar um aplicativo próprio (Google Workspace, Slack, HubSpot) ficam de fora até existir um passo a passo para leigos.
4. Teste: conecte pela tela Conexões, use "Descobrir as ferramentas" em Ajustes → Conexões e rode uma tarefa curta com `@nome-da-conexão`.
5. O token nunca aparece em log, tela ou resposta de API.
