import { api, modoDemo, rpc, sessao } from '../api.js';
import { h } from '../dom.js';
import { ir, contexto } from '../app.js';

function destinoSessao(s) {
  if (!s) return null;
  if (s.tipo === 'trimestre') return `/trimestre/${s.trimestre_id}`;
  if (s.tipo === 'tipo') return `/trimestre/${s.trimestre_id}/${s.tipo_licoes}`;
  return `/licao/${s.licao_id}`;
}

export async function telaEntrada(app, codigoInicial = '') {
  const ctx = await contexto();
  const erro = h('p', { class: 'erro', role: 'alert' });
  const codigo = h('input', {
    id: 'voucher', value: codigoInicial, placeholder: 'Ex.: L-ABCDE-FGHJK',
    autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true,
  });
  const nome = h('input', { id: 'nome', value: sessao.nome(), placeholder: 'Para registrar quem editou', maxlength: '60' });
  const botao = h('button', { type: 'submit' }, 'Entrar');

  async function enviar(ev) {
    ev.preventDefault();
    erro.textContent = '';
    botao.disabled = true;
    try {
      const r = await rpc('entrar_voucher', { p_voucher: codigo.value });
      sessao.setNome(nome.value);
      sessao.set({ voucher: codigo.value.trim().toUpperCase(), ...r });
      ir(destinoSessao(r));
    } catch (e) {
      erro.textContent = e.message;
    } finally {
      botao.disabled = false;
    }
  }

  const continuar = [];
  if (ctx.admin) {
    continuar.push(h('a', { class: 'botao', href: '#/admin' }, 'Ir para o painel do administrador'));
  }
  if (ctx.sessao && !codigoInicial) {
    continuar.push(h('a', { class: 'botao sec', href: `#${destinoSessao(ctx.sessao)}` },
      `Continuar com ${ctx.sessao.voucher}`));
  }

  app.replaceChildren(
    h('main', { class: 'centro' },
      h('div', { class: 'cartao entrada' },
        h('h1', {}, 'Quiz'),
        h('p', { class: 'sub' }, 'Preparação das lições do trimestre'),
        continuar.length > 0 && h('div', { class: 'continuar' }, continuar),
        h('form', { onsubmit: enviar },
          h('label', { for: 'voucher' }, 'Voucher'),
          codigo,
          h('label', { for: 'nome' }, 'Seu nome ', h('span', { class: 'opcional' }, '(opcional)')),
          nome,
          erro,
          botao),
        h('p', { class: 'rodape-cartao' }, h('a', { href: '#/admin/login' }, 'Acesso do administrador')))));
  (codigoInicial ? nome : codigo).focus();
}

export async function entrarPorLink(app, codigo) {
  return telaEntrada(app, codigo);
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
        h('p', { class: 'rodape-cartao' }, h('a', { href: '#/' }, 'Entrar com voucher')))));
  email.focus();
}
