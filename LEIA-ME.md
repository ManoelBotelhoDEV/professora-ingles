# 😤 Dona Bronca

Professora de inglês durona, em ligação de voz simulada.

## 1. Criar a chave do Google
Entre em https://aistudio.google.com/apikey, crie uma chave e copie.
Não coloque a chave em nenhum arquivo e não a envie a ninguém.

## 2. Publicar na Netlify (pelo GitHub)
**Não use o "arrastar e soltar" da Netlify:** o app tem funções de servidor, e elas precisam ser publicadas pelo GitHub ou pela Netlify CLI.

1. Descompacte o ZIP.
2. No GitHub, crie um repositório **privado**.
3. Envie o conteúdo da pasta `bronca` (Add file > Upload files, arrastando arquivos e pastas). O `netlify.toml` precisa ficar na raiz do repositório.
4. Na Netlify: Add new project > Import an existing project > GitHub > escolha o repositório. Deixe o comando de build vazio.
5. Nas variáveis de ambiente do projeto, crie:
   - `GEMINI_API_KEY`: sua chave
   - `APP_PASSWORD`: uma senha longa, inventada por você
6. Faça o deploy. Se criar ou mudar variáveis depois, publique de novo (Deploys > Trigger deploy).

Alternativa sem GitHub, com Node instalado, dentro da pasta: `npx netlify-cli deploy --prod`

## 3. Usar
Abra o endereço no Chrome ou Safari, digite a senha e libere o microfone. Fones de ouvido ajudam a evitar eco.

## Variáveis opcionais
- `GEMINI_LIVE_MODEL` (padrão `gemini-3.8-live`)
- `GEMINI_EVAL_MODEL` (padrão `gemini-3.5-flash`, com `gemini-3.1-flash-lite` de reserva)

## Personalizar
- Personalidade, cenas e níveis: `netlify/lib/persona.mjs` (cena nova também vai em `public/data.js`)
- Frases de pronúncia: `public/data.js`

## Se der erro
- "Faltam as variáveis": confira o passo 5 e publique de novo.
- "Servidor respondeu 404": as funções não foram publicadas ou os arquivos não estão na raiz.
- "O Google recusou o pedido" ou a ligação cai: copie a mensagem. Pode ser chave errada, limite de uso ou nome de modelo que mudou.

## Bom saber
- Na camada gratuita do Google, o conteúdo enviado (inclusive sua voz) é usado para melhorar os produtos dele. Não fale dados sensíveis. Limites e preços: https://ai.google.dev/gemini-api/docs/pricing
- O progresso fica só no navegador em uso: não sincroniza entre celular e computador.
- A IA pode errar correções, e a nota de pronúncia é uma estimativa.
- O botão "Ouvir" usa a voz do próprio aparelho. Para ouvir a professora, peça na ligação.
