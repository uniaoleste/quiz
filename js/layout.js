// Motor de layout da folha A4, no modelo das planilhas originais.
//
// A folha tem duas colunas de 5 perguntas (1–5 e 6–10). Cada pergunta é uma
// pequena tabela: uma linha com o número e o enunciado (fundo colorido) e
// quatro linhas de alternativas, uma abaixo da outra. As linhas são
// compartilhadas entre as duas colunas, como numa planilha: o cabeçalho do
// par tem a altura do maior enunciado, e cada linha de alternativa tem a
// altura da maior alternativa daquela linha.
//
// A fonte é fixa. Se o texto não couber na ordem digitada, o motor tenta,
// nesta ordem:
//   1. trocar perguntas de posição (parear longas com longas), mexendo no
//      menor número possível de perguntas;
//   2. também reordenar as alternativas de uma pergunta do par, para alinhar
//      as alternativas longas com as longas da pergunta vizinha.
// Se nem assim couber, devolve o arranjo mais compacto e quanto passou, para
// o usuário encurtar o texto.
//
// O gabarito (a partir da página 2) usa o mesmo arranjo, com a alternativa
// correta em vermelho e a referência. Ele não precisa caber numa página só:
// os pares de perguntas que não couberem seguem para uma nova página.
//
// Medidas em milímetros; fontes em pontos.

export const QTD_QUESTOES = 10;
export const QTD_ALTERNATIVAS = 4;
export const POR_COLUNA = QTD_QUESTOES / 2;
export const LETRAS = ['a', 'b', 'c', 'd'];

export const FONTE = 10; // pt: enunciados e alternativas

const PT_MM = 0.352778;
const PAGINA = { largura: 210, altura: 297, margem: 8 };
const ENTRE_COLUNAS = 4;
const LARGURA_BLOCO = (PAGINA.largura - 2 * PAGINA.margem - ENTRE_COLUNAS) / 2;
const LARGURA_NUM = 6.5;
const PAD_H = 1.2;
const PAD_V = 1.1;
const LARGURA_TEXTO = LARGURA_BLOCO - LARGURA_NUM - 2 * PAD_H;
const GAP_BLOCO_MIN = 3;
const GAP_BLOCO_MAX = 8;
const COR_RESPOSTA = '#E00000';
const LINHA_FINA = 0.2;
const LINHA_GROSSA = 0.45;

export const alturaLinha = (fs = FONTE) => fs * PT_MM * 1.18;
const altura = linhas => linhas * alturaLinha() + 2 * PAD_V;
const IDENTIDADE = [0, 1, 2, 3];

export function normalizarTexto(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

export function licaoVazia() {
  return {
    referencia: '',
    questoes: Array.from({ length: QTD_QUESTOES }, () => ({
      texto: '',
      alternativas: Array(QTD_ALTERNATIVAS).fill(''),
      correta: null,
      referencia: '',
    })),
  };
}

export function normalizarConteudo(c) {
  const base = licaoVazia();
  if (!c || typeof c !== 'object') return base;
  base.referencia = String(c.referencia ?? '');
  const qs = Array.isArray(c.questoes) ? c.questoes : [];
  base.questoes = base.questoes.map((q, i) => {
    const o = qs[i] || {};
    const alts = Array.isArray(o.alternativas) ? o.alternativas : [];
    return {
      texto: String(o.texto ?? ''),
      alternativas: q.alternativas.map((_, j) => String(alts[j] ?? '')),
      correta: Number.isInteger(o.correta) && o.correta >= 0 && o.correta < QTD_ALTERNATIVAS ? o.correta : null,
      referencia: String(o.referencia ?? ''),
    };
  });
  return base;
}

// O que falta preencher em uma pergunta (lista vazia = completa).
export function pendencias(q) {
  const p = [];
  if (!normalizarTexto(q.texto)) p.push('enunciado');
  const vazias = q.alternativas.filter(a => !normalizarTexto(a)).length;
  if (vazias) p.push(vazias === 1 ? '1 alternativa' : `${vazias} alternativas`);
  if (q.correta == null) p.push('resposta correta');
  if (!normalizarTexto(q.referencia)) p.push('referência');
  return p;
}

function textoReferencia(ref) {
  const r = normalizarTexto(ref);
  if (!r) return '';
  return r.startsWith('(') ? r : `(${r})`;
}

// ---------------------------------------------------------------------------
// Medição

function medirQuestao(m, q, gabarito) {
  const labelW = Math.max(...LETRAS.map(l => m.width(`${l}) `, FONTE))) + 0.3;
  const enunciado = m.split(normalizarTexto(q.texto) || ' ', LARGURA_TEXTO, FONTE, 'bold');
  const alternativas = q.alternativas.map((a, j) => {
    const certa = gabarito && q.correta === j;
    const txt = normalizarTexto(a) + (certa && q.referencia ? ` ${textoReferencia(q.referencia)}` : '');
    return m.split(txt || ' ', LARGURA_TEXTO - labelW, FONTE, certa ? 'bold' : null);
  });
  return {
    enunciado, alternativas, labelW,
    hEnunciado: altura(enunciado.length),
    hAlt: alternativas.map(l => altura(l.length)),
  };
}

// ---------------------------------------------------------------------------
// Custo de um par (altura das linhas compartilhadas)

function custoPar(ma, mb, ordemB = IDENTIDADE) {
  let h = Math.max(ma.hEnunciado, mb.hEnunciado);
  for (let j = 0; j < QTD_ALTERNATIVAS; j++) h += Math.max(ma.hAlt[j], mb.hAlt[ordemB[j]]);
  return h;
}

// Reordena as alternativas de b para que a k-ésima maior fique ao lado da
// k-ésima maior de a. Devolve a ordem (posição -> alternativa original).
function ordemAlinhada(ma, mb) {
  const rank = hs => [...IDENTIDADE].sort((x, y) => hs[y] - hs[x] || x - y);
  const ra = rank(ma.hAlt), rb = rank(mb.hAlt);
  const ordem = Array(QTD_ALTERNATIVAS);
  ra.forEach((pos, k) => { ordem[pos] = rb[k]; });
  return ordem;
}

// ---------------------------------------------------------------------------
// Busca do arranjo

const PERMUTACOES = (function gerar(n) {
  if (n === 1) return [[0]];
  const res = [];
  for (const p of gerar(n - 1)) {
    for (let i = 0; i <= p.length; i++) res.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  }
  return res;
})(POR_COLUNA).sort((a, b) => a.join() < b.join() ? -1 : 1);

function paraCadaPareamento(fn) {
  const rec = (resto, pares) => {
    if (!resto.length) return fn(pares);
    const [a, ...demais] = resto;
    for (let i = 0; i < demais.length; i++) rec(demais.filter((_, j) => j !== i), [...pares, [a, demais[i]]]);
  };
  rec([...Array(QTD_QUESTOES).keys()], []);
}

// Coloca os pares nas linhas deixando o máximo de perguntas na posição original.
// Posição s: s < 5 coluna esquerda (linha s); s >= 5 coluna direita (linha s - 5).
function posicionar(pares) {
  const pont = pares.map(([a, b]) => Array.from({ length: POR_COLUNA }, (_, r) => {
    const normal = (a === r) + (b === r + POR_COLUNA);
    const trocado = (b === r) + (a === r + POR_COLUNA);
    return trocado > normal ? { v: trocado, troca: true } : { v: normal, troca: false };
  }));
  let melhor = null, melhorV = -1;
  for (const perm of PERMUTACOES) {
    let v = 0;
    for (let i = 0; i < POR_COLUNA; i++) v += pont[i][perm[i]].v;
    if (v > melhorV) { melhorV = v; melhor = perm; }
  }
  const slots = Array(QTD_QUESTOES);
  pares.forEach(([a, b], i) => {
    const r = melhor[i];
    const { troca } = pont[i][r];
    slots[r] = troca ? b : a;
    slots[r + POR_COLUNA] = troca ? a : b;
  });
  return { slots, mantidas: melhorV };
}

function buscarArranjo(med, disponivel) {
  const gaps = (POR_COLUNA - 1) * GAP_BLOCO_MIN;
  const ident = () => Array.from({ length: QTD_QUESTOES }, () => IDENTIDADE);

  // Custos de cada par possível: sem e com alternativas alinhadas.
  const pares = {};
  for (let a = 0; a < QTD_QUESTOES; a++) {
    for (let b = a + 1; b < QTD_QUESTOES; b++) {
      const ci = custoPar(med[a], med[b]);
      const ordem = ordemAlinhada(med[a], med[b]);
      const cr = custoPar(med[a], med[b], ordem);
      pares[`${a},${b}`] = cr < ci - 1e-6 ? { ci, cr, ordem } : { ci, cr: ci, ordem: null };
    }
  }
  const par = (a, b) => pares[a < b ? `${a},${b}` : `${b},${a}`];

  // 1. Ordem digitada.
  const original = [...Array(QTD_QUESTOES).keys()];
  let total = gaps;
  for (let r = 0; r < POR_COLUNA; r++) total += par(r, r + POR_COLUNA).ci;
  if (total <= disponivel + 1e-6) return { slots: original, ordens: ident(), total, cabe: true };

  // 2 e 3. Repareamento (com ou sem alinhar alternativas).
  let melhor = null, maisCompacto = null;
  paraCadaPareamento(lista => {
    const ps = lista.map(([a, b]) => ({ a, b, ...par(a, b) }));
    const minimo = gaps + ps.reduce((s, p) => s + p.cr, 0);
    if (!maisCompacto || minimo < maisCompacto.total - 1e-6) maisCompacto = { ps, total: minimo };
    if (minimo > disponivel + 1e-6) return;

    // Alinha alternativas só onde for preciso, começando pela maior economia.
    let tot = gaps + ps.reduce((s, p) => s + p.ci, 0);
    const alinhar = new Set();
    for (const p of [...ps].sort((x, y) => (y.ci - y.cr) - (x.ci - x.cr))) {
      if (tot <= disponivel + 1e-6) break;
      if (p.ordem) { tot -= p.ci - p.cr; alinhar.add(p); }
    }
    const { slots, mantidas } = posicionar(lista);
    const cand = { ps, alinhar, slots, mantidas, total: tot };
    if (!melhor
      || cand.mantidas > melhor.mantidas
      || (cand.mantidas === melhor.mantidas && cand.alinhar.size < melhor.alinhar.size)
      || (cand.mantidas === melhor.mantidas && cand.alinhar.size === melhor.alinhar.size && cand.total < melhor.total - 1e-6)) {
      melhor = cand;
    }
  });

  const montar = (ps, alinhar, slots, total, cabe) => {
    const ordens = ident();
    for (const p of ps) if (alinhar.has(p)) ordens[p.b] = p.ordem;
    return { slots, ordens, total, cabe };
  };
  if (melhor) return montar(melhor.ps, melhor.alinhar, melhor.slots, melhor.total, true);

  // Não cabe: arranjo mais compacto, com as linhas na ordem mais próxima da digitada.
  const ps = maisCompacto.ps;
  const { slots } = posicionar(ps.map(p => [p.a, p.b]));
  return montar(ps, new Set(ps.filter(p => p.ordem)), slots, maisCompacto.total, false);
}

// ---------------------------------------------------------------------------
// Desenho

function texto(ops, s, x, y, fs, extra = {}) {
  ops.push({ t: 'text', s, x, y, fs, ...extra });
}

// Linhas de texto centralizadas verticalmente numa célula.
function linhasNaCelula(ops, linhas, x, topo, alturaCelula, fs, extra) {
  const lh = alturaLinha(fs);
  const ini = topo + (alturaCelula - linhas.length * lh) / 2;
  linhas.forEach((s, i) => texto(ops, s, x, ini + i * lh + lh * 0.5 + fs * PT_MM * 0.35, fs, extra));
}

function montarCabecalho(m, info, gabarito, ops) {
  const { largura, margem } = PAGINA;
  const t = info.tema;
  let base = margem;

  // Logo à esquerda.
  let fundoLogo = margem;
  if (info.logo) {
    const hMax = 21, wMax = 58;
    let h = hMax, w = h * info.logo.largura / info.logo.altura;
    if (w > wMax) { w = wMax; h = w * info.logo.altura / info.logo.largura; }
    ops.push({ t: 'image', dataUrl: info.logo.dataUrl, x: margem + 10, y: margem, w2: w, h });
    fundoLogo = margem + h;
  }

  // Bloco à direita: "Lição N - Xº Trimestre", tipo, título.
  const x0 = largura / 2, x1 = largura - margem, cx = (x0 + x1) / 2;
  const sup = `Lição ${info.numero ?? ''} - ${info.trimestreNumero ?? ''}º Trimestre`;
  base += 4.2;
  texto(ops, sup, x1 - m.width(sup, 12), base, 12);

  base += 8.2;
  const tw = m.width(t.titulo, 22, 'bold');
  texto(ops, t.titulo, cx - tw / 2, base, 22, { st: 'bold', cor: t.corTitulo });
  ops.push({ t: 'line', x1: cx - tw / 2, y1: base + 1, x2: cx + tw / 2, y2: base + 1, w: 0.6, cor: t.corTitulo });

  const titulo = (normalizarTexto(info.titulo) || 'Título da lição') + (gabarito ? ' - GABARITO' : '');
  for (const s of m.split(titulo, x1 - x0, 14, 'bold')) {
    base += 6.2;
    texto(ops, s, cx - m.width(s, 14, 'bold') / 2, base, 14, { st: 'bold' });
  }

  // Referência geral, centralizada na largura toda.
  let y = Math.max(base + 1.5, fundoLogo);
  for (const s of m.split(normalizarTexto(info.referencia) || ' ', largura - 2 * margem, 9.5)) {
    y += alturaLinha(9.5);
    texto(ops, s, largura / 2 - m.width(s, 9.5) / 2, y - 0.8, 9.5);
  }

  // Caixas Nome e Base.
  y += 3;
  const hCaixa = 6.5;
  [['Nome:', margem], ['Base:', margem + LARGURA_BLOCO + ENTRE_COLUNAS]].forEach(([rot, x]) => {
    ops.push({ t: 'rect', x, y, w2: LARGURA_BLOCO, h: hCaixa, stroke: '#000000', w: LINHA_GROSSA });
    linhasNaCelula(ops, [rot], x + PAD_H, y, hCaixa, 11, { st: 'bold' });
  });
  return y + hCaixa + 4;
}

function desenharBloco(ops, med, q, ordem, numero, x, topo, hEnunciado, hLinhas, gabarito, corFundo) {
  // Cabeçalho: número e enunciado sobre fundo colorido.
  ops.push({ t: 'rect', x, y: topo, w2: LARGURA_NUM, h: hEnunciado, fill: corFundo, stroke: '#000000', w: LINHA_FINA });
  ops.push({ t: 'rect', x: x + LARGURA_NUM, y: topo, w2: LARGURA_BLOCO - LARGURA_NUM, h: hEnunciado, fill: corFundo, stroke: '#000000', w: LINHA_FINA });
  const n = String(numero);
  linhasNaCelula(ops, [n], x + LARGURA_NUM / 2 - n.length * 1.05, topo, hEnunciado, 11, { st: 'bold' });
  linhasNaCelula(ops, med.enunciado, x + LARGURA_NUM + PAD_H, topo, hEnunciado, FONTE, { st: 'bold' });

  // Alternativas.
  let y = topo + hEnunciado;
  for (let p = 0; p < QTD_ALTERNATIVAS; p++) {
    const h = hLinhas[p];
    const orig = ordem[p];
    const certa = gabarito && q.correta === orig;
    const estilo = certa ? { st: 'bold', cor: COR_RESPOSTA } : {};
    ops.push({ t: 'rect', x, y, w2: LARGURA_NUM, h, stroke: '#000000', w: LINHA_FINA });
    ops.push({ t: 'rect', x: x + LARGURA_NUM, y, w2: LARGURA_BLOCO - LARGURA_NUM, h, stroke: '#000000', w: LINHA_FINA });
    const linhas = med.alternativas[orig];
    const lh = alturaLinha();
    const ini = y + (h - linhas.length * lh) / 2;
    const baseLinha = i => ini + i * lh + lh * 0.5 + FONTE * PT_MM * 0.35;
    // O rótulo fica na primeira linha; o texto, com recuo.
    texto(ops, `${LETRAS[p]})`, x + LARGURA_NUM + PAD_H, baseLinha(0), FONTE, estilo);
    linhas.forEach((s, i) => texto(ops, s, x + LARGURA_NUM + PAD_H + med.labelW, baseLinha(i), FONTE, estilo));
    y += h;
  }
  // Contorno do bloco.
  ops.push({ t: 'rect', x, y: topo, w2: LARGURA_BLOCO, h: y - topo, stroke: '#000000', w: LINHA_GROSSA });
}

// Cada linha da folha é um par de perguntas lado a lado (r e r + 5).
function linhasDoArranjo(med, arranjo) {
  const linhas = [];
  for (let r = 0; r < POR_COLUNA; r++) {
    const a = arranjo.slots[r], b = arranjo.slots[r + POR_COLUNA];
    const oa = arranjo.ordens[a], ob = arranjo.ordens[b];
    const hEnunciado = Math.max(med[a].hEnunciado, med[b].hEnunciado);
    const hLinhas = IDENTIDADE.map(p => Math.max(med[a].hAlt[oa[p]], med[b].hAlt[ob[p]]));
    linhas.push({ r, a, b, oa, ob, hEnunciado, hLinhas, h: hEnunciado + hLinhas.reduce((s, x) => s + x, 0) });
  }
  return linhas;
}

function desenharLinha(ops, med, questoes, l, y, gabarito, corFundo) {
  const { margem } = PAGINA;
  const xs = [margem, margem + LARGURA_BLOCO + ENTRE_COLUNAS];
  desenharBloco(ops, med[l.a], questoes[l.a], l.oa, l.r + 1, xs[0], y, l.hEnunciado, l.hLinhas, gabarito, corFundo);
  desenharBloco(ops, med[l.b], questoes[l.b], l.ob, l.r + 1 + POR_COLUNA, xs[1], y, l.hEnunciado, l.hLinhas, gabarito, corFundo);
}

// Questionário: uma página, com o espaço que sobra distribuído entre as linhas.
function desenharPagina(ops, med, questoes, arranjo, topo, disponivel, gabarito, corFundo) {
  const linhas = linhasDoArranjo(med, arranjo);
  const sobra = disponivel - linhas.reduce((s, l) => s + l.h, 0);
  const gap = Math.max(1.5, Math.min(GAP_BLOCO_MAX, sobra / (POR_COLUNA - 1)));
  let y = topo;
  for (const l of linhas) {
    desenharLinha(ops, med, questoes, l, y, gabarito, corFundo);
    y += l.h + gap;
  }
}

// Cabeçalho simples das páginas de continuação do gabarito.
function cabecalhoContinuacao(m, info, ops) {
  const { largura, margem } = PAGINA;
  const t = `Lição ${info.numero ?? ''} - ${normalizarTexto(info.titulo) || 'Título da lição'} - GABARITO (continuação)`;
  let y = margem + 2;
  for (const s of m.split(t, largura - 2 * margem, 11, 'bold')) {
    y += alturaLinha(11);
    texto(ops, s, margem, y - 0.8, 11, { st: 'bold' });
  }
  y += 1.5;
  ops.push({ t: 'line', x1: margem, y1: y, x2: largura - margem, y2: y, w: LINHA_GROSSA, cor: info.tema.corTitulo });
  return y + 4;
}

// Gabarito: mesmo arranjo do questionário. Se todas as linhas cabem numa
// página, fica igual ao questionário; senão, as que não cabem seguem para
// novas páginas, uma linha (par de perguntas) inteira por vez.
function desenharGabarito(m, cab, med, questoes, arranjo, corFundo) {
  const { altura: alturaPagina, margem } = PAGINA;
  const limite = alturaPagina - margem;
  const linhas = linhasDoArranjo(med, arranjo);
  const ops = [];
  const topo = montarCabecalho(m, cab, true, ops);
  const total = linhas.reduce((s, l) => s + l.h, 0);
  if (total + 1.5 * (POR_COLUNA - 1) <= limite - topo) {
    desenharPagina(ops, med, questoes, arranjo, topo, limite - topo, true, corFundo);
    return [ops];
  }
  const paginas = [ops];
  let atual = ops, y = topo, primeiraDaPagina = true;
  for (const l of linhas) {
    if (!primeiraDaPagina && y + l.h > limite) {
      atual = [];
      paginas.push(atual);
      y = cabecalhoContinuacao(m, cab, atual);
      primeiraDaPagina = true;
    }
    desenharLinha(atual, med, questoes, l, y, true, corFundo);
    y += l.h + GAP_BLOCO_MIN;
    primeiraDaPagina = false;
  }
  return paginas;
}

// ---------------------------------------------------------------------------
// Cálculo principal

/**
 * @param m        medidor: { split(texto, larguraMm, fontePt, estilo), width(texto, fontePt, estilo) }
 * @param conteudo conteúdo normalizado da lição
 * @param info     { tema, logo, numero, trimestreNumero, titulo }
 */
export function calcularLayout(m, conteudo, info) {
  const { altura: alturaPagina, margem } = PAGINA;
  const questoes = conteudo.questoes;
  const cab = { ...info, referencia: conteudo.referencia };
  const corFundo = info.tema.corFundo;

  // Página 1: questionário (é a que precisa caber).
  const ops1 = [];
  const topo1 = montarCabecalho(m, cab, false, ops1);
  const disp1 = alturaPagina - margem - topo1;
  const med1 = questoes.map(q => medirQuestao(m, q, false));
  const arranjo = buscarArranjo(med1, disp1);
  desenharPagina(ops1, med1, questoes, arranjo, topo1, disp1, false, corFundo);

  // Páginas seguintes: gabarito, com o mesmo arranjo (pode ocupar mais de uma página).
  const med2 = questoes.map(q => medirQuestao(m, q, true));
  const gabarito = desenharGabarito(m, cab, med2, questoes, arranjo, corFundo);

  const excessoMm = Math.max(0, arranjo.total - disp1);
  return {
    paginas: [ops1, ...gabarito],
    cabe: arranjo.cabe,
    ocupacao: arranjo.total / disp1,
    excessoMm,
    excessoLinhas: Math.ceil(excessoMm / alturaLinha() - 1e-6),
    reorganizado: arranjo.slots.some((q, s) => q !== s) || arranjo.ordens.some(o => o.some((x, i) => x !== i)),
    slots: arranjo.slots,
    ordens: arranjo.ordens,
  };
}
