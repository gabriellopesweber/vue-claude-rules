<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'

const { t } = useI18n()
const { mobile } = useDisplay()

const props = defineProps({
  /** Quantos itens a página atual traz — é o que dá o fim da faixa. */
  count: { type: Number, default: 0 },
  /** Quantos registros o filtro alcança. Vem do servidor, nunca da soma da página. */
  total: { type: Number, default: 0 },
  /**
   * A posição do primeiro item da página, 1-based.
   *
   * Keyset não sabe o deslocamento — é o preço de não usar offset —, então quem o conta é a
   * navegação, e ele desliza se alguém criar ou apagar registro no meio dela. É aproximação de
   * rótulo, assumida.
   */
  rangeStart: { type: Number, default: 0 },
  hasNext: { type: Boolean, default: false },
  hasPrev: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  pageSize: { type: Number, default: 20 },
  pageSizeOptions: { type: Array, default: () => [10, 20, 50] },
  /** Prefixo dos `data-test`, para cada consumidor manter os seus seletores. */
  testPrefix: { type: String, default: 'pagination' },
})

const emit = defineEmits(['next', 'prev', 'update:pageSize'])

// A faixa, e não a contagem da página: "Exibindo 11–12 de 12" em vez de "Exibindo 2 de 12", que na
// página 2 sugere registros faltando.
const rangeLabel = computed(() => {
  if (!props.count) return t('common.pagination.empty')
  const from = props.rangeStart || 1
  return t('common.pagination.showing', { from, to: from + props.count - 1, total: props.total })
})
</script>

<template>
  <div
    class="pagination-bar d-flex align-center justify-space-between ga-2 py-2"
    :class="mobile ? 'ps-4 pe-2' : 'ps-6 pe-4'"
    :data-test="`${testPrefix}-pagination`"
  >
    <span class="text-caption text-medium-emphasis flex-shrink-0">
      {{ rangeLabel }}
    </span>

    <!--
      Um grupo só, com espaçamento parelho.

      Antes eram dois — tamanho e setas —, com `ga-4` entre eles e `ga-1` dentro: o número ficava
      longe da seta anterior e as setas coladas uma na outra, sem que nada na tela explicasse a
      diferença. Controles que fazem parte da mesma decisão são lidos como um bloco.
    -->
    <div class="d-flex align-center ga-2 flex-shrink-0">
      <span class="text-caption text-medium-emphasis d-none d-sm-inline">
        {{ t('common.pagination.per_page') }}
      </span>
      <!--
        Menu com botão, e não `v-select`.

        A primeira versão usava `v-select variant="plain"` e precisava de overrides de padding no
        `v-field__input` para caber no rodapé — o valor subia como sobrescrito e o chevron
        descolava. Um botão de texto alinha com as setas ao lado por construção, sem brigar com os
        internos do campo.
      -->
      <v-menu>
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            variant="text"
            size="small"
            density="comfortable"
            append-icon="mdi-menu-down"
            class="text-none page-size-btn"
            :data-test="`${testPrefix}-page-size`"
          >
            {{ pageSize }}
          </v-btn>
        </template>
        <v-list density="compact">
          <v-list-item
            v-for="option in pageSizeOptions"
            :key="option"
            :active="option === pageSize"
            :title="String(option)"
            :data-test="`${testPrefix}-page-size-option`"
            @click="emit('update:pageSize', option)"
          />
        </v-list>
      </v-menu>

      <v-btn
        variant="text"
        size="small"
        icon="mdi-chevron-left"
        density="comfortable"
        :aria-label="t('common.pagination.previous')"
        :disabled="!hasPrev || loading"
        :data-test="`${testPrefix}-prev`"
        @click="emit('prev')"
      />
      <v-btn
        variant="text"
        size="small"
        icon="mdi-chevron-right"
        density="comfortable"
        :aria-label="t('common.pagination.next')"
        :disabled="!hasNext || loading"
        :data-test="`${testPrefix}-next`"
        @click="emit('next')"
      />
    </div>
  </div>
</template>

<style scoped>
.pagination-bar {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  background: rgba(var(--v-theme-surface-light), 0.4);
  min-height: 52px;
}

/* Compacto o bastante para o rodape nao competir com o conteudo acima. */
.page-size-btn {
  min-width: 0;
  padding-inline: 8px;
  font-size: 0.8125rem;
}

/* O chevron do menu e indicador, nao icone de acao: colado ao numero, e mais discreto. */
:deep(.page-size-btn .v-btn__append) {
  margin-inline-start: 0;
  opacity: 0.6;
}
</style>
