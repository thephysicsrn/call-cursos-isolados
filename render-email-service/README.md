# Serviço de E-mail de Confirmação no Render (CaLL Online)

Este microsserviço envia automaticamente o e-mail de confirmação de matrícula/pagamento para o aluno (com cópia oculta opcional para `secretaria@callnatal.com.br`) assim que o pagamento é aprovado no Asaas.

## 1. Subir no Render.com

1. Envie este repositório para o GitHub (`git push`).
2. No painel do [Render](https://dashboard.render.com), clique em **New +** → **Blueprint** (ou **Web Service**) e selecione o repositório.
   - O arquivo [`render.yaml`](../render.yaml) na raiz já configura automaticamente `rootDir: render-email-service`, `buildCommand: npm install --omit=dev`, `startCommand: npm start` e `/health`.
3. Preencha as variáveis de ambiente SMTP no painel do Render:
   - `SMTP_HOST` (ex.: `email-ssl.com.br` na Locaweb, `smtp.gmail.com` no Gmail com Senha de App, ou `smtp.resend.com` / `smtp-relay.brevo.com`)
   - `SMTP_PORT` (`465` com `SMTP_SECURE=true`, ou `587` com `SMTP_SECURE=false`)
   - `SMTP_USER` (ex.: `secretaria@callnatal.com.br`)
   - `SMTP_PASS` (senha do e-mail ou senha de aplicativo SMTP)
   - `EMAIL_SERVICE_SECRET` (gerado automaticamente pelo Blueprint ou definido por você)

## 2. Conectar ao Firebase Cloud Functions (`functions/`)

Após o Render publicar o serviço (ex.: `https://call-online-email.onrender.com`):

1. Copie a URL pública do Render + `/send-payment-confirmation` e o valor de `EMAIL_SERVICE_SECRET`.
2. Adicione no `functions/.env`:
   ```env
   RENDER_EMAIL_URL=https://call-online-email.onrender.com/send-payment-confirmation
   RENDER_EMAIL_SECRET=<mesmo_EMAIL_SERVICE_SECRET_do_Render>
   ```
3. Faça o redeploy das Functions:
   ```powershell
   firebase deploy --only functions --project sistema-call
   ```

### Alternativa direta via Webhook do Asaas no Render
Você também pode apontar um webhook do painel Asaas (eventos `PAYMENT_CONFIRMED` e `PAYMENT_RECEIVED`) para:
- `https://call-online-email.onrender.com/webhook/asaas`
Nesse caso, preencha `ASAAS_WEBHOOK_TOKEN` e `ASAAS_API_KEY` nas variáveis de ambiente do Render.
