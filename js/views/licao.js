import { rpc, sessao } from '../api.js';
import { h, trocar, toast, dialogo, confirmar, dataHora, copiar, linkVoucher } from '../dom.js';
import { contexto, cabecalho, definirGuarda, ir } from '../app.js';
import {
  QTD_QUESTOES, LETRAS, normalizarConteudo, normalizarTexto, calcularLayout, pendencias,
} from '../layout.js';
import { medidor, paraPDF, prepararRecursos, duasPorFolha } from '../render.js';
import { previsualizarPDF } from '../previa.js';
import { tema, rotuloCompleto } from '../temas.js';

const ATRASO_VERIFICACAO = 200;
const ATRASO_AUTOSAVE = 2500;

function nomeArquivo(numero, titulo) {
  const base = `Licao-${numero}-${titulo || 'sem-titulo'}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  return `${base}.pdf`;
}

// Número da lição: inteiro de 1 a 999, ou null se inválido.
function lerNumero(texto) {
  const s = String(texto ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = +s;
  return n >= 1 && n <= 999 ? n : null;
}

const temConteudo = q => !!(normalizarTexto(q.texto) || q.alternativas.some(normalizarTexto) || normalizarTexto(q.referencia));

export async function telaLicao(app, id) {
  const ctx = await contexto();
  if (!ctx.admin && !ctx.sessao) return ir('/');
  const voucher = ctx.admin ? null : sessao.voucher();

  const dados = await rpc('obter_licao', { p_voucher: voucher, p_licao_id: id });
  const podeVoltar = ['admin', 'trimestre', 'tipo'].includes(dados.papel);
  const tm = tema(dados.tipo);
  const rotuloTri = rotuloCompleto(dados.trimestre, dados.tipo);

  // Fonte do PDF e logo: precisam estar prontos antes de medir o texto.
  const telaCarregando = h('main', { class: 'pagina carregando-tela' }, h('span', { class: 'spinner' }), 'Preparando o editor…');
  app.replaceChildren(cabecalho(ctx), telaCarregando);
  let recursos;
  try {
    recursos = await prepararRecursos(tm.logo);
  } catch (e) {
    trocar(telaCarregando, h('p', { class: 'st-erro' },
      `${e.message} Verifique a conexão com a internet e recarregue a página.`));
    return;
  }

  // ---- estado ----
  let conteudo = normalizarConteudo(dados.conteudo);
  let titulo = dados.titulo || '';
  let numeroTexto = String(dados.numero ?? '');
  let versao = dados.versao;
  let sujo = false;
  let salvando = false;
  let timerVerificacao = null;
  let timerSalvar = null;
  let verificacao = null; // { layout, incompletas, pronto }
  const m = medidor();

  // ---- elementos ----
  const statusSalvo = h('span', { class: 'status-salvo' });
  const inputNumero = h('input', { id: 'numero', class: 'numero-licao', type: 'number', min: '1', max: '999', step: '1', inputmode: 'numeric' });
  const tituloTela = h('h1', {});
  const inputTitulo = h('input', { id: 'titulo', class: 'titulo-licao', maxlength: '300', placeholder: 'Título da lição' });
  const inputRef = h('input', { id: 'referencia', maxlength: '300', placeholder: 'Ex.: Gênesis 6–9' });
  const listaQuestoes = h('div', { class: 'questoes' });
  const barraStatus = h('div', { class: 'barra-status-info' });
  const btnPDF = h('button', {
    onclick: () => gerarPDF(),
    'data-dica': 'Mostra o PDF como vai ficar, com o questionário e o gabarito. De lá você baixa ou volta para editar.',
  }, 'Pré-visualizar PDF');
  const indicador = h('div', { class: 'verificando', role: 'status' }, h('span', { class: 'spinner' }), 'Verificando…');
  const barraInferior = h('div', { class: 'barra-status' },
    h('div', { class: 'barra-status-conteudo' }, barraStatus, indicador, btnPDF));

  const numeroAtual = () => lerNumero(numeroTexto);
  const atualizarTituloTela = () => { tituloTela.textContent = `Lição ${numeroAtual() ?? '…'}`; };

  // Enquanto a verificação não termina, o botão fica bloqueado e aparece o indicador.
  function definirCalculando(sim) {
    barraInferior.classList.toggle('calculando', sim);
    if (sim) btnPDF.disabled = true;
  }

  function marcarSujo() {
    sujo = true;
    atualizarStatusSalvo();
    clearTimeout(timerSalvar);
    timerSalvar = setTimeout(() => salvar(), ATRASO_AUTOSAVE);
    agendarVerificacao();
  }

  function agendarVerificacao() {
    definirCalculando(true);
    clearTimeout(timerVerificacao);
    timerVerificacao = setTimeout(verificar, ATRASO_VERIFICACAO);
  }

  function atualizarStatusSalvo(texto) {
    if (texto) statusSalvo.textContent = texto;
    else if (salvando) statusSalvo.textContent = 'Salvando…';
    else if (sujo) statusSalvo.textContent = 'Alterações não salvas';
    else statusSalvo.textContent = versao > 0 ? 'Tudo salvo' : 'Ainda não salvo';
    statusSalvo.classList.toggle('pendente', sujo);
  }

  // ---- formulário ----
  function montarQuestoes() {
    listaQuestoes.replaceChildren(...conteudo.questoes.map((q, i) => {
      const aviso = h('div', { class: 'aviso-q', hidden: true });
      const resposta = h('span', { class: 'resposta-q' });
      const linhasAlt = [];
      // A alternativa correta fica em vermelho e é repetida junto da referência.
      const marcarCorreta = () => {
        linhasAlt.forEach((el, j) => el.classList.toggle('correta', q.correta === j));
        const tem = Number.isInteger(q.correta);
        resposta.classList.toggle('vazia', !tem);
        resposta.textContent = tem ? `Resposta: ${LETRAS[q.correta]})` : 'Marque a resposta';
        resposta.title = tem ? normalizarTexto(q.alternativas[q.correta]) || '' : 'Clique no círculo da alternativa correta';
      };
      const card = h('div', { class: 'questao' },
        h('div', { class: 'questao-topo' },
          h('span', { class: 'questao-num' }, `Pergunta ${i + 1}`)),
        h('textarea', {
          rows: '2', placeholder: 'Enunciado da pergunta', value: q.texto,
          oninput: e => { q.texto = e.target.value; ajustarAltura(e.target); marcarSujo(); },
        }),
        h('div', { class: 'alternativas' },
          q.alternativas.map((a, j) => {
            const linha = h('div', { class: 'alternativa' },
              h('input', {
                type: 'radio', name: `correta-${i}`, title: 'Marcar como resposta correta',
                checked: q.correta === j,
                onchange: () => { q.correta = j; marcarCorreta(); marcarSujo(); },
              }),
              h('span', { class: 'letra' }, `${LETRAS[j]})`),
              // Cresce com o texto (como o enunciado), mas sem quebra de linha:
              // Enter não faz nada e quebras coladas viram espaço.
              h('textarea', {
                class: 'alt-texto', rows: '1', value: a, placeholder: `Alternativa ${LETRAS[j]}`,
                onkeydown: e => { if (e.key === 'Enter') e.preventDefault(); },
                oninput: e => {
                  const ta = e.target;
                  if (/[\r\n]/.test(ta.value)) {
                    const pos = ta.selectionStart;
                    ta.value = ta.value.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
                    ta.selectionStart = ta.selectionEnd = Math.min(pos, ta.value.length);
                  }
                  q.alternativas[j] = ta.value;
                  ajustarAltura(ta);
                  if (q.correta === j) marcarCorreta();
                  marcarSujo();
                },
              }));
            linhasAlt.push(linha);
            return linha;
          })),
        h('div', { class: 'referencia-q' },
          resposta,
          h('span', { class: 'letra-ref' }, 'Ref.'),
          h('input', {
            type: 'text', value: q.referencia, maxlength: '200', placeholder: 'Referência da resposta (ex.: Gênesis 7:12)',
            oninput: e => { q.referencia = e.target.value; marcarSujo(); },
          })),
        aviso);
      card._aviso = aviso;
      marcarCorreta();
      return card;
    }));
    requestAnimationFrame(() => listaQuestoes.querySelectorAll('textarea').forEach(ajustarAltura));
  }

  // Se a largura muda (janela redimensionada, celular girado), as caixas de
  // texto recalculam a altura para continuar mostrando o texto todo.
  let larguraLista = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e.contentRect.width);
    if (w === larguraLista) return;
    larguraLista = w;
    listaQuestoes.querySelectorAll('textarea').forEach(ajustarAltura);
  }).observe(listaQuestoes);

  // O enunciado cresce com o texto, sem barra de rolagem.
  function ajustarAltura(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
  }

  // ---- verificação (roda a cada edição) ----
  function verificar() {
    clearTimeout(timerVerificacao);
    const numero = numeroAtual();
    const layout = calcularLayout(m, conteudo, {
      tema: tm, logo: recursos.logo, numero, trimestreNumero: dados.trimestre.numero, titulo,
    });
    const incompletas = conteudo.questoes.map((q, i) => ({ i, p: pendencias(q) })).filter(x => x.p.length);
    const faltaLicao = [
      numero == null && 'o número da lição',
      !normalizarTexto(titulo) && 'o título da lição',
      !normalizarTexto(conteudo.referencia) && 'a referência geral',
    ].filter(Boolean);
    const pronto = layout.cabe && !incompletas.length && !faltaLicao.length;
    verificacao = { layout, incompletas, faltaLicao, pronto };

    inputNumero.classList.toggle('invalido', numero == null);
    inputTitulo.classList.toggle('invalido', !normalizarTexto(titulo));
    inputRef.classList.toggle('invalido', !normalizarTexto(conteudo.referencia));

    [...listaQuestoes.children].forEach((card, i) => {
      const q = conteudo.questoes[i];
      const pend = pendencias(q);
      const falta = pend.length && temConteudo(q) ? `Falta: ${pend.join(', ')}.` : '';
      card._aviso.hidden = !falta;
      card._aviso.textContent = falta;
    });

    const pct = Math.min(100, Math.round(layout.ocupacao * 100));
    let msg;
    if (!layout.cabe) {
      const n = layout.excessoLinhas;
      msg = h('span', { class: 'st-erro' },
        `Não cabe na folha: passou do limite em cerca de ${n} ${n === 1 ? 'linha' : 'linhas'}. ` +
        `Encurte algumas perguntas ou alternativas, ou escreva de forma mais objetiva.`);
    } else if (incompletas.length || faltaLicao.length) {
      const partes = [...faltaLicao];
      if (incompletas.length) {
        partes.push(`${incompletas.length === 1 ? 'a pergunta' : 'as perguntas'} ${incompletas.map(x => x.i + 1).join(', ')}`);
      }
      const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0];
      msg = h('span', { class: 'st-aviso' }, `Cabe na folha. Falta completar ${lista}.`);
    } else {
      msg = h('span', { class: 'st-ok' }, 'Tudo pronto: cabe na folha.');
    }

    trocar(barraStatus,
      h('div', { class: 'ocupacao' },
        h('div', { class: 'ocupacao-rotulo' }, h('span', {}, 'Espaço usado'), h('strong', {}, `${pct}%`)),
        h('div', { class: `barra ${layout.cabe ? '' : 'estourou'}` }, h('div', { style: `width:${pct}%` }))),
      msg);
    definirCalculando(false);
    btnPDF.disabled = !pronto;
    btnPDF.title = pronto ? 'Baixar o PDF com o questionário e o gabarito' : 'Complete a lição e faça caber na folha para gerar o PDF';
  }

  // ---- salvar ----
  async function salvar(forcar = false) {
    clearTimeout(timerSalvar);
    if (salvando || (!sujo && !forcar)) return;
    salvando = true;
    atualizarStatusSalvo();
    try {
      const r = await rpc('salvar_licao', {
        p_voucher: voucher, p_licao_id: id, p_numero: numeroAtual(), p_titulo: titulo,
        p_conteudo: conteudo, p_versao: forcar ? null : versao, p_autor: sessao.nome(),
      });
      versao = r.versao;
      sujo = false;
      salvando = false;
      atualizarStatusSalvo(`Salvo às ${new Date(r.atualizado_em).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}`);
    } catch (e) {
      salvando = false;
      if (e.message === 'CONFLITO') return resolverConflito(e.detalhe);
      atualizarStatusSalvo('Erro ao salvar');
      toast(e.message, 'erro');
    }
  }

  async function resolverConflito(quem) {
    const v = await dialogo({
      titulo: 'Outra pessoa salvou esta lição',
      mensagem: `Enquanto você editava, a lição foi salva${quem ? ` por ${quem}` : ''}. O que deseja fazer?`,
      botoes: [
        { valor: 'recarregar', texto: 'Descartar as minhas alterações e recarregar', classe: 'sec' },
        { valor: 'sobrescrever', texto: 'Manter as minhas (sobrescrever)', classe: 'perigo' },
      ],
    });
    if (v === 'sobrescrever') return salvar(true);
    if (v === 'recarregar') {
      sujo = false;
      limparEventos();
      definirGuarda(null);
      return telaLicao(app, id);
    }
    atualizarStatusSalvo('Não salvo (conflito)');
  }

  // ---- PDF ----
  async function gerarPDF() {
    clearTimeout(timerVerificacao);
    verificar();
    if (!verificacao.pronto) return;
    if (sujo) await salvar();
    // O mesmo documento é mostrado na prévia e salvo no download.
    const { layout } = verificacao;
    const rotulo = `Lição ${numeroAtual()} – ${titulo}`;
    const nome = nomeArquivo(numeroAtual(), titulo);
    const [questionario, ...gabarito] = layout.paginas;
    const rotGab = i => i === 0 ? 'Gabarito' : 'Gabarito (continuação)';
    const versoes = [{
      rotulo: 'Completo', descricao: 'Questionário e gabarito',
      criar: () => paraPDF(layout.paginas, rotulo), nome,
      rotulos: ['Questionário', ...gabarito.map((_, i) => rotGab(i))],
    }];
    // O administrador tem também os formatos para impressão.
    if (ctx.admin) {
      const sufixo = s => nome.replace(/\.pdf$/, `-${s}.pdf`);
      versoes.push(
        { rotulo: 'Duas por folha', descricao: 'Questionário duas vezes numa folha A4 deitada',
          criar: () => paraPDF([duasPorFolha(questionario)], `${rotulo} (duas por folha)`, { paisagem: true }),
          nome: sufixo('duas-por-folha'), rotulos: ['Questionário, duas vezes'] },
        { rotulo: 'Só perguntas', descricao: 'Só o questionário, sem o gabarito',
          criar: () => paraPDF([questionario], `${rotulo} (perguntas)`), nome: sufixo('perguntas'), rotulos: ['Questionário'] },
        { rotulo: 'Só gabarito', descricao: 'Só o gabarito',
          criar: () => paraPDF(gabarito, `${rotulo} (gabarito)`), nome: sufixo('gabarito'), rotulos: gabarito.map((_, i) => rotGab(i)) });
    }
    await previsualizarPDF({ versoes, titulo: `${rotulo} · ${rotuloTri}`, reorganizado: layout.reorganizado });
  }

  // ---- histórico ----
  async function abrirHistorico() {
    const itens = await rpc('listar_historico', { p_voucher: voucher, p_licao_id: id });
    if (!itens.length) return toast('Ainda não há versões salvas.');
    let selecionada = null;
    const escolha = await dialogo({
      titulo: 'Histórico de versões',
      mensagem: 'Escolha uma versão para carregar no editor. Ela só substitui a atual quando for salva.',
      conteudo: h('div', { class: 'historico' },
        itens.map(it => h('label', { class: 'hist-item' },
          h('input', { type: 'radio', name: 'hist', onchange: () => { selecionada = it.id; } }),
          h('span', {}, h('strong', {}, dataHora(it.salvo_em)), ' · ', it.salvo_por || '—')))),
      botoes: [{ valor: 'cancelar', texto: 'Fechar', classe: 'sec' }, { valor: 'carregar', texto: 'Carregar versão' }],
    });
    if (escolha !== 'carregar' || selecionada == null) return;
    const v = await rpc('obter_historico', { p_voucher: voucher, p_licao_id: id, p_id: selecionada });
    conteudo = normalizarConteudo(v.conteudo);
    titulo = v.titulo || '';
    inputTitulo.value = titulo;
    inputRef.value = conteudo.referencia;
    montarQuestoes();
    marcarSujo();
    toast('Versão carregada. Salve para mantê-la.');
  }

  // ---- montagem ----
  inputNumero.value = numeroTexto;
  inputNumero.addEventListener('input', () => { numeroTexto = inputNumero.value; atualizarTituloTela(); marcarSujo(); });
  atualizarTituloTela();
  inputTitulo.value = titulo;
  inputTitulo.addEventListener('input', () => { titulo = inputTitulo.value; marcarSujo(); });
  inputRef.value = conteudo.referencia;
  inputRef.addEventListener('input', () => { conteudo.referencia = inputRef.value; marcarSujo(); });
  montarQuestoes();

  const atalhos = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); }
  };
  const antesDeFechar = e => { if (sujo) { e.preventDefault(); e.returnValue = ''; } };
  function limparEventos() {
    clearTimeout(timerSalvar);
    clearTimeout(timerVerificacao);
    window.removeEventListener('keydown', atalhos);
    window.removeEventListener('beforeunload', antesDeFechar);
  }
  window.addEventListener('keydown', atalhos);
  window.addEventListener('beforeunload', antesDeFechar);
  definirGuarda(async () => {
    if (sujo) await salvar();
    if (sujo && !await confirmar('As alterações não foram salvas e serão perdidas.', { titulo: 'Sair sem salvar?', ok: 'Sair', perigo: true })) {
      return false;
    }
    limparEventos();
    return true;
  });

  const extra = h('div', { class: 'topo-meio' },
    podeVoltar
      ? h('a', { class: 'voltar', href: `#/trimestre/${dados.trimestre.id}/${dados.tipo}` }, `← ${rotuloTri}`)
      : h('span', { class: 'meta' }, rotuloTri));

  app.replaceChildren(
    cabecalho(ctx, extra),
    h('main', { class: 'editor' },
      h('div', { class: 'barra-editor' },
        tituloTela,
        h('div', { class: 'barra-acoes' },
          statusSalvo,
          h('button', { class: 'pequeno', onclick: () => salvar() }, 'Salvar'),
          h('button', { class: 'sec pequeno', onclick: abrirHistorico }, 'Histórico'),
          podeVoltar && dados.voucher && h('button', {
            class: 'sec pequeno', 'data-dica': 'Copia o convite desta lição: um texto explicando o acesso, já com o link, pronto para enviar.',
            onclick: () => copiar(`Quiz – ${rotuloTri}\nLição ${numeroAtual() ?? ''}${titulo ? `: ${titulo}` : ''}\n` +
              `Acesse: ${linkVoucher(dados.voucher)}`, 'Convite copiado'),
          }, 'Convite'))),
      h('div', { class: 'cartao campos-licao' },
        h('div', { class: 'linha-num-titulo' },
          h('div', { class: 'campo' }, h('label', { for: 'numero' }, 'Número'), inputNumero),
          h('div', { class: 'campo cresce' }, h('label', { for: 'titulo' }, 'Título da lição'), inputTitulo)),
        h('label', { for: 'referencia' }, 'Referência geral'), inputRef),
      h('p', { class: 'dica' }, `Preencha as ${QTD_QUESTOES} perguntas, marque a alternativa correta e informe a referência da resposta. ` +
        'O app organiza tudo em uma folha A4; o PDF traz o questionário e, na segunda página, o gabarito.'),
      listaQuestoes),
    barraInferior);

  atualizarStatusSalvo();
  verificar();
}
