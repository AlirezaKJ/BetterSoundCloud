<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { fade } from 'svelte/transition'
  import { currentLanguage, t } from '@shared/language'
  import type { LanguageList } from '@shared/language-file'
  import { SECTIONS, SETTINGS, SETTING_KEYS, defaults } from '@shared/settings-schema'
  import type { Section, SettingDef, SettingKey, Settings } from '@shared/settings-schema'
  import {
    appliesNote,
    groupLabel,
    optionLabel,
    sectionLabel,
    settingHelp,
    settingLabel
  } from '@shared/setting-words'
  import { attributeSelector, otherEntries, searchSettings } from '@shared/settings-search'
  import type { SearchEntry, SearchHit } from '@shared/settings-search'
  import type { ThemeSummary } from '@shared/themes'
  import type { PluginView } from '@shared/plugins'
  import DiscordStatus from './DiscordStatus.svelte'
  import LanguageStatus from './LanguageStatus.svelte'
  import UpdateStatus from './UpdateStatus.svelte'
  import GlassStatus from './GlassStatus.svelte'
  import Plugins from './Plugins.svelte'
  import Themes from './Themes.svelte'
  import Background from './Background.svelte'
  import Reset from './Reset.svelte'
  import BrowserSession from './BrowserSession.svelte'
  import Switch from './Switch.svelte'
  import SettingFigure from './SettingFigure.svelte'
  import type { FigureName, WindowLayout } from './setting-figure'
  import About from './About.svelte'
  import DiscordCard from './DiscordCard.svelte'
  import ShortcutKeys from './ShortcutKeys.svelte'
  import {
    describeRefusal,
    describeShortcutStatus,
    describeTaken,
    heldBy,
    keyText,
    matchesKeys,
    parseKeys,
    refusal
  } from '@shared/shortcuts'
  import type { KeyPress, ShortcutStatus } from '@shared/shortcuts'

  /*
   * Settings is a page that stands in for SoundCloud's while it is open: everything below our bar,
   * a sidebar of sections, and one column of rows you can read. Main brings our bar back while it
   * is open, so the window can always be moved and closed and the gear closes it again.
   *
   * The rows are generated from the schema. Adding a setting means adding one entry to
   * src/shared/settings-schema.ts, its words to en.json, and nothing else — no markup, no getter,
   * no setter, no listener. v0.7.x needed all four, in four different files, and they drifted
   * apart. There are four write handlers here, one per `kind`, rather than one per setting. That
   * ratio is the point.
   *
   * Closing is a two-step dance. The page lives in its own transparent WebContentsView, and main
   * destroys that view — but if it destroyed it the moment the user pressed Escape, the fade out
   * would never be seen. So Escape and the close button only set `open = false`; when the outro
   * transition ends we tell main to destroy the view.
   */

  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const DURATION = REDUCED_MOTION ? 0 : 180
  /** What every setting starts as, so a changed one can be marked and put back. */
  const DEFAULTS = defaults()

  /**
   * A 15px line icon for each section, in the system's icon style (24-unit box, 1.6 stroke, round
   * ends), beside its name: the name is still what is read, the icon what the eye finds.
   */
  const ICONS: Record<Section, string> = {
    // Three sliders.
    general: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
    // A circle, half of it set apart: light or dark.
    appearance: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 4v16M12 8h4M12 12h6M12 16h4',
    // A painter's palette with its three dabs.
    themes:
      'M12 4a8 8 0 1 0 0 16c1 0 1.5-.6 1.5-1.4 0-.8-.6-1.2-.6-2 0-.9.7-1.6 1.6-1.6H17a3 3 0 0 0 3-3c0-4.4-3.6-8-8-8zM8 11h.01M10.5 7.5h.01M15 8h.01',
    // A card speaking: presence.
    discord:
      'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 9h8M8 12h5',
    // A plug.
    plugins: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0V8zM12 16v5',
    // A keyboard.
    shortcuts: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
    // A flask.
    advanced:
      'M9 3h6M10 3v6l-5 8.5A1.7 1.7 0 0 0 6.5 20h11a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 14h9',
    // Information.
    about: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 11v5M12 8h.01'
  }

  let open = $state(false)
  let values = $state<Settings | null>(null)
  let active = $state<Section>('general')
  /** Started with `--safe-mode`: some settings below are not in force, so the panel says so. */
  let safeMode = $state(false)
  /** "Continue without Widevine" was pressed at startup: protected tracks skip until a restart. */
  let withoutWidevine = $state(false)
  /** The version running, for the foot of the sidebar. Empty until the updater answers. */
  let version = $state('')

  let query = $state('')
  /** Themes and plugins are found on disk, so search reads them when a search starts. */
  let themes = $state<readonly ThemeSummary[]>([])
  let plugins = $state<readonly PluginView[]>([])
  /** The column has scrolled under the title, which then gets a hairline to sit on. */
  let scrolled = $state(false)
  /** A slider being dragged: its value shows beside it, and is stored when it is let go. */
  let sliding = $state<{ key: SettingKey; value: number } | null>(null)
  /** The settings that apply on restart, as this launch read them: "Restart now" once changed. */
  let atLaunch = $state<Partial<Settings>>({})
  /** Settings changed while Settings is open that apply to the next page load: "Reload". */
  let reloadDue = $state<SettingKey[]>([])

  /** The languages there are files for. Read as Settings opens, like the themes. */
  let languages = $state<LanguageList | null>(null)

  /** What the playback and volume keys can do here, and which keys another app holds. */
  let shortcutStatus = $state<ShortcutStatus | null>(null)
  /** A shortcut row recording a new key, and what it says about the last one pressed. */
  let keyStates = $state<
    Record<string, { recording: boolean; problem: string; replacing: boolean }>
  >({})

  /** The shortcut settings, for telling which one already has a key. */
  const KEY_SETTINGS = SETTING_KEYS.filter((key) => SETTINGS[key].kind === 'keys')

  /** The setting saying whether a shortcut also works from other apps, if it has one. */
  const anywhereOf = (key: SettingKey): SettingKey | null => {
    const def: SettingDef = SETTINGS[key]
    return def.kind === 'keys' && def.anywhere ? (def.anywhere as SettingKey) : null
  }

  /** Why a combination cannot be `key`'s, in a sentence for its row, or '' when it can. */
  const keysProblem = (key: SettingKey, keys: string): string => {
    const why = refusal(keys, window.bsc.platform)
    if (why) return describeRefusal(why, window.bsc.platform)
    if (!values) return ''
    const shortcuts = Object.fromEntries(KEY_SETTINGS.map((k) => [k, values?.[k] as string]))
    const other = heldBy(keys, shortcuts, key, window.bsc.platform)
    return other ? t('shortcuts.alreadyUsed', { shortcut: settingLabel(other) }) : ''
  }

  /** A shortcut key the user set, as Settings' own keydown handler sees it. */
  const pressed = (e: KeyboardEvent, key: SettingKey): boolean => {
    const press: KeyPress = {
      key: e.key,
      code: e.code,
      control: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey
    }
    return values !== null && matchesKeys(press, values[key] as string, window.bsc.platform)
  }

  /** The search key as its hint chip shows it, or nothing when it has none. */
  const searchKey = $derived.by(() => {
    const first = values ? parseKeys(values['shortcuts.searchSettings'])[0] : undefined
    return first ? keyText(first, window.bsc.platform) : ''
  })

  let searchField = $state<HTMLInputElement | null>(null)
  let scroller = $state<HTMLElement | null>(null)
  let results = $state<HTMLElement | null>(null)

  /** A setting that can do something here: no `platforms` list, or one naming this platform. */
  const onThisPlatform = (key: SettingKey): boolean => {
    const def = SETTINGS[key]
    return !('platforms' in def) || def.platforms.some((p) => p === window.bsc.platform)
  }

  const keysIn = (section: Section): SettingKey[] =>
    SETTING_KEYS.filter((k) => SETTINGS[k].section === section && onThisPlatform(k))

  /** Drawn by its own component (`drawnBy` in the schema), so it gets no ordinary row. */
  const drawnElsewhere = (key: SettingKey): boolean => 'drawnBy' in SETTINGS[key]

  /**
   * A section's ordinary rows, each with the heading to draw above it: its group's, where the
   * group changes from the row before (`group` in the schema).
   */
  const rowsIn = (section: Section): { key: SettingKey; heading: string }[] => {
    let previous = ''
    return keysIn(section)
      .filter((key) => !drawnElsewhere(key))
      .map((key) => {
        const def: SettingDef = SETTINGS[key]
        const group = def.group ? groupLabel(def.group) : ''
        const heading = group !== previous ? group : ''
        previous = group
        return { key, heading }
      })
  }

  /** The setting is not what it started as, so its row is marked and offers Reset. */
  const changed = (key: SettingKey): boolean =>
    values !== null && JSON.stringify(values[key]) !== JSON.stringify(DEFAULTS[key])

  /** A row is changed when its setting is, or a shortcut's "also in other apps" switch. */
  const rowChanged = (key: SettingKey): boolean => {
    const anywhere = anywhereOf(key)
    return changed(key) || (anywhere !== null && changed(anywhere))
  }

  /** Reset puts the row back: a shortcut's keys and its switch together. */
  async function resetRow(key: SettingKey): Promise<void> {
    const anywhere = anywhereOf(key)
    if (anywhere && changed(anywhere)) await update(anywhere, DEFAULTS[anywhere])
    if (changed(key)) await update(key, DEFAULTS[key])
  }

  /** A setting's default in words, for its Reset button's name: "on", "Home", "100%". */
  const defaultWords = (key: SettingKey): string => {
    const def: SettingDef = SETTINGS[key]
    const value = DEFAULTS[key]
    if (typeof value === 'boolean') {
      return value ? t('settingsPage.reset.on') : t('settingsPage.reset.off')
    }
    if (def.kind === 'number') return `${value}${def.unit ?? ''}`
    if (def.kind === 'keys') {
      const keys = parseKeys(String(value)).map((k) => keyText(k, window.bsc.platform))
      if (keys.length === 0) return t('settingsPage.reset.noKey')
      // "Ctrl+R or F5", with the language's own "or".
      const list = new Intl.ListFormat(currentLanguage().code, { type: 'disjunction' })
      return list.format(keys)
    }
    return optionLabel(key, String(value))
  }

  /** The languages to choose from: the computer's own first, then every file there is. */
  const languageOptions = $derived.by(() => {
    if (!languages || !values) return []
    const list = languages.languages
    const system = list.find((one) => one.code === languages?.system)
    const options = [
      {
        code: 'system',
        name: t('languages.system', { language: system?.name ?? 'English' })
      },
      ...list.map(({ code, name, builtIn }) => ({
        code,
        name: builtIn ? name : t('languages.yours', { language: name })
      }))
    ]
    // The chosen language's file is gone: still what is chosen, so the list has to show it.
    const chosen = values['general.language']
    if (!options.some((option) => option.code === chosen)) {
      options.push({ code: chosen, name: chosen })
    }
    return options
  })

  /** The picture on a Light or dark tile. */
  /** The window as the layout settings have it now: every drawing beside a row shows it. */
  const windowLayout = $derived<WindowLayout | null>(
    values
      ? {
          barHidden: values['appearance.hideMenuBar'] || values['appearance.autoHideHeader'],
          autoHide: values['appearance.autoHideHeader'],
          stretched: values['appearance.fullWidthLayout'],
          minimalNavigation: values['appearance.minimalNavigation'],
          playerButtons: values['appearance.playerButtons']
        }
      : null
  )

  /** How far along its range a slider's value is, for the filled part of its rule. */
  const fill = (value: number, min: number, max: number): string =>
    `${max > min ? ((value - min) / (max - min)) * 100 : 0}%`

  const tileFigure = (option: string): FigureName =>
    option === 'light' ? 'mode-light' : option === 'dark' ? 'mode-dark' : 'mode-system'

  /** Where search lands for a setting: its own row, or the group its component draws. */
  const settingTarget = (key: SettingKey): string => {
    if (key === 'appearance.background') return '[data-bsc-background]'
    if (key === 'appearance.theme') return '[data-bsc-theme-list]'
    return attributeSelector('data-bsc-setting', key)
  }

  const entries = $derived<SearchEntry[]>([
    ...SECTIONS.flatMap((section) =>
      keysIn(section)
        .filter((key) => (SETTINGS[key] as SettingDef).drawnBy !== 'keys')
        .map((key) => ({
          section,
          name: settingLabel(key),
          text: settingHelp(key),
          target: settingTarget(key)
        }))
    ),
    ...themes.map((theme) => ({
      section: 'themes' as const,
      name: theme.name,
      text: theme.description,
      target: attributeSelector('data-bsc-theme', theme.id)
    })),
    ...plugins.map((plugin) => ({
      section: 'plugins' as const,
      name: plugin.name,
      text: plugin.description,
      target: attributeSelector('data-bsc-plugin', plugin.id)
    })),
    // A plugin's own settings are drawn only while it is on (Plugins.svelte), so a match lands on
    // the setting then, and on the plugin's switch otherwise, saying so.
    ...plugins.flatMap((plugin) =>
      plugin.settings.map(({ setting }) => {
        const row = attributeSelector('data-bsc-plugin', plugin.id)
        return {
          section: 'plugins' as const,
          name: `${plugin.name}: ${setting.label}`,
          text: plugin.enabled
            ? setting.help
            : [setting.help, t('settingsPage.shownOncePluginOn', { plugin: plugin.name })]
                .filter(Boolean)
                .join(' '),
          target: plugin.enabled
            ? `${row} ${attributeSelector('data-bsc-plugin-setting', setting.key)}`
            : row
        }
      })
    ),
    ...otherEntries()
  ])

  const searching = $derived(query.trim() !== '')
  const groups = $derived(searchSettings(entries, query))
  const matchCount = $derived(groups.reduce((count, group) => count + group.hits.length, 0))

  onMount(() => {
    open = true

    // Escape is registered first, deliberately: if loading settings ever fails, the page must
    // still be dismissable rather than trapping the user. The row confirmations (Plugins, Reset)
    // stop their own Escape, so it closes them and only them.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        // A search is cleared first, so a second Escape closes Settings.
        if (searching) clearSearch()
        else requestClose()
      } else if (pressed(e, 'shortcuts.searchSettings')) {
        e.preventDefault()
        searchField?.focus()
        searchField?.select()
      } else if (pressed(e, 'shortcuts.openSettings')) {
        // The key that opened Settings closes it (main leaves it to this page while Settings has
        // the keyboard), so it fades out like Escape.
        e.preventDefault()
        requestClose()
      }
    }
    window.addEventListener('keydown', onKey)

    void window.bsc.getSettings().then((s) => (values = s))
    void window.bsc.getSafeMode().then((on) => (safeMode = on))
    void window.bsc.getWidevineSkipped().then((skipped) => (withoutWidevine = skipped))
    void window.bsc.getUpdateStatus().then((status) => (version = status.current))
    void window.bsc.getSettingsAtLaunch().then((launch) => (atLaunch = launch))
    void window.bsc.listLanguages().then((list) => (languages = list))
    const stopWatching = window.bsc.onSettingsChanged((s) => {
      values = s
    })
    // Subscribe first, then read, so no change slips between the two.
    const stopShortcuts = window.bsc.onShortcutStatus((status) => {
      shortcutStatus = status
    })
    void window.bsc.getShortcutStatus().then((status) => (shortcutStatus = status))

    return () => {
      window.removeEventListener('keydown', onKey)
      stopWatching()
      stopShortcuts()
    }
  })

  let destroyRequested = false

  /** Start the fade out. The view itself is destroyed later, in `destroyView`. */
  function requestClose(): void {
    if (!open) return
    open = false
    // `onoutroend` normally does this when the fade finishes. This backstop covers the case
    // where that event never arrives — a settings page that cannot be closed is far worse than
    // one that closes without fading.
    setTimeout(destroyView, DURATION + 100)
  }

  /** Idempotent: both the transition end and the backstop timer call it. */
  function destroyView(): void {
    if (destroyRequested) return
    destroyRequested = true
    window.bsc.closeSettings()
  }

  async function update(key: SettingKey, value: unknown): Promise<void> {
    // Main re-validates and returns the authoritative snapshot; we never assume our
    // local write was accepted verbatim (a number outside its bounds comes back clamped).
    const before = values?.[key]
    values = await window.bsc.setSetting(key, value)
    const def: SettingDef = SETTINGS[key]
    if (def.applies === 'reload' && values[key] !== before && !reloadDue.includes(key)) {
      reloadDue = [...reloadDue, key]
    }
  }

  /** "Restart now" or "Reload SoundCloud", beside a setting that waits for one. */
  function applyNow(key: SettingKey, when: 'reload' | 'restart'): void {
    if (when === 'restart') {
      window.bsc.restartApp()
      return
    }
    window.bsc.reload()
    reloadDue = reloadDue.filter((k) => k !== key)
  }

  /** Whether a setting that applies later is waiting for its restart or reload right now. */
  const due = (key: SettingKey, when: 'reload' | 'restart'): boolean =>
    when === 'restart'
      ? key in atLaunch && values !== null && atLaunch[key] !== values[key]
      : reloadDue.includes(key)

  function toTop(): void {
    if (scroller) scroller.scrollTop = 0
  }

  function showSection(section: Section): void {
    query = ''
    active = section
    toTop()
  }

  function onSearchInput(text: string): void {
    // Read the themes and plugins as a search starts, so one added a moment ago is found.
    if (!searching && text.trim() !== '') {
      void window.bsc.listThemes().then((list) => (themes = list))
      void window.bsc.listPlugins().then((list) => (plugins = list))
    }
    query = text
    toTop()
  }

  function clearSearch(): void {
    query = ''
    toTop()
    searchField?.focus()
  }

  /** The element `selector` names, once the section showing has drawn it (its lists load late). */
  function rowFor(selector: string): Promise<HTMLElement | null> {
    const root = scroller
    if (!root) return Promise.resolve(null)
    const find = (): HTMLElement | null => root.querySelector<HTMLElement>(selector)
    const found = find()
    if (found) return Promise.resolve(found)
    return new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        const row = find()
        if (row) done(row)
      })
      const timer = setTimeout(() => done(null), 2000)
      function done(row: HTMLElement | null): void {
        observer.disconnect()
        clearTimeout(timer)
        resolve(row)
      }
      observer.observe(root, { childList: true, subtree: true })
    })
  }

  /** Open the match's section and land on its row, with the keyboard on its control. */
  async function go(hit: SearchHit): Promise<void> {
    showSection(hit.entry.section)
    await tick()
    const row = await rowFor(hit.entry.target)
    if (!row) return
    row.scrollIntoView({ block: 'center' })
    // A radio group's chosen option, as Tab would land; otherwise the row's first control.
    const control =
      row.querySelector<HTMLElement>('input:checked:not(:disabled)') ??
      row.querySelector<HTMLElement>(
        'input:not(:disabled), select:not(:disabled), button:not(:disabled), a[href]'
      )
    if (control) {
      control.focus({ focusVisible: true } as FocusOptions)
      return
    }
    // Nothing to press here right now (a slider is disabled while there is no background, say):
    // land on the row itself, ringed, so the keyboard and a screen reader are where the eye is.
    row.tabIndex = -1
    row.dataset.bscLanded = ''
    row.addEventListener('blur', () => delete row.dataset.bscLanded, { once: true })
    row.focus({ focusVisible: true } as FocusOptions)
  }

  function hitButtons(): HTMLButtonElement[] {
    return Array.from(
      results?.querySelectorAll<HTMLButtonElement>('[data-bsc-settings-hit]') ?? []
    )
  }

  function onSearchKey(e: KeyboardEvent): void {
    const first = groups[0]?.hits[0]
    if (e.key === 'Enter' && first) {
      e.preventDefault()
      void go(first)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      hitButtons()[0]?.focus()
    }
  }

  /** Up and down move through the matches; up from the first goes back to the field. */
  function onHitKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const buttons = hitButtons()
    const at = buttons.indexOf(e.currentTarget as HTMLButtonElement)
    const next = e.key === 'ArrowDown' ? at + 1 : at - 1
    if (next < 0) searchField?.focus()
    else buttons[Math.min(next, buttons.length - 1)]?.focus()
  }
</script>

<!-- One setting's row, shared by the schema-driven sections and the Themes section. -->
{#snippet settingRow(key: SettingKey)}
  {#if values}
    {@const def = SETTINGS[key]}
    {@const label = settingLabel(key)}
    {@const help = settingHelp(key)}
    <!-- `as const` narrows each entry to its literal shape, so entries that are
         wired have no `wired` property at all — hence the `in` guard. -->
    {@const pending = 'wired' in def && def.wired === false}
    {@const isChanged = !pending && rowChanged(key)}
    {@const tiles = def.kind === 'enum' && 'tiles' in def && def.tiles}
    {@const shortcut = def.kind === 'keys'}
    {@const anywhere = anywhereOf(key)}
    {@const keyState = keyStates[key]}
    <div class="row" class:pending class:changed={isChanged} data-bsc-setting={key}>
      <div class="label">
        <div class="name-line">
          {#if tiles || shortcut}
            <span class="name" id={`${key}-name`}>{label}</span>
          {:else}
            <label for={key}>{label}</label>
          {/if}
          <!-- Changed from its default (VS Code's mark, the maintainer's choice): put it back. -->
          {#if isChanged}
            <button
              class="reset"
              aria-label={t('settingsPage.reset.name', {
                setting: label,
                value: defaultWords(key)
              })}
              title={t('settingsPage.reset.hint', { value: defaultWords(key) })}
              onclick={() => resetRow(key)}>{t('common.reset')}</button
            >
          {/if}
        </div>
        {#if help}<p class="help">{help}</p>{/if}
        <!--
          Honesty about what does not exist yet. The schema is written ahead of the
          features, so without this the panel would offer controls that silently do
          nothing — and every one would become a bug report.
        -->
        {#if pending}<p class="pending-note">{t('settingsPage.notImplemented')}</p>{/if}
        <!--
          Timing, for the few settings whose effect is not immediate. A caption rather
          than a second badge: DESIGN.md reserves the Overline treatment for the
          "not implemented yet" badge alone. Once the setting has changed and is waiting, the
          way to apply it now: "Restart now", "Reload SoundCloud".
        -->
        {#if 'applies' in def && def.applies}
          <p class="note">{appliesNote(def.applies)}</p>
          {#if !pending && due(key, def.applies)}
            <button class="apply" onclick={() => applyNow(key, def.applies)}
              >{def.applies === 'restart'
                ? t('common.restartNow')
                : t('settingsPage.reloadSoundCloud')}</button
            >
          {/if}
        {/if}
        <!--
          Whether the feature behind the control is working right now, for the settings
          whose answer can change on its own — Discord being opened or closed, say.
        -->
        {#if 'statusFrom' in def && def.statusFrom === 'discord'}<DiscordStatus />{/if}
        {#if 'statusFrom' in def && def.statusFrom === 'updates'}<UpdateStatus />{/if}
        {#if 'statusFrom' in def && def.statusFrom === 'glass'}<GlassStatus />{/if}
        {#if 'statusFrom' in def && def.statusFrom === 'language' && languages}
          <LanguageStatus list={languages} chosen={values['general.language']} />
        {/if}

        {#if shortcut}
          <!-- Also from other apps (globalShortcut): only once there is a key to register. Right
               under the explanation, so the lines about whether it can work follow it. -->
          {#if anywhere && (values[key] as string) !== ''}
            <div class="anywhere" data-bsc-setting={anywhere}>
              <Switch
                id={anywhere}
                checked={values[anywhere] as boolean}
                onchange={(on: boolean) => update(anywhere, on)}
              />
              <label for={anywhere}
                ><span class="visually-hidden">{label}: </span>{t('shortcuts.anywhere')}</label
              >
            </div>
          {/if}
          {#each shortcutStatus?.taken[key] ?? [] as keys (keys)}
            {@const line = describeTaken(keys, window.bsc.platform)}
            <p class="note"><span class="state">{line.state}</span> {line.rest}</p>
          {/each}
          {#if shortcutStatus && 'statusFrom' in def && (def.statusFrom === 'playback' || def.statusFrom === 'volume')}
            {@const line = describeShortcutStatus(def.statusFrom, shortcutStatus)}
            {#if line}<p class="note">
                <span class="state">{line.state}</span>
                {line.rest}
              </p>{/if}
          {/if}
          <!-- While recording: how, and why the last key pressed cannot be this one's. Always in the
               page, so a screen reader announces it as it fills; the recorder points at it. -->
          <p class="note keys-note" role="status" id={`${key}-keys-note`}>
            {#if keyState?.recording}{#if keyState.problem}<span class="problem"
                  >{keyState.problem}</span
                >{:else if keyState.replacing}{t('shortcuts.recording.replace')}{:else}{t(
                  'shortcuts.recording.add'
                )}{/if}{/if}
          </p>
        {/if}

        {#if tiles && def.kind === 'enum'}
          <!-- A picture per choice, instead of a dropdown: a light window, a dark one, both. -->
          <div class="tiles" role="radiogroup" aria-labelledby={`${key}-name`}>
            {#each def.options as option (option)}
              <label class="tile" class:chosen={values[key] === option}>
                <input
                  type="radio"
                  name={key}
                  value={option}
                  checked={values[key] === option}
                  onchange={() => update(key, option)}
                />
                <span class="tile-picture"><SettingFigure name={tileFigure(option)} /></span>
                <span class="tile-name">{optionLabel(key, option)}</span>
              </label>
            {/each}
          </div>
        {/if}
      </div>

      <!-- What the setting changes, drawn in the state it is in now. -->
      {#if 'figure' in def && def.figure}
        <SettingFigure name={def.figure} layout={windowLayout} />
      {/if}

      {#if !tiles}
        <div class="control">
          {#if def.kind === 'keys'}
            <ShortcutKeys
              id={key}
              {label}
              value={values[key] as string}
              platform={window.bsc.platform}
              check={(keys: string) => keysProblem(key, keys)}
              describedBy={`${key}-keys-note`}
              onchange={(next: string) => update(key, next)}
              onstate={(state: { recording: boolean; problem: string; replacing: boolean }) =>
                (keyStates = { ...keyStates, [key]: state })}
            />
          {:else if def.kind === 'boolean'}
            <Switch
              id={key}
              checked={!pending && (values[key] as boolean)}
              disabled={pending}
              onchange={(on: boolean) => update(key, on)}
            />
          {:else if def.kind === 'number' && 'slider' in def && def.slider}
            <!-- The Background's slider, so the two in the Themes section look and work alike. -->
            <input
              id={key}
              type="range"
              class="slider"
              disabled={pending}
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={values[key] as number}
              style:--bsc-range-fill={fill(
                sliding?.key === key ? sliding.value : (values[key] as number),
                def.min,
                def.max
              )}
              oninput={(e) => (sliding = { key, value: e.currentTarget.valueAsNumber })}
              onchange={async (e) => {
                await update(key, e.currentTarget.valueAsNumber)
                sliding = null
              }}
            />
            <output for={key}
              >{sliding?.key === key ? sliding.value : values[key]}{'unit' in def
                ? def.unit
                : ''}</output
            >
          {:else if def.kind === 'number'}
            <input
              id={key}
              type="number"
              disabled={pending}
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={values[key] as number}
              onchange={(e) => update(key, e.currentTarget.valueAsNumber)}
            />
            {#if 'unit' in def && def.unit}<span class="unit" aria-hidden="true"
                >{def.unit}</span
              >{/if}
          {:else if def.kind === 'enum'}
            <select
              id={key}
              disabled={pending}
              value={values[key] as string}
              onchange={(e) => update(key, e.currentTarget.value)}
            >
              {#each def.options as option (option)}
                <option value={option}>{optionLabel(key, option)}</option>
              {/each}
            </select>
          {:else if key === 'general.language'}
            <!-- A string in the schema, since the languages are the files there are; the choice is
                 still a dropdown. -->
            <select
              id={key}
              value={values[key]}
              onchange={(e) => update(key, e.currentTarget.value)}
            >
              {#each languageOptions as option (option.code)}
                <option value={option.code}>{option.name}</option>
              {/each}
            </select>
          {:else}
            <input
              id={key}
              type="text"
              disabled={pending}
              value={values[key] as string}
              onchange={(e) => update(key, e.currentTarget.value)}
            />
          {/if}
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

<!-- A section's rows, with a heading wherever their group changes. -->
{#snippet sectionRows(section: Section)}
  {#each rowsIn(section) as { key, heading } (key)}
    {#if heading}<h2 class="group">{heading}</h2>{/if}
    {@render settingRow(key)}
  {/each}
{/snippet}

<!-- A run of text with the searched-for words in bold. -->
{#snippet marked(parts: SearchHit['name'])}
  {#each parts as part, i (i)}{#if part.match}<strong>{part.text}</strong
      >{:else}{part.text}{/if}{/each}
{/snippet}

{#if open}
  <div
    class="page"
    data-bsc-settings-panel
    transition:fade={{ duration: DURATION }}
    onoutroend={destroyView}
  >
    <div class="sidebar">
      <div class="find" role="search" data-bsc-settings-search>
        <svg class="find-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 4.5 4.5" />
        </svg>
        <!-- While searching, F6 into Settings comes back here rather than to a section. -->
        <input
          bind:this={searchField}
          type="search"
          placeholder={t('settingsPage.search')}
          aria-label={t('settingsPage.search')}
          aria-keyshortcuts={searchKey ? searchKey.replace('Ctrl', 'Control') : undefined}
          spellcheck="false"
          autocomplete="off"
          data-bsc-focus-first={searching ? '' : undefined}
          value={query}
          oninput={(e) => onSearchInput(e.currentTarget.value)}
          onkeydown={onSearchKey}
        />
        {#if searching}
          <button
            class="clear"
            aria-label={t('settingsPage.clearSearch')}
            title={t('common.withKey', { action: t('settingsPage.clearSearch'), key: 'Esc' })}
            onclick={clearSearch}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8" /></svg>
          </button>
        {:else}
          {#if searchKey}<kbd class="find-key" aria-hidden="true">{searchKey}</kbd>{/if}
        {/if}
      </div>

      <nav aria-label={t('settingsPage.sections')} data-bsc-settings-nav>
        {#each SECTIONS as section (section)}
          <!-- F6 into Settings lands on the section showing. -->
          <button
            class:active={!searching && active === section}
            aria-current={!searching && active === section ? 'page' : undefined}
            data-bsc-focus-first={!searching && active === section ? '' : undefined}
            onclick={() => showSection(section)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[section]} /></svg>
            {sectionLabel(section)}
          </button>
        {/each}
      </nav>

      <div class="foot" data-bsc-settings-about>
        <button class="version-link" onclick={() => showSection('about')}>
          BetterSoundCloud{#if version}&nbsp;<span class="version">{version}</span>{/if}
        </button>
      </div>
    </div>

    <div class="content">
      <header class:scrolled data-bsc-settings-title>
        <h1 id="settings-heading">
          {searching ? t('settingsPage.searching') : sectionLabel(active)}
        </h1>
        <button
          class="close"
          title={t('common.withKey', { action: t('common.close'), key: 'Esc' })}
          aria-label={t('settingsPage.close')}
          onclick={requestClose}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
        </button>
      </header>

      <main
        bind:this={scroller}
        aria-labelledby="settings-heading"
        data-bsc-settings-content
        onscroll={(e) => (scrolled = e.currentTarget.scrollTop > 0)}
      >
        <div class="column">
          {#if safeMode}
            <!-- On every section, because the settings it overrides live in three of them. -->
            <div class="notice" role="status" data-bsc-settings-safe-mode>
              <p>
                <strong>{t('settingsPage.safeMode.state')}</strong>
                {t('settingsPage.safeMode.rest')}
              </p>
            </div>
          {/if}
          {#if withoutWidevine}
            <!-- So a track that greys out and skips now reads as expected, not as the old bug. -->
            <div class="notice" role="status" data-bsc-settings-without-widevine>
              <p>
                <strong>{t('settingsPage.withoutWidevine.state')}</strong>
                {t('settingsPage.withoutWidevine.rest')}
              </p>
            </div>
          {/if}

          {#if searching}
            <div class="results" bind:this={results}>
              {#if matchCount === 0}
                <div class="empty" role="status">
                  <p class="empty-lead">
                    {t('settingsPage.noMatches.state', { query: query.trim() })}
                  </p>
                  <p class="help">{t('settingsPage.noMatches.rest')}</p>
                </div>
              {:else}
                <p class="count" role="status">
                  {t('settingsPage.matches', { count: matchCount })}
                </p>
                {#each groups as group (group.section)}
                  <h2 class="group">{sectionLabel(group.section)}</h2>
                  {#each group.hits as hit (`${hit.entry.target} ${hit.entry.name}`)}
                    <button
                      class="hit"
                      data-bsc-settings-hit
                      onclick={() => go(hit)}
                      onkeydown={onHitKey}
                    >
                      <span class="hit-name">{@render marked(hit.name)}</span>
                      {#if hit.entry.text}
                        <span class="hit-text">{@render marked(hit.text)}</span>
                      {/if}
                      <svg viewBox="0 0 24 24" aria-hidden="true"
                        ><path d="m10 7 5 5-5 5" /></svg
                      >
                    </button>
                  {/each}
                {/each}
              {/if}
            </div>
          {:else if active === 'plugins'}
            <!-- Not schema-driven: plugins are found on disk, so their rows are too. -->
            <Plugins />
          {:else if active === 'about'}
            <About />
          {:else if active === 'themes'}
            <!-- The section's main choice first (the maintainer's, 2026-11-14): the theme gallery,
                 pictures of SoundCloud wearing each theme (Themes.svelte). Then the switches that
                 work with any theme, under "With every theme": Minimal navigation, and Glass with
                 its tint on Windows, right above the Background it takes the place of
                 (Background.svelte). Settings with `drawnBy` belong to those two components. -->
            <Themes />
            {#if values}{@render sectionRows('themes')}{/if}
            <Background />
          {:else if !values}
            <p class="loading">{t('common.loading')}</p>
          {:else}
            <!-- The card Discord shows your friends, filled with what is playing now. -->
            {#if active === 'discord'}<DiscordCard {values} />{/if}
            {@render sectionRows(active)}
            {#if active === 'advanced'}
              <h2 class="group">{t('settingsPage.signInAndData')}</h2>
              <BrowserSession />
              <!-- Reset settings, and clear SoundCloud's data: buttons that ask first, not settings. -->
              <Reset />
            {/if}
          {/if}
        </div>
      </main>
    </div>
  </div>
{/if}

<style>
  /*
   * The view is transparent so the page can fade in over SoundCloud; the page itself is opaque.
   */
  :global(html),
  :global(body) {
    background: transparent;
    overflow: hidden;
  }

  .page {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    background: var(--bsc-bg-primary);
    color: var(--bsc-text-primary);
  }

  .page ::selection {
    background: color-mix(in srgb, var(--bsc-accent) 30%, transparent);
  }

  /* ── The sidebar: search, the sections, and what is running ─────────────────────────── */

  .sidebar {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-inline-end: 1px solid var(--bsc-border);
  }

  /* As tall as the title row beside it, so the field and the title share a centre line. */
  .find {
    position: relative;
    display: flex;
    align-items: center;
    height: 56px;
    padding: 0 12px;
  }

  .find input {
    width: 100%;
    height: 30px;
    padding: 0 30px 0 30px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
    caret-color: var(--bsc-accent);
  }

  /* Our own clear button, in the system's icon language, instead of Chromium's blue cross. */
  .find input::-webkit-search-cancel-button {
    appearance: none;
  }

  .find input::placeholder {
    color: var(--bsc-text-secondary);
  }

  /* Longer words for "Search settings" stop short of the shortcut beside them. */
  .find input:placeholder-shown {
    padding-inline-end: 60px;
    text-overflow: ellipsis;
  }

  .find-icon,
  .clear svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .find-icon {
    position: absolute;
    inset-inline-start: 21px;
    color: var(--bsc-text-secondary);
    pointer-events: none;
  }

  .clear {
    position: absolute;
    inset-inline-end: 16px;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    cursor: pointer;
  }

  .clear:hover {
    background: var(--bsc-bg-hover);
    color: var(--bsc-text-primary);
  }

  /* The shortcut, shown in the empty field and gone once it has focus or text. */
  .find-key {
    position: absolute;
    inset-inline-end: 18px;
    pointer-events: none;
  }

  .find:focus-within .find-key {
    display: none;
  }

  nav {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px 12px 12px;
    overflow-y: auto;
  }

  nav button {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    font: inherit;
    font-size: 13px;
    text-align: start;
    cursor: pointer;
  }

  nav svg {
    flex: 0 0 auto;
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  nav button:hover {
    background: var(--bsc-bg-hover);
  }

  nav button.active {
    background: var(--bsc-bg-hover);
    color: var(--bsc-text-primary);
    font-weight: 600;
  }

  /* The version, quietly, at the sidebar's foot: it opens About. */
  .foot {
    padding: 10px 12px 12px;
    border-top: 1px solid var(--bsc-border);
  }

  .version-link {
    width: 100%;
    padding: 6px 10px;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    font: inherit;
    font-size: 12px;
    text-align: start;
    cursor: pointer;
  }

  .version-link:hover {
    background: var(--bsc-bg-hover);
    color: var(--bsc-text-primary);
  }

  .version {
    font-variant-numeric: tabular-nums;
  }

  /* ── The content: the section's title, then its rows ──────────────────────────────── */

  .content {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
  }

  /* Stays put while the rows scroll, with a hairline under it once they pass beneath. */
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    height: 56px;
    padding-block: 0;
    padding-inline: 40px 14px;
    border-bottom: 1px solid transparent;
  }

  header.scrolled {
    border-bottom-color: var(--bsc-border);
  }

  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }

  .close {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    cursor: pointer;
  }

  .close:hover {
    background: var(--bsc-danger);
    color: #fff;
  }

  .close svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  main {
    overflow-y: auto;
    padding: 0 40px 56px;
  }

  /* One column you can read: a control never ends up a screen away from its name. */
  .column {
    max-width: 720px;
  }

  .row {
    display: flex;
    align-items: flex-start;
    gap: 24px;
    padding: 14px 0;
    border-bottom: 1px solid var(--bsc-border);
  }

  .row:last-child {
    border-bottom: 0;
  }

  .label {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  /* Changed from its default: a 2px accent mark in the gutter beside the name, as VS Code marks
     a changed setting. It is state (the maintainer's choice), so the accent. */
  .row.changed .label::before {
    content: '';
    position: absolute;
    top: 2px;
    bottom: 2px;
    inset-inline-start: -14px;
    width: 2px;
    background: var(--bsc-accent);
  }

  .name-line {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  /* Reset and the apply buttons: quiet text actions that belong to their row. */
  .reset {
    padding: 0 2px;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    font: inherit;
    font-size: 12px;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentcolor 45%, transparent);
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .reset:hover {
    color: var(--bsc-text-primary);
    text-decoration-color: currentcolor;
  }

  /* The Prompt's button (DESIGN.md), at 13px: "Restart now", "Reload SoundCloud". */
  .apply {
    margin-top: 8px;
    padding: 4px 12px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }

  .apply:hover {
    background: var(--bsc-bg-hover);
  }

  /* Light or dark: a picture per choice, the chosen one ringed in the accent. */
  .tiles {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: 12px;
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    cursor: pointer;
  }

  .tile input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .tile-picture {
    display: block;
    padding: 3px;
    border: 2px solid transparent;
    border-radius: var(--bsc-radius);
  }

  .tile:hover .tile-picture {
    border-color: var(--bsc-border);
  }

  .tile.chosen .tile-picture {
    border-color: var(--bsc-accent);
  }

  .tile-name {
    padding-inline-start: 5px;
    font-size: 13px;
    color: var(--bsc-text-secondary);
  }

  .tile.chosen .tile-name {
    color: var(--bsc-text-primary);
    font-weight: 600;
  }

  label,
  .name {
    font-size: 14px;
    line-height: 1.4;
  }

  .name {
    margin: 0;
  }

  /* What the setting does: read, not glanced at, so 13px rather than the caption's 12. */
  .help {
    max-width: 70ch;
    margin: 4px 0 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--bsc-text-secondary);
  }

  /* When it takes effect: a caption under the explanation. */
  .note {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--bsc-text-secondary);
  }

  /* A problem gets its own line in Ink, never red (DESIGN.md, the status line). */
  .problem {
    color: var(--bsc-text-primary);
  }

  /* A status line's state: a few words in Ink at 600, before the rest in Muted Ink. */
  .state {
    font-weight: 600;
    color: var(--bsc-text-primary);
  }

  /* A shortcut's "Also in other apps": the switch and its words, under the explanation, at the
     Label tier (the section's 14px label rule is for setting names). */
  .anywhere {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
  }

  .anywhere label {
    font-size: 13px;
    color: var(--bsc-text-secondary);
  }

  /* The recording line, kept in the page while empty so it is announced as it fills. */
  .keys-note:empty {
    margin: 0;
  }

  /* Read by a screen reader, not shown: which row's switch this is. */
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .row.pending label {
    color: var(--bsc-text-disabled);
  }

  .pending-note {
    margin: 6px 0 0;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--bsc-text-disabled);
  }

  /* A row of its own, so no space character sits between a field and its unit. */
  .control {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    padding-top: 1px;
  }

  .control :disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  input[type='number'],
  input[type='text'],
  select {
    min-width: 140px;
    padding: 6px 8px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
  }

  /* A slider setting: Background.svelte's slider, so the two read as one control. */
  .control input[type='range'] {
    width: 180px;
  }

  .control output {
    width: 48px;
    margin-inline-start: 12px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: end;
    color: var(--bsc-text-secondary);
  }

  /* What a number counts, beside its field, like the Background sliders' values. The field gives
     up the unit's room, so the control is still 140px and lines up with the dropdowns. */
  input[type='number']:has(+ .unit) {
    min-width: 120px;
    width: 120px;
  }

  .unit {
    display: inline-block;
    width: 14px;
    margin-inline-start: 6px;
    font-size: 12px;
    color: var(--bsc-text-secondary);
  }

  /* A key, as printed on it: a field's surface and hairline, in the system font like the rest. */
  kbd {
    display: inline-block;
    min-width: 26px;
    padding: 2px 6px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 12px;
    line-height: 1.4;
    text-align: center;
  }

  .find-key {
    min-width: 0;
    padding: 0 5px;
    color: var(--bsc-text-secondary);
  }

  /* A launch notice (DESIGN.md): the status line's shape, the state in Ink at 600, the rest in
     Muted Ink. */
  .notice {
    margin: 0;
    padding: 0 0 12px;
    border-bottom: 1px solid var(--bsc-border);
    font-size: 12px;
    line-height: 1.4;
    color: var(--bsc-text-secondary);
  }

  /* Both at once (safe mode, and no Widevine): one hairline between them, as between rows. */
  .notice + .notice {
    padding-top: 12px;
  }

  .notice p {
    max-width: 80ch;
    margin: 0;
  }

  .notice strong {
    font-weight: 600;
    color: var(--bsc-text-primary);
  }

  .loading {
    margin: 14px 0 0;
    font-size: 13px;
    color: var(--bsc-text-secondary);
  }

  /* ── Search results ─────────────────────────────────────────────────────────────── */

  .count {
    margin: 0 0 4px;
    font-size: 12px;
    color: var(--bsc-text-secondary);
    font-variant-numeric: tabular-nums;
  }

  /* The theme list's group heading (Themes.svelte), naming each section's matches. */
  .group {
    margin: 20px 0 4px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--bsc-border);
    font-size: 13px;
    font-weight: 600;
    color: var(--bsc-text-secondary);
  }

  .count + .group {
    margin-top: 12px;
  }

  /* A whole row to press, its wash reaching a little past the column so the text stays aligned. */
  .hit {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 16px;
    align-items: center;
    width: calc(100% + 24px);
    margin: 0 -12px;
    padding: 10px 12px;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-primary);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .hit:hover {
    background: var(--bsc-bg-hover);
  }

  /* A hairline between matches, as between rows, drawn inside the wash's inset. */
  .hit + .hit {
    position: relative;
  }

  .hit + .hit::before {
    content: '';
    position: absolute;
    top: 0;
    right: 12px;
    left: 12px;
    border-top: 1px solid var(--bsc-border);
  }

  .hit-name {
    font-size: 14px;
    line-height: 1.4;
  }

  .hit-text {
    grid-column: 1;
    max-width: 70ch;
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--bsc-text-secondary);
  }

  /* The words searched for, by weight: the accent marks state, not this. */
  .hit strong {
    font-weight: 600;
    color: var(--bsc-text-primary);
  }

  /* The arrow points onward, which is to the left when reading from the right. */
  .hit svg:dir(rtl) {
    transform: scaleX(-1);
  }

  .hit svg {
    grid-column: 2;
    grid-row: 1 / span 2;
    width: 15px;
    height: 15px;
    fill: none;
    stroke: var(--bsc-text-secondary);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .empty {
    padding-top: 4px;
  }

  .empty-lead {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  /* ── Focus: the 2px ring on every control this page draws ─────────────────────────── */

  nav button:focus-visible,
  .hit:focus-visible,
  .close:focus-visible,
  .clear:focus-visible,
  .control select:focus-visible,
  .control input:focus-visible,
  .find input:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  .control input[type='range']:focus-visible {
    outline-offset: 2px;
  }

  .version-link:focus-visible,
  .reset:focus-visible,
  .apply:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  .tile:has(input:focus-visible) .tile-picture {
    outline: 2px solid var(--bsc-focus);
    outline-offset: 3px;
  }

  /* A row search landed on that has nothing to press right now (`go`). */
  .column :global([data-bsc-landed]:focus-visible) {
    outline: 2px solid var(--bsc-focus);
    outline-offset: 4px;
    border-radius: var(--bsc-radius);
  }
</style>
