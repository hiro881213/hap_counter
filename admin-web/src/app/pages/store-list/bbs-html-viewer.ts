import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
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

// Avoid blocking the UI while formatting large responses.
const prettierLimit = 256 * 1024;
const formatLimit = 2 * 1024 * 1024;
const htmlSupport = html();
const maxIndent = 32;
const preserveWhitespace = /^<(?:pre|textarea|script|style)\b/i;

// Keep unmatched tags and text intact when Prettier rejects legacy BBS markup.
function indentHtml(source: string): string {
  const lines: string[] = [];
  let start = 0;
  let depth = 0;
  function flush(end: number, indent = depth) {
    const text = source.slice(start, end).trim();
    if (text) lines.push('  '.repeat(Math.min(indent, maxIndent)) + text);
    start = end;
  }

  htmlSupport.language.parser.parse(source).iterate({
    enter(node) {
      if (node.name === 'Element') {
        flush(node.from);
        if (preserveWhitespace.test(source.slice(node.from, node.from + 10))) {
          flush(node.to);
          return false;
        }
        depth++;
      } else if (node.name === 'OpenTag' || node.name === 'SelfClosingTag') {
        flush(node.to, depth - 1);
      } else if (node.name === 'CloseTag') {
        flush(node.from);
        flush(node.to, depth - 1);
      }
      return true;
    },
    leave(node) {
      if (node.name === 'Element') {
        flush(node.to);
        depth--;
      }
    },
  });
  flush(source.length);
  return lines.join('\n');
}

async function formatHtml(source: string): Promise<string> {
  if (/^\s*[{[]/.test(source)) {
    try {
      return JSON.stringify(JSON.parse(source), null, 2);
    } catch {
      // JSON 以外は従来の HTML 整形を使う。
    }
  }
  if (source.length > prettierLimit) return indentHtml(source);
  try {
    // JSON の掲示板では使わないため、HTML を整形するときだけ読み込む。
    const [{ format }, htmlPlugin] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/html'),
    ]);
    return await format(source, {
      parser: 'html',
      plugins: [htmlPlugin],
      tabWidth: 2,
      printWidth: 90,
      htmlWhitespaceSensitivity: 'ignore',
      embeddedLanguageFormatting: 'off',
    });
  } catch {
    return indentHtml(source);
  }
}

@Component({
  selector: 'app-bbs-html-viewer',
  host: { '[class.empty]': '!source()' },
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
            : tooLarge()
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
    :host(.empty) {
      --bbs-html-height: 6rem;
    }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
      color: var(--color-text-muted);
      font-size: var(--font-size-control);
      font-weight: 600;
    }
    small {
      font-weight: 400;
    }
    .editor {
      border: 1px solid var(--color-line-strong);
      border-radius: 0.5rem;
      overflow: hidden;
    }
    .editor:focus-within {
      outline: 2px solid var(--color-accent);
    }
  `,
})
export class BbsHtmlViewerComponent {
  readonly source = input.required<string>();
  private readonly editor = viewChild.required<ElementRef<HTMLElement>>('editor');
  protected readonly raw = linkedSignal({ source: this.source, computation: () => false });
  protected readonly tooLarge = computed(() => this.source().length > formatLimit);
  protected readonly formatted = resource({
    params: () => (this.tooLarge() ? undefined : this.source() || undefined),
    loader: ({ params }) => formatHtml(params),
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
            '&': {
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-surface)',
              fontSize: 'var(--font-size-meta)',
            },
            '.cm-scroller': {
              height: 'var(--bbs-html-height, clamp(16rem, 48vh, 36rem))',
              overflow: 'auto',
              fontFamily: 'ui-monospace, monospace',
              lineHeight: '1.65',
            },
            '.cm-gutters': {
              backgroundColor: 'var(--color-surface-muted)',
              color: 'var(--color-text-subtle)',
              borderRight: '1px solid var(--color-line)',
            },
            '.cm-line': { padding: '0 0.75rem' },
          }),
        ],
      });
    });
  }
}
