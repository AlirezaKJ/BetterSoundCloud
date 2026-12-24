import { t } from '@shared/language'
import type { Settings } from '@shared/settings-schema'
import type { UpdateReach } from '@shared/updates'
import type { OnboardingFigureName } from './onboarding-figure'

/*
 * The first-run welcome's questions, in order: the one place to add, remove, reorder or reword
 * them (asked for by the maintainer, 2026-11-15, "we will be modifying it a lot").
 *
 * Every answer is a real setting, written the moment it is chosen, so leaving half way keeps what
 * was chosen and the defaults stand for the rest. The tile shown as chosen is the one whose
 * settings match what is stored, so a question opens on the current value, defaults included.
 *
 * The words are in resources/languages/en.json, under `welcome.<question>.<answer>`. They follow DESIGN.md's voice: plain, specific, honest about what each choice costs.
 */

/** What a tile shows above its name: one of our line drawings, a mode picture, or none. */
export type Picture =
  | { kind: 'figure'; name: OnboardingFigureName }
  | { kind: 'mode'; name: 'mode-light' | 'mode-dark' | 'mode-system' }

/** One answer. */
export type Choice = {
  id: string
  label: string
  detail: string
  picture?: Picture
  /** The settings this answer writes, together. */
  set: Partial<Settings>
}

/** One answer of the sign-in step: what pressing Continue does. */
export type SignInChoice = {
  id: 'soundcloud' | 'browser' | 'later'
  label: string
  detail: string
  /** Continue's own words while this answer is chosen. */
  action: string
}

export type Step =
  | { kind: 'welcome'; id: string; title: string; lead: string }
  | {
      kind: 'choice'
      id: string
      title: string
      lead: string
      /** Only on these systems (`window.bsc.platform`); every system when absent. */
      platforms?: string[]
      choices: Choice[]
    }
  /** The themes on disk, None first, each with its picture. */
  | { kind: 'theme'; id: string; title: string; lead: string }
  /** A built-in plugin on or off; once on, its own status line and buttons show under it. */
  | {
      kind: 'plugin'
      id: string
      plugin: string
      title: string
      lead: string
      on: { label: string; detail: string; picture: OnboardingFigureName }
      off: { label: string; detail: string; picture: OnboardingFigureName }
    }
  | { kind: 'sign-in'; id: string; title: string; lead: string; choices: SignInChoice[] }

/** Every question, whatever the computer. `stepsFor` picks the ones this copy asks. */
export function allSteps(): Step[] {
  return [
    {
      kind: 'welcome',
      id: 'welcome',
      title: t('welcome.welcome.title'),
      lead: t('welcome.welcome.lead')
    },
    {
      kind: 'choice',
      id: 'ads',
      title: t('welcome.ads.title'),
      lead: t('welcome.ads.lead'),
      choices: [
        {
          id: 'audio',
          label: t('welcome.ads.audio.label'),
          detail: t('welcome.ads.audio.detail'),
          picture: { kind: 'figure', name: 'ads-audio' },
          set: { 'advanced.blockAudioAds': true, 'advanced.adBlocker': false }
        },
        {
          id: 'all',
          label: t('welcome.ads.all.label'),
          detail: t('welcome.ads.all.detail'),
          picture: { kind: 'figure', name: 'ads-all' },
          set: { 'advanced.blockAudioAds': true, 'advanced.adBlocker': true }
        },
        {
          id: 'none',
          label: t('welcome.ads.none.label'),
          detail: t('welcome.ads.none.detail'),
          picture: { kind: 'figure', name: 'ads-none' },
          set: { 'advanced.blockAudioAds': false, 'advanced.adBlocker': false }
        }
      ]
    },
    {
      kind: 'choice',
      id: 'mode',
      title: t('welcome.mode.title'),
      lead: t('welcome.mode.lead'),
      choices: [
        {
          id: 'system',
          label: t('welcome.mode.system.label'),
          detail: t('welcome.mode.system.detail'),
          picture: { kind: 'mode', name: 'mode-system' },
          set: { 'appearance.colorScheme': 'system' }
        },
        {
          id: 'light',
          label: t('welcome.mode.light.label'),
          detail: t('welcome.mode.light.detail'),
          picture: { kind: 'mode', name: 'mode-light' },
          set: { 'appearance.colorScheme': 'light' }
        },
        {
          id: 'dark',
          label: t('welcome.mode.dark.label'),
          detail: t('welcome.mode.dark.detail'),
          picture: { kind: 'mode', name: 'mode-dark' },
          set: { 'appearance.colorScheme': 'dark' }
        }
      ]
    },
    {
      kind: 'theme',
      id: 'theme',
      title: t('welcome.theme.title'),
      lead: t('welcome.theme.lead')
    },
    {
      kind: 'choice',
      id: 'glass',
      title: t('welcome.glass.title'),
      lead: t('welcome.glass.lead'),
      platforms: ['win32'],
      choices: [
        {
          id: 'solid',
          label: t('welcome.glass.solid.label'),
          detail: t('welcome.glass.solid.detail'),
          picture: { kind: 'figure', name: 'glass-off' },
          set: { 'appearance.glass': false }
        },
        {
          id: 'glass',
          label: t('welcome.glass.glass.label'),
          detail: t('welcome.glass.glass.detail'),
          picture: { kind: 'figure', name: 'glass-on' },
          set: { 'appearance.glass': true }
        }
      ]
    },
    {
      kind: 'choice',
      id: 'discord',
      title: t('welcome.discord.title'),
      lead: t('welcome.discord.lead'),
      choices: [
        {
          id: 'show',
          label: t('welcome.discord.show.label'),
          detail: t('welcome.discord.show.detail'),
          picture: { kind: 'figure', name: 'discord-on' },
          set: { 'discord.enabled': true }
        },
        {
          id: 'hide',
          label: t('welcome.discord.hide.label'),
          detail: t('welcome.discord.hide.detail'),
          picture: { kind: 'figure', name: 'discord-off' },
          set: { 'discord.enabled': false }
        }
      ]
    },
    {
      kind: 'plugin',
      id: 'lastfm',
      plugin: 'lastfm',
      title: t('welcome.lastfm.title'),
      lead: t('welcome.lastfm.lead'),
      on: {
        label: t('welcome.lastfm.on.label'),
        detail: t('welcome.lastfm.on.detail'),
        picture: 'lastfm-on'
      },
      off: {
        label: t('welcome.lastfm.off.label'),
        detail: t('welcome.lastfm.off.detail'),
        picture: 'lastfm-off'
      }
    },
    {
      kind: 'choice',
      id: 'startup',
      title: t('welcome.startup.title'),
      lead: t('welcome.startup.lead'),
      choices: [
        {
          id: 'discover',
          label: t('welcome.startup.discover.label'),
          detail: t('welcome.startup.discover.detail'),
          picture: { kind: 'figure', name: 'start-home' },
          set: { 'general.startupUrl': 'discover' }
        },
        {
          id: 'stream',
          label: t('welcome.startup.stream.label'),
          detail: t('welcome.startup.stream.detail'),
          picture: { kind: 'figure', name: 'start-feed' },
          set: { 'general.startupUrl': 'stream' }
        },
        {
          id: 'library',
          label: t('welcome.startup.library.label'),
          detail: t('welcome.startup.library.detail'),
          picture: { kind: 'figure', name: 'start-library' },
          set: { 'general.startupUrl': 'library' }
        },
        {
          id: 'lastVisited',
          label: t('welcome.startup.lastVisited.label'),
          detail: t('welcome.startup.lastVisited.detail'),
          picture: { kind: 'figure', name: 'start-last' },
          set: { 'general.startupUrl': 'lastVisited' }
        }
      ]
    },
    {
      kind: 'choice',
      id: 'close',
      title: t('welcome.close.title'),
      lead: t('welcome.close.lead'),
      platforms: ['win32', 'linux'],
      choices: [
        {
          id: 'quit',
          label: t('welcome.close.quit.label'),
          detail: t('welcome.close.quit.detail'),
          picture: { kind: 'figure', name: 'close-quit' },
          set: { 'general.minimizeToTray': false }
        },
        {
          id: 'tray',
          label: t('welcome.close.tray.label'),
          detail: t('welcome.close.tray.detail'),
          picture: { kind: 'figure', name: 'close-tray' },
          set: { 'general.minimizeToTray': true }
        }
      ]
    },
    {
      kind: 'choice',
      id: 'updates',
      title: t('welcome.updates.title'),
      // Worded for a copy that installs its own updates; `stepsFor` rewords it for one that can
      // only say a new version is out, and leaves it out for one that can do neither (§20).
      lead: t('welcome.updates.lead'),
      choices: [
        {
          id: 'auto',
          label: t('welcome.updates.auto.label'),
          detail: t('welcome.updates.auto.detail'),
          set: { 'general.checkForUpdates': true }
        },
        {
          id: 'manual',
          label: t('welcome.updates.manual.label'),
          detail: t('welcome.updates.manual.detail'),
          set: { 'general.checkForUpdates': false }
        }
      ]
    },
    {
      kind: 'sign-in',
      id: 'sign-in',
      title: t('welcome.signIn.title'),
      lead: t('welcome.signIn.lead'),
      choices: [
        {
          id: 'soundcloud',
          label: t('welcome.signIn.soundcloud.label'),
          detail: t('welcome.signIn.soundcloud.detail'),
          action: t('welcome.signIn.soundcloud.action')
        },
        {
          id: 'browser',
          label: t('welcome.signIn.browser.label'),
          detail: t('welcome.signIn.browser.detail'),
          action: t('welcome.signIn.browser.action')
        },
        {
          id: 'later',
          label: t('welcome.signIn.later.label'),
          detail: t('welcome.signIn.later.detail'),
          action: t('welcome.signIn.later.action')
        }
      ]
    }
  ]
}

/**
 * The steps this copy gets: a question about a feature it lacks is left out (Glass off Windows,
 * the tray on macOS, updates in a copy that cannot even be told about them, such as one run from
 * source), and the updates question says what this copy will really do.
 */
export function stepsFor(platform: string, updates: UpdateReach): Step[] {
  return allSteps().flatMap((step): Step[] => {
    if (step.kind === 'choice' && step.platforms && !step.platforms.includes(platform))
      return []
    if (step.id === 'updates' && updates === 'none') return []
    // A copy that cannot replace itself (portable, .deb, .rpm) is only told about a new version.
    if (step.id === 'updates' && updates === 'tell')
      return [{ ...step, lead: t('welcome.updates.leadTold') }]
    return [step]
  })
}

/** Whether an answer is what is stored now: every setting it writes has that value. */
export function isChosen(choice: Choice, values: Settings): boolean {
  return Object.entries(choice.set).every(
    ([key, value]) => values[key as keyof Settings] === value
  )
}
