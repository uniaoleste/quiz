// Fonte, logos, medição de texto e geração do PDF (jsPDF).
//
// A fonte das planilhas originais (Aptos Narrow) é da Microsoft e não pode
// ser distribuída. Usamos uma fonte condensada livre parecida, carregada
// do CDN e embutida no PDF. A mesma fonte mede e desenha o texto, então o
// encaixe calculado é exatamente o do PDF.

const FONTE = 'Quiz';
const URL_FONTES = {
  normal: 'https://cdn.jsdelivr.net/fontsource/fonts/roboto-condensed@5.2.5/latin-400-normal.ttf',
  bold: 'https://cdn.jsdelivr.net/fontsource/fonts/roboto-condensed@5.2.5/latin-700-normal.ttf',
};

let fontes = null;   // { normal: base64, bold: base64 }
const logos = {};    // caminho -> Promise<{ dataUrl, largura, altura }> (já recortado)

async function baixarBase64(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Não foi possível carregar a fonte do PDF.');
  const bytes = new Uint8Array(await r.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Carrega a imagem e recorta as bordas brancas/transparentes.
function carregarLogo(caminho) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
      let x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const visivel = data[i + 3] > 16 && !(data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245);
          if (visivel) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
      }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = width - 1; y1 = height - 1; }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const r = document.createElement('canvas');
      r.width = w;
      r.height = h;
      r.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, w, h);
      resolve({ dataUrl: r.toDataURL('image/png'), largura: w, altura: h });
    };
    img.onerror = () => reject(new Error('Não foi possível carregar o logo.'));
    img.src = caminho;
  });
}

// Logo sem as bordas brancas (guardado para reuso).
export async function logoRecortado(caminho) {
  logos[caminho] ??= carregarLogo(caminho);
  return logos[caminho];
}

export async function prepararRecursos(caminhoLogo) {
  fontes ??= Object.fromEntries(await Promise.all(
    Object.entries(URL_FONTES).map(async ([estilo, url]) => [estilo, await baixarBase64(url)])));
  return { logo: caminhoLogo ? await logoRecortado(caminhoLogo) : undefined };
}

function novoDoc(orientation = 'portrait') {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation });
  for (const [estilo, b64] of Object.entries(fontes)) {
    const arq = `quiz-${estilo}.ttf`;
    doc.addFileToVFS(arq, b64);
    doc.addFont(arq, FONTE, estilo);
  }
  return doc;
}

let docMedidas = null;

// estilo: 'bold' ou vazio (normal)
export function medidor() {
  if (!fontes) throw new Error('Recursos do PDF ainda não carregados.');
  docMedidas ??= novoDoc();
  const doc = docMedidas;
  const preparar = (fs, estilo) => {
    doc.setFont(FONTE, estilo || 'normal');
    doc.setFontSize(fs);
  };
  return {
    split(texto, largura, fs, estilo) {
      preparar(fs, estilo);
      const linhas = doc.splitTextToSize(texto, largura);
      return linhas.length ? linhas : [''];
    },
    width(texto, fs, estilo) {
      preparar(fs, estilo);
      return doc.getTextWidth(texto);
    },
  };
}

function corRGB(hex = '#000000') {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// paisagem: A4 deitado (usado em "duas por folha").
export function paraPDF(paginas, titulo, { paisagem = false } = {}) {
  const orientacao = paisagem ? 'landscape' : 'portrait';
  const doc = novoDoc(orientacao);
  doc.setProperties({ title: titulo || 'Quiz' });
  paginas.forEach((ops, i) => {
    if (i > 0) doc.addPage('a4', orientacao);
    for (const op of ops) {
      if (op.t === 'text') {
        doc.setFont(FONTE, op.st || 'normal');
        doc.setFontSize(op.fs);
        doc.setTextColor(...corRGB(op.cor));
        doc.text(op.s, op.x, op.y);
      } else if (op.t === 'line') {
        doc.setDrawColor(...corRGB(op.cor));
        doc.setLineWidth(op.w || 0.2);
        doc.line(op.x1, op.y1, op.x2, op.y2);
      } else if (op.t === 'rect') {
        if (op.fill) doc.setFillColor(...corRGB(op.fill));
        if (op.stroke) { doc.setDrawColor(...corRGB(op.stroke)); doc.setLineWidth(op.w || 0.2); }
        doc.rect(op.x, op.y, op.w2, op.h, op.fill && op.stroke ? 'FD' : op.fill ? 'F' : 'S');
      } else if (op.t === 'image') {
        doc.addImage(op.dataUrl, 'PNG', op.x, op.y, op.w2, op.h);
      }
    }
  });
  return doc;
}

// Copia as operações de uma página reduzidas pelo fator s e deslocadas (dx, dy).
function escalarOps(ops, s, dx, dy) {
  return ops.map(op => {
    if (op.t === 'text') return { ...op, x: dx + op.x * s, y: dy + op.y * s, fs: op.fs * s };
    if (op.t === 'line') return { ...op, x1: dx + op.x1 * s, y1: dy + op.y1 * s, x2: dx + op.x2 * s, y2: dy + op.y2 * s, w: (op.w || 0.2) * s };
    if (op.t === 'rect') return { ...op, x: dx + op.x * s, y: dy + op.y * s, w2: op.w2 * s, h: op.h * s, w: (op.w || 0.2) * s };
    if (op.t === 'image') return { ...op, x: dx + op.x * s, y: dy + op.y * s, w2: op.w2 * s, h: op.h * s };
    return op;
  });
}

// Duas cópias da página numa folha A4 deitada: cada cópia fica em A5 (metade
// exata da A4), então nada é cortado; só reduz (fator 1/√2).
export function duasPorFolha(ops) {
  const s = 148.5 / 210;
  return [...escalarOps(ops, s, 0, 0), ...escalarOps(ops, s, 148.5, 0)];
}

// Prévia em SVG, só para conferência durante o desenvolvimento.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function paraSVG(ops) {
  const p = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297"><rect width="210" height="297" fill="#fff"/>'];
  for (const op of ops) {
    if (op.t === 'text') {
      p.push(`<text x="${op.x.toFixed(2)}" y="${op.y.toFixed(2)}" font-size="${(op.fs * 0.352778).toFixed(3)}"` +
        `${op.st === 'bold' ? ' font-weight="bold"' : ''} fill="${op.cor || '#000'}"` +
        ` font-family="'Roboto Condensed', 'Arial Narrow', sans-serif" xml:space="preserve">${esc(op.s)}</text>`);
    } else if (op.t === 'line') {
      p.push(`<line x1="${op.x1}" y1="${op.y1}" x2="${op.x2}" y2="${op.y2}" stroke="${op.cor || '#000'}" stroke-width="${op.w || 0.2}"/>`);
    } else if (op.t === 'rect') {
      p.push(`<rect x="${op.x}" y="${op.y}" width="${op.w2}" height="${op.h}" fill="${op.fill || 'none'}" stroke="${op.stroke || 'none'}" stroke-width="${op.w || 0.2}"/>`);
    } else if (op.t === 'image') {
      p.push(`<image href="${op.dataUrl}" x="${op.x}" y="${op.y}" width="${op.w2}" height="${op.h}"/>`);
    }
  }
  p.push('</svg>');
  return p.join('');
}
