# Regras de Repository / HTTP

> **Escopo:** vale apenas para projetos que **consomem uma API** e já têm a camada montada (axios + `src/services/api.js` + `src/repositories/`). Num site estático ou numa app sem backend próprio, esta regra **não se aplica** — não instale axios nem crie a camada por conta própria para "seguir o padrão".
>
> **Catálogo dos repositories e esquema de autenticação:** `.claude/rules/project/catalog-data.md` e `.claude/rules/project/stack.md`.

## Regra principal
**Toda chamada HTTP passa por um repository.** Nunca usar axios diretamente em componentes, views ou composables.

## Caminho: `src/services/api.js` → repository → service → composable/view

- `api.js`: a única instância axios da app — `baseURL`, interceptors de autenticação e de contexto (headers de tenant/workspace), tratamento global de 401.
- Nenhuma outra camada configura axios; nenhuma outra camada lê token.

## Estrutura de diretórios

Repositories agrupados por domínio, um arquivo por recurso:

```
src/repositories/
├── auth/
│   ├── authRepository.js
│   └── userRepository.js
└── {domínio}/
    └── {recurso}Repository.js
```

## Padrão para adicionar métodos

```js
// src/repositories/{domínio}/featureRepository.js
import api from '@/services/api'

export const featureRepository = {
  getAll:  (params)     => api.get('/features', { params }),
  getOne:  (id)         => api.get(`/features/${id}`),
  create:  (data)       => api.post('/features', data),
  update:  (id, data)   => api.put(`/features/${id}`, data),
  delete:  (id)         => api.delete(`/features/${id}`),
}
```

Repository é **só o mapa de endpoints**: sem `try/catch`, sem transformação de payload, sem estado, sem i18n.

## Tratamento de erros

Repositories **não capturam erros** — retornam a promise crua.
O service (`useAsync`) exibe a mensagem via `errorMessage`. O composable captura o throw e retorna `false`.

## Lista que o servidor pagina

*Só onde a API pagina. Lista pequena que chega inteira continua sendo array.*

O contrato é o de cursor: `{ items, nextToken, prevToken, total }`, com `?size=&token=`.

- **O `token` é opaco.** A tela não o lê nem o monta: ele vai e volta como veio.
- **Trocar o filtro descarta o cursor.** O servidor recusa cursor nascido sob outro filtro
  (`400 INVALID_PAGE_CURSOR`). `useCursorPagination` recebe o filtro como fonte reativa e zera
  sozinho, para que uso normal não vire erro. Código base em `scaffold/`.
- **Total e soma vêm do servidor**, de um endpoint de resumo. Somar a página dá "os vinte primeiros"
  e parece um número legítimo.
- **Exportar percorre tudo** (`collectAllPages`). Arquivo com só a página visível mente sem sinal.
- **Com `VDataTableServer`**, a busca e o rodapé nativos ficam desligados. Eles filtrariam e
  paginariam de novo em cima da página que o servidor mandou.
- **Navegar por página ou rolar carregando é decisão de tela, não de contrato.**
  - Na tabela, `CursorPaginationBar`.
  - Na rolagem infinita, acumule os itens e peça o `nextToken` quando o fim ficar visível
    (`v-intersect` ou `VInfiniteScroll`).
  - Guarde a carga em curso para não pedir a mesma página duas vezes: o observador dispara de novo
    enquanto o sentinela continua visível.
  - O projeto escreve qual das duas usa em `.claude/rules/project/stack.md`.

## Quando criar um novo repository

```
Nova funcionalidade de domínio diferente dos existentes → novo arquivo em src/repositories/{domínio}/
Extensão de domínio existente → adicionar ao repository correspondente
```
