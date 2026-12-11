/** Rules for category and tag names (qBittorrent's own constraints, checked before we ask the server). */

/** Returns an error message, or null if `name` can be used as a new category. */
export function validateCategoryName(name: string, existing: Iterable<string>): string | null {
  const n = name.trim()
  if (n === '') return 'Enter a name'
  if (/^\/|\/$|\/\/|\\/.test(n)) return 'No leading, trailing or doubled “/”, and no “\\”'
  for (const e of existing) if (e.toLowerCase() === n.toLowerCase()) return 'That category already exists'
  return null
}

/** Splits user input on commas/newlines into unique, trimmed tags. Commas can't appear inside a tag. */
export function parseTagNames(input: string): string[] {
  return [...new Set(input.split(/[,\n]/).map((t) => t.trim()).filter(Boolean))]
}

export function validateTagInput(input: string, existing: Iterable<string>): string | null {
  const names = parseTagNames(input)
  if (names.length === 0) return 'Enter at least one tag'
  const have = new Set([...existing].map((t) => t.toLowerCase()))
  const dupes = names.filter((t) => have.has(t.toLowerCase()))
  return dupes.length > 0 ? `Already exists: ${dupes.join(', ')}` : null
}

/** Rule names must be non-empty and unique (case-insensitive). */
export function validateRuleName(name: string, existing: Iterable<string>): string | null {
  const n = name.trim()
  if (n === '') return 'Enter a name'
  for (const e of existing) if (e.toLowerCase() === n.toLowerCase()) return 'A rule with that name already exists'
  return null
}

/** One tag name, as typed into a tag picker: commas separate tags, so a tag can't contain one. */
export function validateTagName(name: string): string | null {
  const n = name.trim()
  if (n === '') return 'Enter a name'
  if (n.includes(',')) return 'Tags can’t contain commas'
  return null
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * What a category or tag picker lists for the typed `query`: the `known` names containing it (case-insensitive, in
 * order) and, when none of them is the query itself, the trimmed query as a name to create, or why it can't be one.
 */
export function pickerOptions(known: readonly string[], query: string, validateNew: (name: string) => string | null): { matches: string[]; create: string | null; createError: string | null } {
  const q = query.trim()
  const matches = q === '' ? [...known] : known.filter((n) => n.toLowerCase().includes(q.toLowerCase()))
  if (q === '' || known.some((n) => same(n, q))) return { matches, create: null, createError: null }
  const error = validateNew(q)
  return { matches, create: error ? null : q, createError: error }
}

/** The picked names the server doesn't have yet; they are created when the form is saved. */
export function newLabels(picked: readonly string[], existing: Iterable<string>): string[] {
  const have = [...existing]
  return picked.filter((p) => p !== '' && !have.includes(p))
}
