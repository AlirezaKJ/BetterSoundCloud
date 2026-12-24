import { mount } from 'svelte'
import type { Component } from 'svelte'
import { directionOf, setLanguage } from '@shared/language'

/**
 * Draw one of our views: every `main.ts` calls this with its component.
 *
 * The language comes first, so that the first thing drawn is already in it. It is a value on
 * `window.bsc` rather than an answer to wait for: main sends a view its first state as soon as the
 * page has loaded, and a view still waiting for its language would miss it.
 *
 * `lang` tells the browser and screen readers what language this is; `dir` turns the layout round
 * for one written from right to left (docs/DESIGN.md, "Languages").
 */
export function startView(view: Component): void {
  const { language } = window.bsc
  setLanguage(language)
  document.documentElement.lang = language.code
  document.documentElement.dir = directionOf(language.code)

  const target = document.getElementById('app')
  if (!target) throw new Error('#app is missing from index.html')
  mount(view, { target })
}
