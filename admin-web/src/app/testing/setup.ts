// jsdom には CodeMirror が文字の位置を測る Range API がない。
Range.prototype.getClientRects ??= () => document.body.getClientRects();
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

// jsdom には ResizeObserver がなく、グラフの表示に必要なため、大きさの変化を通知しない代わりのものを使う。
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
