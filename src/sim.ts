import type { Mood } from './bot';
import { t } from './i18n';

/**
 * The office is driven only through this interface, by the real Claude Code
 * events (main.ts) and by the scripted team demo below.
 */
export interface Director {
  say(bot: string, text: string, opts?: { to?: string; mood?: Mood }): Promise<void>;
  walk(bot: string, where: 'home' | { spot: number } | { near: string }): Promise<void>;
  work(bot: string, status: string | null, mood?: Mood): void;
  tool(bot: string, text: string, tokens: number): void;
  note(text: string, kind?: string): void;
  approve(bot: string, title: string, detail: string): Promise<boolean>;
  wait(ms: number): Promise<void>;
  name(bot: string): string;
}

/**
 * Scripted preview of team work (hand-offs, a budgeted debate, an approval).
 * Nothing here calls Claude Code; it shows what the supervisor will orchestrate.
 */
export async function runDemo(ids: string[], d: Director) {
  const [a, b] = ids;
  const c = ids[2] ?? ids[0];
  d.note(t('Demonstração do trabalho em equipe (roteiro simulado, sem gastar tokens)'), 'debate');

  await d.say(a, t('Deixa comigo. Vou pesquisar isso agora.'), { mood: 'happy' });
  d.work(a, t('pesquisando na web'), 'work');
  await d.wait(1600);
  d.tool(a, t('Abriu 4 páginas e leu 2 repositórios'), 3200);
  await d.wait(1500);
  d.work(a, null);

  await d.walk(a, { near: b });
  await d.say(a, t('Achei três fontes boas. O resumo está na sua mesa.'), { to: b });
  d.note(t('{from} passou o resumo da pesquisa para {to}', { from: d.name(a), to: d.name(b) }), 'handoff');
  void d.walk(a, 'home');

  d.work(b, t('pensando na estrutura'), 'think');
  await d.wait(1800);
  d.work(b, t('escrevendo o relatório'), 'work');
  await d.wait(2000);
  d.tool(b, t('Criou o rascunho relatorio.md'), 4100);
  d.work(b, null);

  d.note(t('Debate aberto: {a} e {b}, no máximo 2 rodadas', { a: d.name(b), b: d.name(c) }), 'debate');
  await Promise.all([d.walk(b, { spot: 0 }), d.walk(c, { spot: 1 })]);
  await d.say(b, t('Quero um gráfico interativo no relatório.'), { to: c });
  await d.say(c, t('Isso triplica o trabalho. Uma tabela resolve.'), { to: b, mood: 'angry' });
  await d.say(b, t('Tabela ninguém lê!'), { to: c, mood: 'angry' });
  await d.say(c, t('Tá bom. Um gráfico simples, sem animação.'), { to: b });
  await d.say(b, t('Fechado!'), { to: c, mood: 'happy' });
  d.tool(b, t('Debate encerrado em 2 rodadas: gráfico simples'), 1840);
  await Promise.all([d.walk(b, 'home'), d.walk(c, 'home')]);

  d.work(c, t('gerando o gráfico'), 'work');
  await d.wait(1800);
  d.work(c, t('esperando você'), 'wait');
  const ok = await d.approve(
    c,
    t('Criar 2 arquivos na pasta do relatório'),
    t('grafico.html e dados.json na pasta do bot. Nada será apagado nem enviado para fora do computador.'),
  );
  d.work(c, null);
  if (ok) d.tool(c, t('Criaria grafico.html e dados.json'), 2600);
  else d.note(t('Você negou a criação dos arquivos'), 'denied');
  await d.walk(c, { near: b });
  await d.say(c, ok ? t('Pronto, gráfico entregue.') : t('Sem arquivos novos. Te mando só a tabela.'), { to: b, mood: ok ? 'happy' : 'idle' });
  void d.walk(c, 'home');

  await d.say(b, t('Relatório pronto, chefe!'), { mood: 'happy' });
  d.note(t('Fim da demonstração'), 'done');
}
