/**
 * Admin-only helpers: show a field to the kinds of place that use it.
 *
 * Nothing is removed from the schema or the database. A field the kind does
 * not use is only left out of the edit form, and a field that already holds a
 * value stays visible, so staff never lose sight of saved data.
 */

/** The kinds of place a listing form is holding, as the edit form has them. */
export const kindsOf = (data: unknown): string[] => {
  const subcategories = (data as { subcategories?: unknown } | null | undefined)?.subcategories
  return Array.isArray(subcategories)
    ? subcategories.filter((slug): slug is string => typeof slug === 'string')
    : []
}

/** Whether a saved value is worth showing: not empty, not an unticked box, not all-empty rows. */
export const hasValue = (value: unknown): boolean => {
  if (value === null || value === undefined || value === '' || value === false) return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') return Object.values(value as object).some(hasValue)
  return true
}
