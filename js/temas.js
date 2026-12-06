// Tipos de quiz. A estrutura é a mesma; mudam só alguns detalhes visuais.
// As cores vêm das planilhas originais.

export const TIPOS = {
  adolescentes: {
    nome: 'Adolescentes',
    titulo: 'ADOLESCENTES',
    corTitulo: '#C00000',
    corFundo: '#D6DEE3',
    logo: 'assets/logo-adolescentes.png',
  },
  pre_adolescentes: {
    nome: 'Pré-adolescentes',
    titulo: 'PRÉ-ADOLESCENTES',
    corTitulo: '#2E663E',
    corFundo: '#8BB898',
    logo: 'assets/logo-pre-adolescentes.png',
  },
};

export const ORDEM_TIPOS = ['adolescentes', 'pre_adolescentes'];

export const tema = tipo => TIPOS[tipo] || TIPOS.adolescentes;

// "4º Trimestre de 2026"
export const rotuloTrimestre = t => `${t.numero}º Trimestre de ${t.ano}`;
// "4º Trimestre de 2026 · Adolescentes"
export const rotuloCompleto = (t, tipo) => `${rotuloTrimestre(t)} · ${tema(tipo).nome}`;
