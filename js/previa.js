// Pré-visualização do PDF antes do download.
//
// Para ser fiel ao resultado, a prévia não redesenha nada: ela mostra o próprio
// PDF gerado pelo jsPDF, desenhado pelo pdf.js (o leitor de PDF do Firefox), e
// "Salvar PDF" salva (ou compartilha) exatamente esse mesmo arquivo. Um <iframe> com o PDF não
// serviria: no celular os navegadores não exibem PDF dentro da página.
import { h } from './dom.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
const LARGURA_MAX = 794; // A4 a 96 dpi, em px de tela

// No celular, "Salvar PDF" oferece também "Compartilhar" (WhatsApp, Drive…),
// pela tela de compartilhamento do sistema (Web Share). O arquivo vai direto
// da memória para o app escolhido: nada fica na pasta Downloads.
// Funciona no Chrome/Edge/Samsung do Android e no Safari do iPhone (iOS 15+);
// onde não houver suporte a compartilhar arquivos, salva direto.
const ehCelular = () => matchMedia('(pointer: coarse)').matches;
// Devolve os arquivos se o aparelho consegue compartilhá-los; senão, null.
function arquivosCompartilhaveis(lista) { // lista: [{ doc, nome }]
  if (!navigator.canShare || !ehCelular()) return null;
  const arquivos = lista.map(({ doc, nome }) => new File([doc.output('blob')], nome, { type: 'application/pdf' }));
  try { return navigator.canShare({ files: arquivos }) ? arquivos : null; } catch { return null; }
}

// Salva vários PDFs, um de cada vez. A pausa evita que o navegador descarte
// downloads seguidos (Chrome e Edge pedem permissão uma vez para "vários arquivos").
async function salvarEmSequencia(lista) {
  for (const [i, { doc, nome }] of lista.entries()) {
    if (i) await new Promise(r => setTimeout(r, 700));
    doc.save(nome);
  }
}

// Pergunta como guardar o PDF: compartilhar ou só salvar no aparelho.
// navigator.share é chamado no próprio clique, como os navegadores exigem.
function escolherComoSalvar({ arquivos, titulo, salvar }) {
  const varios = arquivos.length > 1;
  return new Promise(resolve => {
    const fim = v => { resolve(v); dlg.close(); };
    const compartilhar = async () => {
      try {
        await navigator.share({ files: arquivos, title: titulo });
        fim('compartilhou');
      } catch (e) {
        if (e.name === 'AbortError') return; // a pessoa fechou a tela de compartilhamento
        console.error(e);
        erro.hidden = false;
      }
    };
    const erro = h('p', { class: 'erro', hidden: true },
      'Não foi possível abrir o compartilhamento. Use "Apenas salvar no dispositivo".');
    const dlg = h('dialog', { class: 'dialogo salvar-pdf' },
      h('h3', {}, varios ? `Salvar ${arquivos.length} PDFs` : 'Salvar PDF'),
      h('p', { class: 'dlg-msg' }, varios ? 'Como você quer guardar os PDFs?' : 'Como você quer guardar o PDF?'),
      h('div', { class: 'opcoes-salvar' },
        h('button', { type: 'button', class: 'opcao-salvar', onclick: compartilhar },
          h('strong', {}, 'Compartilhar'),
          h('span', {}, `Enviar ${varios ? 'todos juntos ' : ''}para o WhatsApp, Google Drive, e-mail ou outro app.`)),
        h('button', { type: 'button', class: 'opcao-salvar sec', onclick: () => { fim('salvou'); salvar(); } },
          h('strong', {}, 'Apenas salvar no dispositivo'),
          h('span', {}, varios ? 'Guardar os arquivos na pasta de downloads do aparelho.' : 'Guardar o arquivo na pasta de downloads do aparelho.'))),
      erro,
      h('div', { class: 'dlg-botoes' },
        h('button', { type: 'button', class: 'sec', onclick: () => fim(null) }, 'Cancelar')));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(null); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

let pdfjsPromessa = null;
function carregarPdfjs() {
  pdfjsPromessa ??= import(PDFJS).then(lib => {
    lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return lib;
  }).catch(e => { pdfjsPromessa = null; throw e; });
  return pdfjsPromessa;
}

/**
 * Abre a prévia. Resolve true se a pessoa salvou/compartilhou o PDF, false se voltou.
 * @param o.versoes    formatos do PDF: [{ rotulo, descricao, criar: () => doc jsPDF, nome, rotulos }].
 *                     Com mais de um (administrador), aparece a escolha do formato;
 *                     a prévia mostra e salva o formato escolhido.
 * @param o.titulo     título exibido no topo da prévia
 * @param o.reorganizado se o app mudou a ordem de perguntas/alternativas
 */
export function previsualizarPDF({ versoes, titulo, reorganizado }) {
  return new Promise(resolve => {
    let baixou = false;
    const paginas = h('div', { class: 'previa-paginas' },
      h('div', { class: 'previa-carregando' }, h('span', { class: 'spinner' }), 'Montando a pré-visualização…'));

    // Formato escolhido; cada documento é montado uma vez e reaproveitado.
    let atual = 0, vez = 0;
    const docs = [];
    const docAtual = () => (docs[atual] ??= versoes[atual].criar());
    const fechar = () => dlg.close();
    const salvar = () => docAtual().save(versoes[atual].nome);
    // Salvar (ou compartilhar, no celular) uma lista de PDFs.
    const guardar = async lista => {
      const arquivos = arquivosCompartilhaveis(lista);
      if (arquivos) return !!(await escolherComoSalvar({ arquivos, titulo, salvar: () => salvarEmSequencia(lista) }));
      await salvarEmSequencia(lista);
      return true;
    };
    const salvarPDF = async () => {
      if (!await guardar([{ doc: docAtual(), nome: versoes[atual].nome }])) return;
      baixou = true;
      btnBaixar.textContent = 'Salvar de novo';
    };
    const btnBaixar = h('button', { type: 'button', onclick: salvarPDF }, 'Salvar PDF');

    // Administrador: todos os formatos de uma vez, cada um num arquivo.
    const salvarTodos = async () => {
      btnTodos.disabled = true;
      try {
        const lista = versoes.map((v, i) => ({ doc: (docs[i] ??= v.criar()), nome: v.nome }));
        if (await guardar(lista)) baixou = true;
      } finally {
        btnTodos.disabled = false;
      }
    };
    const btnTodos = versoes.length > 1 && h('button', {
      type: 'button', class: 'sec', onclick: salvarTodos,
      'data-dica': `Salva os ${versoes.length} formatos (${versoes.map(v => v.rotulo).join(', ')}), cada um num arquivo.`,
    }, 'Salvar todos');

    const mostrar = () => {
      const minha = ++vez; // descarta desenhos de um formato trocado no meio
      paginas.replaceChildren(h('div', { class: 'previa-carregando' }, h('span', { class: 'spinner' }), 'Montando a pré-visualização…'));
      desenhar(docAtual(), paginas, versoes[atual].rotulos || [], () => minha === vez).catch(e => {
        if (minha !== vez) return;
        console.error(e);
        paginas.replaceChildren(h('div', { class: 'previa-erro' },
          h('p', {}, h('strong', {}, 'Não foi possível mostrar a pré-visualização.')),
          h('p', {}, 'Atualize seu navegador ou tente em outro. Mesmo assim, você pode salvar o PDF e conferir no seu leitor de PDF.')));
      });
    };

    const seletor = versoes.length > 1 && h('div', { class: 'previa-formatos', role: 'radiogroup', 'aria-label': 'Formato do PDF' },
      h('span', { class: 'previa-formatos-rotulo' }, 'Formato'),
      versoes.map((v, i) => h('button', {
        type: 'button', role: 'radio', class: 'formato', 'aria-checked': String(i === 0), 'data-dica': v.descricao,
        onclick: e => {
          if (i === atual) return;
          atual = i;
          seletor.querySelectorAll('.formato').forEach((b, j) => b.setAttribute('aria-checked', String(j === i)));
          btnBaixar.textContent = 'Salvar PDF';
          mostrar();
        },
      }, v.rotulo)));

    const dlg = h('dialog', { class: 'previa', 'aria-label': 'Pré-visualização do PDF' },
      h('header', { class: 'previa-topo' },
        h('div', {},
          h('div', { class: 'previa-titulo' }, 'Pré-visualização'),
          h('div', { class: 'meta' }, titulo)),
        h('button', { type: 'button', class: 'sec pequeno', onclick: fechar, 'aria-label': 'Fechar a pré-visualização' }, '✕')),
      seletor,
      h('div', { class: 'previa-corpo' },
        h('div', { class: 'previa-avisos' },
          h('p', {},
            h('strong', {}, 'Ordem das perguntas. '),
            reorganizado
              ? 'Para tudo caber na folha, o app mudou a ordem de algumas perguntas ou alternativas. ' +
                'O gabarito segue essa mesma ordem.'
              : 'Desta vez tudo coube na ordem em que foi digitado. Quando é preciso, o app muda a ordem das ' +
                'perguntas e das alternativas para aproveitar melhor o espaço da folha.'),
          h('p', {},
            h('strong', {}, 'Comprovante. '),
            'Salve o PDF (ou compartilhe, no WhatsApp, por exemplo) e guarde: ele serve como comprovante de que você preencheu esta lição.')),
        paginas),
      h('footer', { class: 'previa-rodape' },
        h('button', { type: 'button', class: 'sec', onclick: fechar }, 'Voltar e editar'),
        h('span', { class: 'previa-rodape-espaco' }),
        btnTodos,
        btnBaixar));

    dlg.addEventListener('close', () => {
      dlg.remove();
      document.documentElement.classList.remove('sem-rolagem');
      resolve(baixou);
    });
    document.body.append(dlg);
    document.documentElement.classList.add('sem-rolagem');
    dlg.showModal();
    btnBaixar.focus();

    mostrar();
  });
}

// Desenha cada página do PDF num <canvas>, na largura disponível.
async function desenhar(doc, alvo, rotulos, valido = () => true) {
  const pdfjs = await carregarPdfjs();
  const tarefa = pdfjs.getDocument({ data: doc.output('arraybuffer') });
  const pdf = await tarefa.promise;
  const larguraCss = Math.min(alvo.clientWidth || LARGURA_MAX, LARGURA_MAX);
  // Resolução extra para o texto ficar nítido e permitir ampliar no celular.
  const densidade = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);

  const itens = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    const base = pagina.getViewport({ scale: 1 });
    const viewport = pagina.getViewport({ scale: (larguraCss / base.width) * densidade });
    const canvas = h('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    canvas.style.aspectRatio = `${base.width} / ${base.height}`;
    await pagina.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    if (!valido()) { tarefa.destroy?.(); return; }
    itens.push(h('figure', { class: 'previa-pagina' },
      h('figcaption', {}, `Página ${n}${rotulos[n - 1] ? ` · ${rotulos[n - 1]}` : ''}`),
      canvas));
  }
  if (!valido()) { tarefa.destroy?.(); return; }
  alvo.replaceChildren(...itens);
  tarefa.destroy?.(); // libera o worker do pdf.js (as imagens já estão nos canvas)
}
