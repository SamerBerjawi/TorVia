import { describe, expect, it } from 'vitest'
import { newLabels, parseTagNames, pickerOptions, validateCategoryName, validateRuleName, validateTagInput, validateTagName } from './labels'

describe('labels', () => {
  it('validates category names', () => {
    expect(validateCategoryName('  ', [])).toBe('Enter a name')
    expect(validateCategoryName('/tv', [])).not.toBeNull()
    expect(validateCategoryName('tv//hd', [])).not.toBeNull()
    expect(validateCategoryName('tv/hd', [])).toBeNull()
    expect(validateCategoryName('Movies', ['movies'])).toBe('That category already exists')
  })
  it('parses tags: trims, dedupes, splits on commas and newlines', () => {
    expect(parseTagNames(' a, b\nc,a ,, ')).toEqual(['a', 'b', 'c'])
  })
  it('rejects empty and existing tags', () => {
    expect(validateTagInput(' , ', [])).toBe('Enter at least one tag')
    expect(validateTagInput('x, Linux', ['linux'])).toBe('Already exists: Linux')
    expect(validateTagInput('x', ['linux'])).toBeNull()
  })
  it('validates rule names', () => {
    expect(validateRuleName(' ', [])).toBe('Enter a name')
    expect(validateRuleName('Linux', ['linux'])).toBe('A rule with that name already exists')
    expect(validateRuleName('Linux', ['other'])).toBeNull()
  })

  it('validates a single tag name', () => {
    expect(validateTagName(' ')).toBe('Enter a name')
    expect(validateTagName('a,b')).toBe('Tags can’t contain commas')
    expect(validateTagName(' 1080p ')).toBeNull()
  })

  describe('pickerOptions', () => {
    const known = ['Movies', 'TV', 'Music']
    const category = (n: string) => validateCategoryName(n, known)

    it('lists everything for an empty query, and offers nothing to create', () => {
      expect(pickerOptions(known, '  ', category)).toEqual({ matches: known, create: null, createError: null })
    })

    it('filters case-insensitively and offers the typed name when nothing is exactly it', () => {
      expect(pickerOptions(known, 'mu', category)).toEqual({ matches: ['Music'], create: 'mu', createError: null })
      expect(pickerOptions(known, ' Anime ', category)).toEqual({ matches: [], create: 'Anime', createError: null })
    })

    it('does not offer a name that already exists in another case', () => {
      expect(pickerOptions(known, 'movies', category)).toEqual({ matches: ['Movies'], create: null, createError: null })
    })

    it('says why a typed name cannot be created', () => {
      expect(pickerOptions(known, 'a\\b', category)).toEqual({ matches: [], create: null, createError: 'No leading, trailing or doubled “/”, and no “\\”' })
      expect(pickerOptions(['x'], 'a,b', validateTagName)).toEqual({ matches: [], create: null, createError: 'Tags can’t contain commas' })
    })
  })

  it('finds the picked names the server does not have yet', () => {
    expect(newLabels(['TV', 'Anime', ''], ['TV', 'Movies'])).toEqual(['Anime'])
    expect(newLabels(['tv'], ['TV'])).toEqual(['tv'])
  })
})
