// @ts-check
/**
 * Visualizer, as a BetterSoundCloud plugin: what SoundCloud plays, drawn as it plays.
 *
 * Written only against the `bsc` API, like the Equaliser and Pitch. A plugin has no screen of its
 * own, so this one does not draw: it tells the app which look it wants in each place
 * (`bsc.audio.visualize`), and the app's own views draw it from the audio engine's sound. Its
 * settings are the look in each place: the full-screen view, the strip above the player, a view
 * of its own over SoundCloud's page, and behind the page (MilkDrop's light alone,
 * as strongly as its own setting says); and when MilkDrop moves on to another preset.
 *
 * It is a plugin, off until turned on, so that it can never be what breaks SoundCloud: turned
 * off, crashed or uninstalled, the app drops its request, nothing is drawn, and the engine stops
 * listening for it. Even on, the engine listens only while a visualizer is on screen.
 */

/** @typedef {import('../../../src/shared/plugin-api').PluginApi} PluginApi */
/** @typedef {import('../../../src/shared/plugin-api').AudioStatus} AudioStatus */
/** @typedef {import('../../../src/shared/plugin-api').VisualLook} VisualLook */
/** @typedef {import('../../../src/shared/plugin-api').MilkdropChange} MilkdropChange */

/** @type {PluginApi | null} */
let api = null
/** @type {{ showcase: VisualLook | 'off', strip: VisualLook | 'off', view: VisualLook | 'off', backdrop: 'milkdrop' | 'off' }} */
let looks = { showcase: 'off', strip: 'off', view: 'off', backdrop: 'off' }
/** How strongly it shows behind the page, as the app takes it: 0.2 to 1. */
let backdropStrength = 0.6
/** Which presets MilkDrop plays. @type {'all' | 'liked'} */
let presetSet = 'all'
/** @type {MilkdropChange} */
let presets = 'timed'
let reducedMotion = false
/** Whether MilkDrop can be drawn here: it needs hardware acceleration. */
let milkdrop = true
/** @type {AudioStatus} */
let engine = { state: 'off', message: '' }

/** The looks each place can take; anything else is "off". */
const LOOKS = {
  showcase: ['bars', 'ring', 'wave', 'milkdrop'],
  strip: ['bars', 'wave'],
  view: ['bars', 'wave', 'milkdrop'],
  backdrop: ['milkdrop']
}
/** The strength setting's choices, as opacities. */
const STRENGTHS = { soft: 0.35, medium: 0.6, strong: 0.9 }
/** @type {MilkdropChange[]} */
const PRESET_CHANGES = ['timed', 'track', 'still']

module.exports = {
  /** @param {PluginApi} bsc */
  activate(bsc) {
    api = bsc
    bsc.audio.onStatus((status) => {
      engine = status
      showStatus()
    })
    bsc.settings.onChange((values) => {
      apply(values)
    })
    apply(bsc.settings.get())
  },

  deactivate() {
    // Nothing to undo: the app drops this plugin's request when it stops, whatever happens.
    api = null
  }
}

/**
 * A setting's value as a look for that place, or "off".
 *
 * @param {unknown} value
 * @param {string[]} allowed
 * @returns {VisualLook | 'off'}
 */
function lookOf(value, allowed) {
  return typeof value === 'string' && allowed.includes(value)
    ? /** @type {VisualLook} */ (value)
    : 'off'
}

/** @param {Record<string, boolean | string>} values */
function apply(values) {
  const bsc = api
  if (!bsc) return
  looks = {
    showcase: lookOf(values['showcase'], LOOKS.showcase),
    strip: lookOf(values['strip'], LOOKS.strip),
    view: lookOf(values['view'], LOOKS.view),
    backdrop: values['backdrop'] === 'milkdrop' ? 'milkdrop' : 'off'
  }
  const strength = values['backdropStrength']
  backdropStrength =
    strength === 'soft' || strength === 'medium' || strength === 'strong'
      ? STRENGTHS[strength]
      : 0.6
  presetSet = values['presetSet'] === 'liked' ? 'liked' : 'all'
  presets = PRESET_CHANGES.find((change) => change === values['presets']) ?? 'timed'
  bsc.audio
    .visualize({ ...looks, presets, backdropStrength, presetSet })
    .then((answer) => {
      reducedMotion = answer.reducedMotion
      milkdrop = answer.milkdrop
      showStatus()
    })
    .catch((/** @type {unknown} */ error) => {
      api?.warn('Couldn’t set the visualizer:', error)
    })
  showStatus()
}

/**
 * Where it shows, in words: "in the full-screen view, above the player, and in its own view". The
 * commas and the "and" are the language's own (Intl.ListFormat).
 *
 * @param {PluginApi} bsc
 */
function placesWords(bsc) {
  const places = []
  if (looks.showcase !== 'off') places.push(bsc.t('status.place.showcase'))
  if (looks.strip !== 'off') places.push(bsc.t('status.place.strip'))
  if (looks.view !== 'off') places.push(bsc.t('status.place.view'))
  if (looks.backdrop !== 'off') places.push(bsc.t('status.place.backdrop'))
  return new Intl.ListFormat(bsc.language).format(places)
}

/** The line under the plugin in settings, in the user's language (`bsc.t`). */
function showStatus() {
  if (!api) return
  const { t } = api
  const places = placesWords(api)
  if (!places) {
    api.status.set({ lead: t('status.nothing.state'), detail: t('status.nothing.rest') })
    return
  }
  if (reducedMotion) {
    api.status.set({ lead: t('status.hidden.state'), detail: t('status.hidden.rest') })
    return
  }
  // The engine also runs for the Equaliser and Pitch, so "running" is not "drawing": the line says
  // where it shows rather than claiming it is on screen.
  if (engine.state === 'stopped') {
    // The engine's reason comes from the app, in the user's language already.
    api.status.set({ lead: t('status.stopped'), problem: engine.message })
    return
  }
  const on = { lead: t('status.on.state'), detail: t('status.on.rest', { places }) }
  const wantsMilkdrop =
    looks.showcase === 'milkdrop' || looks.view === 'milkdrop' || looks.backdrop === 'milkdrop'
  if (wantsMilkdrop && !milkdrop) {
    api.status.set({ ...on, problem: t('status.noMilkdrop') })
    return
  }
  api.status.set(on)
}
