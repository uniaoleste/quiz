import { rpc } from '../api.js';
import { h, trocar, copiar, confirmar, dialogo, dataHora, linkVoucher, toast } from '../dom.js';
import { ir, contexto, cabecalho } from '../app.js';
import { rotuloTrimestre } from '../temas.js';

export function conviteTrimestre(t) {
  return `Quiz – ${rotuloTrimestre(t)}\nVocê pode gerenciar e preencher as lições deste trimestre (Adolescentes e Pré-adolescentes).\n` +
    `Acesse: ${linkVoucher(t.voucher)}\nVoucher: ${t.voucher}`;
}

const anoAtual = () => new Date().getFullYear();

function seletorNumero(valor) {
  return h('select', { required: true },
    [1, 2, 3, 4].map(n => h('option', { value: String(n), selected: n === valor }, `${n}º trimestre`)));
}

function campoAno(valor) {
  return h('input', { type: 'number', min: '2000', max: '2100', step: '1', required: true, value: String(valor), class: 'ano' });
}

export async function telaAdmin(app) {
  const ctx = await contexto();
  if (!ctx.admin) return ir('/admin/login');

  const lista = h('div', { class: 'lista-trimestres' });
  const numero = seletorNumero(1);
  const ano = campoAno(anoAtual());

  async function acao(fn, msg) {
    try {
      await fn();
      if (msg) toast(msg);
      await carregar();
    } catch (e) {
      toast(e.message, 'erro');
    }
  }

  async function editar(t) {
    const num = seletorNumero(t.numero);
    const a = campoAno(t.ano);
    const r = await dialogo({
      titulo: 'Editar trimestre',
      conteudo: h('div', { class: 'form-linha' },
        h('label', { class: 'campo' }, 'Trimestre', num),
        h('label', { class: 'campo' }, 'Ano', a)),
      botoes: [{ valor: 'cancelar', texto: 'Cancelar', classe: 'sec' }, { valor: 'ok', texto: 'Salvar' }],
    });
    if (!r) return;
    await acao(() => rpc('editar_trimestre', { p_id: t.id, p_numero: +num.value, p_ano: +a.value }), 'Trimestre atualizado');
  }

  function cartao(t) {
    return h('div', { class: 'cartao trimestre' },
      h('div', { class: 'tri-info' },
        h('a', { class: 'tri-titulo', href: `#/trimestre/${t.id}` }, rotuloTrimestre(t)),
        h('div', { class: 'meta' },
          `Adolescentes: ${t.qtd_adolescentes} lições · Pré-adolescentes: ${t.qtd_pre_adolescentes} lições · criado em ${dataHora(t.criado_em)}`),
        h('div', { class: 'voucher-linha' },
          h('code', {}, t.voucher),
          h('button', { class: 'sec pequeno', onclick: () => copiar(t.voucher, 'Voucher copiado') }, 'Copiar voucher'),
          h('button', { class: 'sec pequeno', onclick: () => copiar(conviteTrimestre(t), 'Convite copiado') }, 'Copiar convite'))),
      h('div', { class: 'tri-acoes' },
        h('a', { class: 'botao', href: `#/trimestre/${t.id}` }, 'Abrir'),
        h('button', { class: 'sec', onclick: () => editar(t) }, 'Editar'),
        h('button', {
          class: 'sec', onclick: async () => {
            if (!await confirmar('O voucher atual deixará de funcionar. Quem o recebeu precisará do novo.', { titulo: 'Gerar novo voucher?', ok: 'Gerar' })) return;
            await acao(() => rpc('novo_voucher_trimestre', { p_id: t.id }), 'Novo voucher gerado');
          },
        }, 'Novo voucher'),
        h('button', {
          class: 'perigo', onclick: async () => {
            if (!await confirmar(`O ${rotuloTrimestre(t)} e todas as suas lições (dos dois tipos) serão excluídos definitivamente. Não há como desfazer.`,
              { titulo: 'Excluir trimestre?', ok: 'Excluir', perigo: true })) return;
            await acao(() => rpc('excluir_trimestre', { p_id: t.id }), 'Trimestre excluído');
          },
        }, 'Excluir')));
  }

  async function carregar() {
    const trimestres = await rpc('listar_trimestres');
    trocar(lista, trimestres.length === 0
      ? h('p', { class: 'vazio' }, 'Nenhum trimestre ainda. Crie o primeiro acima.')
      : trimestres.map(cartao));
  }

  async function criar(ev) {
    ev.preventDefault();
    try {
      const r = await rpc('criar_trimestre', { p_numero: +numero.value, p_ano: +ano.value });
      ir(`/trimestre/${r.id}`);
    } catch (e) {
      toast(e.message, 'erro');
    }
  }

  app.replaceChildren(
    cabecalho(ctx),
    h('main', { class: 'pagina' },
      h('h1', {}, 'Trimestres'),
      h('form', { class: 'cartao form-linha', onsubmit: criar },
        h('label', { class: 'campo' }, 'Novo trimestre', numero),
        h('label', { class: 'campo' }, 'Ano', ano),
        h('button', { type: 'submit' }, 'Criar'),
        h('span', { class: 'meta' }, 'Já vem com 13 lições de Adolescentes e 13 de Pré-adolescentes.')),
      lista));
  await carregar();
}
