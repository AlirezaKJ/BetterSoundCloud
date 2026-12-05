<script lang="ts">
  import { onMount } from 'svelte'
  import type { NowPlaying } from '@shared/now-playing'
  import type { VisualizerConfig } from '@shared/visualizer'
  import { NO_VISUALIZER } from '@shared/visualizer'
  import MilkDrop from '../lib/MilkDrop.svelte'

  /*
   * The Visualizer behind SoundCloud's page (CLAUDE.md §22, "Behind the page"): MilkDrop's light,
   * its black taken out (`glow`), so the patterns float under SoundCloud's page, which main makes
   * see-through while this view exists: over the glass and the desktop with Glass on, over a plain
   * dark ground without it.
   *
   * This view is the bottom of the window, under SoundCloud's page, so it is never clicked and
   * never in the way. Main draws it only while a track is loaded; here it shows only while
   * SoundCloud plays, and fades away on pause. As strongly as the plugin's setting says, so the
   * page's words stay readable over a busy preset.
   */

  let config = $state<VisualizerConfig>(NO_VISUALIZER)
  let nowPlaying = $state<NowPlaying | null>(null)
  /** MilkDrop could not start here: nothing is drawn, as there is no Bars behind the page. */
  let failed = $state(false)
  let milkdrop = $state<{ step(by: number): void } | null>(null)
  /** The preset's name, shown a moment after a step or a like; '' otherwise. */
  let name = $state('')
  /** The preset showing, and whether it is liked. */
  let current = ''
  let liked = $state(false)
  let likes: string[] = []
  let stepped = false
  let nameTimer: ReturnType<typeof setTimeout> | null = null
  const NAME_MS = 3500

  onMount(() => {
    // Subscribe first, then read, so no change can slip between the two.
    const stopConfig = window.bsc.onVisualizer((next) => {
      config = next
    })
    const stopPlaying = window.bsc.onNowPlaying((np) => {
      nowPlaying = np
    })
    void window.bsc.getVisualizer().then((next) => {
      if (next) config = next
    })
    void window.bsc.getNowPlaying().then((np) => (nowPlaying = np))
    // Its shortcuts and the right-click menu: this view is under the page, so it never has the keys.
    const stopStep = window.bsc.onVisualBackdropStep((by) => {
      stepped = true
      milkdrop?.step(by)
    })
    // A like or unlike of the preset showing names it, with its heart, for a moment.
    const stopLikes = window.bsc.onMilkdropLikes((next) => {
      const was = likes.includes(current)
      likes = next
      const now = next.includes(current)
      if (current && was !== now) {
        liked = now
        announce(current)
      }
    })
    void window.bsc.getMilkdropLikes().then((next) => {
      if (next) likes = next
    })
    return () => {
      stopConfig()
      stopPlaying()
      stopStep()
      stopLikes()
      if (nameTimer) clearTimeout(nameTimer)
    }
  })

  const playing = $derived(nowPlaying?.playing ?? false)

  /** A preset came on: tell main, and name it for a moment if the listener stepped to it. */
  function preset(next: string): void {
    current = next
    window.bsc.reportBackdropPreset(next)
    if (!stepped) return
    stepped = false
    liked = likes.includes(next)
    announce(next)
  }

  function announce(next: string): void {
    name = next
    if (nameTimer) clearTimeout(nameTimer)
    nameTimer = setTimeout(() => {
      name = ''
      nameTimer = null
    }, NAME_MS)
  }
</script>

<div class="backdrop" data-bsc-visual-backdrop>
  {#if config.backdrop === 'milkdrop' && !failed}
    <MilkDrop
      bind:this={milkdrop}
      onpreset={preset}
      presets={config.presets}
      onlyLiked={config.presetSet === 'liked'}
      track={nowPlaying?.url ?? ''}
      running={playing}
      hidden={!playing}
      glow
      strength={config.backdropStrength}
      onfail={() => {
        failed = true
      }}
    />
  {/if}
  {#if name}
    <p class="name" role="status">{liked ? '♥ ' : ''}{name}</p>
  {/if}
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    background: transparent;
    overflow: hidden;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    pointer-events: none;
  }

  /* Above SoundCloud's play bar, at the left, where its page is usually bare. No plate or shadow:
     they would smear over the glass (§17). */
  .name {
    position: fixed;
    left: 24px;
    bottom: 72px;
    max-width: 60%;
    margin: 0;
    overflow: hidden;
    color: rgb(255 255 255 / 80%);
    font: 600 13px var(--bsc-font);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
