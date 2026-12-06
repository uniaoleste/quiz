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
