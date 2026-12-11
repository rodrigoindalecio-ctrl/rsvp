# Dossiê de Defesa contra Chargeback — InfinitePay

**Caso:** Contestação de compra em cartão de crédito (`INFINITEPAY_CARD`)  
**Plataforma:** VB Assessoria & Cerimonial (`rsvp.vanessabidinotti.com.br`)  
**Evento:** Casamento Karen e Matheus (`slug`: `karenematheus`)  
**Data de Extração:** 11/12/2026  

---

## 1. Resumo Executivo da Prova

O cruzamento direto no banco de dados comprova que a transação contestada **não é fraude nem compra não reconhecida**: trata-se de um **presente de casamento legítimo** realizado por uma **convidada oficial da família da noiva (`Família Noiva`)**, em plataforma de **lista de convidados fechada**.

**Elo central de comprovação:**
- Na **lista oficial de convidados (`guests`)**, a convidada **Luzia** (grupo `Família Noiva`, telefone `(11) 98354-6954`, e-mail **`lusiabordignom@gmail.com`**) confirmou sua presença e de mais 3 acompanhantes (`Adriano`, `Sthephanie` e `Leticia`) no dia **29/11/2026 às 13:04:12 (BRT)**, deixando uma mensagem de felicitações no mural do evento.
- Apenas **9 minutos depois**, às **13:13:29 (BRT)**, utilizando o **exato mesmo e-mail (`lusiabordignom@gmail.com`)**, foi iniciado o checkout de presentes no nome **Lusia Bordignom**, com pagamento aprovado na InfinitePay às **13:17:40 (BRT)** no valor de **R$ 315,00** (titular do cartão na adquirente: **Maria Bordignom**, mesmo sobrenome familiar).
- O valor líquido (**R$ 297,71**) já foi **repassado via PIX** para a noiva (**Karen dos Reis Fernandes Teixeira**) em **04/12/2026 às 10:00:56 (BRT)**.

---

## 2. Dados da Transação (`gift_transactions`)

| Campo | Valor Extraído |
| :--- | :--- |
| **ID Interno (`id`)** | `3f6468e7-8264-42fd-be95-1b516b244488` |
| **NSU / ID InfinitePay (`mp_payment_id`)** | `cea05071-de47-46af-82f2-0eac21603c46` |
| **AUT (informado na notificação)** | `081798` |
| **Nome no Checkout (`guest_name`)** | `Lusia Bordignom` |
| **Titular do Cartão (InfinitePay)** | `Maria Bordignom` |
| **E-mail no Checkout (`guest_email`)** | `lusiabordignom@gmail.com` |
| **Método de Pagamento (`payment_method`)** | `INFINITEPAY_CARD` |
| **Status (`status`)** | `APPROVED` |
| **Valor Bruto (`amount_bruto` / `amount_gross`)** | **R$ 315,00** |
| **Taxa (`amount_fee`)** | **R$ 17,29** (`tax_payer`: `COUPLE`) |
| **Valor Líquido (`amount_net`)** | **R$ 297,71** |
| **Checkout Iniciado (`created_at`)** | `2026-11-29T16:13:29.901078+00:00` (**29/11/2026 às 13:13:29 BRT**) |
| **Pagamento Aprovado (`paid_at`)** | `2026-11-29T16:17:40.409+00:00` (**29/11/2026 às 13:17:40 BRT**) |
| **Data de Liberação (`release_date`)** | `2026-11-30T16:17:40.409+00:00` (**30/11/2026 às 13:17:40 BRT**) |
| **ID do Repasse (`withdrawal_id`)** | `22ec1757-3340-466b-a7be-c3140e95d0a4` |

### Itens Selecionados no Carrinho (`items`)

| Item | Quantidade | Valor Unitário |
| :--- | :---: | :---: |
| Cesta Gourmet de Pães em Fibra Natural | 1 | R$ 95,00 |
| Toalha de Mesa em Linho Bordada | 1 | R$ 30,00 |
| Jogo de Copos Cristalino Old Fashioned | 1 | R$ 40,00 |
| Jogo de Taças em Cristal Soprado Manualmente | 1 | R$ 80,00 |
| Faqueiro Inox Martelado (130 peças) | 1 | R$ 70,00 |
| **Total** | **5** | **R$ 315,00** |

> **Observação sobre metadados técnicos:** As tabelas `gift_transactions` e `guests` do banco de dados não armazenam colunas de `CPF`, `IP` ou `User-Agent` (esses dados ficam apenas no gateway/logs de rede caso existentes fora do banco). A tabela `messages` não existe separadamente — as mensagens do mural ficam registradas nas colunas `guests.message` e `gift_transactions.message`.

---

## 3. Vínculo com a Lista de Convidados e Mural (`guests`)

O evento utiliza **lista fechada de convidados** (somente convidados pré-cadastrados pelos noivos confirmam presença). A consulta na tabela `guests` retornou o seguinte registro vinculado ao mesmo e-mail da compra:

| Campo | Valor Extraído |
| :--- | :--- |
| **ID do Convidado (`id`)** | `19jo7o90g` |
| **Nome na Lista (`name`)** | `Luzia` |
| **Grupo (`grupo`)** | `Família Noiva` |
| **E-mail (`email`)** | `lusiabordignom@gmail.com` *(idêntico ao da transação)* |
| **Telefone / WhatsApp (`telefone`)** | `11983546954` |
| **Status RSVP (`status`)** | `confirmed` |
| **Categoria (`category`)** | `adult_paying` |
| **Acompanhantes Confirmados (`companions_list`)** | `Adriano` (`adult_paying`, confirmado), `Sthephanie` (`adult_paying`, confirmado), `Leticia` (`adult_paying`, confirmado) |
| **Data/Hora do RSVP (`updated_at`)** | `2026-11-29T16:04:12.825+00:00` (**29/11/2026 às 13:04:12 BRT**) |
| **Última Atualização (`confirmed_at`)** | `2026-12-02T13:42:19.681+00:00` (**02/12/2026 às 10:42:19 BRT**) |
| **Mensagem no Mural (`message`)** | *"Que os votos dessa união sejam eternas com muito amor e cumplicidade"* |

### Linha do Tempo Cronológica (29/11/2026 — Horário de Brasília)

1. **13:04:12** — A convidada **Luzia** (`Família Noiva`, e-mail `lusiabordignom@gmail.com`, telefone `(11) 98354-6954`) confirma presença no casamento de Karen e Matheus com 3 acompanhantes (`Adriano`, `Sthephanie` e `Leticia`) e escreve mensagem no mural.
2. **13:13:29** *(9 min depois)* — Com o **mesmo e-mail `lusiabordignom@gmail.com`**, inicia o checkout de 5 presentes na lista do casal como **Lusia Bordignom**.
3. **13:17:40** *(4 min depois)* — Pagamento de **R$ 315,00** aprovado na InfinitePay via cartão de crédito (`NSU cea05071-de47-46af-82f2-0eac21603c46`, `AUT 081798`).

---

## 4. Dados do Evento e Comprovação do Repasse (`events` e `withdrawals`)

### Evento
- **ID:** `034bdd5b-0a48-4bdd-ae4f-b27c95b8defb`
- **Noivos:** Karen e Matheus (`slug`: `karenematheus`)
- **E-mail da Noiva (`created_by`):** `karen.fernandes31@gmail.com`
- **Data no Sistema (`eventDate`):** `2027-02-14` às `09:30`
- **Local:** Mansão Capricho - Av. Nova Cantareira, 4238 - Tucuruvi, São Paulo - SP, 02340-001

### Repasse aos Noivos (`withdrawals`)
- **ID do Saque (`id`):** `22ec1757-3340-466b-a7be-c3140e95d0a4`
- **Status:** `COMPLETED`
- **Valor Total do Lote:** R$ 1.223,91 *(inclui os R$ 297,71 líquidos desta transação)*
- **Solicitado em:** `2026-12-04T11:11:53.47234+00:00` (**04/12/2026 às 08:11:53 BRT**)
- **Pago em:** `2026-12-04T13:00:56.803+00:00` (**04/12/2026 às 10:00:56 BRT**)
- **Beneficiária:** Karen dos Reis Fernandes Teixeira
- **Chave PIX (`TELEFONE`):** `11953396866`
- **Comprovante de Transferência (`receipt_url`):**  
  `https://cuxychxmsmvkxaeyccbl.supabase.co/storage/v1/object/public/receipts/withdrawals/22ec1757-3340-466b-a7be-c3140e95d0a4_1796389256094.jpg`

---

## 5. Texto Formal de Contestação (Pronto para Envio na InfinitePay)

> **Assunto:** Contestação de Chargeback — Transação Legítima (Presente de Casamento) — NSU `cea05071-de47-46af-82f2-0eac21603c46` / AUT `081798`
>
> Prezados,
>
> Apresentamos defesa formal referente à contestação (chargeback) da transação abaixo:
> - **NSU / ID da Transação:** `cea05071-de47-46af-82f2-0eac21603c46`
> - **Código de Autorização (AUT):** `081798`
> - **Data e Hora da Aprovação:** 29/11/2026 às 13:17:40 (horário de Brasília)
> - **Valor:** R$ 315,00
> - **Portadora do Cartão:** Maria Bordignom
>
> **1. Natureza do Serviço e Vínculo Real com o Evento**  
> Nossa plataforma (`rsvp.vanessabidinotti.com.br`) presta serviços de confirmação de presença (RSVP) em **lista fechada** e lista de presentes em dinheiro para casamentos. O pagamento contestado refere-se à compra de presentes virtuais para o casamento de **Karen e Matheus**, no qual a pagadora possui vínculo familiar direto com a noiva.
>
> **2. Evidências Objetivas de Autenticidade (Cruzamento de Dados)**  
> Conforme registros do nosso sistema (prints anexos):
> - **Convidada pré-cadastrada na lista oficial (`Família Noiva`):** A convidada **Luzia** (e-mail **`lusiabordignom@gmail.com`**, telefone **`(11) 98354-6954`**) consta na lista restrita de convidados da noiva Karen.
> - **Confirmação de Presença e Mensagem (29/11/2026 às 13:04:12):** A convidada confirmou sua presença e de mais 3 acompanhantes (`Adriano`, `Sthephanie` e `Leticia`) e deixou mensagem pessoal no mural do casamento: *"Que os votos dessa união sejam eternas com muito amor e cumplicidade"*.
> - **Checkout de Presentes 9 minutos depois (29/11/2026 às 13:13:29):** Utilizando o **exato mesmo e-mail (`lusiabordignom@gmail.com`)**, foi preenchido o carrinho com 5 itens da lista de presentes totalizando **R$ 315,00**, sob o nome **Lusia Bordignom**, com aprovação às **13:17:40** no cartão de **Maria Bordignom** (mesmo grupo familiar).
>
> **3. Repasse Já Efetuado ao Beneficiário Final**  
> Após o prazo regular de liberação, o valor líquido de **R$ 297,71** foi integralmente repassado via PIX à noiva **Karen dos Reis Fernandes Teixeira** em **04/12/2026 às 10:00:56** (comprovante anexo, saque ID `22ec1757-3340-466b-a7be-c3140e95d0a4`).
>
> Diante do vínculo comprovado com a família da noiva, da coincidência exata de e-mail, da confirmação de presença com acompanhantes realizada minutos antes da compra e da efetiva entrega dos recursos à beneficiária do evento, requeremos o **indeferimento do chargeback** e a manutenção da validade da transação.
>
> Anexos recomendados:
> 1. Print da lista de convidados/RSVP mostrando `Luzia` (`Família Noiva`), acompanhantes, telefone `(11) 98354-6954`, e-mail `lusiabordignom@gmail.com` e a mensagem no mural;
> 2. Print da transação `3f6468e7-8264-42fd-be95-1b516b244488` / NSU `cea05071-de47-46af-82f2-0eac21603c46` mostrando `Lusia Bordignom`, o mesmo e-mail `lusiabordignom@gmail.com` e os 5 itens;
> 3. Comprovante do repasse PIX de 04/12/2026 à noiva Karen dos Reis Fernandes Teixeira.
