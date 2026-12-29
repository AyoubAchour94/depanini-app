import type { Page } from '@playwright/test';

/** Scrolls every scrolling area of the page to its top or its end. */
export const scrollTo = (page: Page, edge: 'top' | 'end') =>
  page.evaluate((to) => {
    for (const el of document.querySelectorAll('*')) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowY)) {
        el.scrollTop = to === 'end' ? el.scrollHeight : 0;
      }
    }
  }, edge);

/** Enlarges every text on the page; React Native Web sizes text in px, so zooming is not enough. */
export const enlargeText = (page: Page, factor: number) =>
  page.evaluate((by) => {
    const texts = [...document.querySelectorAll<HTMLElement>('div, span')].filter((el) =>
      [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE),
    );
    const sizes = texts.map((el) => {
      const style = getComputedStyle(el);
      return [parseFloat(style.fontSize), parseFloat(style.lineHeight)] as const;
    });
    texts.forEach((el, i) => {
      el.style.fontSize = `${sizes[i]![0] * by}px`;
      el.style.lineHeight = `${sizes[i]![1] * by}px`;
    });
  }, factor);

/**
 * What is wrong with the layout of the screen in view, empty when nothing is:
 * every control at least 44px (with the padding that only widens its target)
 * and tappable, no text outside its control or the screen, no word broken
 * across lines in a control or wider than the room inside its padding (on
 * Android and iOS that breaks it), nothing on top of anything. Left out: screens kept
 * mounted but hidden, the map's own elements, and the back button of the web
 * navigation header (native apps draw their own).
 */
export const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const shown = (el: Element) =>
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      !el.closest('[aria-hidden="true"], .mapboxgl-map, [aria-label$=", back"]');
    const scrollerOf = (el: Element) => {
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
      }
      return null;
    };
    const overlap = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const inside = (inner: DOMRect, outer: DOMRect) =>
      inner.left >= outer.left - 1 &&
      inner.right <= outer.right + 1 &&
      inner.top >= outer.top - 1 &&
      inner.bottom <= outer.bottom + 1;
    /** The boxes of a piece of a text node, one per line it is on. */
    const rectsOf = (node: Node, start: number, end: number) => {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      return [...range.getClientRects()].filter((r) => r.width > 0);
    };
    /**
     * A text node's boxes, each no taller than its line: glyph boxes can be (Arabic
     * fonts). A line cut short with an ellipsis (`numberOfLines`) ends at its box.
     */
    const linesOf = (node: Text, start = 0, length = node.length) => {
      const el = node.parentElement!;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const cut = style.textOverflow === 'ellipsis';
      return rectsOf(node, start, start + length).map((r) => {
        const height = Math.min(r.height, parseFloat(style.lineHeight) || r.height);
        const x = cut ? Math.max(r.left, box.left) : r.left;
        const right = cut ? Math.min(r.right, box.right) : r.right;
        return new DOMRect(x, r.y + (r.height - height) / 2, right - x, height);
      });
    };
    const textNodes = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      return nodes.filter((node) => node.data.trim() && shown(node.parentElement!));
    };

    const problems: string[] = [];
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        '[role="button"], [role="radio"], [role="link"], [role="checkbox"]',
      ),
    ].filter(shown);
    for (const control of controls) {
      const name = control.textContent || control.getAttribute('aria-label');
      control.scrollIntoView({ block: 'center' });
      const box = control.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) {
        problems.push(`"${name}": ${box.width}x${box.height} is under 44px`);
      }
      if (box.left < -0.5 || box.right > window.innerWidth + 0.5) {
        problems.push(`"${name}": runs off the screen`);
      }
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!control.contains(hit)) problems.push(`"${name}": its centre is covered`);
      for (const node of textNodes(control)) {
        for (const word of node.data.matchAll(/\S+/g)) {
          const rects = rectsOf(node, word.index, word.index + word[0].length);
          if (rects.some((r) => Math.abs(r.top - rects[0]!.top) > 2)) {
            problems.push(`"${name}": the word "${word[0]}" is broken`);
          }
        }
        const { paddingLeft, paddingRight } = getComputedStyle(control);
        const room = control.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
        // Word by word: the space a line ends on hangs outside it, unseen.
        const words = [...node.data.matchAll(/\S+/g)];
        if (!words.every((w) => linesOf(node, w.index, w[0].length).every((r) => inside(r, box)))) {
          problems.push(`"${name}": its text sticks out`);
        }
        for (const word of words) {
          const rects = rectsOf(node, word.index, word.index + word[0].length);
          if (rects.some((r) => r.width > room + 1)) {
            problems.push(`"${name}": the word "${word[0]}" is wider than its room`);
          }
        }
      }
    }

    // Overlaps, among what scrolls together (a pinned footer has no scroller).
    const texts = textNodes(document.body).map((node) => ({
      name: node.data,
      el: node.parentElement!,
      rects: linesOf(node),
    }));
    for (const [i, a] of controls.entries()) {
      for (const b of controls.slice(i + 1)) {
        if (scrollerOf(a) !== scrollerOf(b)) continue;
        if (overlap(a.getBoundingClientRect(), b.getBoundingClientRect())) {
          problems.push(`"${a.textContent}" overlaps "${b.textContent}"`);
        }
      }
    }
    for (const [i, a] of texts.entries()) {
      if (a.rects.some((r) => r.left < -0.5 || r.right > window.innerWidth + 0.5)) {
        problems.push(`"${a.name}" runs off the screen`);
      }
      for (const b of texts.slice(i + 1)) {
        if (scrollerOf(a.el) !== scrollerOf(b.el)) continue;
        if (a.rects.some((r) => b.rects.some((other) => overlap(r, other)))) {
          problems.push(`text "${a.name}" overlaps "${b.name}"`);
        }
      }
    }
    return problems;
  });
