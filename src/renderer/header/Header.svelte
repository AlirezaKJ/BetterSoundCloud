<script lang="ts">
  import { onMount } from 'svelte'
  import { t } from '@shared/language'
  import type { NavState, WindowState } from '@shared/ipc'
  import WindowControls from '../lib/WindowControls.svelte'

  let nav = $state<NavState>({ canGoBack: false, canGoForward: false, loading: false })
  let win = $state<WindowState>({ maximized: false, focused: true })

  onMount(() => {
    const offNav = window.bsc.onNavState((s) => {
      nav = s
    })
    const offWin = window.bsc.onWindowState((s) => {
      win = s
    })
    return () => {
      offNav()
      offWin()
    }
  })
</script>

<!--
  The whole strip is a drag region; interactive elements opt back out with
  `-webkit-app-region: no-drag`. This is what replaces v0.7.x's SCI.js, which appended
  <li> elements into SoundCloud's own React-managed `.header__navMenu` and overwrote
  `innerHTML` on three live React nodes.
-->
<!-- Always left to right: the bar lines up with SoundCloud's page, which is, and gives way to the
     window buttons in SoundCloud's own header, at its right. -->
<header
  dir="ltr"
  data-bsc-header
  data-loading={nav.loading}
  class:macos={window.bsc.platform === 'darwin'}
  class:unfocused={!win.focused}
>
  <div class="nav" data-bsc-header-nav>
    <button
      title={t('common.back')}
      aria-label={t('common.back')}
      disabled={!nav.canGoBack}
      onclick={() => window.bsc.back()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg>
    </button>
    <button
      title={t('common.forward')}
      aria-label={t('common.forward')}
      disabled={!nav.canGoForward}
      onclick={() => window.bsc.forward()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
    </button>
    <!--
      Reload, or Stop while SoundCloud's page loads, as in a browser. One button that changes
      rather than two that swap: a keyboard user who pressed Reload keeps focus on it.
    -->
    <button
      data-bsc-header-reload
      title={nav.loading ? t('header.stop') : t('common.reload')}
      aria-label={nav.loading ? t('header.stopLoading') : t('common.reload')}
      onclick={() => (nav.loading ? window.bsc.stop() : window.bsc.reload())}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if nav.loading}
          <path d="M7 7l10 10M17 7 7 17" />
        {:else}
          <path d="M20 11a8 8 0 1 0-2.3 5.7" />
          <path d="M20 5v6h-6" />
        {/if}
      </svg>
    </button>
  </div>

  {#if nav.loading}
    <!-- The page-status wait line, run along this bar's own bottom hairline. -->
    <div class="loading" aria-hidden="true" data-bsc-header-loading><span></span></div>
  {/if}

  <div class="title" data-bsc-header-title>BetterSoundCloud</div>

  <div class="controls" data-bsc-header-controls>
    <!--
      Hands the window to SoundCloud: this bar disappears and the window buttons reappear
      inside SoundCloud's own header. The button to come back sits there.
    -->
    <button
      title={t('header.hideThisBar')}
      aria-label={t('header.hideBar')}
      onclick={() => window.bsc.toggleMenuBar()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
        />
      </svg>
    </button>

    <!--
      A cog, not a sun. The earlier icon was a circle with eight radiating lines, which
      reads as a brightness or theme control — and BetterSoundCloud has no theme toggle in
      the header; appearance lives inside settings.
    -->
    <button
      title={t('common.settings')}
      aria-label={t('common.settings')}
      onclick={() => window.bsc.toggleSettings()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="3.1" />
        <path
          d="M19.1 14.4a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.56-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.56 1.03z"
        />
      </svg>
    </button>
    <WindowControls maximized={win.maximized} />
  </div>
</header>

<style>
  header {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    height: var(--bsc-header-height);
    padding: 0 2px 0 6px;
    background: var(--bsc-header-bg);
    border-bottom: 1px solid var(--bsc-border);
    user-select: none;
    -webkit-app-region: drag;
  }

  header.macos {
    padding-left: 80px;
  }

  header.unfocused {
    color: var(--bsc-text-disabled);
  }

  .nav,
  .controls {
    display: flex;
    align-items: center;
    gap: 2px;
    -webkit-app-region: no-drag;
  }

  .controls {
    margin-left: auto;
  }

  .title {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    max-width: calc(100% - 400px);
    pointer-events: none;
    text-align: center;
    font-size: 12px;
    font-weight: 500;
    color: var(--bsc-text-secondary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: inherit;
    cursor: default;
  }

  button:hover:not(:disabled) {
    background: var(--bsc-bg-hover);
  }

  button:disabled {
    color: var(--bsc-text-disabled);
  }

  button:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /*
   * While the page loads, the wait line from the page-status surface (DESIGN.md "Motion") crosses
   * the bar along its bottom hairline: 2px of Muted Ink, never the accent, the same 1.4s and the
   * same curve. The outer span is the bar's width and carries the segment at its left edge, so the
   * crossing is a transform of the whole width rather than a guess at it.
   */
  .loading {
    position: absolute;
    inset: auto 0 -1px;
    height: 2px;
    overflow: hidden;
    pointer-events: none;
  }

  .loading span {
    position: absolute;
    inset: 0;
    animation: cross 1.4s cubic-bezier(0.65, 0, 0.35, 1) infinite;
  }

  .loading span::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 12%;
    background: var(--bsc-text-secondary);
  }

  @keyframes cross {
    from {
      transform: translateX(-12%);
    }
    to {
      transform: translateX(100%);
    }
  }

  /* A still segment would read as a stuck bar; the Stop glyph says it on its own. */
  @media (prefers-reduced-motion: reduce) {
    .loading {
      display: none;
    }
  }
</style>
