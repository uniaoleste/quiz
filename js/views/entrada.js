import { api, modoDemo, rpc, sessao } from '../api.js';
import { h } from '../dom.js';
import { ir, contexto, rotuloAcesso } from '../app.js';

const MSG_LINK = 'Use o link que você recebeu do departamento de MCA. ' +
  'É só abrir o link: ele já dá acesso ao que você precisa.';

function destinoSessao(s) {
  if (!s) return null;
  if (s.tipo === 'trimestre') return `/trimestre/${s.trimestre_id}`;
  if (s.tipo === 'tipo') return `/trimestre/${s.trimestre_id}/${s.tipo_licoes}`;
  return `/licao/${s.licao_id}`;
}

// ---- Página inicial: apresentação do projeto ----
export async function telaEntrada(app) {
  const ctx = await contexto();

  const continuar = [];
  if (ctx.admin) {
    continuar.push(h('a', { class: 'botao', href: '#/admin' }, 'Ir para o painel do administrador'));
  }
  if (ctx.sessao) {
    continuar.push(h('a', { class: 'botao sec', href: `#${destinoSessao(ctx.sessao)}` },
      `Continuar (${rotuloAcesso(ctx.sessao).toLowerCase()})`));
  }

  app.replaceChildren(
    h('main', { class: 'centro' },
      h('div', { class: 'cartao entrada inicio' },
        h('h1', {}, 'Quiz ULB'),
        h('p', { class: 'sub' }, 'Pré-adolescentes e Adolescentes'),
        h('p', {}, 'Aqui as equipes preparam as lições do quiz de cada trimestre: as dez perguntas de cada lição, ' +
          'a resposta certa e a referência bíblica. O app monta a folha do questionário e o gabarito em PDF, ' +
          'prontos para imprimir.'),
        h('div', { class: 'aviso-link' }, h('strong', {}, 'Vai preencher uma lição? '), MSG_LINK),
        continuar.length > 0 && h('div', { class: 'continuar' }, continuar),
        h('p', { class: 'rodape-cartao' }, h('a', { href: '#/admin/login' }, 'Acesso do administrador')))));
}

// ---- Abertura de um link de acesso (#/v/CODIGO) ----
export async function entrarPorLink(app, codigo) {
  const cartao = h('div', { class: 'cartao entrada' },
    h('p', { class: 'carregando-tela' }, h('span', { class: 'spinner' }), 'Abrindo o link…'));
  app.replaceChildren(h('main', { class: 'centro' }, cartao));

  let r;
  try {
    r = await rpc('entrar_voucher', { p_voucher: codigo });
  } catch (e) {
    cartao.replaceChildren(
      h('h1', {}, 'Link inválido'),
      h('p', {}, 'Este link não funciona. Ele pode ter sido copiado pela metade ou substituído por um link novo.'),
      h('div', { class: 'aviso-link' }, 'Peça o link atualizado ao departamento de MCA.'),
      h('p', { class: 'rodape-cartao' }, h('a', { href: '#/' }, 'Ir para o início')));
    return;
  }

  sessao.set({ voucher: codigo, ...r });
  const destino = destinoSessao(r);
  // Quem já informou o nome antes entra direto.
  if (sessao.nome()) return ir(destino);

  const nome = h('input', { id: 'nome', placeholder: 'Para registrar quem editou', maxlength: '60', autocomplete: 'name' });
  const entrar = ev => {
    ev.preventDefault();
    sessao.setNome(nome.value);
    ir(destino);
  };
  cartao.replaceChildren(
    h('h1', {}, 'Bem-vindo(a)!'),
    h('p', { class: 'sub' }, `Este link dá acesso ${rotuloAcesso(r, true)}.`),
    h('form', { onsubmit: entrar },
      h('label', { for: 'nome' }, 'Seu nome ', h('span', { class: 'opcional' }, '(opcional)')),
      nome,
      h('button', { type: 'submit' }, 'Continuar')));
  nome.focus();
}

export async function telaLogin(app) {
  const ctx = await contexto();
  if (ctx.admin) return ir('/admin');

  const erro = h('p', { class: 'erro', role: 'alert' });
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: !modoDemo });
  const senha = h('input', { id: 'senha', type: 'password', autocomplete: 'current-password', required: true });
  const botao = h('button', { type: 'submit' }, 'Entrar');

  async function enviar(ev) {
    ev.preventDefault();
    erro.textContent = '';
    botao.disabled = true;
    try {
      await (await api()).login(email.value.trim(), senha.value);
      ir('/admin');
    } catch (e) {
      erro.textContent = e.message;
    } finally {
      botao.disabled = false;
    }
  }

  app.replaceChildren(
    h('main', { class: 'centro' },
      h('div', { class: 'cartao entrada' },
        h('h1', {}, 'Administrador'),
        modoDemo && h('p', { class: 'aviso' }, 'Modo demonstração: use a senha "admin".'),
        h('form', { onsubmit: enviar },
          h('label', { for: 'email' }, 'E-mail'), email,
          h('label', { for: 'senha' }, 'Senha'), senha,
          erro, botao),
        h('p', { class: 'rodape-cartao' }, h('a', { href: '#/' }, 'Voltar ao início')))));
  email.focus();
}
