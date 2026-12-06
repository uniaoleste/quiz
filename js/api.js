// Escolhe o backend (Supabase ou demonstração local) e guarda a sessão de voucher.

import { CONFIG } from './config.js';

export const modoDemo = !!CONFIG.modoDemo || !CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey;

let backend = null;
export async function api() {
  if (!backend) {
    backend = modoDemo
      ? (await import('./api-local.js')).criar()
      : (await import('./api-supabase.js')).criar(CONFIG);
  }
  return backend;
}

export async function rpc(nome, params) {
  return (await api()).rpc(nome, params);
}

// Sessão de quem entrou com voucher: { voucher, tipo, trimestre_id, licao_id }.
const CHAVE_SESSAO = 'quiz.sessao';
const CHAVE_NOME = 'quiz.nome';

export const sessao = {
  get() {
    try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch { return null; }
  },
  set(v) { localStorage.setItem(CHAVE_SESSAO, JSON.stringify(v)); },
  limpar() { localStorage.removeItem(CHAVE_SESSAO); },
  voucher() { return this.get()?.voucher ?? null; },
  nome() { return localStorage.getItem(CHAVE_NOME) || ''; },
  setNome(n) { localStorage.setItem(CHAVE_NOME, String(n || '').trim()); },
};
