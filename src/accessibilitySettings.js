export const accessibilitySettingsStorageKey = 'rehabita-accessibility-settings'
export const legacyFontSizeStorageKey = 'rehabita-font-size'

export const defaultAccessibilitySettings = Object.freeze({
  fontSize: 'normal',
  darkMode: false,
  highContrast: false,
})

function isValidSettings(value) {
  return value &&
    ['normal', 'large', 'extra-large'].includes(value.fontSize) &&
    typeof value.darkMode === 'boolean' &&
    typeof value.highContrast === 'boolean'
}

export function loadAccessibilitySettings(storage) {
  const saved = storage.getItem(accessibilitySettingsStorageKey)
  if (saved !== null) {
    try {
      const settings = JSON.parse(saved)
      if (isValidSettings(settings)) return settings
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }

  const legacyFontSize = storage.getItem(legacyFontSizeStorageKey)
  return {
    ...defaultAccessibilitySettings,
    fontSize: ['normal', 'large', 'extra-large'].includes(legacyFontSize) ? legacyFontSize : 'normal',
  }
}

export function hasUnsavedAccessibilityChanges(saved, draft) {
  return saved.fontSize !== draft.fontSize ||
    saved.darkMode !== draft.darkMode ||
    saved.highContrast !== draft.highContrast
}

export function saveAccessibilitySettings(settings, storage) {
  storage.setItem(accessibilitySettingsStorageKey, JSON.stringify(settings))
}
