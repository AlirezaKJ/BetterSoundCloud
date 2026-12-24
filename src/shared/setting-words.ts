import { optionalText, t } from './language'
import type { Section, SettingGroup, SettingKey } from './settings-schema'

/**
 * What a setting is called and what it says, from the language file: the schema holds what a
 * setting is, en.json its words, under `settings.<key>.`:
 *
 *   "settings.general.startupUrl.label"             its name (every setting has one)
 *   "settings.general.startupUrl.help"              the line under it, if it needs one
 *   "settings.general.startupUrl.options.library"   what an option of a dropdown is called
 */

/** The key is worked out from the setting's, so a setting with no label does not compile. */
export function settingLabel(key: SettingKey): string {
  return t(`settings.${key}.label`)
}

/** '' for a setting whose name says it all. */
export function settingHelp(key: SettingKey): string {
  return optionalText(`settings.${key}.help`) ?? ''
}

export function optionLabel(key: SettingKey, option: string): string {
  return optionalText(`settings.${key}.options.${option}`) ?? option
}

export function sectionLabel(section: Section): string {
  return t(`settings.sections.${section}`)
}

export function groupLabel(group: SettingGroup): string {
  return t(`settings.groups.${group}`)
}

/** Rendered under a control whose effect is not immediate. */
export function appliesNote(applies: 'reload' | 'restart'): string {
  return t(`settings.applies.${applies}`)
}
