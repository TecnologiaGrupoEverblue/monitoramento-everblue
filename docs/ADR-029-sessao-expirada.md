## ADR-029 — Sessão expirada: tela nunca fica aberta (02/12/2026, versão 1.7.1)

**Decisão (Waldomiro, 02/12):** implementar no Monitoramento o roteiro "Sessão expirada (IA e Monitoramento)", com a mesma regra da Intranet (pacote v57e): sessão caída leva direto ao login com o aviso "Sua sessão expirou. Entre novamente para continuar."

**Como (caminho B do roteiro — React + API Fastify):**
- **Política de tempo igual à da Intranet:** no máximo `SESSAO_HORAS` (8) desde o login, sem nunca estender o fim; `SESSAO_INATIVIDADE_MINUTOS` (60, novo) sem uso. O último uso vai no próprio token (`uso`) e o cookie é reemitido no máximo uma vez por minuto com o MESMO fim. Contam como uso as chamadas a `/api/v1/*`. Não contam a conferência da tela (cabeçalho `x-sessao-verificacao`) e a saúde dos serviços (`/api/health/*`). Passado o limite, a API responde 401 `sessao_expirada` e apaga o cookie (sem laço no login). Token anterior à 1.7.1 conta a inatividade a partir do login.
- **Módulo único** `frontend/src/sessao/sessao.ts`: `sair()` (botão Sair, sem aviso), `irParaLoginSessaoExpirada()` (encerra no servidor e faz navegação completa para `/login?erro=expirado&destino=…`), `respostaSemSessao()`, `conferirSessao()`. Um teste falha se aparecer saída ou ida ao login fora dele.
- **Três gatilhos:** 401 de qualquer chamada (cliente HTTP único, inclusive envio de arquivo), conferência a cada 15 min e ao voltar para a aba (`GuardaSessao`, no topo da área autenticada).
- **Conferir antes de derrubar:** um 401 isolado só derruba se `GET /api/v1/sessao` (sem contar como uso) confirmar 401. Sem rede ou 5xx não derruba. 403 nunca derruba.
- Abrir o sistema do zero sem sessão (primeira visita) vai ao login sem aviso; com o cookie vencido por inatividade, com aviso.

**Mantido (diferente do cenário 3 do roteiro):** acesso retirado na Intranet (403 `sem_acesso`) continua indo para a tela "Acesso negado" (padrão V26 da 1.6.1), que explica o motivo, e não para o login com "sessão expirada". Também é navegação completa e o cookie é apagado. Mudar se a decisão for unificar.

**Evidência:** testes da API (60 min sem uso → 401 e cookie apagado; conferência e saúde não renovam; uso renova com o mesmo fim; token antigo), 5 testes do módulo (401 vs 403, outro domínio, rotas do login, conferência, uma navegação só, Sair sem aviso, trava), 6 E2E (menu com cookie apagado, volta para a aba, Sair, primeira visita) em desktop e celular; suíte completa: 63 domínio + 155 API + 19 componentes + 88 E2E; typecheck, lint, build.
