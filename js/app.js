// Roteador (por hash) e estrutura da página.

import { api, modoDemo, sessao } from './api.js';
import { h, perguntar } from './dom.js';
import { tema } from './temas.js';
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

// Que acesso o link dá. frase: para usar no meio de uma frase ("dá acesso …").
export function rotuloAcesso(s, frase = false) {
  if (s.tipo === 'trimestre') return frase ? 'a todas as lições do trimestre' : 'Link do trimestre';
  if (s.tipo === 'tipo') {
    const nome = tema(s.tipo_licoes).nome;
    return frase ? `às lições de ${nome} do trimestre` : `Link de ${nome}`;
  }
  return frase ? 'a uma lição' : 'Link da lição';
}

export function cabecalho(ctx, extra) {
  let quem = null;
  if (ctx.admin) {
    quem = h('span', { class: 'quem' }, 'Administrador');
  } else if (ctx.sessao) {
    // Quem entrou por link vê o próprio nome e pode trocá-lo (fica registrado nas edições).
    // No celular só o nome aparece (com um ícone), para caber no cabeçalho.
    const conteudo = () => [
      h('span', { class: 'quem-icone', 'aria-hidden': 'true' }),
      h('span', { class: 'quem-acesso' }, `${rotuloAcesso(ctx.sessao)} ·`),
      h('span', { class: `quem-nome ${sessao.nome() ? '' : 'sem-nome'}` }, sessao.nome() || 'sem nome'),
    ];
    quem = h('button', {
      class: 'quem quem-botao', 'data-dica': 'Clique para alterar o seu nome (fica registrado nas edições).',
      'aria-label': 'Alterar o seu nome',
      onclick: async () => {
        const novo = await perguntar('Seu nome (opcional, para registrar quem editou)', sessao.nome());
        if (novo == null) return;
        sessao.setNome(novo);
        quem.replaceChildren(...conteudo());
      },
    }, conteudo());
  }
  return h('header', { class: 'topo' },
    h('a', { class: 'marca', href: ctx.admin ? '#/admin' : '#/' }, 'Quiz'),
    extra,
    h('div', { class: 'topo-dir' },
      quem,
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
        if (e.semAcesso) sessao.limpar(); // o link guardado não vale mais
        app.replaceChildren(
          h('main', { class: 'centro' },
            h('div', { class: 'cartao entrada' },
              h('h2', {}, e.semAcesso ? 'Link sem acesso' : 'Não foi possível abrir esta página'),
              h('p', { class: e.semAcesso ? '' : 'erro' }, e.message),
              h('a', { href: '#/' }, 'Ir para o início'))));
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
