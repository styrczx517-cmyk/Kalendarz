import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Color } from '@tiptap/extension-color'
import Link from '@tiptap/extension-link'
import { Table } from '@tiptap/extension-table'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TableRow from '@tiptap/extension-table-row'
import { TaskItem } from '@tiptap/extension-task-item'
import { TaskList } from '@tiptap/extension-task-list'
import { TextStyle } from '@tiptap/extension-text-style'
import Underline from '@tiptap/extension-underline'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { JSONContent } from '@tiptap/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bold, Check, Code, Heading2, Italic, List, ListChecks, ListOrdered, Plus, Star, Table2, Underline as UnderlineIcon } from 'lucide-react'
import { getSupabase } from '../lib/supabase'
import type { NoteRecord } from '../types/app'

type Props = { userId: string }

export function NotesPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [filter, setFilter] = useState<'all' | 'favorite'>('all')
  const [saved, setSaved] = useState(true)
  const [actionError, setActionError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const previous = useRef<{ title: string; content: JSONContent } | null>(null)
  const { data: notes = [], isLoading, error } = useQuery({
    queryKey: ['notes', userId],
    queryFn: async () => {
      const { data, error: queryError } = await getSupabase().from('notes').select('*').eq('scope', 'private').is('deleted_at', null).order('pinned', { ascending: false }).order('updated_at', { ascending: false })
      if (queryError) throw queryError
      return data as NoteRecord[]
    },
  })
  const selected = notes.find((note) => note.id === selectedId) ?? null
  const save = useMutation({
    mutationFn: async (value: { id: string; title: string; content: JSONContent }) => {
      const client = getSupabase()
      if (previous.current) {
        const { error: versionError } = await client.from('note_versions').insert({
          note_id: value.id,
          user_id: userId,
          title: previous.current.title,
          content: previous.current.content,
        })
        if (versionError) throw versionError
      }
      const { error: updateError } = await client.from('notes').update({
        title: value.title.trim() || 'Bez tytułu',
        content: value.content,
        updated_at: new Date().toISOString(),
      }).eq('id', value.id)
      if (updateError) throw updateError
      previous.current = { title: value.title, content: value.content }
    },
    onSuccess: () => { setSaved(true); void queryClient.invalidateQueries({ queryKey: ['notes', userId] }) },
  })
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      Link.configure({ openOnClick: false, protocols: ['http', 'https', 'mailto'] }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: '<p></p>',
    editorProps: { attributes: { class: 'tiptap-content', 'aria-label': 'Treść notatki' } },
    onUpdate: ({ editor: currentEditor }) => {
      setSaved(false)
      if (timer.current) clearTimeout(timer.current)
      if (selectedId) {
        timer.current = setTimeout(() => {
          save.mutate({ id: selectedId, title, content: currentEditor.getJSON() })
        }, 900)
      }
    },
  })

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const createNote = useCallback(async () => {
    try {
      const { data, error: createError } = await getSupabase().from('notes').insert({ user_id: userId, title: 'Nowa notatka', scope: 'private' }).select('*').single()
      if (createError) throw createError
      await queryClient.invalidateQueries({ queryKey: ['notes', userId] })
      setTitle(data.title)
      previous.current = { title: data.title, content: data.content as JSONContent }
      editor?.commands.setContent(data.content as JSONContent, { emitUpdate: false })
      setSaved(true)
      setSelectedId(data.id)
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Nie udało się utworzyć notatki.')
    }
  }, [editor, queryClient, userId])
  async function toggleField(note: NoteRecord, field: 'favorite' | 'pinned') {
    setActionError('')
    const { error: updateError } = await getSupabase().from('notes').update({ [field]: !note[field] }).eq('id', note.id)
    if (updateError) setActionError(updateError.message)
    else void queryClient.invalidateQueries({ queryKey: ['notes', userId] })
  }
  function chooseNote(note: NoteRecord) {
    if (selectedId === note.id) return
    if (timer.current) clearTimeout(timer.current)
    if (editor && selectedId && !saved) save.mutate({ id: selectedId, title, content: editor.getJSON() })
    setTitle(note.title)
    previous.current = { title: note.title, content: note.content as JSONContent }
    editor?.commands.setContent(note.content as JSONContent, { emitUpdate: false })
    setSaved(true)
    setSelectedId(note.id)
  }
  function saveTitle() {
    if (editor && selectedId) {
      setSaved(false)
      save.mutate({ id: selectedId, title, content: editor.getJSON() })
    }
  }
  function toggleMark(mark: 'bold' | 'italic' | 'underline' | 'strike') {
    if (!editor) return
    const chain = editor.chain().focus()
    if (mark === 'bold') chain.toggleBold().run()
    if (mark === 'italic') chain.toggleItalic().run()
    if (mark === 'underline') chain.toggleUnderline().run()
    if (mark === 'strike') chain.toggleStrike().run()
  }

  return (
    <section className="page-section notes-section">
      <div className="page-heading"><div><span className="eyebrow">MYŚLI, DO KTÓRYCH WARTO WRACAĆ</span><h1>Notatki</h1><p className="muted">Twoje prywatne pomysły — zawsze pod ręką.</p></div><button className="button primary" onClick={() => void createNote()}><Plus size={17} />Nowa notatka</button></div>
      {(error || save.error || actionError) && <div className="notice error" role="alert">{error?.message || save.error?.message || actionError}</div>}
      <div className="notes-workspace card">
        <aside className="notes-list">
          <div className="notes-list-head"><div className="filter-tabs"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Wszystkie</button><button className={filter === 'favorite' ? 'active' : ''} onClick={() => setFilter('favorite')}>Ulubione</button></div><button className="icon-button" aria-label="Utwórz notatkę" onClick={() => void createNote()}><Plus size={17} /></button></div>
          {isLoading ? <div className="loading-state"><span className="spinner" /></div> : notes.filter((note) => filter === 'all' || note.favorite).map((note) => <div key={note.id} className={`note-list-item ${selectedId === note.id ? 'selected' : ''}`}>
            <button className="note-select" onClick={() => chooseNote(note)}><strong>{note.title || 'Bez tytułu'}</strong><span>{new Date(note.updated_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}</span></button>
            <button className={`note-favorite ${note.favorite ? 'marked' : ''}`} aria-label={note.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'} onClick={() => void toggleField(note, 'favorite')}><Star size={15} fill={note.favorite ? 'currentColor' : 'none'} /></button>
          </div>)}
          {!isLoading && !notes.length && <div className="note-list-empty">Tutaj pojawią się Twoje notatki.</div>}
        </aside>
        <div className="note-editor">
          {selected && editor ? <>
            <div className="note-editor-head"><input aria-label="Tytuł notatki" className="note-title-input" value={title} onChange={(e) => { setTitle(e.target.value); setSaved(false) }} onBlur={saveTitle} placeholder="Tytuł notatki" /><span className={`save-status ${saved ? 'saved' : ''}`}>{save.isPending ? 'Zapisywanie…' : saved ? <><Check size={13} /> Zapisano</> : 'Niezapisane zmiany'}</span><button className={`icon-button ${selected.pinned ? 'is-pinned' : ''}`} title={selected.pinned ? 'Odepnij notatkę' : 'Przypnij notatkę'} aria-label={selected.pinned ? 'Odepnij notatkę' : 'Przypnij notatkę'} onClick={() => void toggleField(selected, 'pinned')}><span>⌖</span></button></div>
            <div className="editor-toolbar" role="toolbar" aria-label="Formatowanie tekstu">
              <button aria-label="Pogrubienie" aria-pressed={editor.isActive('bold')} onClick={() => toggleMark('bold')}><Bold size={16} /></button><button aria-label="Kursywa" aria-pressed={editor.isActive('italic')} onClick={() => toggleMark('italic')}><Italic size={16} /></button><button aria-label="Podkreślenie" aria-pressed={editor.isActive('underline')} onClick={() => toggleMark('underline')}><UnderlineIcon size={16} /></button><span className="toolbar-separator" />
              <button aria-label="Nagłówek" aria-pressed={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={16} /></button><button aria-label="Lista punktowana" onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={16} /></button><button aria-label="Lista numerowana" onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={16} /></button><button aria-label="Lista zadań" onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks size={16} /></button>
              <span className="toolbar-separator" /><button aria-label="Wstaw tabelę" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 size={16} /></button><button aria-label="Wstaw link" onClick={() => { const url = window.prompt('Podaj adres linku'); if (url) editor.chain().focus().setLink({ href: url }).run() }}><Code size={16} /></button><input className="text-color-input" aria-label="Kolor tekstu" type="color" onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} />
            </div>
            <EditorContent editor={editor} />
          </> : <div className="note-placeholder"><div className="empty-icon"><Plus size={20} /></div><h3>Wybierz notatkę</h3><p className="muted">albo utwórz nową, by zacząć pisać.</p><button className="button secondary" onClick={() => void createNote()}><Plus size={16} />Nowa notatka</button></div>}
        </div>
      </div>
    </section>
  )
}
