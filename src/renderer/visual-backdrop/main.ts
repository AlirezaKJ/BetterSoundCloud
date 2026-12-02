import { mount } from 'svelte'
import '../tokens.css'
import VisualBackdrop from './VisualBackdrop.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from visual-backdrop/index.html')

mount(VisualBackdrop, { target })
