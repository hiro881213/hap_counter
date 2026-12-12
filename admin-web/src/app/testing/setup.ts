// jsdom には CodeMirror が文字の位置を測る Range API がない。
Range.prototype.getClientRects ??= () => document.body.getClientRects();
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
