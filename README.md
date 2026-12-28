# CondoGestor

[![CI](https://github.com/jonathancoutinho2017-blip/condogestor/actions/workflows/ci.yml/badge.svg)](https://github.com/jonathancoutinho2017-blip/condogestor/actions/workflows/ci.yml)

Aplicativo de gestão condominial full-stack: **React + TypeScript + Vite + Tailwind** no frontend e **Node + Express + SQLite + JWT** no backend.

## Como executar

```bash
npm install
npm run dev      # sobe a API (3001) e o frontend (5173) juntos
npm run build    # checagem de tipos + build de produção
```

Acesse **http://localhost:5173**.

### Acesso público (Render)

**URL:** `https://condogestor-50gm.onrender.com/` · **Chave:** `CondoGestor-2026-MC` · senhas dos perfis: `123456`.

O deploy usa `render.yaml` com Node 22.16 e `NPM_CONFIG_PRODUCTION=false` (necessário para instalar `vite`/`typescript` durante o build). O serviço é gratuito e dorme com inatividade: o primeiro acesso pode levar ~1 minuto.

### Acesso local (desenvolvimento)

Foi iniciado um túnel rápido do Cloudflare apontando para o frontend:

- **URL pública:** `https://connectors-applications-internal-progressive.trycloudflare.com`
- **Chave de acesso:** `CondoGestor-2026-MC`

A chave é exigida antes do login (`/api/config`, `/api/verify-key` e header `x-demo-key`); fica salva apenas na sessão do navegador. Para subir novamente:

```powershell
& 'C:\Users\user\AppData\Local\Temp\opencode\cloudflared.exe' tunnel --no-autoupdate --url http://localhost:5173
```

> Túnel rápido é temporário: o endereço muda a cada reinício e só funciona enquanto o computador estiver ligado com o `npm run dev` rodando. Não compartilhe a URL/chave publicamente; para uso permanente, configure um túnel nomeado com conta Cloudflare ou hospede a aplicação.

Se quiser rodar apenas uma parte:

```bash
npm run dev:api   # API em http://localhost:3001
npm run dev:web   # frontend em http://localhost:5173 (usa proxy /api -> 3001)
```

> No PowerShell desta máquina pode ser necessário atualizar o `Path` antes dos comandos npm:
> `$env:Path = [System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')`

## Perfis de demonstração

Senha para todas as contas: **123456**.

| Perfil | E-mail | Painel |
| --- | --- | --- |
| Síndico | `sindico@condominio.com.br` | Financeiro, ocorrências, reservas, comunicados e indicadores |
| Morador (proprietário) | `carlos@email.com` | Comunicados, encomendas, reservas, convites e votações patrimoniais |
| Morador (inquilino) | `juliana@email.com` | Permissões de inquilino |
| Porteiro | `porteiro@condominio.com.br` | Entradas, saídas, visitantes, entregas, emergências e offline |
| Prestador | `ricardo@eletricaluz.com.br` | Serviços atribuídos, agenda e ordens de serviço |
| Administrador | `admin@condogestor.com.br` | Condomínios, usuários, permissões e configurações |

## Backend

- **Banco:** SQLite nativo do Node (`node:sqlite`), arquivo em `data/condogestor.db`, criado e populado automaticamente na primeira execução.
- **Autenticação:** senhas com hash bcrypt e token JWT (12h). O frontend guarda o token e o revalida em `/api/me` ao recarregar.
- **API:** `GET /api/health`, `GET /api/config`, `GET /api/verify-key`, `POST /api/auth/login`, `POST /api/auth/recover`, `POST /api/auth/logout`, `POST /api/auth/2fa/verify`, `GET /api/me`, `POST /api/me/password`, `GET/POST /api/me/recovery-codes`, `POST /api/me/2fa/setup`, `POST /api/me/2fa/enable`, `POST /api/me/2fa/disable`, `GET /api/me/security`, `POST /api/me/sessions/revoke-others`, `POST /api/me/sessions/:jti/revoke`, `GET /api/me/data`, `DELETE /api/me/data`, `POST /api/users/:id/reset-password`, `GET /api/admin/backup`, `POST /api/admin/restore`, `GET/PUT /api/payments/settings`, `POST /api/payments/charges/generate`, `POST /api/payments/reservations/:id/charge`, `GET /api/payments/charges`, `POST /api/payments/charges/:id/confirm`, `POST /api/payments/charges/:id/cancel`, `GET /api/payments/charges/:id/pix`, `GET /api/state`, `POST /api/invites/validate`, `POST /api/:collection`, `PATCH /api/:collection/:id`, `DELETE /api/:collection/:id`, `POST /api/audit`.
- **Permissões:** middleware por perfil e coleção (ex.: morador cria ocorrência, mas não lança despesa; prestador atualiza apenas ordens de serviço; síndico/admin gerenciam cadastros).
- **Validação de QR no servidor:** `POST /api/invites/validate` confere token, validade, cancelamento e limite de usos antes de liberar a entrada e registrar a movimentação. O frontend não decide mais a autorização sozinho.
- **Proteção contra força bruta:** até 5 tentativas de login e 5 de recuperação de senha por e-mail/IP, 12 validações de QR por IP (além de 5 tentativas por token) e 10 gerações de códigos de recuperação por usuário, todas a cada 15 minutos; respostas `429`.
- **Sessões controladas:** cada login (ou confirmação de 2FA) gera um `jti` registrado na tabela `sessions` com data de criação, IP, user-agent e último acesso (atualizado no máximo uma vez por minuto); `POST /api/auth/logout` revoga o token, que passa a ser recusado com `401`.
- **Verificação em duas etapas (2FA):** TOTP por aplicativo autenticador. `POST /api/me/2fa/setup` gera o segredo/QR, `enable`/`disable` confirmam com um código, e o login passa a exigir `POST /api/auth/2fa/verify` com token temporário de 5 minutos. A tela "Segurança e auditoria" gerencia a ativação.
- **Auditoria:** todas as mutações, tentativas falhas de QR e ações relevantes são registradas no servidor; moradores não recebem o log.
- **Backup automático:** cópia diária do SQLite em `data/backups/`, mantendo os 7 arquivos mais recentes.
- **Cabeçalhos de segurança:** `X-Content-Type-Options`, `X-Frame-Options` e `Referrer-Policy`.
- **Anexos reais:** fotos em ocorrências e ordens de serviço, assinatura digital desenhada na retirada de encomendas, arquivos da biblioteca de documentos e anexos do chat são convertidos em data URL, validados no servidor com regras puras em `src/anexos.ts` (perfil por destino, tipo, prefixo e limite de 5 MB) e salvos na coleção `attachments` do SQLite. O `/api/state` entrega cada anexo somente aos perfis autorizados (documentos pelos perfis de `acesso`; anexos de mensagens pelo remetente, destinatário ou admin; fotos e assinaturas pelos perfis operacionais de cada destino).
- **Documentos e chat com arquivos reais (27/12/2026):** na biblioteca, o envio exige um arquivo real (PDF, imagem, texto/CSV ou Office, até 5 MB), calcula o tamanho em bytes, vincula o anexo ao documento (`anexoId`) e o botão “Baixar” entrega o conteúdo; documentos de exemplo antigos continuam listados como “Exemplo”, sem arquivo para baixar. No chat, o botão “Anexar” envia arquivos junto com a mensagem (inclusive só anexo), com barra de anexo removível, pré-visualização de imagens e cartão com extensão, tamanho e download para os demais tipos.
- **Notificações push de rotina (27/12/2026):** regras puras em `src/notificacoes.ts` (`assinaturasDoPublico` e `planejarNotificacoesRotina`) definem público, título, mensagem e rota de cada aviso — encomenda `aguardando` sem retirada avisa os moradores ativos da unidade; solicitação de reserva de morador avisa síndico e admin, confirmação e cancelamento pela gestão avisam a unidade e cancelamento pelo morador avisa a gestão; ocorrência nova avisa os gestores e mudanças de status ou resposta avisam os moradores da unidade (“em andamento”, “resolvida”, “reaberta” ou “atualizada”). O autor da ação é sempre excluído pelo `usuarioId`, perfis inativos não recebem, unidades são normalizadas no formato `A-203` e a entrega é feita em melhor esforço após o `POST`/`PATCH` genérico. `GET /api/push/status` informa se o usuário está inscrito no condomínio ativo, o toggle em Configurações reflete esse estado real (selo “Push ativo/inativo” e botão de teste só quando ativo), a exclusão de conta (LGPD e Administração) remove as inscrições e o service worker (cache `condogestor-v3`) converte rotas como `/encomendas` em `/#/encomendas` ao abrir a notificação.
- **Relatórios exportáveis:** PDF financeiro e de auditoria (jsPDF + autoTable) e planilhas Excel de despesas e reservas (SheetJS), gerados no navegador para síndico/admin, com registro na auditoria.
- **IA local (gratuita):** classificação sugerida de ocorrências (categoria, prioridade e confiança), resumo automático de finanças e auditoria e detecção de problemas recorrentes. Tudo roda no navegador, sem API paga, sem envio de dados e com revisão humana obrigatória.
- **Múltiplos condomínios:** registros isolados por `condo_id` no banco; o administrador alterna o contexto entre os condomínios na tela de administração, e a API honra o cabeçalho `x-condo-id` somente para administradores.
- **Usuários reais por condomínio:** o administrador cria contas (nome, e-mail, perfil, condomínio e senha inicial), ativa/desativa ou exclui usuários; contas inativas não conseguem entrar. Senhas são armazenadas com bcrypt.
- **Troca de senha:** qualquer perfil acessa “Minha conta” e altera sua senha informando a atual; outras sessões do usuário são revogadas automaticamente.
- **Recuperação de senha sem e-mail (28/12/2026):** o botão “Esqueci minha senha” na tela de login abre um fluxo real de redefinição com **códigos de recuperação de uso único**. Em “Minha conta”, o usuário confirma a senha atual e gera um lote de 8 códigos no formato `XXXXX-XXXXX` (10 caracteres de um alfabeto sem caracteres ambíguos, cerca de 50 bits cada), exibidos uma única vez; o servidor guarda apenas hashes SHA-256 na tabela `recovery_codes` (`GET/POST /api/me/recovery-codes`). Na tela de login, `POST /api/auth/recover` valida e-mail, código e nova senha (mínimo de 6 caracteres), troca a senha, descarta todos os códigos do lote, revoga todas as sessões do usuário e registra a ação na auditoria; tentativas inválidas são limitadas e auditadas, e o login com 2FA continua exigindo o aplicativo autenticador. Gerar um novo lote invalida os códigos anteriores; restaurar backup invalida os códigos dos usuários restaurados; excluir a conta (LGPD ou Administração) remove os códigos. Para quem não tem códigos, o administrador pode **Redefinir senha** em Administração (`POST /api/users/:id/reset-password`, só admin): gera uma senha temporária de 10 caracteres exibida uma única vez, revoga as sessões, invalida os códigos de recuperação e audita; o próprio administrador altera a própria senha em “Minha conta”. A recuperação por e-mail segue opcional e depende de serviço de envio (SMTP pago).
- **Sessões ativas e histórico de segurança (28/12/2026):** em “Minha conta”, o cartão **Sessões ativas** lista os acessos válidos das últimas 12 horas (o atual primeiro, com selo “Este dispositivo”), mostrando dispositivo identificado sem bibliotecas externas (`src/sessoes.ts`: “Chrome no Windows”, “Safari no iOS”, “Aplicativo no Android” etc.), IP, entrada, último acesso e expiração. O usuário encerra uma sessão individual (`POST /api/me/sessions/:jti/revoke`), que invalida o token na hora, ou todas as outras (`POST /api/me/sessions/revoke-others`, mantendo a atual, idempotente); a sessão atual só é encerrada por “Sair”, e um usuário nunca revoga sessão de outro (404). O cartão **Histórico de segurança** mostra os 20 eventos mais recentes (`GET /api/me/security`): login, login com 2FA, saída, sessões encerradas, senha alterada, códigos de recuperação gerados, senha redefinida por código ou pelo administrador e tentativa de recuperação falhou; eventos ficam na tabela `security_events` (máximo de 100 por usuário) e também entram na exportação LGPD. O `trust proxy` do Express usa o IP real atrás do proxy do Render.
- **Notificações push reais:** Web Push com chaves VAPID persistidas no banco, inscrição pelo navegador e service worker que exibe e abre notificações. Comunicados e emergências disparam avisos para o condomínio; encomendas, reservas, ocorrências e cobranças seguem as regras de público e exclusão do autor descritas acima; há botão de teste em Configurações quando o push está ativo e `GET /api/push/status` mantém o toggle sincronizado com a inscrição real.
- **LGPD avançada:** em “Minha conta”, o usuário exporta seus dados em JSON (`GET /api/me/data`, incluindo o histórico `eventosSeguranca`, sem hashes de senha) ou solicita a exclusão (`DELETE /api/me/data`), que desativa a conta, revoga sessões, remove inscrições push, códigos de recuperação e eventos de segurança e registra a solicitação na auditoria.
- **Backup e restauração do condomínio:** em Administração, o superusuário baixa um JSON com todos os registros e contas do condomínio ativo (`GET /api/admin/backup`) e pode restaurá-lo depois (`POST /api/admin/restore`). A restauração roda em transação, valida coleções e registros antes de alterar dados, substitui apenas as coleções presentes no arquivo, reativa contas desativadas e registra a ação na auditoria. Útil para recuperar o banco após reinícios do plano gratuito do Render.
- **Pagamentos — Fase 1 (sem custo, Pix estático):** o administrador cadastra por condomínio, em Administração, o recebedor (nome, CPF/CNPJ, cidade), o tipo e a chave Pix, a taxa condominial, o dia de vencimento e os valores por área (`GET/PUT /api/payments/settings`, só admin, auditado). O síndico gera as cobranças mensais por unidade/competência (`POST /api/payments/charges/generate`, idempotente, incluindo reservas marcadas como "junto com a taxa mensal" e respeitando exceção de taxa por unidade). O morador escolhe, na reserva, pagar à vista (cobrança Pix imediata) ou junto com a mensal; a cobrança à vista é idempotente e não duplica (`POST /api/payments/reservations/:id/charge`). O BR Code EMV do Pix (QR Code + copia e cola) é gerado no servidor com CRC16 (`src/pix.ts`) em `GET /api/payments/charges/:id/pix`. O síndico/admin fiscaliza totais e filtros na tela **Pagamentos**, confirma a baixa manualmente (`confirm`, com forma de pagamento e observação) ou cancela (`cancel`, desvinculando reservas), tudo auditado; a confirmação quita a reserva vinculada e alimenta receitas e inadimplência do Financeiro e dos dashboards. Moradores veem apenas as cobranças da própria unidade. **Melhorias da Fase 1 entregues em 23/12:** cada cobrança guarda uma **trilha/histórico** (gerada, paga ou cancelada, com autor e data/hora) exibida em **Detalhes**; cobranças pagas geram **comprovante em PDF** (`exportarComprovantePagamento`) para morador e gestor; o vencimento mensal que cai em sábado ou domingo é **prorrogado para a segunda-feira** (`vencimentoDaCompetencia` em `src/utils.ts`); e os **moradores ativos da unidade** recebem **notificação push** (melhor esforço) quando surge uma cobrança, quando o pagamento é confirmado ou quando a cobrança é cancelada (`src/notificacoes.ts`). **Multa e juros por atraso — Fase 1.2 (24/12, sem custo):** o administrador configura em Administração a multa única (0–20% sobre o valor original), os juros simples ao mês (0–20% a.m., proporcionais aos dias em atraso, base 30) e a carência em dias (0–30), persistidos em `settings/config` e auditados; `encargosCobranca` (`src/utils.ts`) calcula `multa`, `juros`, `diasAtraso`, `diasCobrados` e `total` somente para cobranças pendentes após o vencimento e a carência. O **Pix** (`GET /api/payments/charges/:id/pix`) passa a usar o total atualizado e devolve a composição; a baixa (`confirm`) aplica os encargos calculados na data da confirmação por padrão (`aplicarEncargos: false` dispensa multa/juros) e grava `valorPago`, `multaAplicada` e `jurosAplicados` para trilha, auditoria, notificação, comprovante, PDF e Excel. A tela **Pagamentos** (cartões, detalhes, Pix e confirmação com caixa de seleção) e o **Financeiro/Dashboard** exibem os totais atualizados (pago = valor recebido; pendente/vencido = valor + encargos vigentes). **Avisos automáticos de cobrança por push — Fase 1.3 (24/12, sem custo):** o administrador liga os avisos e define a antecedência do lembrete (0–15 dias; 0 desliga o lembrete e mantém o aviso de atraso) em Administração, persistidos em `settings/config` e auditados. A régua pura em `src/avisos.ts` (`planejarAvisosCobranca`) planeja, para cobranças **pendentes**, um **lembrete** até N dias antes do vencimento (inclusive no próprio dia) e um **aviso de atraso** após o vencimento, já com o total atualizado e a composição de multa e juros quando houver; cobranças pagas ou canceladas nunca são avisadas. O servidor executa a rotina ao iniciar (após 60 s) e a cada 6 horas, e o botão **Executar avisos agora** (`POST /api/payments/avisos/executar`, só admin) permite rodar sob demanda com resumo auditado. Os envios vão apenas para os moradores ativos da unidade inscritos em push (melhor esforço, sem custo), e cada cobrança registra em `Charge.avisos` no máximo um lembrete e um aviso de atraso (`tipo`, data/hora e destinatários), garantindo idempotência — sem inscrições push na unidade, o aviso fica registrado com 0 destinatários. Os avisos processados aparecem em **Detalhes** da cobrança para síndico, admin e morador. **Boleto registrado e baixa automática por Pix dinâmico (webhook) ficam para a Fase 2**, que depende de contratar um PSP/banco e guardar credenciais apenas em variáveis de ambiente do servidor.
- **Offline:** o frontend enfileira operações no `localStorage` quando não há conexão e as replaya automaticamente ao voltar (com `POST`/`PATCH`/`DELETE`).

Para produção, defina `JWT_SECRET`, `DEMO_KEY` e `PORT` por variáveis de ambiente. Sem `DEMO_KEY`, a tela de chave não aparece; com ela, todas as rotas `/api` (exceto config/verify/health) exigem o header `x-demo-key`.

## Módulos implementados

Comunicação (avisos por bloco, chat com anexos reais, enquetes, ocorrências e notificações push de rotina), reservas com controle de conflito e **cobrança opcional por área** (ligada/desligada pelo administrador, com valores configuráveis e escolha entre pagar à vista por Pix ou junto com a taxa mensal), **pagamentos** (conta recebedora e chave Pix cadastradas pelo administrador, cobranças mensais e de reservas, Pix estático com QR Code e copia e cola, painel de fiscalização e baixa manual pelo síndico), portaria com convites QR e token aleatório — com **tipo de entrada (carro, moto ou a pé) e placa do veículo** —, encomendas com assinatura digital, veículos, emergências, moradores/unidades/funcionários, documentos com arquivos reais e acesso por perfil, assembleias com quórum e atas, financeiro, manutenção e portal do prestador, inteligência de gestão, segurança/LGPD e administração.

## Versão Android (testes com a equipe)

O projeto Android foi gerado com Capacitor em `android/`. Para gerar o APK de testes:

1. Com a API rodando na rede local, descubra o IP do PC (`ipconfig`) e ajuste `VITE_API_BASE` no script `build:mobile` em `package.json` (hoje `http://192.168.0.104:3001`).
2. Gere o APK:

```powershell
$env:JAVA_HOME='C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot'
$env:ANDROID_HOME='C:\Users\user\AppData\Local\Android\Sdk'
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:Path"
npm run build:mobile
cd android
.\gradlew assembleDebug
```

3. O APK pronto para distribuição está em **`CondoGestor-debug.apk`** (cópia de `android/app/build/outputs/apk/debug/app-debug.apk`, ~4,5 MB). Compartilhe com a equipe; os aparelhos precisam estar na **mesma rede Wi‑Fi** do PC e usar a chave `CondoGestor-2026-MC` no primeiro acesso. É necessário liberar a porta 3001 no Firewall do Windows para redes privadas.
4. **Versão em nuvem (atual):** o repositório inclui `render.yaml` e o serviço já está em `https://condogestor-50gm.onrender.com/`. O APK **`CondoGestor-debug.apk`** foi recompilado com `VITE_API_BASE=https://condogestor-50gm.onrender.com` e funciona em **qualquer rede**, sem depender do PC. Para gerar novamente:
   ```powershell
   $env:VITE_API_BASE='https://condogestor-50gm.onrender.com'
   npm run build
   npx cap sync android
   cd android; .\gradlew.bat assembleDebug
   ```
   O SQLite do plano gratuito é efêmero (dados voltam ao seed ao reiniciar) — suficiente para testes; para produção, use banco gerenciado.
5. Abrir a porta 3001 diretamente na internet não é recomendado (sem TLS e com risco de exposição).
6. iOS não pode ser compilado no Windows; o projeto iOS pode ser gerado depois em um Mac com `npx cap add ios`.

## Qualidade

- `npm run build` passa com TypeScript estrito no frontend e no servidor.
- `npm test` roda **57 testes**: 9 de integração da API com banco temporário (saúde/chave, permissões por perfil, QR com limite de usos, backup restrito ao admin, restauração/isolamento entre condomínios, restauração de usuário desativado, LGPD, documento com arquivo real respeitando perfis/validações e conteúdo, e anexos de mensagens e assinaturas restritos a participantes e perfis), 12 de integração de pagamentos (configuração exclusiva do admin e auditada, geração mensal idempotente com reservas mensais, visibilidade por unidade e Pix estático válido, baixa manual com reflexo em reservas/totais/auditoria e trilha, cancelamento e recobrança, competência vencida e exceção de taxa, vencimento em fim de semana prorrogado para segunda, isolamento c-1×c-2, validação/persistência/auditoria dos encargos por atraso e encargos no Pix, baixa com e sem encargos e totais, validação/persistência/auditoria dos avisos automáticos com permissão exclusiva do admin, execução idempotente dos avisos com registro na cobrança e auditoria), 4 unitários do Pix (`tests/pix.test.ts`: CRC16, BR Code, normalização e validação), 6 unitários de regras de pagamento (`tests/pagamentos-regras.test.ts`: avisos push só para moradores ativos da unidade, vencimento em dia útil, cálculo de multa/juros após carência, valor atual por status, planejamento de lembretes e avisos de atraso com antecedência e idempotência), 4 unitários de anexos (`tests/anexos.test.ts`: perfis e tipos por destino, validação de nome/tipo/prefixo/limite de 5 MB, tamanho/formatação/extensão e visibilidade de documentos, mensagens e assinaturas por perfil), 7 de notificações (`tests/notificacoes.test.ts`: 4 unitários de públicos unidade/gestores com exclusão do autor e planejamento de encomendas, reservas e ocorrências; 3 de integração — status de push por usuário, entrega real por Web Push em endpoint HTTPS falso com payload `aes128gcm` e assinatura VAPID cobrindo todos os fluxos, autor excluído e descadastro, e limpeza da inscrição ao excluir a conta) 3 de recuperação de senha (`tests/recuperacao.test.ts`: 1 unitário de normalização, formatação e validação dos códigos; 2 de integração — geração mediante senha atual com 8 códigos únicos sem caracteres ambíguos, substituição de lotes, redefinição com código válido aceitando minúsculas e sem hífen, recusa de código de outro usuário/lote usado/entrada inválida, revogação de sessões, senha antiga recusada, descarte do lote, auditoria de geração/falha/redefinição; e redefinição pelo administrador restrita ao admin, com senha temporária de uso único, invalidação de sessões e códigos, bloqueio da autorredefinição e limite de 5 tentativas de recuperação com resposta 429), 4 de sessões ativas e histórico de segurança (`tests/sessoes.test.ts`: 1 unitário de identificação de dispositivo, formatação de IP e filtro das sessões válidas em 12 horas; 3 de integração — login em dispositivos diferentes com IP via proxy, lista com sessão atual primeiro, revogação individual com token recusado na hora, bloqueio da sessão atual, isolamento entre contas, saída e auditoria; encerramento das outras sessões idempotente e auditado; histórico com senha alterada, códigos de recuperação, redefinição pelo administrador e exportação LGPD sem hashes de senha) e 8 unitários da IA local (classificação de ocorrências, resumos financeiro/auditoria, recorrências e aviso de privacidade).
- CI no GitHub Actions (`.github/workflows/ci.yml`): a cada push na `main` e em pull requests, roda `npm ci`, `npm run build` e `npm test` no Node 22.16.
- Lighthouse: **100/100/100** em Acessibilidade, Boas Práticas e SEO na tela de login, nos dashboards e nas rotas dos cinco perfis.

## Apresentação

`Apresentacao_CondoGestor.pptx` (12 slides, 16:9) é a versão resumida para a banca: problema e resposta, como o aplicativo é usado, prints reais do síndico, do morador e da portaria, IA local, linguagem e banco de dados, ferramentas, segurança/LGPD e o balanço entre o que está pronto e o que falta. Os slides estão divididos em quatro blocos, um por apresentador. A versão completa anterior está em `Apresentacao_CondoGestor_Completa.pptx`.

`Notas_Apresentacao_CondoGestor_ABNT.docx` traz, para cada um dos 12 slides, o apresentador responsável, objetivo, fala sugerida, pontos de apoio, pergunta provável com resposta e transição. A versão completa anterior está em `Notas_Apresentacao_CondoGestor_Completa.docx`.

## Próximos passos

0. **Fase 2 dos pagamentos (`FILA_DESENVOLVIMENTO.md`, item 1):** boleto registrado (linha digitável + PDF) e Pix dinâmico com baixa automática por webhook — a Fase 1 (Pix estático + baixa manual) já está implementada; a Fase 2 depende de contratar um PSP/banco e configurar as credenciais apenas no servidor.
1. Recuperação de senha por e-mail (requer serviço de envio/SMTP pago), complementar aos códigos de recuperação e à redefinição pelo administrador já disponíveis sem custo.
2. Armazenamento de anexos em serviço de objetos (hoje fotos, assinaturas, documentos e anexos do chat ficam no SQLite como data URL, até 5 MB por arquivo).
3. Persistência das chaves VAPID em ambiente com disco permanente (o plano gratuito do Render reinicia o banco e exige nova inscrição; o backup manual do condomínio já está disponível em Administração) e fluxo formal de exclusão com prazos e comprovação.
4. Publicação nas lojas e build iOS em macOS com Xcode.
5. IA com modelo de linguagem remoto (pago): resumos mais elaborados, chatbot para o síndico e análise de atas — a ser avaliada em evolução futura, com chave apenas no servidor.
