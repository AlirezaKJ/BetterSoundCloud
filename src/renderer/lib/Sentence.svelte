<script lang="ts">
  import type { Snippet } from 'svelte'
  import { splitTags } from '@shared/language'

  /*
   * A text with an element in it, such as a link. In the language file the element's words are
   * marked with a tag, so a translator can put them wherever their sentence needs them:
   *
   *   "about.notesElsewhere": "They are on <link>GitHub</link>."
   *
   *   <Sentence text={t('about.notesElsewhere')}>
   *     {#snippet element(words)}<a href={RELEASES}>{words}</a>{/snippet}
   *   </Sentence>
   *
   * The text itself is never rendered as HTML, whatever a language file says.
   */
  let { text, element }: { text: string; element: Snippet<[string]> } = $props()
</script>

{#each splitTags(text) as part, i (i)}{#if part.tagged}{@render element(
      part.words
    )}{:else}{part.words}{/if}{/each}
