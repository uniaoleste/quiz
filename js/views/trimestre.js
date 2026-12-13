import { rpc, sessao } from '../api.js';
import { h, trocar, copiar, confirmar, dataHora, linkVoucher, toast } from '../dom.js';
import { ir, contexto, cabecalho } from '../app.js';
import { QTD_QUESTOES } from '../layout.js';
import { conviteTrimestre } from './admin.js';
import { logoRecortado } from '../render.js';
import { acoesLink, botoesLink } from './links.js';
import { TIPOS, ORDEM_TIPOS, tema, rotuloTrimestre, rotuloCompleto } from '../temas.js';

function conviteTipo(t, tipo, voucher) {
  return `Quiz – ${rotuloCompleto(t, tipo)}\nVocê pode gerenciar e preencher as lições de ${tema(tipo).nome} deste trimestre.\n` +
    `Acesse: ${linkVoucher(voucher)}`;
}

function conviteLicao(t, l) {
  const nome = `Lição ${l.numero}${l.titulo ? `: ${l.titulo}` : ''}`;
  return `Quiz – ${rotuloCompleto(t, l.tipo)}\n${nome}\nPreencha as perguntas desta lição.\n` +
    `Acesse: ${linkVoucher(l.voucher)}`;
}

// Quem pode ver o trimestre (ou um tipo dele): administrador, link do
// trimestre ou, para o seu tipo, link do tipo. (Internamente, o código de
// cada link continua se chamando "voucher".)
async function acessoTrimestre(id, tipo = null) {
  const ctx = await contexto();
  const s = ctx.sessao;
  const ok = ctx.admin
    || (s?.tipo === 'trimestre' && s.trimestre_id === id)
    || (s?.tipo === 'tipo' && s.trimestre_id === id && (!tipo || tipo === s.tipo_licoes));
  if (!ok) {
    ir(s ? '/' : '/admin/login');
    return null;
  }
  return { ctx, voucher: ctx.admin ? null : sessao.voucher() };
}

async function acaoComToast(fn, msg, depois) {
  try {
    await fn();
    if (msg) toast(msg);
    await depois();
  } catch (e) {
    toast(e.message, 'erro');
  }
}

// Ações do link de um tipo (convite, novo link, revogar).
function linhaVoucherTipo(t, tipo, voucher, { podeTrocar, voucherSessao, recarregar }) {
  const params = { p_voucher: voucherSessao, p_trimestre_id: t.id, p_tipo: tipo };
  return acoesLink({
    voucher, alvo: `de ${tema(tipo).nome}`, classe: 'pequeno', podeAlterar: podeTrocar,
    convite: () => conviteTipo(t, tipo, voucher),
    gerar: () => rpc('novo_voucher_tipo', params),
    revogar: () => rpc('revogar_voucher_tipo', params),
    depois: recarregar,
  });
}

// ---- Página do trimestre: link e escolha do tipo ----
export async function telaTrimestre(app, id) {
  const acesso = await acessoTrimestre(id);
  if (!acesso) return;
  const { ctx, voucher } = acesso;
  // Quem tem o link de um tipo vai direto para as lições desse tipo.
  if (!ctx.admin && ctx.sessao?.tipo === 'tipo') return ir(`/trimestre/${id}/${ctx.sessao.tipo_licoes}`);

  const corpo = h('main', { class: 'pagina' });
  app.replaceChildren(cabecalho(ctx), corpo);

  async function carregar() {
    const t = await rpc('obter_trimestre', { p_voucher: voucher, p_id: id });

    const opcoes = ORDEM_TIPOS.map(tipo => {
      const tm = TIPOS[tipo];
      const licoes = t.licoes.filter(l => l.tipo === tipo);
      const completas = licoes.filter(l => l.preenchidas >= QTD_QUESTOES).length;
      const vt = t.tipos.find(x => x.tipo === tipo)?.voucher;
      const img = h('img', { alt: '' });
      logoRecortado(tm.logo).then(l => { img.src = l.dataUrl; }, () => { img.src = tm.logo; });
      return h('div', { class: 'cartao opcao-tipo', style: `--cor-tipo: ${tm.corTitulo}; --fundo-tipo: ${tm.corFundo}` },
        h('a', { class: 'opcao-link', href: `#/trimestre/${id}/${tipo}` },
          img,
          h('div', {},
            h('div', { class: 'opcao-nome' }, tm.nome),
            h('div', { class: 'meta' }, `${licoes.length} lições · ${completas} com as ${QTD_QUESTOES} perguntas`)),
          h('span', { class: 'seta' }, '→')),
        t.tipos.some(x => x.tipo === tipo) && h('div', { class: 'opcao-voucher' },
          h('div', { class: 'rotulo' }, `Link de ${tm.nome}`),
          linhaVoucherTipo(t, tipo, vt, { podeTrocar: true, voucherSessao: voucher, recarregar: carregar })));
    });

    trocar(corpo,
      ctx.admin && h('a', { class: 'voltar', href: '#/admin' }, '← Trimestres'),
      h('h1', {}, rotuloTrimestre(t)),
      h('div', { class: 'cartao voucher-destaque' },
        h('div', {},
          h('div', { class: 'rotulo' }, 'Link do trimestre'),
          h('div', { class: 'meta' }, 'Quem tiver este link pode gerenciar e preencher todas as lições, dos dois tipos.')),
        acoesLink({
          voucher: t.voucher, alvo: 'do trimestre', podeAlterar: ctx.admin,
          convite: () => conviteTrimestre(t),
          gerar: () => rpc('novo_voucher_trimestre', { p_id: t.id }),
          revogar: () => rpc('revogar_voucher_trimestre', { p_id: t.id }),
          depois: carregar,
        })),
      h('h2', {}, 'Escolha o tipo'),
      h('p', { class: 'meta' }, 'Cada tipo tem também o seu link, para quem vai cuidar só das lições daquele tipo.'),
      h('div', { class: 'opcoes-tipo' }, opcoes));
  }

  await carregar();
}

// ---- Lições de um tipo dentro do trimestre ----
export async function telaTipo(app, id, tipo) {
  if (!TIPOS[tipo]) return ir(`/trimestre/${id}`);
  const acesso = await acessoTrimestre(id, tipo);
  if (!acesso) return;
  const { ctx, voucher } = acesso;
  const tm = tema(tipo);
  const corpo = h('main', { class: 'pagina', style: `--cor-tipo: ${tm.corTitulo}` });
  app.replaceChildren(cabecalho(ctx), corpo);

  const acao = (fn, msg) => acaoComToast(fn, msg, carregar);

  async function carregar() {
    const t = await rpc('obter_trimestre', { p_voucher: voucher, p_id: id });
    const licoes = t.licoes.filter(l => l.tipo === tipo);
    const vt = t.tipos.find(x => x.tipo === tipo)?.voucher;
    const soEsteTipo = t.papel === 'tipo';

    const linhas = licoes.map(l => {
      const link = botoesLink({
        voucher: l.voucher, alvo: 'desta lição', classe: 'pequeno', podeAlterar: true,
        convite: () => conviteLicao(t, l),
        gerar: () => rpc('novo_voucher_licao', { p_voucher: voucher, p_licao_id: l.id }),
        revogar: () => rpc('revogar_voucher_licao', { p_voucher: voucher, p_licao_id: l.id }),
        depois: carregar,
      });
      return h('tr', {},
      h('td', { class: 'num' }, l.numero),
      h('td', {},
        h('a', { href: `#/licao/${l.id}` }, l.titulo || h('span', { class: 'sem-titulo' }, 'Sem título')),
        h('div', { class: 'meta' }, l.versao > 0 ? `Editada ${dataHora(l.atualizado_em)} · ${l.atualizado_por || ''}` : 'Ainda não editada')),
      h('td', {},
        h('span', { class: `progresso ${l.preenchidas >= QTD_QUESTOES ? 'completo' : ''}` }, `${l.preenchidas}/${QTD_QUESTOES}`)),
      h('td', { class: 'acoes' },
        h('a', { class: 'botao pequeno', href: `#/licao/${l.id}` }, 'Abrir'),
        link.convite,
        h('details', { class: 'menu' },
          h('summary', { class: 'sec pequeno botao' }, '⋯'),
          h('div', { class: 'menu-itens' },
            link.trocar,
            link.revogar,
            h('button', {
              class: 'perigo pequeno', onclick: async () => {
                if (!await confirmar(`A lição ${l.numero} e todo o seu conteúdo serão excluídos definitivamente. Os números das outras lições não mudam.`,
                  { titulo: 'Excluir lição?', ok: 'Excluir', perigo: true })) return;
                await acao(() => rpc('excluir_licao', { p_voucher: voucher, p_licao_id: l.id }), 'Lição excluída');
              },
            }, 'Excluir')))));
    });

    trocar(corpo,
      !soEsteTipo && h('a', { class: 'voltar', href: `#/trimestre/${id}` }, `← ${rotuloTrimestre(t)}`),
      h('h1', { class: 'titulo-tipo-pagina' }, h('span', { class: 'tipo-rotulo' }, tm.nome), h('span', { class: 'meta-h1' }, rotuloTrimestre(t))),
      t.tipos.some(x => x.tipo === tipo) && h('div', { class: 'cartao voucher-tipo' },
        h('div', { class: 'rotulo' }, `Link de ${tm.nome}`),
        linhaVoucherTipo(t, tipo, vt, { podeTrocar: !soEsteTipo, voucherSessao: voucher, recarregar: carregar }),
        h('div', { class: 'meta' }, `Quem tiver este link pode gerenciar e preencher as lições de ${tm.nome} deste trimestre.`)),
      h('div', { class: 'barra-titulo' },
        h('h2', {}, 'Lições'),
        h('button', {
          onclick: () => acao(async () => {
            const r = await rpc('criar_licao', { p_voucher: voucher, p_trimestre_id: id, p_tipo: tipo });
            toast(`Lição ${r.numero} criada`);
          }),
        }, '+ Nova lição')),
      licoes.length === 0
        ? h('p', { class: 'vazio' }, 'Nenhuma lição. Use "+ Nova lição".')
        : h('div', { class: 'tabela-wrap' },
          h('table', { class: 'tabela' },
            h('thead', {}, h('tr', {},
              h('th', {}, 'Nº'), h('th', {}, 'Lição'), h('th', {}, 'Perguntas'), h('th', {}, ''))),
            h('tbody', {}, linhas))));
  }

  await carregar();
}
