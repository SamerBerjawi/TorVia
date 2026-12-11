import { Combobox } from '@base-ui/react/combobox'
import { useState, type ReactNode } from 'react'
import { pickerOptions } from '@/domain/labels'
import * as I from '../icons'
import { Icon } from './Icon'

/**
 * Dropdown pickers for a category (one) or tags (any number). Typing filters the list and offers to create the typed
 * name. A new name is only picked here (marked "new"); the form that owns the picker creates it on the server when it
 * saves, so cancelling leaves nothing behind. Names the server doesn't know, such as a deleted category still in a
 * rule, show as new too.
 */
type Common = {
  /** Accessible name of the dropdown button. */
  label: string
  /** Names the server has. */
  known: readonly string[]
  /** Why a typed name can't be created, or null. */
  validateNew: (name: string) => string | null
  disabled?: boolean
}

const NONE = ''
const sorted = (names: readonly string[]) => [...names].sort((a, b) => a.localeCompare(b))

export function CategoryPicker({ label, known, validateNew, value, onChange, disabled }: Common & { value: string; onChange: (name: string) => void }) {
  const [query, setQuery] = useState('')
  const all = sorted(value && !known.includes(value) ? [...known, value] : known)
  const { matches, create, createError } = pickerOptions(all, query, validateNew)
  const items = [...(query.trim() === '' ? [NONE] : []), ...matches, ...(create ? [create] : [])]
  return (
    <Combobox.Root
      items={items} filter={null} value={value} onValueChange={(v) => onChange(v ?? NONE)}
      inputValue={query} onInputValueChange={setQuery} onOpenChange={(open) => { if (!open) setQuery('') }}
      autoHighlight modal disabled={disabled ?? false}
    >
      <Combobox.Trigger className="picker" aria-label={label}>
        <span className="picker__value">{value === NONE ? <span className="picker__none">None</span> : <Name name={value} isNew={!known.includes(value)} />}</span>
        <Icon icon={I.ChevronDownIcon} size={14} className="picker__caret" />
      </Combobox.Trigger>
      <Popup title="Choose a category" noun="category" empty="No categories yet. Type a name to create one." createError={createError}>
        {(item: string) => (
          <Combobox.Item key={item || '\u0000none'} value={item} className="menu__item picker__item">
            {item === create ? <CreateRow name={item} /> : <Row>{item === NONE ? <span className="picker__none">None</span> : <Name name={item} isNew={!known.includes(item)} />}</Row>}
          </Combobox.Item>
        )}
      </Popup>
    </Combobox.Root>
  )
}

export function TagPicker({ label, known, validateNew, value, onChange, disabled }: Common & { value: readonly string[]; onChange: (names: string[]) => void }) {
  const [query, setQuery] = useState('')
  const all = sorted([...known, ...value.filter((v) => !known.includes(v))])
  const { matches, create, createError } = pickerOptions(all, query, validateNew)
  const items = [...matches, ...(create ? [create] : [])]
  return (
    <Combobox.Root
      multiple items={items} filter={null} value={[...value]} onValueChange={(v) => { onChange(v); setQuery('') }}
      inputValue={query} onInputValueChange={setQuery} onOpenChange={(open) => { if (!open) setQuery('') }}
      autoHighlight modal disabled={disabled ?? false}
    >
      <Combobox.Trigger className="picker picker--multi" aria-label={label}>
        <span className="picker__value">
          {value.length === 0 ? <span className="picker__none">None</span> : value.map((t) => <span key={t} className="picker__chip"><Name name={t} isNew={!known.includes(t)} /></span>)}
        </span>
        <Icon icon={I.ChevronDownIcon} size={14} className="picker__caret" />
      </Combobox.Trigger>
      <Popup title="Choose tags" noun="tag" empty="No tags yet. Type a name to create one." createError={createError}>
        {(item: string) => (
          <Combobox.Item key={item} value={item} className="menu__item picker__item">
            {item === create ? <CreateRow name={item} /> : <Row><Name name={item} isNew={!known.includes(item)} /></Row>}
          </Combobox.Item>
        )}
      </Popup>
    </Combobox.Root>
  )
}

function Popup({ title, noun, empty, createError, children }: { title: string; noun: string; empty: string; createError: string | null; children: (item: string) => ReactNode }) {
  return (
    <Combobox.Portal>
      <Combobox.Positioner className="menu__positioner" align="start" sideOffset={4}>
        <Combobox.Popup className="menu__popup picker__popup" aria-label={title}>
          <Combobox.Input className="picker__search" placeholder={`Find or create a ${noun}`} aria-label={`Find or create a ${noun}`} />
          <Combobox.Empty className="menu__empty">{createError ? null : empty}</Combobox.Empty>
          <Combobox.List className="picker__list">{children}</Combobox.List>
          {createError && <p className="picker__error" role="status">Can’t create it: {createError}</p>}
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  )
}

function Row({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="picker__mark"><Combobox.ItemIndicator><Icon icon={I.CheckIcon} size={14} /></Combobox.ItemIndicator></span>
      <span className="menu__text">{children}</span>
    </>
  )
}

function CreateRow({ name }: { name: string }) {
  return (
    <>
      <span className="picker__mark"><Icon icon={I.AddIcon} size={14} /></span>
      <span className="menu__text">Create “{name}”</span>
    </>
  )
}

function Name({ name, isNew }: { name: string; isNew: boolean }) {
  return <>{name}{isNew && <span className="picker__new">new</span>}</>
}
