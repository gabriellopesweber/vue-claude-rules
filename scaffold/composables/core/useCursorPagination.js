import { computed, ref, watch } from 'vue'

/** Itens por página quando ninguém escolhe. */
export const DEFAULT_PAGE_SIZE = 20

/**
 * As opções do seletor.
 *
 * O teto é **50 porque o servidor recusa mais** (`CursorPageRequest.MAX_SIZE`), e oferecer 100 aqui
 * devolveria 50 sem avisar — o usuário pediria cem e contaria cinquenta.
 */
export const PAGE_SIZE_OPTIONS = [10, 20, 50]

/** O maior tamanho que o servidor aceita (`CursorPageRequest.MAX_SIZE`). */
export const MAX_PAGE_SIZE = 50

/**
 * Percorre a listagem inteira, página a página, e devolve tudo.
 *
 * **É para exportar, e só.** A tela navega por páginas de propósito; o arquivo, não — um CSV com as
 * vinte linhas visíveis, gerado com o nome da exportação do período, mente sem nenhum sinal. Foi o
 * que a paginação quase fez com o `ExportMenu`, que monta o CSV a partir das linhas em memória.
 *
 * Pede o **máximo por página** para gastar o mínimo de requisições: um mês real do financeiro cabe
 * em uma ou duas. E tem **teto de páginas** — não porque alguém vá exportar dez mil linhas de
 * propósito, mas porque um `nextToken` que nunca esvazia (bug de servidor, cursor mal formado)
 * viraria laço infinito na aba do usuário, e um arquivo truncado é melhor que um navegador travado.
 *
 * @param {Function} fetchPage recebe `(token, size)` e devolve a página
 * @param {number} maxPages teto de páginas a percorrer
 * @returns {Promise<Array>} todos os itens, na ordem em que o servidor os devolveu
 */
export const collectAllPages = async (fetchPage, maxPages = 40) => {
  const all = []
  let token = null

  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(token, MAX_PAGE_SIZE)
    all.push(...(result?.items ?? []))
    token = result?.nextToken ?? null
    if (!token) break
  }

  return all
}

/**
 * Navegação de páginas por cursor, contra o contrato do backend
 * (`{ items, nextToken, prevToken, total }`).
 *
 * **Nenhuma tela desta base tinha paginação antes disto** — os repositories mandavam filtros e
 * recebiam a lista inteira. Não há formato antigo a preservar; há uma forma a estabelecer.
 *
 * ## O que ele guarda que a tela esqueceria
 *
 * **Trocar o filtro descarta o cursor.** Pedir a "próxima página" depois de mudar a busca não é
 * próxima página: é emendar dois resultados distintos, e o usuário não teria como notar. O backend
 * recusa (`400 INVALID_PAGE_CURSOR`) justamente para o erro não passar calado — mas deixar a tela
 * bater nesse 400 seria transformar em erro o que é uso normal. Aqui o cursor cai sozinho quando o
 * filtro muda, e a lista recomeça.
 *
 * Por isso o filtro entra como **fonte reativa**, e não como argumento de `load()`: argumento
 * depende de cada chamador lembrar de passá-lo igual todas as vezes.
 *
 * ## O que ele deliberadamente não faz
 *
 * **Não acumula páginas.** A escolha de produto foi navegação anterior/próxima com total visível
 * ("20 de 347"), não rolagem infinita. Acumular exigiria decidir o que fazer ao voltar, e a resposta
 * honesta seria "nada" — o que faria o botão de voltar não fazer nada.
 *
 * **Não conhece workspace.** Quem zera na troca é a tela, pela primitiva de carga
 * (`useWorkspaceScopedLoad`), como todo o resto.
 *
 * @param {Function} fetchPage recebe `(token, size)` e devolve `{ items, nextToken, prevToken, total }`
 * @param {import('vue').Ref|Function} filterKey o filtro atual, em forma comparável; mudou, o
 *   cursor cai
 * @param {number} initialSize itens por página iniciais
 * @returns {object} estado e ações da paginação
 */
export function useCursorPagination(fetchPage, filterKey, initialSize = DEFAULT_PAGE_SIZE) {
  const items = ref([])
  const total = ref(0)
  const nextToken = ref(null)
  const prevToken = ref(null)
  const isLoading = ref(false)

  // Guardado para o rótulo "N de TOTAL": sem ele a tela mostraria o tamanho da página pedida, e não
  // o que de fato veio — que difere na última página.
  const loadedCount = computed(() => items.value.length)

  const pageSize = ref(initialSize)

  /**
   * Quantos registros ficaram para trás da página atual.
   *
   * Existe para a tela poder dizer **qual** faixa está exibindo. "Exibindo 2 de 12" na página 2 lê
   * como se dez registros tivessem sumido; "Exibindo 11–12 de 12" diz a verdade.
   *
   * Keyset não sabe o deslocamento — é o preço de não usar offset —, então ele é **contado pela
   * navegação**: avançar soma o tamanho da página que se deixou, voltar subtrai o da página que
   * chegou. Se registros forem criados ou apagados no meio da navegação, a contagem desliza alguns
   * números. É aproximação de rótulo, e assumida: o alternativo seria um `COUNT` posicional por
   * página, caro, para consertar um dígito que ninguém confere.
   */
  const offset = ref(0)

  // O cursor que trouxe a página atual, guardado para `reload()`. Sem ele, atualizar depois de uma
  // edição só seria possível voltando à primeira página — e quem edita alguém na página 3 não
  // espera ser levado para o começo.
  const currentToken = ref(null)

  const load = async (token = null) => {
    isLoading.value = true
    currentToken.value = token
    try {
      const page = await fetchPage(token, pageSize.value)
      items.value = page?.items ?? []
      total.value = page?.total ?? 0
      nextToken.value = page?.nextToken ?? null
      prevToken.value = page?.prevToken ?? null
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Carrega a **primeira** página, do começo.
   *
   * Nome escolhido por precisão: `reset` sugeria limpar e não buscar, e quem lia a chamada na
   * montagem de uma tela perguntava o que estava sendo zerado antes de existir algo.
   *
   * **Não é o mesmo que `load()`.** `load()` busca a primeira página mas não mexe no deslocamento,
   * e o gatilho que roda na montagem roda também na **troca de workspace** — onde já se pode estar
   * na página 3. Ali `load()` mostraria "Exibindo 21–40" para a primeira página do espaço novo.
   *
   * @returns {Promise<void>} quando a página tiver chegado
   */
  const loadFirstPage = () => {
    offset.value = 0
    return load(null)
  }

  /**
   * Rebusca a página atual.
   *
   * Para depois de **editar** ou **excluir**: o registro mudou, e a tela precisa refletir isso sem
   * arrancar o usuário de onde ele estava. Para **criação** use `loadFirstPage()` — o registro novo
   * pode cair em qualquer página, e o total mudou.
   *
   * @returns {Promise<void>} quando a página tiver sido rebuscada
   */
  const reload = () => load(currentToken.value)

  const goNext = async () => {
    if (!nextToken.value) return
    // Somado com o tamanho da página que se **deixa**, não da que chega: é quanto fica para trás.
    const leaving = items.value.length
    await load(nextToken.value)
    offset.value += leaving
  }

  const goPrev = async () => {
    if (!prevToken.value) return
    await load(prevToken.value)
    // Subtrai o tamanho da página que **chegou** — só se sabe quantos são depois de recebê-la.
    offset.value = Math.max(0, offset.value - items.value.length)
  }

  // O cursor nasceu sob um filtro; com outro filtro ele não vale. Recomeçar aqui é o que impede a
  // tela de emendar duas buscas — e de bater no 400 que o servidor devolveria.
  watch(() => (typeof filterKey === 'function' ? filterKey() : filterKey?.value), () => {
    loadFirstPage()
  })

  // Trocar o tamanho volta à primeira página. O cursor continuaria **válido** — o tamanho não entra
  // na impressão digital do filtro —, mas continuar do meio com outra régua confunde: quem pede 50
  // depois de estar na página 3 espera ver o começo, não as cinquenta seguintes ao ponto onde
  // estava.
  watch(pageSize, () => {
    loadFirstPage()
  })

  return {
    items,
    pageSize,
    total,
    loadedCount,
    /** Índice 1-based do primeiro item da página; 0 quando não há nenhum. */
    rangeStart: computed(() => (items.value.length ? offset.value + 1 : 0)),
    isLoading,
    hasNext: computed(() => !!nextToken.value),
    hasPrev: computed(() => !!prevToken.value),
    load,
    loadFirstPage,
    reload,
    goNext,
    goPrev,
  }
}
