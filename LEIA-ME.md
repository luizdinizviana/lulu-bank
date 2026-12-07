# Lulu Bank 🏦

App (PWA) para o celular Android do seu pai: mostra o saldo guardado, faz o pedido de saque pelo WhatsApp e avisa quando o aluguel está chegando.

```
Sua planilha Google ──► Apps Script (API com PIN) ──► App Lulu Bank no celular
                              │
                              └─ todo dia 9h: perto do aluguel? ──► Firebase ──► notificação
```

Você continua lançando entradas e saídas na planilha, como já faz. O app só lê.

---

## Passo 1 — Ligar a planilha (Apps Script)

1. Abra a planilha → **Extensões → Apps Script**.
2. Apague o que estiver lá e cole o conteúdo de [`apps-script/Code.gs`](apps-script/Code.gs).
3. Se as movimentações **não** estão na primeira aba, coloque o nome da aba em `ABA_MOVIMENTOS` (linha ~22).
4. Na engrenagem **Configurações do projeto → Propriedades do script**, adicione:
   | Propriedade | Valor |
   |---|---|
   | `PIN` | a senha de 4 números do seu pai (ex.: `2580`) |
5. Volte ao editor, escolha a função **`setup`** e clique **Executar**. Autorize o acesso.
   - Isso cria a aba **LuluBank** na planilha e o gatilho diário das 9h.
   - No registro deve aparecer: `Tudo certo! Saldo lido da planilha: R$ ...`. Confira se o valor bate.
6. Preencha a aba **LuluBank** que apareceu na planilha:
   - `nome_pai`: como o app cumprimenta (ex.: *Pai*, *Lulu*)
   - `whatsapp`: **seu** número, só números, com 55 + DDD (ex.: `5511987654321`)
   - `aluguel_dia`, `aluguel_valor`, `aluguel_dias_antes`, `aluguel_recebedor`
7. **Implantar → Nova implantação → Tipo: App da Web**
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - Copie a URL que termina em `/exec`.

> O cabeçalho é detectado sozinho. Funciona com `Data | Descrição | Entrada | Saída` ou com `Data | Descrição | Tipo | Valor`. Linhas que começam com "Total" ou "Saldo" são ignoradas.

## Passo 2 — Firebase (para o push do aluguel)

1. Entre em <https://console.firebase.google.com> → **Adicionar projeto** (pode desligar o Analytics).
2. **Configurações do projeto → Geral → Seus apps → `</>` (Web)**. Registre como "Lulu Bank".
   Copie `apiKey`, `authDomain`, `projectId`, `messagingSenderId` e `appId`.
3. **Configurações do projeto → Cloud Messaging → Certificados push da Web → Gerar par de chaves**. Copie a chave (é o `VAPID_KEY`).
4. **Configurações do projeto → Contas de serviço → Gerar nova chave privada**. Isso baixa um `.json`.
   - Abra o arquivo, copie **todo** o conteúdo e cole na propriedade do script `SERVICE_ACCOUNT_JSON` (Apps Script → Propriedades do script).
   - ⚠️ Esse arquivo é secreto. Não coloque no GitHub nem mande para ninguém. Depois de colar, pode apagar.
5. Adicione também a propriedade `APP_URL` com o endereço onde o app vai ficar (Passo 3), terminando em `/`.

## Passo 3 — Colocar o app no ar

1. Edite [`js/config.js`](js/config.js):
   - `API_URL`: a URL `/exec` do Passo 1
   - `FIREBASE` e `VAPID_KEY`: os dados do Passo 2
2. Publique a pasta `lulu-bank/` (menos a subpasta `apps-script/`) em um endereço **https**. A forma mais fácil:
   - **Netlify Drop**: entre em <https://app.netlify.com/drop> e arraste a pasta. Pronto.
   - Ou o **GitHub Pages** num repositório próprio.

> Sem `API_URL`, o app abre em **modo demonstração** (PIN `1234`, dados de exemplo). Serve para mostrar ao seu pai antes de ligar tudo.

## Passo 4 — Instalar no celular do seu pai

1. No Android, abra o endereço do app no **Chrome**.
2. Menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial"). O ícone do Lulu Bank aparece junto dos outros apps.
3. Abra pelo ícone e digite o PIN.
4. Toque em **🔔 Ligar aviso do aluguel no celular** e permita as notificações.
5. Teste: no Apps Script, rode a função **`testarPush`**. A notificação deve chegar no celular.

---

## Como funciona no dia a dia

| Ele faz | O que acontece |
|---|---|
| Abre o app | Vê o saldo e as últimas 30 movimentações da planilha |
| **Pedir dinheiro** → digita o valor → Enviar | Abre o WhatsApp na sua conversa com "Quero sacar R$ X…" já escrito. Depois ele grava um áudio com o motivo |
| Recebe "🏠 Aluguel chegando" (X dias antes e no dia) | Toca na notificação → **Pagar com o Lulu Bank** → você recebe no WhatsApp o pedido para fazer o Pix |
| Toca no 👁 | Esconde o saldo (se tiver alguém olhando) |

Você lança o saque ou o aluguel na planilha e o saldo do app atualiza na próxima vez que ele abrir.

## Segurança

- Os dados só saem da planilha com o PIN certo. Depois de 10 erros em 15 minutos, a API bloqueia.
- O código do app pode ficar público. A chave do Firebase em `config.js` é feita para ser pública. O que é secreto (`PIN` e `SERVICE_ACCOUNT_JSON`) fica só nas propriedades do Apps Script.
- Para trocar o PIN, mude a propriedade `PIN`. No celular, ele vai precisar digitar a senha nova.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `index.html`, `css/app.css`, `js/app.js` | O app |
| `js/config.js` | URLs e chaves (você preenche) |
| `sw.js` | Funciona offline e recebe as notificações |
| `manifest.webmanifest`, `icons/` | Instalação no Android |
| `apps-script/Code.gs` | A "API" que fica dentro da sua planilha |
