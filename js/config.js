// Configuração do Supabase.
//
// supabaseUrl / supabaseAnonKey: dados do projeto (Project Settings > API).
// A chave "publishable" é pública por natureza: a segurança vem das regras
// do banco (supabase/schema.sql).
//
// modoDemo: true faz o app rodar só no navegador (localStorage), sem usar o
// Supabase. Senha do administrador nesse modo: "admin".

export const CONFIG = {
  modoDemo: false,
  supabaseUrl: 'https://xjbgsbpprukrhiygyqdb.supabase.co',
  supabaseAnonKey: 'sb_publishable_5SQU9ozWI8iIcHh0NpLpSQ_I5tzonRE',
};
