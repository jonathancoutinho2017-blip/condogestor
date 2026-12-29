# Fila de desenvolvimento — CondoGestor

Itens solicitados e ainda não iniciados, em ordem de prioridade. Cada item só sai da fila quando entra em desenvolvimento; ao concluir, é registrado em `RETOMADA.md`.

## Item 1 — Pagamentos via Pix e boleto (taxa condominial e reservas)

- **Status:** **Fase 1 concluída em 22/12/2026** (Pix estático + baixa manual, sem custo), **Fase 1.1 em 23/12**, **Fase 1.2 em 24/12/2026** (multa e juros por atraso configuráveis) e **Fase 1.3 em 24/12/2026** (avisos automáticos de cobrança por push). **Fase 2 em fila** (boleto registrado + Pix automático) — aguarda contratação de PSP/banco e credenciais.
- **Solicitado em:** 21/12/2026
- **Fase 1 entregue em:** 22/12/2026 (ver `RETOMADA.md`, item 23)
- **Fase 1.1 entregue em:** 23/12/2026 (ver `RETOMADA.md`, item 24)
- **Fase 1.2 entregue em:** 24/12/2026 (ver `RETOMADA.md`, item 25)
- **Fase 1.3 entregue em:** 24/12/2026 (ver `RETOMADA.md`, item 26)
- **Prioridade:** alta (impacta receita e inadimplência)
- **Resumo da solicitação:** implementar pagamento via Pix e boleto dentro do app. O administrador cadastra os dados da conta que receberá os pagamentos da taxa de condomínio e das áreas reservadas. O morador pode pagar a taxa da área reservada à vista ou junto com a taxa mensal do condomínio. O síndico fiscaliza os pagamentos.

### Escopo funcional

1. **Configuração da conta recebedora (administrador)**
   - Por condomínio, em Administração: dados do beneficiário (nome, CPF/CNPJ), chave Pix (tipo e chave), cidade do recebedor e dados bancários/beneficiário para boleto.
   - Definição do valor da taxa condominial (valor padrão do condomínio com possibilidade de exceção por unidade) e do dia de vencimento mensal.
   - Apenas o superusuário altera esses dados; toda alteração gera registro de auditoria.
   - Credenciais/tokens do provedor de pagamentos ficam somente no servidor (variáveis de ambiente), nunca no frontend, no estado público nem no backup do condomínio.

2. **Taxa condominial**
   - Geração mensal de cobranças por unidade/competência, com vencimento configurado.
   - Cada cobrança oferece Pix (QR Code e copia e cola) e boleto (linha digitável e PDF) quando o provedor estiver integrado.
   - Status: pendente, pago, vencido, cancelado; registro de data/hora e forma de pagamento.

3. **Reservas de áreas**
   - Com a cobrança de reservas ativa, o morador escolhe no momento da reserva:
     - **Pagar à vista agora** — gera cobrança imediata (Pix/boleto) vinculada à reserva;
     - **Juntar com a taxa mensal** — a valor da reserva entra na próxima cobrança condominial da unidade, sem cobrança duplicada.
   - A escolha fica visível na reserva; a reserva só é marcada como paga após confirmação (automática ou manual).
   - Cálculo do valor continua usando os valores por área já configurados em Administração (`settings/config`).

4. **Pagamento pelo morador**
   - Tela “Pagamentos” (ou seção em Financeiro) com as cobranças da sua unidade: em aberto, pagas e vencidas.
   - Pix: QR Code + copia e cola; boleto: linha digitável + download do PDF; instruções claras de que a baixa pode ser automática (webhook) ou manual (síndico/admin).
   - Histórico de pagamentos e comprovantes/identificadores.

5. **Fiscalização pelo síndico**
   - Painel de acompanhamento por condomínio: total emitido, recebido, pendente e vencido; filtros por unidade, competência, tipo (taxa/reserva), status e forma de pagamento.
   - Detalhe da cobrança com trilha (criada, paga, confirmada por quem e quando).
   - Confirmação manual de pagamento (Pix recebido na conta) com observação opcional e registro na auditoria.
   - Exportação da relação de pagamentos (PDF/Excel) reaproveitando o padrão atual de exportação.
   - Síndico visualiza e fiscaliza; não altera a conta recebedora (exclusivo do administrador).

6. **Integração com o Financeiro**
   - Pagamento confirmado entra como recebimento/receita e reduz a inadimplência exibida no Financeiro e nos dashboards.
   - Reserva paga atualiza `pagamentoStatus` da reserva; cobrança mensal paga atualiza a competência da unidade.
   - Lançamentos manuais existentes continuam funcionando.

### Arquitetura proposta (ajustável na implementação)

- Novas coleções no SQLite por condomínio (`condo_id`): `payment_settings`, `charges` (cobranças) e, se necessário, `payment_events` (retornos do provedor).
- Extensão de `Reservation` com a escolha de cobrança (`avista` | `mensal`) e vínculo com a cobrança gerada; `Unit` pode receber valor específico de taxa (opcional).
- Endpoints previstos:
  - `GET/PUT /api/payments/settings` (admin);
  - `GET /api/payments/charges` (morador vê as suas; síndico/admin veem todas do condomínio);
  - `POST /api/payments/charges` e `POST /api/payments/charges/:id/confirm` (baixa manual pelo síndico/admin);
  - `POST /api/payments/webhook/:provider` (público, com validação de assinatura e idempotência);
  - geração mensal de competência (`POST /api/payments/invoices/generate` ou rotina no servidor).
- Regras de autorização e isolamento por condomínio aplicadas como nas demais rotas; respostas 403 para perfis sem permissão.

### Fases e dependências

- **Fase 1 — sem custo, sem provedor externo:** configuração da conta/chave Pix, taxa condominial, escolha à vista ou mensal nas reservas, cobranças, Pix estático (BR Code EMV gerado localmente com QR e copia e cola), baixa manual pelo síndico, painel de fiscalização, integração financeira, auditoria e testes. **Fase 1.1 (23/12):** trilha/histórico da cobrança em Detalhes, comprovante de pagamento em PDF, vencimento mensal em dia útil (sábado/domingo → segunda-feira) e notificação push por unidade (melhor esforço) para moradores ativos. **Fase 1.2 (24/12):** multa única (0–20%) e juros simples ao mês (0–20% a.m., base 30) com carência (0–30 dias) configuráveis pelo administrador, aplicados somente a cobranças pendentes vencidas, refletidos no Pix, na confirmação (com opção de dispensar), no comprovante, nas exportações e nos totais do Financeiro/Dashboard. **Fase 1.3 (24/12):** régua de avisos automáticos de cobrança por push (sem custo) — o administrador liga os avisos e define a antecedência do lembrete (0–15 dias, padrão 3); o servidor envia um lembrete único até a antecedência (ou no dia do vencimento) e um aviso único de atraso com o total atualizado e a composição de multa e juros, somente para cobranças pendentes e moradores ativos da unidade inscritos em push (melhor esforço); cada cobrança registra os avisos processados (`Charge.avisos`) exibidos em Detalhes; execução automática ao iniciar (60 s) e a cada 6 h, além do botão "Executar avisos agora" (`POST /api/payments/avisos/executar`, só admin, auditado).
- **Fase 2 — com provedor de pagamentos (PSP):** boleto registrado (linha digitável + PDF), Pix dinâmico com baixa automática por webhook, conciliação e reembolso/cancelamento. **Depende de contratação e credenciais de um PSP/banco** (ex.: Asaas, Mercado Pago, Efí, Iugu ou banco com API de cobrança); pode ter custo por boleto/Pix e exige definição de qual conta/ambiente usar. Sem provedor não existe boleto válido; por isso o boleto fica na Fase 2, enquanto o Pix estático e a fiscalização já funcionam na Fase 1.

### Critérios de aceite

- [x] Administrador cadastra e edita conta recebedora, chave Pix, valor/dia da taxa condominial; morador, síndico, porteiro e prestador recebem 403.
- [x] Alterações de configuração e confirmações manuais ficam na auditoria.
- [x] Cobrança mensal é gerada por unidade/competência e aparece para o morador correto.
- [x] Reserva permite escolher “à vista” ou “junto com a mensal”; a opção “mensal” entra na próxima cobrança da unidade e não gera cobrança duplicada.
- [x] Pix estático (QR + copia e cola) é gerado com os dados da conta cadastrada e validado em teste.
- [x] Síndico confirma pagamento manualmente e o status muda para pago; Financeiro e inadimplência refletem o recebimento.
- [x] Painel de fiscalização mostra totais e filtros por unidade, competência, tipo e status.
- [x] Administrador configura multa, juros ao mês e carência por atraso; valores fora dos limites são rejeitados e a regra fica auditada.
- [x] Cobrança pendente vencida tem multa/juros calculados no Pix, no detalhe, na confirmação (aplicando ou dispensando), no comprovante, nas exportações e nos totais do Financeiro/Dashboard; paga mantém o valor efetivamente recebido.
- [x] Administrador ativa os avisos automáticos e define a antecedência (0–15 dias, validada e auditada); cobranças pendentes elegíveis recebem no máximo um lembrete e um aviso de atraso, com total atualizado e registro em Detalhes; execução idempotente, manual e auditada, restrita ao admin.
- [ ] Com PSP integrado (Fase 2): boleto e Pix dinâmico são emitidos, webhook validado e idempotente confirma a baixa automaticamente.
- [x] Isolamento entre condomínios validado (cobrança de c-1 não aparece em c-2).
- [x] Testes automatizados de integração e unidade cobrindo permissões, escolha da reserva, baixa manual, encargos por atraso, avisos automáticos e totais; CI verde. *(Fase 1/1.1/1.2/1.3: 12 testes de integração de pagamentos, 4 unitários de Pix e 6 unitários de regras de pagamento — 37 testes no total; o teste de webhook entra com a Fase 2.)*

### Decisões tomadas na Fase 1 (22/12/2026)

- Configuração de pagamentos fica em `settings/config` (estendida), não em coleção separada; `charges` é a nova coleção. O CRUD genérico não pode alterar `settings` nem `charges` (validação dedicada nas rotas de pagamentos).
- Status armazenado da cobrança: `pendente | pago | cancelado`; `vencido` é derivado da data de vencimento (`situacaoCobranca`).
- Geração mensal: `POST /api/payments/charges/generate` com `{ competencia }`; ignora unidades que já têm cobrança mensal não cancelada na competência; reservas com `cobrancaModo: 'mensal'` entram na cobrança da unidade e recebem `cobrancaId`.
- Cobrança à vista da reserva: `POST /api/payments/reservations/:id/charge`; idempotente (retorna a existente com `existente: true`); vencimento em até 3 dias (ou na data da reserva, se antes).
- Baixa manual: `POST /api/payments/charges/:id/confirm` com `{ formaPagamento?, observacao? }` (síndico/admin); quita a reserva vinculada e registra auditoria. Cancelamento: `POST /api/payments/charges/:id/cancel` desvincula reservas e libera nova cobrança.
- Pix: BR Code EMV estático gerado no servidor (`src/pix.ts`) com CRC16-CCITT-FALSE, valor, recebedor, cidade e chave normalizada por tipo; chave é dado cadastral do condomínio, não credencial de provedor.
- Preferências de reserva do morador (cobrança à vista ou mensal) são decididas no app; o servidor força `status: 'pendente'` e `pagamentoStatus: 'pendente'` em reservas criadas por morador e só permite ao morador cancelar a própria reserva.
- A Fase 2 continua bloqueada até a definição do PSP/banco e das credenciais (somente em variáveis de ambiente do servidor).

### Decisões tomadas na Fase 1.2 (24/12/2026)

- Regras em `settings/config`: `multaAtrasoPercentual` (0–20, padrão 0), `jurosAtrasoPercentualMes` (0–20, padrão 0) e `carenciaAtrasoDias` (inteiro 0–30, padrão 0). Somente o administrador altera (`PUT /api/payments/settings`), com auditoria da regra.
- Cálculo puro em `src/utils.ts` (`encargosCobranca`): só cobrança `pendente` com `diasAtraso > 0` gera encargos; `diasCobrados = max(0, diasAtraso − carência)`; multa única = valor original × % (aplicada quando há ao menos 1 dia cobrado); juros simples = valor original × % mensal × diasCobrados ÷ 30; arredondamento ao centavo; total = original + multa + juros.
- `GET /api/payments/charges/:id/pix` usa o total atualizado no BR Code e devolve `valorOriginal` e `encargos`; `confirm` recalcula na data da confirmação, aplica por padrão e aceita `aplicarEncargos: false` (baixa só o original), gravando `valorPago`, `multaAplicada` e `jurosAplicados`. Cobranças pagas antes da Fase 1.2 usam `valorPago ?? valor`.
- Financeiro/Dashboard e exportações usam `valorAtualCobranca` (pago = recebido; pendente/vencido = original + encargos vigentes; cancelado = original). A multa e os juros não alteram o valor original armazenado nem a reserva vinculada.

### Decisões tomadas na Fase 1.3 (24/12/2026)

- Avisos em `settings/config`: `avisosCobrancaAtivos` (padrão `false`) e `diasAntecedenciaAviso` (inteiro 0–15, padrão 3; 0 desliga o lembrete e mantém o aviso de atraso). Somente o administrador altera (`PUT /api/payments/settings`), com auditoria do estado dos avisos.
- Régua pura em `src/avisos.ts`: `planejarAvisosCobranca` considera apenas cobranças `pendente`; lembrete quando `0 ≤ diasAteVencimento ≤ antecedência` (ou só no dia, com antecedência 0) e aviso de atraso quando `diasAteVencimento < 0`; não repete tipo já registrado em `Charge.avisos`. A mensagem de atraso usa `encargosCobranca` na data da execução (total + composição original/multa/juros).
- Execução no servidor (`executarAvisosCobranca`): só roda com recebimento e avisos ativos; envia pela infraestrutura push existente apenas aos moradores ativos da unidade (`assinaturasDaUnidade`), em melhor esforço (falha de envio não bloqueia nem desfaz o registro); grava o aviso com `destinatarios` (0 quando não há inscrições), garantindo idempotência mesmo sem inscritos. Rotina automática ao iniciar (60 s) e a cada 6 h para todos os condomínios (timers `unref()`); `POST /api/payments/avisos/executar` exclusivo do admin executa sob demanda e audita o resumo. Sem custo e sem dependência de PSP.

### Pontos em aberto para a Fase 2

- Qual provedor/banco será usado para boleto e Pix dinâmico (e quem absorve as tarifas).
- Cancelamento de reserva já paga e eventuais regras de devolução de encargos (definir regras de negócio).
- Se o boleto será emitido por competência individual ou agrupando taxa + reservas da mesma unidade.
- Necessidade de notificação por e-mail (serviço pago/SMTP) além da push por unidade já entregue (Fase 1.1 e avisos automáticos de cobrança na Fase 1.3).
- Quem pode dar baixa manual além do síndico (administrador também? — na Fase 1 já está síndico e administrador).

### Fora de escopo desta entrega

Cartão de crédito, débito automático, split de pagamento entre condomínio e prestadores, nota fiscal automática, folha de pagamento e conciliação bancária CNAB.

## Item 2 — ID próprio do morador para retirada de encomendas e fim do registro manual de entrada e saída

- **Status:** **Entregue em 29/12/2026** (ver `RETOMADA.md`, item 31). ID próprio do morador com leitura por câmera/leitor ou digitação, retirada de encomendas por ID sem assinatura e remoção do registro manual de entrada e saída da portaria, preservando o cadastro de veículos. O controle de acesso com câmeras/leitura de placas permanece como evolução futura.
- **Solicitado em:** 28/12/2026
- **Entregue em:** 29/12/2026
- **Prioridade:** alta (solicitado diretamente pelo usuário)
- **Resumo da solicitação:**
  1. Cada morador deve ter um **ID próprio**, que possa ser escaneado na portaria na entrega/retirada de uma encomenda, para que o morador não perca tempo assinando na portaria.
  2. **Retirar da portaria o registro manual de entrada e saída.** Esse controle de acesso deve ficar guardado para possível implementação futura junto com outros componentes — por exemplo, câmeras de segurança com leitura de placas —, o que por ora foge do objetivo atual.
  3. **Não retirar o cadastro de veículos:** o sistema de cadastro de veículos dos moradores e visitantes permanece.

### Escopo funcional

1. **ID do morador**
   - Cada morador ativo tem um identificador próprio, único por condomínio e estável (não muda a cada login), gerado no cadastro/sempre que o usuário ainda não tiver um.
   - O ID é exibido no app do morador (ex.: “Minha conta” ou tela própria) em formato legível por leitor/câmera (QR Code ou código de barras) e também em texto para digitação manual na portaria.
   - O código não deve expor dados pessoais (sem e-mail, CPF, telefone ou senha) e é sempre validado no servidor, que confere condomínio, vínculo do morador, unidade e se o cadastro está ativo.
   - Morador inativo, excluído ou de outro condomínio não pode usar o ID para retirada.

2. **Retirada de encomenda por leitura do ID**
   - Na tela de Encomendas (portaria/gestão), o operador lê o ID do morador (câmera/leitor ou digitando o código) e o sistema mostra as encomendas aguardando retirada vinculadas àquele morador/unidade.
   - O operador seleciona a encomenda e confirma a retirada usando o ID, sem exigir a assinatura desenhada na tela; a retirada fica registrada com data/hora, operador, morador identificado e encomenda.
   - A assinatura digital e o nome do retirante hoje existentes permanecem apenas se definido nas regras abaixo (como alternativa quando o morador não puder apresentar o ID, por exemplo).
   - Bloquear e auditar tentativas com ID inválido, de outro condomínio, de morador inativo, de encomenda já retirada ou de encomenda de outra unidade; manter limite de tentativas.
   - Registrar a retirada na auditoria e manter as notificações/atualização de status já existentes (“retirado”).

3. **Remoção do registro manual de entrada e saída da portaria**
   - Mapeamento atual (a confirmar na implementação): tela **Movimentações** (`MovimentacoesPage`), cartões “Entradas hoje” e “Saídas hoje” e lista “Últimas movimentações” no Painel da portaria, indicadores de entradas/saídas no Dashboard e no Admin, botões “Entrada”/“Saída” em Veículos (que gravam `movements`) e a criação de `Movement` na validação de convite QR (`POST /api/invites/validate`).
   - Retirar da portaria o registro manual de entrada e saída (UI, ações e indicadores correspondentes), preservando os demais fluxos de portaria que não sejam esse registro, conforme decisão registrada nos pontos em aberto.
   - **Preservar o cadastro de veículos** (tela “Veículos e garagem”, coleção `vehicles`, cadastro/consulta por placa, modelo, cor, unidade e vaga); no máximo remover os botões manuais de “Entrada”/“Saída” e a menção a controle de acesso por placa, sem tirar o cadastro.
   - Manter o controle de acesso com entrada/saída (incluindo leitura automática de placas por câmeras de segurança) como **evolução futura fora do escopo atual**, documentado na fila/retomada para retomada junto com hardware e integrações externas.

### Arquitetura proposta (ajustável na implementação)

- ID do morador: campo único por condomínio no usuário (ex.: `users.codigoMorador`) ou coleção dedicada, com índice único `(condo_id, codigo)`; geração local, sem custo e sem serviço externo.
- QR/código de barras gerado localmente no frontend (reaproveitando o componente de QR já existente ou biblioteca local sem custo) e lido por câmera do dispositivo ou leitor; alternativa de digitação do código.
- Endpoint dedicado de retirada por ID (ex.: `POST /api/packages/pickup` ou `POST /api/packages/:id/pickup-by-resident-id`) com validação no servidor, autorização para portaria/síndico/admin, limite de tentativas e auditoria; a validação de convite QR atual pode servir de referência.
- Remoção da UI e das rotas/indicadores de movimentação manual; decidir o destino do histórico já gravado em `movements` antes de alterar o banco.

### Decisões tomadas na implementação (29/12/2026)

- **Formato do ID:** código alfanumérico curto `XXXX-XXXX` (8 símbolos de `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, sem I/L/O/0/1, cerca de 40 bits), aleatório, estável e único por condomínio (`users.codigo_morador` com índice único parcial), sem dados pessoais embutidos. O QR Code pessoal carrega `CONDOGESTOR:MORADOR:V1:XXXX-XXXX` e é gerado localmente no app; a portaria aceita o QR completo ou o código digitado (com/sem hífen, espaços ou minúsculas).
- **Leitura por câmera:** `jsQR` + `getUserMedia` processam o QR localmente no navegador (disponível em HTTPS ou localhost) e também no APK, que declara a permissão `CAMERA` no `AndroidManifest.xml` (solicitada em tempo de execução pelo WebView do Capacitor). Leitores que digitam o código e a digitação manual continuam funcionando como alternativa.
- **Quem pode retirar com o ID:** o ID identifica o morador ativo e a unidade dele; qualquer encomenda `aguardando` da unidade pode ser confirmada com o ID (morador, dependente ou pessoa autorizada que esteja com o ID). Cada consulta e retirada registra o morador identificado e o operador.
- **Assinatura e retirante:** a retirada por ID **não exige assinatura desenhada** nem nome digitado; grava data/hora, operador, morador identificado e `retiradaVia: 'id-morador'`. A retirada sem ID continua disponível como alternativa (“Sem ID”), com nome ou assinatura desenhada, registrando `retiradaVia: 'nome'` ou `'assinatura'`.
- **Itens removidos do registro manual de entrada e saída:** tela e rota “Movimentações” (`MovimentacoesPage`), cartões “Entradas hoje”/“Saídas hoje” e lista “Últimas movimentações” do painel da portaria, indicadores de entradas/saídas e “Movimentações de hoje”/“Últimas movimentações” do Dashboard, “Validações QR” e textos de movimentações em Segurança/Admin, botões “Entrada”/“Saída” em Veículos e a criação automática de `Movement` em `POST /api/invites/validate`. A criação manual de movimentações foi bloqueada no servidor (403 para todos os perfis); o histórico já gravado na coleção `movements` foi mantido no banco, sem novas gravações.
- **Cadastro de veículos:** preservado com CRUD completo (placa, modelo, cor, unidade, tipo e vaga), agora somente como cadastro, sem botões de entrada/saída e sem menção a controle de acesso por placa.
- **Câmeras/leitura de placas:** o controle de acesso com câmeras e OCR de placas fica registrado como evolução futura sem prazo, fora do objetivo atual (ver `README.md` e `RETOMADA.md`).

### Critérios de aceite

- [x] Cada morador ativo possui um ID próprio, único por condomínio, exibido no app e validado no servidor, sem dados pessoais embutidos.
- [x] A portaria lê o ID do morador e confirma a retirada da encomenda sem exigir assinatura desenhada (ou com assinatura opcional, conforme regra definida).
- [x] Tentativas com ID inválido, de outro condomínio, de morador inativo ou de encomenda já retirada/ de outra unidade são bloqueadas e auditadas.
- [x] O registro manual de entrada e saída sai da portaria (UI, ações e indicadores definidos), sem afetar o cadastro de veículos.
- [x] O cadastro de veículos continua funcionando para cadastrar, consultar, editar e excluir veículos.
- [x] O controle de acesso com câmeras/leitura de placas permanece documentado como evolução futura, fora desta entrega.
- [x] Testes automatizados, documentação, relatório/slides e APK atualizados ao concluir.
