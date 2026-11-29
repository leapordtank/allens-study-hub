// WYSIWYG text field: contenteditable, serialized to **bold** __underline__ *italic* markup.
import { useEffect, useRef, type ReactElement } from 'react';
import { htmlToMarkup, markupToHtml } from '../../editor/markupHtml';

export function RichText({
  value,
  onChange,
  label,
  className = '',
  onFocus,
  single = true,
  testId,
}: {
  value: string;
  onChange: (markup: string) => void;
  label: string;
  className?: string;
  onFocus?: () => void;
  single?: boolean;
  testId?: string;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    // only rewrite the DOM when the value changed from outside (undo, load), so the caret stays put
    if (ref.current && value !== last.current) {
      ref.current.innerHTML = markupToHtml(value);
      last.current = value;
    }
  }, [value]);
  return (
    <div
      ref={ref}
      className={`rt page ${className}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      aria-multiline={!single}
      data-testid={testId}
      onFocus={onFocus}
      onInput={(e) => {
        const m = htmlToMarkup(e.currentTarget);
        last.current = m;
        onChange(m);
      }}
      onKeyDown={(e) => {
        if (single && e.key === 'Enter') e.preventDefault();
      }}
      onPaste={(e) => {
        // keep pasted text clean: only bold / underline / italic survive
        const html = e.clipboardData.getData('text/html');
        const text = e.clipboardData.getData('text/plain');
        e.preventDefault();
        const m = html ? htmlToMarkup(html) : text.replace(/\s+/g, ' ');
        document.execCommand('insertHTML', false, markupToHtml(m));
      }}
    />
  );
}

/** Formatting buttons act on the focused RichText (mousedown keeps the selection). */
export function formatCmd(cmd: 'bold' | 'underline' | 'italic'): void {
  document.execCommand(cmd);
  const el = document.activeElement as HTMLElement | null;
  el?.dispatchEvent(new Event('input', { bubbles: true }));
}
