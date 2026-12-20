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
function arquivoCompartilhavel(doc, nome) {
  if (!navigator.canShare || !ehCelular()) return null;
  const arquivo = new File([doc.output('blob')], nome, { type: 'application/pdf' });
  try { return navigator.canShare({ files: [arquivo] }) ? arquivo : null; } catch { return null; }
}

// Pergunta como guardar o PDF: compartilhar ou só salvar no aparelho.
// navigator.share é chamado no próprio clique, como os navegadores exigem.
function escolherComoSalvar({ arquivo, titulo, salvar }) {
  return new Promise(resolve => {
    const fim = v => { resolve(v); dlg.close(); };
    const compartilhar = async () => {
      try {
        await navigator.share({ files: [arquivo], title: titulo });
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
      h('h3', {}, 'Salvar PDF'),
      h('p', { class: 'dlg-msg' }, 'Como você quer guardar o PDF?'),
      h('div', { class: 'opcoes-salvar' },
        h('button', { type: 'button', class: 'opcao-salvar', onclick: compartilhar },
          h('strong', {}, 'Compartilhar'),
          h('span', {}, 'Enviar para o WhatsApp, Google Drive, e-mail ou outro app.')),
        h('button', { type: 'button', class: 'opcao-salvar sec', onclick: () => { salvar(); fim('salvou'); } },
          h('strong', {}, 'Apenas salvar no dispositivo'),
          h('span', {}, 'Guardar o arquivo na pasta de downloads do aparelho.'))),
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
 * @param o.doc        documento jsPDF já montado
 * @param o.nome       nome do arquivo para download
 * @param o.titulo     título exibido no topo da prévia
 * @param o.rotulos    rótulo de cada página (ex.: ['Questionário', 'Gabarito'])
 * @param o.reorganizado se o app mudou a ordem de perguntas/alternativas
 */
export function previsualizarPDF({ doc, nome, titulo, rotulos = [], reorganizado }) {
  return new Promise(resolve => {
    let baixou = false;
    const paginas = h('div', { class: 'previa-paginas' },
      h('div', { class: 'previa-carregando' }, h('span', { class: 'spinner' }), 'Montando a pré-visualização…'));

    const fechar = () => dlg.close();
    const salvar = () => doc.save(nome);
    const salvarPDF = async () => {
      const arquivo = arquivoCompartilhavel(doc, nome);
      let r;
      if (arquivo) r = await escolherComoSalvar({ arquivo, titulo, salvar });
      else { salvar(); r = 'salvou'; }
      if (!r) return;
      baixou = true;
      btnBaixar.textContent = 'Salvar de novo';
    };
    const btnBaixar = h('button', { type: 'button', onclick: salvarPDF }, 'Salvar PDF');

    const dlg = h('dialog', { class: 'previa', 'aria-label': 'Pré-visualização do PDF' },
      h('header', { class: 'previa-topo' },
        h('div', {},
          h('div', { class: 'previa-titulo' }, 'Pré-visualização'),
          h('div', { class: 'meta' }, titulo)),
        h('button', { type: 'button', class: 'sec pequeno', onclick: fechar, 'aria-label': 'Fechar a pré-visualização' }, '✕')),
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

    desenhar(doc, paginas, rotulos).catch(e => {
      console.error(e);
      paginas.replaceChildren(h('div', { class: 'previa-erro' },
        h('p', {}, h('strong', {}, 'Não foi possível mostrar a pré-visualização.')),
        h('p', {}, 'Atualize seu navegador ou tente em outro. Mesmo assim, você pode salvar o PDF e conferir no seu leitor de PDF.')));
    });
  });
}

// Desenha cada página do PDF num <canvas>, na largura disponível.
async function desenhar(doc, alvo, rotulos) {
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
    itens.push(h('figure', { class: 'previa-pagina' },
      h('figcaption', {}, `Página ${n}${rotulos[n - 1] ? ` · ${rotulos[n - 1]}` : ''}`),
      canvas));
  }
  alvo.replaceChildren(...itens);
  tarefa.destroy?.(); // libera o worker do pdf.js (as imagens já estão nos canvas)
}
