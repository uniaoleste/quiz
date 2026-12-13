// Ações dos links de acesso (trimestre, tipo ou lição), iguais em todas as telas:
// - "Copiar convite": texto pronto para enviar, já com o link;
// - "Novo link": troca o link (o anterior deixa de funcionar);
// - "Revogar link": só encerra o acesso, sem criar outro;
// - "Gerar link": cria um link para quem foi revogado.
import { h, copiar, confirmar, toast } from '../dom.js';

/**
 * @param o.voucher   código atual do link (null: revogado)
 * @param o.alvo      complemento do texto: "do trimestre", "de Adolescentes", "desta lição"
 * @param o.convite   () => texto do convite
 * @param o.gerar     () => Promise (cria/troca o link)
 * @param o.revogar   () => Promise (revoga o link)
 * @param o.podeAlterar se quem está usando pode trocar/revogar este link
 * @param o.depois    () => Promise (recarregar a tela)
 * @param o.classe    classe extra dos botões (ex.: 'pequeno')
 */
export function botoesLink(o) {
  const cls = c => `${c} ${o.classe || ''}`.trim();
  const executar = async (fn, msg) => {
    try {
      await fn();
      toast(msg);
      await o.depois();
    } catch (e) {
      toast(e.message, 'erro');
    }
  };

  const convite = o.voucher
    ? h('button', {
      class: cls('sec'), 'data-dica': `Copia o convite ${o.alvo}: um texto explicando o acesso, já com o link, pronto para enviar.`,
      onclick: () => copiar(o.convite(), 'Convite copiado'),
    }, 'Copiar convite')
    : h('span', {
      class: 'link-revogado', tabindex: 0,
      'data-dica': 'Este link foi revogado e não dá mais acesso.' + (o.podeAlterar ? ' Use “Gerar link” para criar outro.' : ''),
    }, 'Link revogado');

  let trocar = null, revogar = null;
  if (o.podeAlterar) {
    trocar = o.voucher
      ? h('button', {
        class: cls('sec'), 'data-dica': 'Cria um link novo e desativa o atual. Quem tem o link atual precisará do novo convite.',
        onclick: async () => {
          if (!await confirmar(`O link atual ${o.alvo} deixará de funcionar e um novo será criado. ` +
            'Envie o novo convite a quem precisa continuar.', { titulo: 'Gerar novo link?', ok: 'Gerar novo link' })) return;
          await executar(o.gerar, 'Novo link gerado. Copie o convite para enviar.');
        },
      }, 'Novo link')
      : h('button', {
        class: cls('sec'), 'data-dica': 'Cria um link novo para voltar a dar acesso. Depois, copie o convite para enviar.',
        onclick: () => executar(o.gerar, 'Link gerado. Copie o convite para enviar.'),
      }, 'Gerar link');
    revogar = o.voucher && h('button', {
      class: cls('perigo'), 'data-dica': 'Encerra o acesso por este link, sem criar outro. Quem o recebeu não consegue mais abrir nem editar.',
      onclick: async () => {
        if (!await confirmar(`O link ${o.alvo} deixará de funcionar: quem o recebeu não conseguirá mais abrir nem editar. ` +
          'Se precisar, depois é possível gerar um novo link.', { titulo: 'Revogar link?', ok: 'Revogar', perigo: true })) return;
        await executar(o.revogar, 'Link revogado');
      },
    }, 'Revogar link');
  }
  return { convite, trocar, revogar };
}

// Os três botões juntos, numa linha.
export function acoesLink(o) {
  const b = botoesLink(o);
  return h('div', { class: 'voucher-linha' }, b.convite, b.trocar, b.revogar);
}
