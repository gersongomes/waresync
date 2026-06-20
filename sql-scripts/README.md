# Waresync — Scripts SQL

Esta pasta contém todas as migrações da base de dados Supabase.
Execute por ordem numérica no **SQL Editor** do Supabase Dashboard.

## Ordem de execução

| # | Ficheiro | Descrição |
|---|----------|-----------|
| 001 | `001_init.sql` | Schema completo: enums, tabelas, RLS, funções, seed inicial (empresa demo + super admin) |

## Convenções

- Cada novo pedido de alteração ao schema gera um novo ficheiro `00X_descricao.sql`
- Nunca editar scripts já executados em produção
- Sempre incluir `GRANT` para `authenticated` / `service_role` em tabelas do schema `public`
- RLS **sempre** activo em tabelas com dados de utilizadores
- Funções que tocam em tabelas com RLS devem ser `SECURITY DEFINER` com `SET search_path = public`

## Seed inicial (001_init.sql)

Cria:
- 1 empresa demo: **Waresync Demo**
- Roles: `super_admin`, `admin`, `warehouse`, `employee`

⚠️ Após criar a sua conta na app (signup normal), execute no SQL Editor:

```sql
-- Promover utilizador a SUPER ADMIN (substitua pelo seu email)
SELECT public.promote_to_super_admin('seu-email@exemplo.com');
```
