import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accessibilitySettingsStorageKey,
  hasUnsavedAccessibilityChanges,
  loadAccessibilitySettings,
  saveAccessibilitySettings,
} from './accessibilitySettings.js'

function createStorage(values = {}) {
  const entries = new Map(Object.entries(values))
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  }
}

test('loads legacy font preference and defaults new accessibility options', () => {
  const storage = createStorage({ 'rehabita-font-size': 'large' })

  assert.deepEqual(loadAccessibilitySettings(storage), {
    fontSize: 'large',
    darkMode: false,
    highContrast: false,
  })
})

test('saves and reloads all accessibility options together', () => {
  const storage = createStorage()
  const settings = { fontSize: 'extra-large', darkMode: true, highContrast: true }

  saveAccessibilitySettings(settings, storage)

  assert.equal(storage.getItem(accessibilitySettingsStorageKey), JSON.stringify(settings))
  assert.deepEqual(loadAccessibilitySettings(storage), settings)
})

test('detects changes across all options and treats reverted drafts as unchanged', () => {
  const saved = { fontSize: 'normal', darkMode: false, highContrast: false }

  assert.equal(hasUnsavedAccessibilityChanges(saved, saved), false)
  assert.equal(hasUnsavedAccessibilityChanges(saved, { ...saved, fontSize: 'large' }), true)
  assert.equal(hasUnsavedAccessibilityChanges(saved, { ...saved, darkMode: true }), true)
  assert.equal(hasUnsavedAccessibilityChanges(saved, { ...saved, highContrast: true }), true)
  assert.equal(hasUnsavedAccessibilityChanges(saved, saved), false)
})
