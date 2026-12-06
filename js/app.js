// Roteador (por hash) e estrutura da página.

import { api, modoDemo, sessao } from './api.js';
import { h } from './dom.js';
import { telaEntrada, telaLogin, entrarPorLink } from './views/entrada.js';
import { telaAdmin } from './views/admin.js';
import { telaTrimestre, telaTipo } from './views/trimestre.js';
import { telaLicao } from './views/licao.js';

const rotas = [
  [/^\/?$/, telaEntrada],
  [/^\/v\/([^/]+)$/, entrarPorLink],
  [/^\/admin\/login$/, telaLogin],
  [/^\/admin$/, telaAdmin],
  [/^\/trimestre\/([^/]+)$/, telaTrimestre],
  [/^\/trimestre\/([^/]+)\/([a-z_]+)$/, telaTipo],
  [/^\/licao\/([^/]+)$/, telaLicao],
];

// Uma tela pode registrar uma verificação antes de sair (ex.: alterações não salvas).
let guarda = null;
export function definirGuarda(fn) { guarda = fn; }

export function ir(caminho) {
  location.hash = `#${caminho}`;
}

// Contexto de quem está usando: administrador e/ou voucher.
export async function contexto() {
  const admin = await (await api()).adminLogado();
  return { admin, sessao: sessao.get() };
}

export async function sair() {
  sessao.limpar();
  await (await api()).logout();
  ir('/');
}

export function cabecalho(ctx, extra) {
  const quem = ctx.admin ? 'Administrador'
    : ctx.sessao?.tipo === 'trimestre' ? 'Voucher do trimestre'
    : ctx.sessao?.tipo === 'tipo' ? 'Voucher do tipo'
    : ctx.sessao?.tipo === 'licao' ? 'Voucher da lição' : null;
  return h('header', { class: 'topo' },
    h('a', { class: 'marca', href: ctx.admin ? '#/admin' : '#/' }, 'Quiz'),
    extra,
    h('div', { class: 'topo-dir' },
      quem && h('span', { class: 'quem' }, quem),
      quem && h('button', { class: 'sec pequeno', onclick: sair }, 'Sair')));
}

let caminhoAtual = null;
let ignorarProxima = false;

async function rotear() {
  if (ignorarProxima) { ignorarProxima = false; return; }
  const caminho = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  if (guarda && caminhoAtual !== null && caminho !== caminhoAtual) {
    const ok = await guarda();
    if (!ok) {
      ignorarProxima = true;
      location.hash = `#${caminhoAtual}`;
      return;
    }
  }
  guarda = null;
  caminhoAtual = caminho;

  const app = document.getElementById('app');
  app.replaceChildren(h('div', { class: 'carregando' }, 'Carregando…'));
  for (const [re, tela] of rotas) {
    const m = caminho.match(re);
    if (m) {
      try {
        await tela(app, ...m.slice(1));
      } catch (e) {
        console.error(e);
        app.replaceChildren(
          h('main', { class: 'centro' },
            h('div', { class: 'cartao' },
              h('h2', {}, 'Não foi possível abrir esta página'),
              h('p', { class: 'erro' }, e.message),
              h('a', { href: '#/' }, 'Voltar ao início'))));
      }
      return;
    }
  }
  ir('/');
}

window.addEventListener('hashchange', rotear);
if (modoDemo) {
  document.body.prepend(h('div', { class: 'faixa-demo' },
    'Modo demonstração: os dados ficam salvos apenas neste navegador. Para usar o Supabase, mude modoDemo para false em js/config.js.'));
}
rotear();
