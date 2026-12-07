# Views 48h — painel dos seus canais do YouTube

Mostra, para cada canal, as views das últimas 48h, barras de 4 em 4 horas e a última hora em blocos de 5 minutos.
Um cron chama o site a cada 5 minutos; a página se atualiza sozinha a cada 30 segundos. Tudo no plano grátis.

```
cron-job.org (5 em 5 min) ──► /api/cron na Vercel ──► YouTube Data API
                                       │
                                       ▼
                                 Upstash Redis  ◄── /api/data ◄── página (30 em 30 s)
```

## Como o número é calculado

A cada coleta o site lê as views dos 50 vídeos mais recentes de cada canal (longos, Shorts e lives).
A diferença entre duas coletas é o que o canal fez naquele intervalo. Vídeos publicados nas últimas 48h
contam com todas as views. Até completar 48h de coleta, as horas antes da primeira coleta são preenchidas
com a média medida (barras mais claras). Depois disso o número é 100% medido.

Views em vídeos mais antigos que os 50 últimos não entram na conta.

---

## Passo a passo (uns 20 minutos)

### 1. Chave da YouTube Data API (grátis)

1. Entre em https://console.cloud.google.com e crie um projeto (ex.: `views48h`).
2. Menu **APIs e serviços → Biblioteca**, procure **YouTube Data API v3** e clique em **Ativar**.
3. **APIs e serviços → Credenciais → Criar credenciais → Chave de API**. Copie a chave.
4. (Recomendado) Clique na chave → **Restrições de API** → marque só **YouTube Data API v3** → Salvar.

A cota grátis é de 10.000 unidades por dia. O painel usa no máximo 9.000 e espaça as coletas sozinho
quando há muitos canais (até ~27 canais dá para manter 5 em 5 minutos).

### 2. Subir o código no GitHub

1. Crie um repositório novo (pode ser privado) em https://github.com/new.
2. Envie os arquivos desta pasta (pelo botão **uploading an existing file** ou com `git push`).

### 3. Publicar na Vercel

1. Em https://vercel.com, **Add New → Project** e importe o repositório. Framework: Next.js (detecta sozinho).
2. Antes de clicar em Deploy, abra **Environment Variables** e adicione:
   - `YOUTUBE_API_KEY` = a chave do passo 1
   - `ADMIN_PASSWORD` = uma senha para adicionar e remover canais
   - `CRON_SECRET` = um texto longo e aleatório (ex.: gere em https://www.uuidgenerator.net)
3. Clique em **Deploy**.

### 4. Ligar o Upstash Redis (grátis)

1. No projeto da Vercel: aba **Storage → Create Database → Upstash (Redis)** → plano **Free** → crie.
2. Conecte ao projeto. A Vercel cria sozinha as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Aba **Deployments** → nos três pontinhos do último deploy → **Redeploy** (para ele enxergar as novas variáveis).

### 5. Ligar o cron a cada 5 minutos (cron-job.org, grátis)

1. Crie conta em https://cron-job.org e clique em **Create cronjob**.
2. **URL**: `https://SEU-PROJETO.vercel.app/api/cron?key=SEU_CRON_SECRET`
3. **Execution schedule**: *Every 5 minutes*.
4. Salve (as outras opções podem ficar no padrão).
5. Clique em **Test run**: a resposta deve ter `"ok": true`.

O arquivo `vercel.json` também liga um cron da própria Vercel 1 vez por dia, como reserva.

**Plano B (opcional):** `.github/workflows/cron.yml` faz o mesmo pelo GitHub Actions. Para usar, em
**Settings → Secrets and variables → Actions** do repositório crie `SITE_URL` (ex.: `https://seu-projeto.vercel.app`)
e `CRON_SECRET`. O GitHub às vezes atrasa execuções; por isso o cron-job.org é o principal.
Usar os dois ao mesmo tempo não tem problema: o site ignora chamadas que chegam cedo demais.

### 6. Adicionar os canais

Abra `https://SEU-PROJETO.vercel.app`, digite o `@` do canal (ou o link, ou o ID `UC…`),
a senha do `ADMIN_PASSWORD` e clique em **Adicionar**. A primeira coleta já acontece na hora.
A senha fica lembrada nesse navegador; o botão **Sair** apaga.

---

## Perguntas comuns

**O link é público?** Quem tiver o endereço vê o painel (só números públicos do YouTube).
Adicionar e remover canais exige a senha.

**"o cron parece parado"** aparece quando não há coleta há um tempo: confira o histórico no cron-job.org.

**Forçar uma coleta agora:** abra `https://SEU-PROJETO.vercel.app/api/cron?key=SEU_CRON_SECRET&force=1`.

**Testar no computador:** copie `.env.example` para `.env.local`, preencha e rode `npm install` e `npm run dev`.

## Arquivos

- `app/page.js` — a tela
- `app/api/cron/route.js` — a coleta (chamada pelo cron)
- `app/api/data/route.js` — entrega os números para a tela
- `app/api/channels/route.js` — adicionar/remover canais (com senha)
- `lib/engine.js` — o cálculo das janelas de 48h, 4h e 5 min
- `lib/youtube.js` — chamadas à YouTube Data API
