<script lang="ts">
  import { t } from '@shared/language'
  import type { LanguageList } from '@shared/language-file'
  import StatusText from './StatusText.svelte'

  /*
   * Under Settings → General → Language: how much of the chosen language is translated, what is
   * wrong with a file someone is writing, and the way to add one. A language needs no code and no
   * build: a file in the languages folder is enough (docs/TRANSLATING.md).
   */

  let {
    list,
    chosen
  }: {
    list: LanguageList
    /** The setting's value: a language code, or 'system'. */
    chosen: string
  } = $props()

  const GUIDE = 'https://github.com/AlirezaKJ/BetterSoundCloud/blob/main/docs/TRANSLATING.md'
  /** Enough to start fixing; the next ones show once these are gone. */
  const MISTAKES_SHOWN = 5

  const code = $derived(chosen === 'system' ? list.system : chosen)
  const language = $derived(list.languages.find((one) => one.code === code))
  const mistakes = $derived(language?.mistakes.slice(0, MISTAKES_SHOWN) ?? [])
  const more = $derived((language?.mistakes.length ?? 0) - mistakes.length)
</script>

<div class="status" data-bsc-language-status>
  {#if !language}
    <StatusText
      lead={t('languages.missing.state')}
      detail={t('languages.missing.rest', { file: `${chosen}.json` })}
    />
  {:else if language.missing > 0 || !language.builtIn}
    <StatusText
      lead={t('languages.translated.state', {
        translated: language.translated,
        total: language.total
      })}
      detail={t('languages.translated.rest')}
    />
  {/if}

  {#if mistakes.length > 0}
    <!-- For whoever is writing the file, so in English, like the file's keys. -->
    <ul class="mistakes" lang="en" dir="ltr">
      {#each mistakes as mistake (mistake)}<li>{mistake}</li>{/each}
      {#if more > 0}<li>And {more} more.</li>{/if}
    </ul>
  {/if}

  <div class="buttons">
    <button type="button" onclick={() => window.bsc.openLanguagesFolder()}
      >{t('languages.openFolder')}</button
    >
    {#if language && !language.builtIn && code === list.current}
      <!-- The file is read as the app starts, so its author needs this after every edit. -->
      <button type="button" onclick={() => window.bsc.restartApp()}
        >{t('languages.readAgain')}</button
      >
    {/if}
    <a href={GUIDE} target="_blank" rel="noreferrer">{t('languages.guide')}</a>
  </div>
</div>

<style>
  .status {
    margin-top: 8px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--bsc-text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .mistakes {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    color: var(--bsc-text-primary);
    overflow-wrap: anywhere;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
  }

  /* The panel's one button language, as the update line's. */
  button {
    padding: 4px 12px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
    cursor: default;
  }

  button:hover {
    background: var(--bsc-bg-hover);
  }

  a {
    color: inherit;
    font-size: 13px;
  }

  button:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }
</style>
