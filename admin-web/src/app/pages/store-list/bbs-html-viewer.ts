import {
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { selectAll } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { bracketMatching, defaultHighlightStyle, foldGutter, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view';
import * as htmlPlugin from 'prettier/plugins/html';
import { format } from 'prettier/standalone';

// Avoid blocking the UI while formatting large responses.
const prettierLimit = 256 * 1024;
const formatLimit = 2 * 1024 * 1024;
const htmlSupport = html();

// Keep unmatched tags and text intact when Prettier rejects legacy BBS markup.
function indentHtml(source: string): string {
  const lines: string[] = [];
  let start = 0;
  let depth = 0;
  function flush(end: number, indent = depth) {
    const text = source.slice(start, end).trim();
    if (text) lines.push('  '.repeat(Math.min(indent, 32)) + text);
    start = end;
  }

  htmlSupport.language.parser.parse(source).iterate({
    enter(node) {
      if (node.name === 'Element') {
        flush(node.from);
        if (/^<(?:pre|textarea|script|style)\b/i.test(source.slice(node.from, node.from + 12))) {
          flush(node.to);
          return false;
        }
        depth++;
      } else if (node.name === 'OpenTag') {
        flush(node.to, depth - 1);
      } else if (node.name === 'CloseTag') {
        flush(node.from);
      }
      return true;
    },
    leave(node) {
      if (node.name === 'Element') {
        depth--;
        flush(node.to);
      }
    },
  });
  flush(source.length);
  return lines.join('\n');
}

@Component({
  selector: 'app-bbs-html-viewer',
  imports: [MatButtonModule],
  template: `
    <div class="toolbar">
      <span>BBSのHTML</span>
      @if (source() && formatted.hasValue()) {
        <button type="button" mat-stroked-button (click)="raw.set(!raw())">
          {{ raw() ? '整形して表示' : '原文を表示' }}
        </button>
      } @else if (source()) {
        <small role="status">{{
          formatted.isLoading()
            ? '整形中…'
            : source().length > formatLimit
              ? 'HTMLが大きいため原文を表示しています'
              : '整形できないため原文を表示しています'
        }}</small>
      }
    </div>
    <div #editor class="editor"></div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      margin-top: 1.5rem;
    }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
      color: #334155;
      font-size: var(--font-size-control);
      font-weight: 600;
    }
    small {
      font-weight: 400;
    }
    .editor {
      border: 1px solid #cbd5e1;
      border-radius: 0.5rem;
      overflow: hidden;
    }
    .editor:focus-within {
      outline: 2px solid #0369a1;
    }
  `,
})
export class BbsHtmlViewerComponent {
  protected readonly formatLimit = formatLimit;
  readonly source = input.required<string>();
  private readonly editor = viewChild.required<ElementRef<HTMLElement>>('editor');
  protected readonly raw = linkedSignal({ source: this.source, computation: () => false });
  protected readonly formatted = resource({
    params: () => (this.source() && this.source().length <= formatLimit ? this.source() : undefined),
    loader: async ({ params }) =>
      params.length > prettierLimit
        ? indentHtml(params)
        : format(params, {
            parser: 'html',
            plugins: [htmlPlugin],
            tabWidth: 2,
            printWidth: 90,
            htmlWhitespaceSensitivity: 'ignore',
            embeddedLanguageFormatting: 'off',
          }).catch(() => indentHtml(params)),
  });

  constructor() {
    let view: EditorView | undefined;
    inject(DestroyRef).onDestroy(() => view?.destroy());
    effect(() => {
      const doc = !this.raw() && this.formatted.hasValue() ? this.formatted.value() : this.source();
      if (view) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: doc },
          selection: { anchor: 0 },
          scrollIntoView: true,
        });
        return;
      }
      view = new EditorView({
        parent: this.editor().nativeElement,
        doc,
        extensions: [
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.contentAttributes.of({ 'aria-label': 'BBSのHTML', 'aria-readonly': 'true', tabindex: '0' }),
          keymap.of([{ key: 'Mod-a', run: selectAll }]),
          htmlSupport,
          lineNumbers(),
          placeholder('表示できるHTMLがありません'),
          foldGutter(),
          bracketMatching(),
          syntaxHighlighting(defaultHighlightStyle),
          EditorView.theme({
            '&': { color: '#334155', backgroundColor: '#fff', fontSize: 'var(--font-size-meta)' },
            '.cm-scroller': {
              height: 'clamp(16rem, 48vh, 36rem)',
              overflow: 'auto',
              fontFamily: 'ui-monospace, monospace',
              lineHeight: '1.65',
            },
            '.cm-gutters': { backgroundColor: '#f8fafc', color: '#64748b', borderRight: '1px solid #e2e8f0' },
            '.cm-line': { padding: '0 0.75rem' },
          }),
        ],
      });
    });
  }
}
