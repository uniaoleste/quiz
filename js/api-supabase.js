// Backend real: Supabase. As funções chamadas aqui estão em supabase/schema.sql.

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';

function traduzirErro(error) {
  const msg = error?.message || 'Erro desconhecido.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Sem conexão com o servidor. Verifique a internet.';
  return msg;
}

export function criar(cfg) {
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: true, storageKey: 'quiz.auth' },
  });

  const api = {
    local: false,
    async rpc(nome, params = {}) {
      const { data, error } = await sb.rpc(nome, params);
      if (error) {
        const e = new Error(traduzirErro(error));
        e.detalhe = error.details || '';
        throw e;
      }
      return data;
    },
    async login(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw new Error('E-mail ou senha inválidos.');
      if (!(await api.rpc('sou_admin'))) {
        await sb.auth.signOut();
        throw new Error('Este usuário não é administrador.');
      }
    },
    async logout() {
      await sb.auth.signOut();
    },
    async adminLogado() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return false;
      try { return !!(await api.rpc('sou_admin')); } catch { return false; }
    },
  };
  return api;
}
