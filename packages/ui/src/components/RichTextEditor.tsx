/**
 * RichTextEditor.tsx — TipTap-based rich text editor with markdown I/O
 *
 * A dark-themed WYSIWYG editor that reads and writes markdown. Built on
 * TipTap with StarterKit (bold, italic, strike, headings, lists, blockquote)
 * plus the Underline extension.
 *
 * With `allowLinks` the toolbar gains a Link button: select some words, press
 * it, and give the address in the row that opens under the toolbar. With
 * nothing selected the address itself is inserted as the link. Off by default,
 * so editors whose text is shown somewhere links make no sense are unchanged.
 *
 * With `onAttachFile` it gains an Attach button too: pick a file and it is
 * linked where the cursor is, by its name (or on the selected words). The
 * editor doesn't upload anything — the caller is handed the file and answers
 * with the address to link, or with a sentence saying why not.
 *
 * USAGE:
 *   <RichTextEditor
 *     value={markdown}
 *     onChange={setMarkdown}
 *     placeholder="Write something…"
 *   />
 *   <RichTextEditor value={body} onChange={setBody} allowLinks />
 *   <RichTextEditor value={body} onChange={setBody} allowLinks
 *     attachAccept=".pdf" onAttachFile={file => ({ href: keep(file) })} />
 */

import { useEffect, useCallback, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { Markdown } from 'tiptap-markdown';

// ── Props ─────────────────────────────────────────────────────────────────────

export interface RichTextEditorProps {
  /** Markdown string to display in the editor */
  value: string;
  /** Called with the updated markdown string on every content change */
  onChange: (md: string) => void;
  /** Placeholder shown when the editor is empty */
  placeholder?: string;
  /** Extra Tailwind classes on the root wrapper */
  className?: string;
  /** Show the Link button. */
  allowLinks?: boolean;
  /**
   * Show the Attach button. Called with the chosen file; answer with the
   * address to link it at, or with an error sentence to show instead.
   */
  onAttachFile?: (file: File) => { href: string } | { error: string };
  /** The file picker's `accept`, e.g. "application/pdf,.pdf". */
  attachAccept?: string;
}

/** What someone typed, as an address a browser will follow. '' if it's nothing. */
function toHref(raw: string): string {
  const url = raw.trim();
  if (!url) return '';
  if (/^(https?:\/\/|mailto:|\/)/i.test(url)) return url;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) return `mailto:${url}`;
  return `https://${url}`;
}

// ── Toolbar button ────────────────────────────────────────────────────────────

interface ToolbarBtnProps {
  onClick: () => void;
  active?: boolean;
  title:   string;
  children: React.ReactNode;
}

const ToolbarBtn = ({ onClick, active, title, children }: ToolbarBtnProps) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={[
      'px-1.5 py-1 rounded text-xs font-body font-semibold transition-colors',
      active
        ? 'bg-gray-500 text-white'
        : 'text-gray-400 hover:text-white hover:bg-gray-600',
    ].join(' ')}
  >
    {children}
  </button>
);

// ── Divider ───────────────────────────────────────────────────────────────────

const ToolbarDivider = () => (
  <div className="w-px h-5 bg-gray-600 mx-0.5" />
);

// ── Component ─────────────────────────────────────────────────────────────────

const RichTextEditor = ({
  value,
  onChange,
  placeholder = '',
  className = '',
  allowLinks = false,
  onAttachFile,
  attachAccept,
}: RichTextEditorProps) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  // null = the link row is closed; a string = the address being typed.
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  // Every markdown string this editor has handed to onChange since it last
  // took a value from outside (see the sync effect).
  const emitted = useRef<Set<string>>(new Set());
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // A click in the editor places the cursor; it never leaves the page.
        link: { openOnClick: false },
      }),
      Underline,
      Markdown.configure({
        html: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        class: 'outline-none min-h-[160px] px-3 py-2.5 font-body text-sm text-white',
        ...(placeholder ? { 'data-placeholder': placeholder } : {}),
      },
    },
    onUpdate: ({ editor: ed }) => {
      const md = (ed.storage as any).markdown.getMarkdown() as string;
      emitted.current.add(md);
      onChange(md);
    },
  });

  // Sync external value changes into the editor (e.g. on modal open/reset).
  //
  // A `value` this editor produced itself is never pushed back in, and nothing
  // is pushed in while someone is typing. Comparing against the editor's
  // CURRENT markdown isn't enough: when keystrokes land faster than the parent
  // re-renders, `value` can be any of several updates behind the editor, so it
  // looks like an outside change — setContent would then rewind the text, drop
  // the formatting just applied, and throw the cursor to the start.
  const editorMdRef = useCallback(() => {
    if (!editor) return '';
    return (editor.storage as any).markdown.getMarkdown() as string;
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (emitted.current.has(value) || editor.isFocused) return;
    const current = editorMdRef();
    if (current !== value) {
      emitted.current = new Set();
      editor.commands.setContent(value);
    }
  }, [value, editor, editorMdRef]);

  if (!editor) return null;

  // New linked words, then a plain space with the cursor after it — so what is
  // typed next is ordinary text and not more of the link.
  const insertLinked = (text: string, href: string) => {
    editor.chain().focus().insertContent([
      { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] },
      { type: 'text', text: ' ' },
    ]).run();
  };

  const applyLink = () => {
    const href = toHref(linkUrl ?? '');
    if (!href) { setLinkUrl(null); return; }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      // Nothing selected: the address is its own text.
      insertLinked((linkUrl ?? '').trim(), href);
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkUrl(null);
  };
  const attach = (file: File) => {
    const answer = onAttachFile?.(file);
    if (!answer) return;
    if ('error' in answer) { setAttachError(answer.error); return; }
    setAttachError(null);
    setLinkUrl(null);
    if (editor.state.selection.empty) {
      // Nothing selected: the file's name, without its extension, is the link.
      const text = file.name.replace(/\.[a-z0-9]+$/i, '') || file.name;
      insertLinked(text, answer.href);
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: answer.href }).run();
    }
  };
  const removeLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkUrl(null);
  };

  return (
    <div className={`rounded-lg border border-gray-600 bg-gray-700 overflow-hidden ${className}`}>
      {/* ── Toolbar ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-gray-600 bg-gray-800">
        {/* Inline formatting */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive('bold')}
          title="Bold (Ctrl+B)"
        >
          B
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive('italic')}
          title="Italic (Ctrl+I)"
        >
          <em>I</em>
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={editor.isActive('underline')}
          title="Underline (Ctrl+U)"
        >
          <span className="underline">U</span>
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive('strike')}
          title="Strikethrough"
        >
          <span className="line-through">S</span>
        </ToolbarBtn>

        <ToolbarDivider />

        {/* Headings */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor.isActive('heading', { level: 1 })}
          title="Heading 1"
        >
          H1
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive('heading', { level: 2 })}
          title="Heading 2"
        >
          H2
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor.isActive('heading', { level: 3 })}
          title="Heading 3"
        >
          H3
        </ToolbarBtn>

        <ToolbarDivider />

        {/* Lists */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive('bulletList')}
          title="Bullet List"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" className="size-3.5">
            <circle cx="2" cy="4" r="1.5" />
            <rect x="5" y="3" width="10" height="2" rx="0.5" />
            <circle cx="2" cy="8" r="1.5" />
            <rect x="5" y="7" width="10" height="2" rx="0.5" />
            <circle cx="2" cy="12" r="1.5" />
            <rect x="5" y="11" width="10" height="2" rx="0.5" />
          </svg>
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive('orderedList')}
          title="Numbered List"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" className="size-3.5">
            <text x="0" y="5.5" fontSize="5" fontWeight="bold">1</text>
            <rect x="5" y="3" width="10" height="2" rx="0.5" />
            <text x="0" y="9.5" fontSize="5" fontWeight="bold">2</text>
            <rect x="5" y="7" width="10" height="2" rx="0.5" />
            <text x="0" y="13.5" fontSize="5" fontWeight="bold">3</text>
            <rect x="5" y="11" width="10" height="2" rx="0.5" />
          </svg>
        </ToolbarBtn>

        <ToolbarDivider />

        {/* Blockquote */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={editor.isActive('blockquote')}
          title="Blockquote"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" className="size-3.5">
            <rect x="0" y="2" width="2.5" height="12" rx="1" />
            <rect x="5" y="4" width="10" height="2" rx="0.5" />
            <rect x="5" y="8" width="8" height="2" rx="0.5" />
          </svg>
        </ToolbarBtn>

        {allowLinks && (
          <>
            <ToolbarDivider />
            <ToolbarBtn
              onClick={() => setLinkUrl(linkUrl === null ? ((editor.getAttributes('link').href as string | undefined) ?? '') : null)}
              active={editor.isActive('link') || linkUrl !== null}
              title="Link"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="size-3.5">
                <path d="M6.5 9.5l3-3" />
                <path d="M7.5 4.5l1-1a2.83 2.83 0 014 4l-1 1" />
                <path d="M8.5 11.5l-1 1a2.83 2.83 0 01-4-4l1-1" />
              </svg>
            </ToolbarBtn>
          </>
        )}

        {onAttachFile && (
          <>
            {!allowLinks && <ToolbarDivider />}
            <ToolbarBtn onClick={() => fileInput.current?.click()} title="Attach a file">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
                <path d="M13.2 7.6l-5 5a3.3 3.3 0 01-4.7-4.7l5.4-5.4a2.2 2.2 0 013.1 3.1L6.7 10.9a1.1 1.1 0 01-1.6-1.6l4.7-4.6" />
              </svg>
            </ToolbarBtn>
            <input
              ref={fileInput}
              type="file"
              accept={attachAccept}
              className="hidden"
              aria-label="Attach a file"
              onChange={e => {
                const file = e.target.files?.[0];
                // Cleared so choosing the same file twice still fires.
                e.target.value = '';
                if (file) attach(file);
              }}
            />
          </>
        )}
      </div>

      {attachError && (
        <div className="flex items-start gap-2 px-3 py-2 border-b border-gray-600 bg-gray-800" role="alert">
          <p className="flex-1 font-body text-xs text-red-400">{attachError}</p>
          <button type="button" onClick={() => setAttachError(null)} className="font-body text-xs font-medium text-gray-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {allowLinks && linkUrl !== null && (
        <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 border-b border-gray-600 bg-gray-800">
          <input
            type="text"
            inputMode="url"
            autoFocus
            aria-label="Link address"
            placeholder="Paste or type a web address"
            value={linkUrl}
            onChange={e => setLinkUrl(e.target.value)}
            // Enter applies the link; it must not submit a form the editor sits in.
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setLinkUrl(null); }
            }}
            className="flex-1 min-w-40 h-8 px-2 rounded-md bg-gray-700 border border-gray-600 font-body text-sm text-white placeholder:text-gray-400 outline-none focus:border-gray-400"
          />
          <button type="button" onClick={applyLink} className="h-8 px-3 rounded-md bg-gray-600 hover:bg-gray-500 font-body text-xs font-medium text-white">
            {editor.isActive('link') ? 'Update' : 'Add link'}
          </button>
          {editor.isActive('link') && (
            <button type="button" onClick={removeLink} className="h-8 px-3 rounded-md font-body text-xs font-medium text-gray-300 hover:text-white">
              Remove
            </button>
          )}
        </div>
      )}

      {/* ── Editor content ──────────────────────────────────────────── */}
      <EditorContent editor={editor} />

      {/* ── Placeholder + prose styles ──────────────────────────────── */}
      <style>{`
        .tiptap a { text-decoration: underline; cursor: text; }
        .tiptap p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: #9ca3af;
          pointer-events: none;
          height: 0;
        }
        .tiptap {
          min-height: 160px;
        }
        .tiptap > * + * {
          margin-top: 0.4em;
        }
        .tiptap ul {
          list-style-type: disc;
          padding-left: 1.2em;
        }
        .tiptap ol {
          list-style-type: decimal;
          padding-left: 1.2em;
        }
        .tiptap blockquote {
          border-left: 3px solid #6b7280;
          padding-left: 0.8em;
          color: #d1d5db;
        }
        .tiptap h1 { font-size: 1.25em; font-weight: 700; }
        .tiptap h2 { font-size: 1.125em; font-weight: 700; }
        .tiptap h3 { font-size: 1em; font-weight: 700; }
        .tiptap strong { font-weight: 700; }
        .tiptap u { text-decoration: underline; }
      `}</style>
    </div>
  );
};

export default RichTextEditor;
