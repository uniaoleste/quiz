// Pequenos utilitários de interface (sem framework).

export function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return el;
}

// Como replaceChildren, mas aceita listas e ignora null/false.
export function trocar(el, ...filhos) {
  el.replaceChildren(...filhos.flat(Infinity).filter(f => f != null && f !== false));
}

export function toast(msg, tipo = 'ok') {
  const area = document.getElementById('toasts');
  const el = h('div', { class: `toast toast-${tipo}`, role: 'status' }, msg);
  area.append(el);
  setTimeout(() => el.classList.add('saindo'), 2600);
  setTimeout(() => el.remove(), 3000);
}

export async function copiar(texto, msg = 'Copiado!') {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' }, texto);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(msg);
}

// Diálogo genérico. botoes: [{ valor, texto, classe }]. Resolve com o valor escolhido
// (ou null se fechado). Com campo: resolve com o texto digitado.
export function dialogo({ titulo, mensagem, botoes, campo, conteudo }) {
  return new Promise(resolve => {
    let input = null;
    if (campo) {
      input = h('input', { type: campo.tipo || 'text', value: campo.valor ?? '', placeholder: campo.placeholder || '' });
    }
    const dlg = h('dialog', { class: 'dialogo' },
      h('form', { method: 'dialog' },
        titulo && h('h3', {}, titulo),
        mensagem && h('p', { class: 'dlg-msg' }, mensagem),
        conteudo,
        input,
        h('div', { class: 'dlg-botoes' },
          botoes.map(b => h('button', { value: b.valor, class: b.classe || '' }, b.texto)))));
    dlg.addEventListener('close', () => {
      const v = dlg.returnValue;
      dlg.remove();
      if (!v || v === 'cancelar') return resolve(null);
      resolve(campo ? input.value : v);
    });
    document.body.append(dlg);
    dlg.showModal();
    if (input) { input.focus(); input.select(); }
  });
}

export const confirmar = (mensagem, { titulo = 'Confirmar', ok = 'Confirmar', perigo = false } = {}) =>
  dialogo({
    titulo, mensagem,
    botoes: [{ valor: 'cancelar', texto: 'Cancelar', classe: 'sec' }, { valor: 'ok', texto: ok, classe: perigo ? 'perigo' : '' }],
  }).then(v => v === 'ok');

export const perguntar = (titulo, valor = '', tipo = 'text') =>
  dialogo({
    titulo, campo: { valor, tipo },
    botoes: [{ valor: 'cancelar', texto: 'Cancelar', classe: 'sec' }, { valor: 'ok', texto: 'OK' }],
  });

export function dataHora(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function linkVoucher(voucher) {
  return `${location.origin}${location.pathname}#/v/${voucher}`;
}

// Dicas de ferramenta: qualquer elemento com data-dica mostra o texto ao passar
// o mouse (ou ao focar pelo teclado). A dica flutua sobre a página, então não é
// cortada por tabelas com rolagem nem por cartões com overflow escondido.
(function iniciarDicas() {
  let caixa = null, alvo = null, timer = null;

  function esconder() {
    clearTimeout(timer);
    alvo = null;
    if (caixa) caixa.hidden = true;
  }

  function mostrar(el) {
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.className = 'dica-flutuante';
      caixa.setAttribute('role', 'tooltip');
      caixa.id = 'dica-flutuante';
      document.body.append(caixa);
    }
    caixa.textContent = el.dataset.dica;
    caixa.hidden = false;
    const r = el.getBoundingClientRect(), c = caixa.getBoundingClientRect(), m = 8;
    let top = r.top - c.height - 8;
    if (top < m) top = r.bottom + 8; // sem espaço acima: mostra abaixo
    const left = Math.min(Math.max(r.left + r.width / 2 - c.width / 2, m), innerWidth - c.width - m);
    caixa.style.top = `${top}px`;
    caixa.style.left = `${left}px`;
  }

  function entrar(e, atraso) {
    const el = e.target.closest?.('[data-dica]');
    if (!el || el === alvo) return;
    esconder();
    alvo = el;
    timer = setTimeout(() => alvo === el && el.isConnected && mostrar(el), atraso);
  }

  document.addEventListener('mouseover', e => entrar(e, 350));
  document.addEventListener('mouseout', e => {
    if (alvo && !alvo.contains(e.relatedTarget)) esconder();
  });
  document.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) entrar(e, 0); });
  document.addEventListener('focusout', esconder);
  document.addEventListener('click', esconder, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') esconder(); });
  addEventListener('scroll', esconder, true);
})();

// Menus "⋯" (<details class="menu">): os itens flutuam sobre a página, para não
// ficarem presos dentro de tabelas com rolagem. Abrem para baixo ou, sem espaço,
// para cima; fecham ao clicar fora, ao escolher um item, com Esc ou ao rolar.
(function iniciarMenus() {
  const abertos = () => document.querySelectorAll('details.menu[open]');
  const fechar = (exceto) => abertos().forEach(d => { if (d !== exceto) d.open = false; });

  function posicionar(d) {
    const itens = d.querySelector('.menu-itens');
    if (!itens) return;
    itens.classList.add('flutuante');
    const r = d.querySelector('summary').getBoundingClientRect(), c = itens.getBoundingClientRect(), m = 8;
    let top = r.bottom + 4;
    if (top + c.height > innerHeight - m && r.top - c.height - 4 >= m) top = r.top - c.height - 4;
    const left = Math.min(Math.max(r.right - c.width, m), innerWidth - c.width - m);
    itens.style.top = `${top}px`;
    itens.style.left = `${left}px`;
  }

  document.addEventListener('toggle', e => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.classList.contains('menu') || !d.open) return;
    fechar(d);
    posicionar(d);
  }, true);

  document.addEventListener('click', e => {
    const d = e.target.closest?.('details.menu');
    if (!d) return fechar();
    if (e.target.closest('.menu-itens button')) d.open = false; // item escolhido
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
  addEventListener('scroll', e => { if (!e.target.closest?.('.menu-itens')) fechar(); }, true);
  addEventListener('resize', () => fechar());
})();
