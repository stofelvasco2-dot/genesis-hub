# Comercial Hub: controle de devoluções, defeitos, histórico e avisos

Data: 2026-12-10 · Status: aguardando aprovação do dono · Escopo: projeto (várias partes ligadas)

## Intenção e porquê

O Comercial Hub (antigo Estoque) controla os materiais da Genesis que saem para eventos.
Quem **solicita** material é gente de outros setores, sem login. Quem **opera** o sistema é o
**responsável do estoque** (tem login): cadastra itens, entrega, confirma devolução.

O dono quer um sistema **confiável e completo**: saber quem está com o quê, cobrar atraso sem
depender de ninguém lembrar, ter um histórico que as pessoas possam consultar para tirar
dúvidas, e tirar de circulação o que está com defeito. Hoje o atraso só aparece em vermelho na
tela, o "voltou com problema" não tira o item do estoque, e o histórico é uma lista solta.

## Objetivos

1. **Solicitantes** como cadastro que cresce sozinho: digitou um nome novo na reserva, a pessoa
   é cadastrada; nas próximas vezes aparece numa lista de busca.
2. **Aviso automático de atraso** para todos os responsáveis do estoque (sino + push no celular).
3. **Devolução detalhada**: quantas voltaram, quantas com defeito, quantas extraviadas, o que
   aconteceu, quem registrou e quando. Tudo vai para o histórico.
4. **Histórico agrupado por item ou por evento**, com popup completo ao clicar (ex.: "Balão,
   solicitante Thiago" abre a história inteira daquilo).
5. **Defeitos**: seção dentro de Itens com o que está com defeito, o que aconteceu, o último
   solicitante, e a decisão (apto volta ao estoque; descartado sai de vez).
6. **Fechar os furos** que afetam o uso (seção Furos).

## Não-objetivos

- Rastrear cada unidade física individualmente (decisão: continua por quantidade).
- Login para solicitantes.
- Fotos/anexos de dano, exportação para planilha, horário de retirada (ficam como próximos passos).

## Anti-objetivos (seria falha mesmo funcionando)

- Aviso que chega para a pessoa errada ou todo dia repetido para o mesmo atraso.
- Histórico que dá para apagar ou reescrever sem rastro.
- Dois responsáveis reservando ao mesmo tempo e estourando a quantidade.

## Papéis

| Papel | Login | O que faz |
|---|---|---|
| Solicitante | não | só é um nome (com setor/telefone opcionais). Recebe o material. |
| Responsável do estoque | sim (Comercial Hub, nível Gestor ou Colaborador) | opera o sistema e recebe os avisos. |
| Admin master | sim | controla acessos de todas as ferramentas. |

Quem recebe os avisos: **todos os usuários com acesso ao Comercial Hub** (e admins master).

## Abordagem escolhida

Foram avaliados: **A** evoluir o modelo atual por quantidade; **B** rastrear cada unidade;
**C** híbrido. **Escolhido: A** (decisão do dono). Mantém os dados atuais, entrega tudo que foi
pedido, e o estoque continua por quantidade. B e C ficam descartados por custo de cadastro e
migração.

## Desenho

### 1. Solicitantes
- Tabela `est_solicitantes` (nome único sem diferenciar maiúscula, setor e telefone opcionais).
- Na reserva, o campo "Solicitante" vira uma lista com busca. Nome novo → cria na hora.
- `est_alocacoes` ganha `solicitante_id`. O texto `responsavel_nome` continua preenchido por
  compatibilidade com o histórico antigo. Dados antigos: um passo de migração cria os
  solicitantes a partir dos nomes já digitados.
- Telas e textos passam a dizer "Solicitante" onde hoje diz "Responsável" (o responsável agora é
  quem opera).
- Página/seção de Solicitantes em Configurações: listar, editar setor/telefone, ver histórico.

### 2. Retirada e devolução detalhadas (em etapas)
- **Decisão do dono: devolução em etapas.** Quem levou 10 pode devolver 3 hoje e 7 amanhã.
- Nova tabela `est_devolucoes`: reserva, quantidade devolvida, quantidade com defeito,
  quantidade extraviada, o que aconteceu, registrado por, data/hora. Cada etapa é uma linha.
- `est_alocacoes` ganha `retirado_em` e `retirado_por`. Saldo da reserva =
  quantidade − soma de (devolvida + defeito + extraviada) das etapas.
- Reserva **retirada** com saldo > 0 continua aberta. O atraso e os avisos contam só o saldo
  ("faltam 7"). Quando o saldo zera, a reserva fecha: "Devolvido" (nenhum defeito/extravio) ou
  "Devolvido com problema".
- Diálogo de devolução: quantas voltaram agora, quantas com defeito, quantas extraviadas, o que
  aconteceu. Quem registrou e o horário são automáticos. Não pode passar do saldo.
- Unidades **extraviadas** baixam o estoque total (movimento "perda") e geram alerta. Se aparecerem
  depois, há a ação "Encontrado", que devolve ao estoque e fica no histórico.
- Unidades **com defeito** vão para a área de defeitos (item 4); não baixam o total, mas deixam
  de contar como disponíveis.
- Disponível = total − reservas ativas no período − unidades em defeito. Defeito vale da data em
  que foi registrado em diante (não reescreve o passado). Registrar defeito nunca é bloqueado; se
  reservas futuras passarem a faltar unidade, o sistema avisa na hora.
- Retirada registra quem entregou e quando.

### 3. Histórico
- Tabela `est_movimentacoes` ganha `detalhes` (jsonb), `solicitante_id` e novos tipos
  (`defeito`, `extravio`, `reparo`, `descarte`).
- Visão **Por item** e **Por evento** (alternância no topo), cada grupo expansível, mais a linha
  do tempo geral. Filtros por período e por solicitante.
- Clicar numa linha abre popup grande (centro da tela, com X) com resumo e linha do tempo
  completa: reserva criada, retirada, devolução, defeito, decisão. Reaproveita o painel de
  detalhes que já existe e o amplia; clicar num item abre o histórico do item inteiro.
- O histórico é só de acréscimo: não há botão de apagar linha avulsa. Os registros só saem junto com a exclusão do evento ou da reserva (quem pode, ver Permissões), como o dono já pediu.

### 4. Defeitos
- Tabela `est_defeitos`: item, reserva de origem, solicitante, quantidade, o que aconteceu,
  registrado por/em, status (`em_defeito` → `apto` ou `descartado`), decisão por/em, observação.
- Dentro de Itens, alternância "Catálogo | Defeitos". Cada defeito mostra item, quantidade, último
  solicitante, evento e o relato. Ações: **Marcar apto** (volta ao estoque) e **Descartar**
  (baixa do estoque total). Ambas pedem observação.
- O catálogo mostra um selo "N em defeito" no item.
- Qualquer responsável pode registrar um defeito direto no item (sem devolução), pelo catálogo.

### 5. Avisos de atraso
- Rotina diária na Vercel (08h de Brasília) em `/api/cron/atrasos`, protegida por `CRON_SECRET`,
  usando a chave de serviço do Supabase.
- Acha reservas **retiradas** com prazo vencido. Para cada uma, avisa todos os responsáveis:
  notificação no sino + push no celular, com item, quantidade, solicitante (setor/telefone), evento
  e dias de atraso.
- Tabela `est_avisos_log (alocacao_id, data)` evita repetir o mesmo aviso no mesmo dia. O aviso
  se repete **a cada dia** enquanto o atraso durar.
- `notifications` ganha a coluna `link` (para abrir a tela certa). O sino aparece também no
  cabeçalho do Comercial Hub.
- As regras de segurança de `notifications` e `push_subscriptions` passam a exigir acesso ao
  Marketing **ou** ao Comercial (hoje só Marketing, o que deixaria o Comercial sem avisos).

### 6. Furos tratados (dentro do escopo)
- **Operações atômicas no banco** (funções SQL): criar reserva, retirar, devolver e decidir defeito
  rodam numa transação, com trava, para não estourar quantidade com dois usuários ao mesmo tempo
  e não deixar estado pela metade.
- **Editar reserva e evento** (datas, quantidade, solicitante, prazo de devolução). Hoje só dá para
  excluir e refazer.
- **Arquivar em vez de excluir item**: item com histórico é arquivado (some das listas, mantém o
  histórico). Exclusão definitiva só Admin master, só sem histórico.
- Item arquivado não aparece para novas reservas.

## Permissões

| Ação | Colaborador | Gestor / Admin master |
|---|---|---|
| Criar e editar reservas, retirar, devolver, registrar defeito, marcar apto, "encontrado" | sim | sim |
| Descartar defeito (baixa o estoque), arquivar item, excluir evento ou reserva já retirada | não | sim |
| Excluir reserva ainda não retirada | sim | sim |
| Exclusão definitiva de item sem histórico | não | só Admin master |

## Regras de edição
- Reserva ainda "reservada": pode editar tudo (datas, quantidade, solicitante, prazo).
- Reserva já retirada: só prazo de devolução e observações. A mudança entra no histórico.
- Evento com reservas retiradas, devolvidas ou defeitos abertos só pode ser excluído por Gestor/Admin
  master, com confirmação.
- Item só pode ser arquivado sem reservas ativas/futuras e sem defeitos abertos.

## Restrições
- Stack atual: Next 15, Supabase, Tailwind, tema Genesis. Segurança por RLS por ferramenta
  (`tem_acesso('comercial')`).
- Vercel Hobby limita a rotina agendada a uma execução por dia: suficiente.
- Os SQLs são aplicados manualmente no SQL Editor (arquivo novo `supabase_comercial_v2.sql`).

## Dados existentes e rotina
- Status atuais: reservado, retirado, devolvido, problema, cancelado. Reservas antigas mantêm o
  status; devoluções antigas ficam sem etapas detalhadas (mostram "registro antigo").
- O prazo de devolução é o campo já existente `devolver_ate` (padrão: fim do evento).
- Primeira execução da rotina avisa também os atrasos que já existem (são atrasos reais). Se a
  rotina falhar ou um dia for pulado (sem retry no plano gratuito), o atraso continua visível na
  tela e no contador, e o aviso sai no dia seguinte.
- Horário: 11:00 UTC (08:00 de Brasília, sem horário de verão).
- A rotina envia o push direto com a chave de serviço, reaproveitando a infraestrutura de push já
  existente (chaves VAPID e service worker). A mudança de segurança em `notifications` e
  `push_subscriptions` só acrescenta o Comercial; quem usa o Marketing não perde nada.
- Nomes de solicitantes: ignoram maiúscula, acento e espaços extras ("Joao" = "João "). Digitar um
  nome parecido mostra os existentes na busca; criar um novo exige escolher "Criar 'nome'". Migração
  junta nomes iguais por essa regra.

## Decisões minhas (o dono pode reverter)
- Aviso vai para todos com acesso ao Comercial; repete todo dia do atraso.
- Solicitante: nome obrigatório, setor e telefone opcionais.
- Extravio baixa o estoque (reversível por "Encontrado"); defeito não baixa até o descarte.
- Matriz de permissões e regras de edição acima.
- Defeito vale a partir do registro; registrar defeito nunca é bloqueado.
- Histórico só de acréscimo (sem apagar linha avulsa).
- Excluir item vira arquivar.

## Fica para o construtor
Layout exato das telas, textos, ordem de implementação, estrutura dos índices, e como migrar os
nomes antigos para solicitantes.
