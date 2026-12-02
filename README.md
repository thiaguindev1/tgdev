# Coração & Imagens — Estoque e Inventário

Código da aplicação hospedada no Railway. Os registros do estoque, histórico, inventário e ativos do layout ficam armazenados no PostgreSQL **e não são incluídos neste repositório**.

## Variáveis necessárias

- `DATABASE_URL`: conexão PostgreSQL fornecida pelo Railway.
- `ADMIN_PASSWORD`: senha administrativa definida no painel de variáveis do Railway.
- `PORT`: fornecida automaticamente pelo Railway (padrão 3000).

## Execução

`bun install && bun run start`

O aplicativo espera encontrar no banco as tabelas `legacy_state`, `site_asset_chunks`, `products`, `devices`, `moves` e `sessions`. Não use um banco vazio sem antes preparar o esquema.

**Segurança:** nunca commite senhas, arquivos de backup do banco ou inventários de rede internos. Este repositório é público.
