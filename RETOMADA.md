# Nota de retomada — CondoGestor

**Estado atual (21/12/2026):** desenvolvimento pausado a pedido do usuário por instabilidade da internet. **Processos encerrados** (API e Vite parados; portas 5173 e 3001 livres) e repositório limpo no commit `d41e51f`. Aplicação full-stack validada, incluindo 2FA, anexos, APK Android, convites com tipo de entrada/placa, cobrança por reservas, exportação PDF/Excel, IA local gratuita, isolamento entre condomínios, gestão de usuários, troca de senha, notificações push, exportação/exclusão de dados (LGPD), backup/restauração do condomínio em JSON, 15 testes automatizados e CI no GitHub Actions. A função de pagamentos via Pix e boleto está na fila (`FILA_DESENVOLVIMENTO.md`, item 1), ainda não iniciada. O ambiente público continua no Render em https://condogestor-50gm.onrender.com/.

**Deploy Render concluído:** `https://condogestor-50gm.onrender.com/` está no ar. Causa das falhas anteriores: `NODE_ENV=production` fazia o `npm ci` ignorar dependências de build. Corrigido com `NPM_CONFIG_PRODUCTION=false` + Node 22.16 no `render.yaml`. APK recompilado com a URL pública e validado: chave → login → dashboard, sem erros.

**Estado do código:** cobrança por reservas implementada: configuração `settings/config` com `cobrancaReservas` e valores por área, ligador/desligador e editor de valores em Administração, valores e status de pagamento nos cartões de reserva e botão "Registrar pagamento" para morador/síndico/admin. Corrigido o acesso do morador ao pagamento e, no deploy, um seed parcial que deixava o banco do Render sem usuários (cada coleção e a tabela de usuários agora são semeadas independentemente). Login público voltou a funcionar e o fluxo de cobrança foi validado na API pública. Relatório ABNT em `Relatorio_Desenvolvimento_CondoGestor_ABNT.docx`.

**Chave de acesso:** `CondoGestor-2026-MC` · **Senhas dos perfis:** `123456` (e-mails no README).

**Túnel público:** a rede atual bloqueia o Cloudflare Tunnel (handshake TLS em 7844 expira) e também o localtunnel. O acesso pela internet está indisponível até a rede mudar ou ser configurado um túnel nomeado/proxy. O acesso local (`http://localhost:5173` e `http://<ip-da-rede>:5173`) funciona normalmente.

## Executar

```powershell
cd "C:\Users\user\Documents\Projeto Padrão\condogestor"
$env:Path = [System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')
& 'C:\Program Files\nodejs\npm.cmd' run dev
```

`npm run dev` sobe API (3001) e frontend (5173) juntos via `concurrently`. Acesse http://localhost:5173.

Para subir com a chave de acesso e o JWT de produção (necessário para o túnel público):

```powershell
$env:DEMO_KEY='CondoGestor-2026-MC'
$env:JWT_SECRET='cg-prod-8f3a91c7d6e24b0f9a5c7e2d'
& 'C:\Program Files\nodejs\npm.cmd' run dev
```

Depois, em outro terminal, o túnel:

```powershell
& 'C:\Users\user\AppData\Local\Temp\opencode\cloudflared.exe' tunnel --no-autoupdate --url http://localhost:5173
```

Logins: senha **123456**; e-mails no `README.md`.

## O que foi feito nesta retomada

1. **Auditoria de qualidade:** Lighthouse 100/100/100 em login, dashboards e todas as rotas dos cinco perfis. Corrigidos nomes de botões, contraste, hierarquia de headings, `<main>`, `robots.txt` e fundo dos cards.
2. **Backend real:** `server/index.ts` com Express + `node:sqlite` + JWT + bcrypt, banco criado em `data/condogestor.db`, seed automático a partir de `src/data.ts`.
3. **API REST:** health, login, me, state, CRUD por coleção e auditoria, com middleware de permissões por perfil/coleção.
4. **Frontend ligado à API:** `src/store.tsx` reescrito com chamadas HTTP, restauração de sessão por token, mutations otimistas e fila offline com replay automático. `Login.tsx` agora envia e-mail/senha reais.
5. **Validação:** build com TS estrito passando; login via API, persistência de sessão após reload, criação de ocorrência via UI gravada no banco, bloqueio 403 para ação sem permissão e sincronização offline testados com sucesso.
6. **Segurança reforçada (09/12):** validação de convite QR movida para o servidor (`POST /api/invites/validate`), rate limit de login e de validação (429), revogação de sessão no logout (`jti`), backup diário do SQLite em `data/backups/` e cabeçalhos de segurança. Testes: convite esgotado na 2ª tentativa, 6ª tentativa de login com senha errada retornou 429, token pós-logout retornou 401.
7. **2FA (09/12):** TOTP com `otpauth`, setup/enable/disable por usuário, login em duas etapas com token temporário, tela de configuração em "Segurança e auditoria" e etapa de código na tela de login. Testes: ciclo completo pela API e pelo navegador; contas de demonstração voltaram sem 2FA.
8. **Tentativa de publicação:** chave de acesso (`DEMO_KEY`) e host liberado no Vite funcionaram, mas a rede atual bloqueia os túneis (Cloudflare/localtunnel). Documentado no README.
9. **Anexos reais (10/12):** fotos em ocorrências/ordens de serviço e assinatura desenhada em encomendas passaram de simulação para arquivos reais, salvos como data URL na coleção `attachments` do SQLite com validação de tipo/tamanho no servidor. Testes: upload e exclusão via API e presença do seletor de arquivos na UI.
10. **Android/Capacitor (10/12):** projeto Android gerado em `android/`, build com `VITE_API_BASE=http://192.168.0.104:3001`, `usesCleartextTraffic`, exceção de caminho não-ASCII no `gradle.properties`. JDK 21 + Android SDK 34 instalados. **APK de testes gerado: `CondoGestor-debug.apk` (~4,5 MB)**. Funciona na mesma Wi-Fi; para uso fora da rede é preciso publicar a API em HTTPS e recompilar com outra `VITE_API_BASE`.
11. **Preparação para nuvem (10/12):** `server/index.ts` agora serve o `dist` estático (API + frontend na mesma origem), script `npm start` usa `tsx` em dependencies, `render.yaml` com blueprint (JWT_SECRET gerado, DEMO_KEY, health check `/api/health` liberado da chave). Teste local do serviço único em 3002: HTML, health, config e login OK. Falta o usuário criar o repositório/Blueprint no Render e recompilar o APK com a URL HTTPS. Instruções no README.

12. **Relatórios PDF/Excel (12/12):** `src/exports.ts` com jsPDF + autoTable e SheetJS. Botões em Financeiro (PDF e Excel), Segurança (auditoria PDF) e Reservas (Excel para gestores). Testes no navegador geraram os quatro arquivos sem erro. APK recompilado (~5,1 MB).
13. **IA gratuita (12/12):** `src/ai.ts` com regras locais — `classificarOcorrencia`, `resumirFinanceiro`, `resumirAuditoria` e `detectarRecorrencias`. Sugestão aplicável no formulário de ocorrências e painel “Análise inteligente (modo gratuito)” em Inteligência de Gestão. Sem custo, sem API externa e sem envio de dados. Testado no navegador: “Vazamento de água na garagem” → Manutenção/Alta (79%). APK recompilado (~5,2 MB). Modelo remoto pago fica para evolução futura.
14. **Múltiplos condomínios (12/12):** tabela `records` migrada para chave primária `(collection, condo_id, id)`, seed por condomínio (c-1, c-2, c-3), API com `x-condo-id` apenas para administradores e botão “Gerenciar” na tela de administração para alternar contexto. Testes: registro criado em c-2 não aparece em c-1; alternância atualiza o sidebar e o estado. Corrigida a ordem da migração (a migração deve rodar antes do seed, senão o seed de c-2/c-3 sobrescreve os registros de c-1 em bancos antigos). APK recompilado (~5,2 MB). Deploy público validado: c1=10 unidades, c2=10 unidades, isolamento entre contextos.
15. **Usuários por condomínio (13/12):** coluna `active` em `users`, rotas `/api/users` (GET/POST/PATCH/DELETE) restritas a administradores, criação com bcrypt, listagem sanitizada no `/api/state` e painel em Administração com “Novo usuário”, ativar/desativar e excluir. Testes: conta criada para c-2 conseguiu entrar com `condoId=c-2`; após desativação o login foi recusado. APK recompilado (~5,2 MB).
16. **Troca de senha (14/12):** endpoint `/api/me/password` valida a senha atual, exige mínimo de 6 caracteres, salva hash bcrypt e revoga outras sessões do usuário. Nova tela “Minha conta” (`#/conta`) disponível para todos os perfis, com dados da conta e formulário de senha; o menu “Perfil” do mobile leva a essa tela. Testes: senha antiga recusada e nova aceita no login; tela visível para morador. APK recompilado (~5,2 MB).
17. **Notificações push (14/12):** `web-push` no servidor com chaves VAPID persistidas na tabela `push_keys`, rotas `/api/push/subscribe|unsubscribe|test`, service worker com eventos `push`/`notificationclick`, chave pública em `/api/config` e toggle em Configurações. Comunicados e emergências disparam avisos para todos os inscritos do condomínio. Corrigido import ESM do `web-push` (`import * as`). Testes: config expôs a chave, inscrição aceita, teste enviado sem erro. APK recompilado (~5,2 MB).
18. **LGPD avançada (15/12):** rotas `GET /api/me/data` (exportação JSON dos registros do titular) e `DELETE /api/me/data` (desativação da conta, revogação de sessões e inscrições push, com auditoria). Botões em “Minha conta” com modal de confirmação. Corrigidos tipo de usuário no servidor (campo email) e declaração da variável no export. Testes: export retornou dados, exclusão desativou a conta e o login posterior foi recusado. APK recompilado (~5,2 MB).
19. **Apresentação resumida (15/12):** `Apresentacao_CondoGestor.pptx` refeito com 12 slides (antes 18), dividido em quatro blocos de apresentador, com três prints novos do sistema (LGPD, notificações e portaria) e foco em linguagem, banco e ferramentas. Notas reescritas em `Notas_Apresentacao_CondoGestor_ABNT.docx` (12 slides). Versões completas preservadas com sufixo `_Completa`.
20. **Backup/restauração do condomínio e testes automatizados (17/12):** `GET /api/admin/backup` exporta JSON com registros e contas do condomínio ativo; `POST /api/admin/restore` valida e restaura em transação, substitui as coleções do arquivo, reativa usuários e registra auditoria. Novo bloco "Backup e restauração" em Administração com download, leitura do arquivo, prévia e modal de confirmação. `DB_FILE` permite banco alternativo para testes. `npm test` (node:test + tsx) roda 7 testes de integração com banco temporário: saúde/chave, permissões, QR, backup admin, restauração/isolamento c-1×c-2, usuário desativado e LGPD — todos passaram. Validado na UI: download e restauração de 116 registros/5 usuários com toast e sem erros de console. APK recompilado (~5,2 MB). Relatório ABNT e notas da apresentação atualizados com backup/restauração, testes de integração e indicadores da suíte; deploy público validado (`/api/admin/backup` respondendo e bundle novo com o bloco de backup).
21. **CI no GitHub Actions e testes unitários (21/12):** workflow `.github/workflows/ci.yml` com Node 22.16, cache npm, `npm ci`, `npm run build` e `npm test` em push na `main`, pull requests e execução manual. Suíte ampliada para 15 testes: 8 unitários da IA local (`tests/ai.test.ts`, classificação, resumos, recorrências e privacidade) + 7 de integração existentes — todos passaram localmente. Workflow executado e aprovado no GitHub Actions (run 50790472072, 23 s). Ambiente de dev reiniciado (API 3001 e Vite 5173). Relatório ABNT e notas da apresentação atualizados com os 15 testes e o CI; README com badge do workflow.
22. **Fila de desenvolvimento (21/12):** criado `FILA_DESENVOLVIMENTO.md` com o item 1 — pagamentos via Pix e boleto (administrador cadastra conta recebedora e taxa condominial; reservas pagas à vista ou junto com a mensal; síndico fiscaliza e confirma baixas). Fase 1 sem custo (Pix estático + baixa manual) e Fase 2 com PSP/banco para boleto registrado e Pix automático. Ainda não iniciado; especificação, critérios de aceite, riscos e pontos em aberto estão no arquivo da fila e referenciados no README, RETOMADA e relatório ABNT.

## Pendências / próximos passos

- **Fila de desenvolvimento (`FILA_DESENVOLVIMENTO.md`), item 1:** pagamentos via Pix e boleto — administrador cadastra a conta recebedora (Pix e boleto) e a taxa condominial; morador paga taxa mensal e áreas reservadas, escolhendo à vista ou junto com a mensal; síndico fiscaliza, confirma baixas e acompanha totais. Fase 1 sem custo (Pix estático + baixa manual); Fase 2 (boleto registrado e Pix automático) depende de credenciais de um PSP/banco. Especificação completa, critérios de aceite e pontos em aberto no arquivo da fila.
- Isolamento real entre condomínios (a coluna `condo_id` já existe; hoje só o condomínio `c-1` está semeado).
- Upload de fotos/assinaturas, push, PDF/Excel, empacotamento Capacitor e IA (evoluções descritas no documento original).
- Antes de produção: trocar `JWT_SECRET`, revisar permissões finas por campo e usar banco/backup gerenciados.
