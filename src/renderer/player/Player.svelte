<script lang="ts">
  import { onMount } from 'svelte'
  import { t } from '@shared/language'
  import type { PageTheme } from '@shared/page-theme'
  import type { VisualViewState } from '@shared/visualizer'
  import type { DownloadButtonState } from '@shared/downloads'

  /*
   * Our buttons at the right-hand end of SoundCloud's play controls.
   *
   * Same mechanism as the window controls over their header: a small transparent
   * WebContentsView that Electron composites above the SoundCloud view, with a matching
   * strip of padding reserved in their bar so nothing of theirs ends up underneath. Nothing
   * is inserted into SoundCloud's document.
   *
   * v0.7.x did the opposite — `playControls__elements.appendChild(...)` of four hand-built
   * nodes into their React-managed player, which is why it broke on their releases.
   *
   * The lyrics button opens and closes the lyrics pane, and is pressed while it is open. The
   * showcase button takes the window full screen with the showcase; it has no pressed state,
   * because the showcase covers it while open. The visualizer button opens the Visualizer's view of
   * its own over the page, and is there only while that plugin offers it; it comes first, so the
   * other two never move when it comes and goes (main widens the reservation by the same 34px).
   * Download, there while a plugin offers it (the Downloader), comes before it for the same
   * reason; it is disabled while a press is being answered, and the app's notification says how
   * it went.
   *
   * The glyph colour follows SOUNDCLOUD's light/dark setting, not ours. This overlay is a
   * separate document composited over their bar, so it cannot inherit their colours the way
   * the injected theme does with `currentColor` — main tells it instead. Hard-coded white
   * disappeared entirely the moment somebody chose Light in SoundCloud's settings.
   */

  let page = $state<PageTheme>('dark')
  let lyricsShown = $state(false)
  let visualView = $state<VisualViewState>({ available: false, open: false })
  let download = $state<DownloadButtonState>({ available: false, busy: false })

  onMount(() => {
    const stopTheme = window.bsc.onPageTheme((theme) => {
      page = theme
    })
    const stopLyrics = window.bsc.onLyricsShown((shown) => {
      lyricsShown = shown
    })
    const stopVisualView = window.bsc.onVisualViewState((state) => {
      visualView = state
    })
    const stopDownload = window.bsc.onDownloadButton((state) => {
      download = state
    })
    return () => {
      stopTheme()
      stopLyrics()
      stopVisualView()
      stopDownload()
    }
  })
</script>

<!-- Left to right like SoundCloud's play bar around it, whatever the app's language. -->
<div class="player" dir="ltr" data-bsc-player-controls class:light={page === 'light'}>
  {#if download.available}
    <button
      class="btn"
      title={download.busy ? t('player.downloading') : t('player.download')}
      aria-label={t('player.download')}
      aria-busy={download.busy}
      disabled={download.busy}
      onclick={() => window.bsc.downloadPlaying()}
    >
      <!-- An arrow down into a tray. -->
      <svg viewBox="0 -960 960 960" aria-hidden="true">
        <path
          d="M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z"
        />
      </svg>
    </button>
  {/if}

  {#if visualView.available}
    <button
      class="btn"
      class:on={visualView.open}
      title={visualView.open ? t('common.hideVisualizer') : t('common.showVisualizer')}
      aria-label={t('common.visualizer')}
      aria-pressed={visualView.open}
      onclick={() => window.bsc.toggleVisualView()}
    >
      <!-- Three bars of a level meter. -->
      <svg viewBox="0 -960 960 960" aria-hidden="true">
        <path d="M160-160v-320h160v320H160Zm240 0v-640h160v640H400Zm240 0v-440h160v440H640Z" />
      </svg>
    </button>
  {/if}

  <button
    class="btn"
    class:on={lyricsShown}
    title={lyricsShown ? t('common.hideLyrics') : t('common.showLyrics')}
    aria-label={t('common.lyrics')}
    aria-pressed={lyricsShown}
    onclick={() => window.bsc.toggleLyrics()}
  >
    <!-- Microphone, matching the glyph v0.7.x used for the lyrics page. -->
    <svg viewBox="0 -960 960 960" aria-hidden="true">
      <path
        d="M480-400q-50 0-85-35t-35-85v-240q0-50 35-85t85-35q50 0 85 35t35 85v240q0 50-35 85t-85 35Zm-40 280v-123q-104-14-172-93t-68-184h80q0 83 58.5 141.5T480-320q83 0 141.5-58.5T680-520h80q0 105-68 184t-172 93v123h-80Z"
      />
    </svg>
  </button>

  <button
    class="btn"
    title={t('common.showcase')}
    aria-label={t('common.showcase')}
    onclick={() => window.bsc.openShowcase()}
  >
    <!-- Screen with a play triangle, matching v0.7.x's showcase glyph. -->
    <svg viewBox="0 -960 960 960" aria-hidden="true">
      <path d="m380-300 280-180-280-180v360ZM80-160v-640h800v640H80Z" />
    </svg>
  </button>
</div>

<style>
  /*
   * Transparent all the way down, so SoundCloud's player bar shows through behind the
   * glyphs and the two read as one bar.
   */
  :global(html),
  :global(body) {
    background: transparent;
    overflow: hidden;
  }

  .player {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    height: 100vh;
    padding-right: 14px;
    /* Matches the white SoundCloud uses for the like/repost/queue icons immediately to the
       left. Their bar is dark in both of their themes, so this is fixed rather than following
       our own appearance setting — the same reasoning as the header overlay. */
    color: #fff;
  }

  /* SoundCloud's own dark grey for icons on a light page — not pure black, which reads as
     heavier than everything around it. */
  .player.light {
    color: #333;
  }

  .btn {
    display: grid;
    place-items: center;
    /* Never let the flex row squash these. Measured without it: the buttons collapsed from
       30px to the 17px icon, which is the shape a too-narrow reservation would produce. */
    flex: none;
    width: 30px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .btn:hover {
    background: rgb(255 255 255 / 14%);
  }

  .btn:active {
    background: rgb(255 255 255 / 22%);
  }

  /* A white wash is invisible on a light page, so the hover inverts with the theme. */
  .player.light .btn:hover {
    background: rgb(0 0 0 / 8%);
  }

  .player.light .btn:active {
    background: rgb(0 0 0 / 14%);
  }

  /* Busy: still there, so nothing moves, but plainly not pressable. */
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
    background: transparent;
  }

  .btn:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  /* Open: the accent marks the state, as the system's rule says it may. */
  .btn.on {
    color: var(--bsc-accent);
  }

  .btn svg {
    width: 17px;
    height: 17px;
    fill: currentcolor;
  }
</style>
