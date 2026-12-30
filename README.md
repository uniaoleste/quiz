# quiz
Projeto do Quiz ULB dos Pré-Adolescentes e Adolescentes.

Aplicação web para preparar as lições do trimestre. Cada lição tem número,
título, referência geral e 10 perguntas com 4 alternativas, a resposta correta
e a referência da resposta. O app organiza tudo em uma folha A4 e entrega um
PDF de duas páginas: o questionário e o gabarito.

Os dados se organizam assim: **trimestre** (1º a 4º, de um ano) > **tipo**
(Adolescentes ou Pré-adolescentes) > **lição**, cada nível em uma página. Os
dois tipos têm a mesma estrutura; mudam só o título, as cores e o logo da folha
(`js/temas.js`).

## Como funciona

- **Administrador** (login com e-mail e senha): cria os trimestres e
  compartilha os links de acesso.
- **Link do trimestre**: gerencia as lições do trimestre, dos dois tipos
  (criar, excluir, gerar links), e preenche qualquer uma delas.
- **Link do tipo** (um para Adolescentes, outro para Pré-adolescentes): o
  mesmo, mas só para as lições daquele tipo no trimestre.
- **Link da lição**: preenche apenas aquela lição.

O acesso é compartilhado só por link: não há código para digitar nem cadastro.
Ao abrir o link, a pessoa pode informar o nome (opcional, para registrar quem
editou) e entra. A página inicial só apresenta o projeto e orienta a procurar
o link enviado pelo departamento de MCA.

Para compartilhar, use **Copiar convite**: o texto já explica o acesso e traz
o link. Cada link tem duas ações:

- **Novo link**: cria outro link; o anterior deixa de funcionar.
- **Revogar link**: só encerra o acesso (por exemplo, ao fim das edições). O
  link aparece como "Link revogado" e, se precisar, **Gerar link** cria um novo.

Quem abre um link revogado ou trocado vê um aviso para pedir o link atualizado
ao departamento de MCA. O link de um tipo só pode ser trocado ou revogado pelo
administrador ou por quem tem o link do trimestre; o do trimestre, só pelo
administrador. Cada link tem um código (`T-…`, `A-…`, `P-…`, `L-…`), que no
banco se chama "voucher"; um link revogado fica sem código.

Todo trimestre nasce com 13 lições de cada tipo, numeradas de 1 a 13. Dá para excluir ou
acrescentar lições. O número é uma propriedade da lição, editável como o
título: excluir uma lição não muda o número das outras, e uma lição nova
recebe o maior número do seu tipo + 1.

Número, título e referência geral são obrigatórios, assim como, em cada
pergunta, o enunciado, as 4 alternativas, a resposta correta e a referência.

### Encaixe na folha A4

O usuário só escreve o conteúdo; o layout é decidido pelo app. A folha tem
duas colunas (perguntas 1–5 e 6–10), com as alternativas sempre uma abaixo da
outra, e a fonte tem tamanho fixo (`FONTE` em `js/layout.js`).

A folha reproduz as planilhas originais: cabeçalho com logo, "Lição N - Xº
Trimestre", o tipo, o título e a referência geral; campos "Nome" e "Base"; e
as perguntas em blocos. Como numa planilha, as linhas são compartilhadas entre
as colunas: o enunciado e cada alternativa ocupam a altura do maior dos dois
lados. Por isso uma pergunta curta ao lado de uma longa desperdiça espaço.

A cada edição (com um indicador "Verificando…" ao lado do botão "Pré-visualizar PDF",
que fica bloqueado enquanto isso), o app verifica se o questionário cabe na
página. Se não couber na ordem digitada, ele troca perguntas de posição para
parear as longas com as longas, mexendo no menor número possível delas; se ainda faltar espaço, reordena as alternativas
de alguma pergunta para alinhar as longas lado a lado.

O gabarito (a partir da página 2) usa o mesmo arranjo, com a resposta certa em
vermelho e a referência ao lado. Ele não precisa caber numa página só: os pares
de perguntas que não couberem seguem para uma nova página.

Se nem assim couber, o PDF fica bloqueado: o app diz quantas linhas passaram,
para o usuário encurtar o texto. O botão
"Pré-visualizar PDF" só é liberado com a lição completa e cabendo na folha.

A pré-visualização mostra o próprio PDF gerado (desenhado pelo pdf.js), com as
duas páginas, então é exatamente o que será baixado. Ela avisa quando a ordem
das perguntas ou alternativas foi alterada para caber na folha e lembra que o
PDF serve de comprovante de que a lição foi preenchida. Dali a pessoa salva o
PDF ou volta para editar.

O administrador escolhe também o formato do PDF, na própria pré-visualização:
**Completo** (questionário e gabarito), **Duas por folha** (o questionário duas
vezes numa folha A4 deitada, cada cópia em tamanho A5), **Só perguntas** e **Só
gabarito**. O botão **Salvar todos** salva os quatro formatos de uma vez, cada
um num arquivo (no celular, "Compartilhar" envia os quatro juntos). Quem entra
por link vê só o completo.

No celular, "Salvar PDF" pergunta: **Compartilhar** (abre a tela de
compartilhamento do sistema: WhatsApp, Drive, e-mail…) ou **Apenas salvar no
dispositivo**. Ao compartilhar, o arquivo vai direto para o app escolhido, sem
ficar uma cópia em Downloads. Isso usa o Web Share do navegador (Chrome, Edge e
Samsung Internet no Android; Safari no iPhone, iOS 15+). Onde não há suporte,
e no computador, o PDF é salvo direto.

## Estrutura

```
index.html            página única
css/style.css
js/app.js             roteador e estrutura
js/layout.js          motor de layout da folha (o coração do projeto)
js/render.js          fonte, logo e geração do PDF (jsPDF)
js/previa.js          pré-visualização do PDF antes do download (pdf.js)
js/temas.js           detalhes visuais de cada tipo
assets/               logos
js/api*.js            acesso ao Supabase ou ao modo demonstração
js/views/             telas: entrada, admin, trimestre, lição
supabase/schema.sql   tabelas, regras de acesso e funções do banco
```

Sem etapa de build: são arquivos estáticos servidos pelo GitHub Pages. Os dados
ficam no [Supabase](https://supabase.com) (plano gratuito).

### Fonte

As planilhas usam Aptos Narrow, que é da Microsoft e não pode ser
distribuída. O PDF usa Roboto Condensed (livre), embutida no arquivo e
carregada do CDN jsDelivr. A mesma fonte mede e desenha o texto, então o
encaixe calculado é o do PDF.

## Modo demonstração

Com `modoDemo: true` em `js/config.js`, o app funciona só no navegador
(localStorage), sem usar o Supabase. A senha do administrador é `admin`.
Serve para testar.

Para rodar localmente, sirva a pasta por HTTP (os módulos JS não funcionam
abrindo o arquivo direto):

```
python -m http.server 8000
```

e abra <http://localhost:8000>.

## Supabase

O projeto `quiz` já existe (organização União Leste Brasileira, região São
Paulo), com o esquema de `supabase/schema.sql` aplicado e testado. A URL e a
chave pública já estão em `js/config.js`.

Para passar a usar o banco real:

1. Em **Authentication > Users**, crie o usuário do administrador (e-mail e
   senha). Em **Authentication > Sign In / Providers**, desative "Allow new
   users to sign up".
2. No **SQL Editor**, torne esse usuário administrador:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'seu-email@exemplo.com';
   ```
3. Em `js/config.js`, mude `modoDemo` para `false`.

Se precisar recriar o banco em outro projeto, execute `supabase/schema.sql`
no SQL Editor e preencha `js/config.js` com a URL e a chave *publishable*
(Project Settings > API).

### Evitar a pausa do plano gratuito

Projetos gratuitos do Supabase são pausados após 7 dias sem uso. O workflow
`.github/workflows/keepalive.yml` faz uma chamada a cada 3 dias para evitar
isso. Para ativá-lo, cadastre em **Settings > Secrets and variables > Actions >
Variables** do repositório:

- `SUPABASE_URL`: a Project URL
- `SUPABASE_ANON_KEY`: a chave anon/publishable

## Publicação no GitHub Pages

Em **Settings > Pages**, escolha *Deploy from a branch*, branch `main`, pasta
`/ (root)`. O site fica em `https://<organização>.github.io/quiz/`.
