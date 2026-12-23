import { useI18n } from 'vue-i18n'

import { useSnackbar } from '@/composables/core/useSnackbar'

/**
 * Anuncia o desfecho de uma operação, resolvendo a mensagem por **convenção**.
 *
 * A chave é `<escopo>_<variante>`, com o escopo nu como reserva:
 *
 * ```
 * billing.errors.payment_method_PAYMENT_IN_PROGRESS   ← variante conhecida
 * billing.errors.payment_method                       ← reserva
 * ```
 *
 * A convenção já existia num lugar só (`useBillingPortal`) e três outros composables tinham cada um
 * o seu mapa literal de código. Três formas de responder a mesma pergunta é a definição de regra
 * duplicada — e a mais frágil das três era justamente a que mais se parecia com o certo.
 *
 * **Erro e sucesso resolvem igual, mas a variante vem de lugares diferentes.** No erro ela chega
 * pronta: é o `code` que o backend mandou. No sucesso não existe — nada na resposta diz "agendado",
 * e é o chamador que a nomeia lendo o payload (`scheduledTypeChange ? 'scheduled' : null`). Por isso
 * `announceSuccess` recebe a variante e `announceFailure` a extrai.
 *
 * ## A caixa da variante diz de onde ela veio
 *
 * `_PAYMENT_IN_PROGRESS` em maiúscula é a palavra do **servidor**: está acoplada a um contrato de
 * outro repositório e não se renomeia por conta própria. `_pix` em minúscula é nome **nosso**, livre
 * para mudar. A distinção nasceu sozinha no `billing.json` antes de ser regra; mantê-la faz o
 * arquivo de locale dizer, sem comentário, o que pode ser mexido.
 *
 * ## Por que `te()` não é detalhe de implementação
 *
 * Sem ele, `t()` devolve **o próprio caminho da chave** quando ela não existe — o usuário leria
 * `billing.errors.payment_method_SOMETHING_NEW` na tela, que é pior que o texto genérico. Era para
 * evitar isso que `useBillingPortal` mantinha um `code === 'X' || code === 'Y'` escrito à mão: uma
 * lista que precisava ser editada a cada código novo do backend, e cujo esquecimento não dava erro
 * nenhum. O `te()` faz a mesma pergunta sem lista para manter.
 *
 * ## Vocabulário e reserva são coisas diferentes
 *
 * Em billing os dois coincidem — `billing.errors.payment_method` é a raiz das variantes **e** o
 * texto genérico —, e por isso a primeira versão tinha só o `scope`. O segundo consumidor mostrou
 * que não é sempre assim: subir e reduzir de tipo **partilham o vocabulário de recusa**
 * (`PAYMENT_IN_PROGRESS` diz a mesma coisa nas duas direções) e têm reservas **diferentes**. Com um
 * parâmetro só, o mesmo texto teria de existir sob dois escopos.
 *
 * Daí o `fallback` opcional. Quando omitido, é o próprio escopo — que é o caso comum e o que
 * mantém a chamada curta.
 *
 * ## O que este resolvedor NÃO resolve
 *
 * Ele torna a mensagem distinta **barata**, não **possível**. Onde o backend manda um código só para
 * situações com remédios diferentes, não há o que interpolar, e cair na reserva é o comportamento
 * correto. A distinção tem de nascer no servidor.
 */
export const useOperationFeedback = () => {
  const { t, te } = useI18n()
  const { showMessage } = useSnackbar()

  /**
   * A chave específica quando ela existe, o escopo nu quando não.
   *
   * @param {string}  scope   raiz da chave, ex.: `'billing.errors.payment_method'`
   * @param {?string} variant sufixo, ex.: `'PAYMENT_IN_PROGRESS'` ou `'pix'`
   */
  const keyFor = (scope, variant) => {
    const specific = variant ? `${scope}_${variant}` : null
    return specific && te(specific) ? specific : scope
  }

  /** O texto que seria exibido, para quem precisa dele sem o toast (alertas, diálogos). */
  const messageFor = (scope, variant, params) => t(keyFor(scope, variant), params ?? {})

  /**
   * O código que o backend mandou, ou `null`.
   *
   * A `message` que vem ao lado dele **nunca** é lida: é inglês técnico, escrito para quem depura,
   * e numa interface em português chega sempre no idioma errado.
   */
  const codeOf = (error) => error?.response?.data?.code ?? null

  const announceSuccess = (scope, variant = null, params = null) =>
    showMessage(messageFor(scope, variant, params), 'success')

  /**
   * @param {string} scope raiz da chave de erro
   * @param {*}      error o erro do axios; só o `code` dele é lido
   * @param {object} [options]
   * @param {string} [options.type] `'error'` por padrão. Use `'info'` quando a recusa **não** é
   *   falha — há casos em que o servidor recusa apontando um caminho melhor, e vermelho ali diz ao
   *   usuário que algo quebrou quando nada quebrou.
   * @param {string} [options.fallback] chave do texto genérico, quando ela não é o próprio escopo.
   *   Necessário onde várias operações partilham o vocabulário de recusa mas têm reservas próprias.
   */
  const announceFailure = (scope, error, { type = 'error', params = null, fallback = null } = {}) =>
    showMessage(t(failureKey(scope, error, fallback), params ?? {}), type)

  /**
   * A chave que a falha resolveu — não o texto.
   *
   * Quem precisa saber se o vocabulário **reconheceu** o código compara com a reserva, e comparar
   * chaves é exato. Comparar os textos renderizados quase funciona: bastaria uma variante com a
   * mesma redação da reserva para o chamador concluir que o código era desconhecido.
   */
  const failureKey = (scope, error, fallback = null) => {
    const code = codeOf(error)
    const specific = code ? `${scope}_${code}` : null
    return specific && te(specific) ? specific : (fallback ?? scope)
  }

  return { announceSuccess, announceFailure, messageFor, failureKey, codeOf }
}
