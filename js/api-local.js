// Backend de demonstração: imita as funções do Supabase (supabase/schema.sql)
// guardando tudo no localStorage deste navegador. Senha do administrador: "admin".

const CHAVE_DB = 'quiz.demo.db.v4';
const CHAVE_ADMIN = 'quiz.demo.admin';
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LICOES_POR_TRIMESTRE = 13;
const TIPOS = ['adolescentes', 'pre_adolescentes'];
const PREFIXO_TIPO = { adolescentes: 'A', pre_adolescentes: 'P' };

const carregar = () => JSON.parse(localStorage.getItem(CHAVE_DB) || 'null') || { trimestres: [], licoes: [], historico: [], seq: 1 };
const gravar = db => localStorage.setItem(CHAVE_DB, JSON.stringify(db));
const agora = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const erro = msg => { throw new Error(msg); };

function normVoucher(p) {
  const s = String(p || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return s.length === 11 ? `${s[0]}-${s.slice(1, 6)}-${s.slice(6)}` : null;
}

function gerarVoucher(db, prefixo) {
  for (;;) {
    const b = crypto.getRandomValues(new Uint8Array(10));
    const s = [...b].map(x => ALFABETO[x % 32]).join('');
    const v = `${prefixo}-${s.slice(0, 5)}-${s.slice(5)}`;
    const usado = db.trimestres.some(t => t.voucher === v || Object.values(t.vouchers_tipo || {}).includes(v)) ||
      db.licoes.some(l => l.voucher === v);
    if (!usado) return v;
  }
}

const isAdmin = () => localStorage.getItem(CHAVE_ADMIN) === '1';

// Papel de quem chama: 'admin', 'trimestre', 'tipo', 'licao' ou null.
function papel(db, voucher, trimestreId, licaoId, tipo = null) {
  if (isAdmin()) return 'admin';
  const v = normVoucher(voucher);
  if (!v) return null;
  let t = trimestreId, tp = tipo;
  if (licaoId) {
    const l = db.licoes.find(x => x.id === licaoId);
    if (!l) return null;
    if (l.voucher === v) return 'licao';
    t = l.trimestre_id;
    tp = l.tipo;
  }
  const tri = t && db.trimestres.find(x => x.id === t);
  if (!tri) return null;
  if (tri.voucher === v) return 'trimestre';
  const tipoDoVoucher = TIPOS.find(x => tri.vouchers_tipo?.[x] === v);
  if (tipoDoVoucher && (!tp || tp === tipoDoVoucher)) return 'tipo';
  return null;
}

function exigir(p, permitidos) {
  if (!p || !permitidos.includes(p)) erro('Acesso negado.');
}

function validarTrimestre(numero, ano) {
  if (!Number.isInteger(numero) || numero < 1 || numero > 4) erro('O trimestre deve ser de 1 a 4.');
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) erro('Ano inválido.');
}

function rotuloAutor(p, autor) {
  const r = { admin: 'administrador', trimestre: 'link do trimestre', tipo: 'link do tipo' }[p] || 'link da lição';
  const n = String(autor || '').trim();
  return (n ? `${n} · ` : '') + r;
}

const preenchidas = c => (c?.questoes || []).filter(q => String(q.texto || '').trim()).length;
const resumoTrimestre = t => ({ id: t.id, numero: t.numero, ano: t.ano });

function novaLicao(db, trimestreId, tipo, numero) {
  return {
    id: uuid(), trimestre_id: trimestreId, tipo, numero, titulo: '', conteudo: {},
    voucher: gerarVoucher(db, 'L'), versao: 0, atualizado_em: agora(), atualizado_por: null,
  };
}

const funcoes = {
  ping: () => 'ok',
  sou_admin: () => isAdmin(),

  entrar_voucher(db, { p_voucher }) {
    const v = normVoucher(p_voucher);
    const t = v && db.trimestres.find(x => x.voucher === v);
    if (t) return { tipo: 'trimestre', trimestre_id: t.id };
    for (const x of db.trimestres) {
      const tp = TIPOS.find(k => x.vouchers_tipo?.[k] === v);
      if (v && tp) return { tipo: 'tipo', trimestre_id: x.id, tipo_licoes: tp };
    }
    const l = v && db.licoes.find(x => x.voucher === v);
    if (l) return { tipo: 'licao', licao_id: l.id, trimestre_id: l.trimestre_id };
    erro('Link inválido.');
  },

  listar_trimestres(db) {
    exigir(papel(db), ['admin']);
    return [...db.trimestres]
      .sort((a, b) => b.ano - a.ano || b.numero - a.numero)
      .map(t => ({
        ...t,
        qtd_adolescentes: db.licoes.filter(l => l.trimestre_id === t.id && l.tipo === 'adolescentes').length,
        qtd_pre_adolescentes: db.licoes.filter(l => l.trimestre_id === t.id && l.tipo === 'pre_adolescentes').length,
      }));
  },

  criar_trimestre(db, { p_numero, p_ano }) {
    exigir(papel(db), ['admin']);
    validarTrimestre(p_numero, p_ano);
    if (db.trimestres.some(t => t.numero === p_numero && t.ano === p_ano)) erro('Esse trimestre já existe.');
    const t = { id: uuid(), numero: p_numero, ano: p_ano, voucher: gerarVoucher(db, 'T'), vouchers_tipo: {}, criado_em: agora() };
    db.trimestres.push(t);
    for (const tipo of TIPOS) t.vouchers_tipo[tipo] = gerarVoucher(db, PREFIXO_TIPO[tipo]);
    for (const tipo of TIPOS) {
      for (let i = 1; i <= LICOES_POR_TRIMESTRE; i++) db.licoes.push(novaLicao(db, t.id, tipo, i));
    }
    return { id: t.id };
  },

  editar_trimestre(db, { p_id, p_numero, p_ano }) {
    exigir(papel(db), ['admin']);
    const t = db.trimestres.find(x => x.id === p_id) || erro('Trimestre não encontrado.');
    validarTrimestre(p_numero, p_ano);
    if (db.trimestres.some(x => x.id !== p_id && x.numero === p_numero && x.ano === p_ano)) erro('Esse trimestre já existe.');
    Object.assign(t, { numero: p_numero, ano: p_ano });
  },

  excluir_trimestre(db, { p_id }) {
    exigir(papel(db), ['admin']);
    const ids = db.licoes.filter(l => l.trimestre_id === p_id).map(l => l.id);
    db.trimestres = db.trimestres.filter(t => t.id !== p_id);
    db.licoes = db.licoes.filter(l => l.trimestre_id !== p_id);
    db.historico = db.historico.filter(h => !ids.includes(h.licao_id));
  },

  novo_voucher_trimestre(db, { p_id }) {
    exigir(papel(db), ['admin']);
    const t = db.trimestres.find(x => x.id === p_id) || erro('Trimestre não encontrado.');
    t.voucher = gerarVoucher(db, 'T');
    return t.voucher;
  },

  obter_trimestre(db, { p_voucher, p_id }) {
    const p = papel(db, p_voucher, p_id);
    exigir(p, ['admin', 'trimestre', 'tipo']);
    const t = db.trimestres.find(x => x.id === p_id) || erro('Trimestre não encontrado.');
    const soTipo = p === 'tipo' ? TIPOS.find(k => t.vouchers_tipo[k] === normVoucher(p_voucher)) : null;
    const tipos = TIPOS.filter(k => !soTipo || k === soTipo).map(k => ({ tipo: k, voucher: t.vouchers_tipo[k] }));
    const licoes = db.licoes
      .filter(l => l.trimestre_id === t.id && (!soTipo || l.tipo === soTipo))
      .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.numero - b.numero || a.titulo.localeCompare(b.titulo))
      .map(({ conteudo, trimestre_id, ...l }) => ({ ...l, preenchidas: preenchidas(conteudo) }));
    const { vouchers_tipo, ...resto } = t;
    return { ...resto, voucher: p === 'tipo' ? null : t.voucher, papel: p, tipo_acesso: soTipo, tipos, licoes };
  },

  novo_voucher_tipo(db, { p_voucher, p_trimestre_id, p_tipo }) {
    exigir(papel(db, p_voucher, p_trimestre_id, null, p_tipo), ['admin', 'trimestre']);
    if (!TIPOS.includes(p_tipo)) erro('Tipo inválido.');
    const t = db.trimestres.find(x => x.id === p_trimestre_id) || erro('Trimestre não encontrado.');
    t.vouchers_tipo[p_tipo] = gerarVoucher(db, PREFIXO_TIPO[p_tipo]);
    return t.vouchers_tipo[p_tipo];
  },

  criar_licao(db, { p_voucher, p_trimestre_id, p_tipo }) {
    if (!TIPOS.includes(p_tipo)) erro('Tipo inválido.');
    exigir(papel(db, p_voucher, p_trimestre_id, null, p_tipo), ['admin', 'trimestre', 'tipo']);
    if (!db.trimestres.some(t => t.id === p_trimestre_id)) erro('Trimestre não encontrado.');
    const n = Math.max(0, ...db.licoes.filter(l => l.trimestre_id === p_trimestre_id && l.tipo === p_tipo).map(l => l.numero)) + 1;
    const l = novaLicao(db, p_trimestre_id, p_tipo, n);
    db.licoes.push(l);
    return { id: l.id, numero: n };
  },

  excluir_licao(db, { p_voucher, p_licao_id }) {
    exigir(papel(db, p_voucher, null, p_licao_id), ['admin', 'trimestre', 'tipo']);
    db.licoes = db.licoes.filter(l => l.id !== p_licao_id);
    db.historico = db.historico.filter(h => h.licao_id !== p_licao_id);
  },

  novo_voucher_licao(db, { p_voucher, p_licao_id }) {
    exigir(papel(db, p_voucher, null, p_licao_id), ['admin', 'trimestre', 'tipo']);
    const l = db.licoes.find(x => x.id === p_licao_id);
    l.voucher = gerarVoucher(db, 'L');
    return l.voucher;
  },

  obter_licao(db, { p_voucher, p_licao_id }) {
    const p = papel(db, p_voucher, null, p_licao_id);
    exigir(p, ['admin', 'trimestre', 'tipo', 'licao']);
    const l = db.licoes.find(x => x.id === p_licao_id) || erro('Lição não encontrada.');
    const t = db.trimestres.find(x => x.id === l.trimestre_id);
    const { trimestre_id, ...resto } = l;
    return { ...resto, papel: p, trimestre: resumoTrimestre(t) };
  },

  salvar_licao(db, { p_voucher, p_licao_id, p_numero, p_titulo, p_conteudo, p_versao, p_autor }) {
    const p = papel(db, p_voucher, null, p_licao_id);
    exigir(p, ['admin', 'trimestre', 'tipo', 'licao']);
    if (!p_conteudo || typeof p_conteudo !== 'object' || !Array.isArray(p_conteudo.questoes ?? [])) erro('Conteúdo inválido.');
    if (p_numero != null && (!Number.isInteger(p_numero) || p_numero < 1 || p_numero > 999)) erro('Número da lição inválido.');
    const l = db.licoes.find(x => x.id === p_licao_id) || erro('Lição não encontrada.');
    if (p_versao != null && p_versao !== l.versao) {
      const e = new Error('CONFLITO');
      e.detalhe = l.atualizado_por || '';
      throw e;
    }
    const autor = rotuloAutor(p, p_autor);
    Object.assign(l, {
      numero: p_numero ?? l.numero, titulo: String(p_titulo || '').slice(0, 300), conteudo: p_conteudo,
      versao: l.versao + 1, atualizado_em: agora(), atualizado_por: autor,
    });
    const ult = db.historico.filter(h => h.licao_id === l.id).sort((a, b) => b.id - a.id)[0];
    if (ult && ult.salvo_por === autor && Date.now() - Date.parse(ult.salvo_em) < 15 * 60e3) {
      Object.assign(ult, { versao: l.versao, titulo: l.titulo, conteudo: l.conteudo, salvo_em: agora() });
    } else {
      db.historico.push({ id: db.seq++, licao_id: l.id, versao: l.versao, titulo: l.titulo, conteudo: l.conteudo, salvo_em: agora(), salvo_por: autor });
    }
    return { versao: l.versao, atualizado_em: l.atualizado_em, atualizado_por: l.atualizado_por };
  },

  // Revogar: o link deixa de funcionar, sem criar outro.
  revogar_voucher_trimestre(db, { p_id }) {
    exigir(papel(db), ['admin']);
    const t = db.trimestres.find(x => x.id === p_id) || erro('Trimestre não encontrado.');
    t.voucher = null;
  },

  revogar_voucher_tipo(db, { p_voucher, p_trimestre_id, p_tipo }) {
    exigir(papel(db, p_voucher, p_trimestre_id, null, p_tipo), ['admin', 'trimestre']);
    if (!TIPOS.includes(p_tipo)) erro('Tipo inválido.');
    const t = db.trimestres.find(x => x.id === p_trimestre_id) || erro('Trimestre não encontrado.');
    t.vouchers_tipo[p_tipo] = null;
  },

  revogar_voucher_licao(db, { p_voucher, p_licao_id }) {
    exigir(papel(db, p_voucher, null, p_licao_id), ['admin', 'trimestre', 'tipo']);
    const l = db.licoes.find(x => x.id === p_licao_id) || erro('Lição não encontrada.');
    l.voucher = null;
  },

  listar_historico(db, { p_voucher, p_licao_id }) {
    exigir(papel(db, p_voucher, null, p_licao_id), ['admin', 'trimestre', 'tipo', 'licao']);
    return db.historico
      .filter(h => h.licao_id === p_licao_id)
      .sort((a, b) => b.id - a.id)
      .slice(0, 200)
      .map(({ id, versao, salvo_em, salvo_por }) => ({ id, versao, salvo_em, salvo_por }));
  },

  obter_historico(db, { p_voucher, p_licao_id, p_id }) {
    exigir(papel(db, p_voucher, null, p_licao_id), ['admin', 'trimestre', 'tipo', 'licao']);
    return db.historico.find(h => h.id === p_id && h.licao_id === p_licao_id) || erro('Versão não encontrada.');
  },
};

export function criar() {
  return {
    local: true,
    async rpc(nome, params = {}) {
      const f = funcoes[nome] || erro(`Função desconhecida: ${nome}`);
      const db = carregar();
      const r = f(db, structuredClone(params));
      gravar(db);
      return structuredClone(r ?? null);
    },
    async login(_email, senha) {
      if (senha !== 'admin') erro('E-mail ou senha inválidos. (No modo demonstração, a senha é "admin".)');
      localStorage.setItem(CHAVE_ADMIN, '1');
    },
    async logout() {
      localStorage.removeItem(CHAVE_ADMIN);
    },
    async adminLogado() {
      return isAdmin();
    },
  };
}
