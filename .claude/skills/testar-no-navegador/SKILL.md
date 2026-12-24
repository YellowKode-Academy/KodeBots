---
name: testar-no-navegador
description: Como exercitar uma mudança do KodeBots no navegador antes de dizer que está pronta. Use depois de mexer em qualquer tela, evento ou rota da API.
---

# Testar no navegador

1. Rode `npx tsc --noEmit`. Só siga com zero erros.
2. Suba o app com dados de teste, nunca com os dados reais do dono:
   `KODEBOTS_HOME=<pasta temporária> npm run dev` e abra http://127.0.0.1:5179.
3. Use a conexão Playwright (`.mcp.json` do projeto) para navegar: abra a tela alterada, faça o caminho de um usuário leigo do começo ao fim e leia o console do navegador. Erro no console é falha.
4. Para mudanças no fluxo de tarefas, rode uma tarefa real e curta (por exemplo "Responda em uma frase: qual é a capital da França?") e confira na Atividade: a resposta aparece uma vez, com o botão Copiar, e o modelo usado é informado.
5. Teste em 1366x700 além da janela grande: é o notebook comum do público.
6. Não exclua conversas, projetos ou bots criados no teste sem o dono pedir. Em uma pasta temporária não há o que limpar.
7. Ao relatar, diga o que foi exercitado e o que não foi. "Passou na checagem de tipos" não é "testado".

Segredos (tokens de conexões, variáveis de ambiente) nunca vão para a saída de um teste.
