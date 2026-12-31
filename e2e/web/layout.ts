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

/**
 * Enlarges every text on the page; React Native Web sizes text in px, so zooming is not enough.
 * With `keep`, also what is drawn afterwards, such as an error that arrives: once per page load.
 */
export const enlargeText = (page: Page, factor: number, { keep = false } = {}) =>
  page.evaluate(
    ({ by, keep }) => {
      const done = new WeakSet<Element>();
      const enlarge = () => {
        const texts = [...document.querySelectorAll<HTMLElement>('div, span, h1, h2, h3')].filter(
          (el) =>
            !done.has(el) && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE),
        );
        const sizes = texts.map((el) => {
          const style = getComputedStyle(el);
          return [parseFloat(style.fontSize), parseFloat(style.lineHeight)] as const;
        });
        texts.forEach((el, i) => {
          done.add(el);
          el.style.fontSize = `${sizes[i]![0] * by}px`;
          el.style.lineHeight = `${sizes[i]![1] * by}px`;
        });
      };
      enlarge();
      if (keep)
        new MutationObserver(enlarge).observe(document.body, { childList: true, subtree: true });
    },
    { by: factor, keep },
  );

/**
 * What is wrong with the layout of the screen in view, empty when nothing is:
 * every control at least 44px (with the padding that only widens its target)
 * and tappable, no text outside its control or the screen, no word broken
 * across lines anywhere, or in a control wider than the room inside its padding (on
 * Android and iOS that breaks it) or within 4px of its sides, no text cut short (but
 * in the offer screen's short route),
 * no text out of the filled box it sits in, nothing on top of anything (the map
 * sheet included), no price, plate or word and its "?" split over two lines, and
 * room between a fare and its stepper buttons, and nothing cut off at the side of a
 * box that clips it. Left out: screens kept
 * mounted but hidden, the map's own elements, and the back button of the web
 * navigation header (native apps draw their own).
 */
export const layoutProblems = (page: Page, { mayBreak }: { mayBreak?: string } = {}) =>
  page.evaluate((longWord) => {
    /** A word longer than any line, which has to break somewhere. */
    const unbreakable = (word: string) => !longWord || !word.includes(longWord);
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
      // Lines hidden by a clamp are not drawn.
      const lines = rectsOf(node, start, start + length).filter(
        (r) => style.webkitLineClamp === 'none' || r.top + r.height / 2 < box.bottom,
      );
      return lines.map((r) => {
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

    // Undo any sideways scrolling: scrolling to a control that runs off (below, on an
    // earlier look) would hide that it does.
    for (const el of document.querySelectorAll('*')) if (el.scrollLeft) el.scrollLeft = 0;

    const problems: string[] = [];
    /** The nearest box around a text that is drawn (a fill or a border): a card, a tag, a pill. */
    const drawnBoxOf = (el: Element) => {
      for (let up: Element | null = el; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        const filled = !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor);
        if (filled || parseFloat(style.borderTopWidth) > 0) return up;
      }
      return null;
    };
    for (const node of textNodes(document.body)) {
      const el = node.parentElement!;
      // A part of an email or a receipt number may end a line: break there, not inside.
      for (const word of node.data.matchAll(/[^\s\u200B@.-]+/g)) {
        const rects = rectsOf(node, word.index, word.index + word[0].length);
        if (unbreakable(word[0]) && rects.some((r) => Math.abs(r.top - rects[0]!.top) > 2)) {
          problems.push(`the word "${word[0]}" is broken`);
        }
      }
      const cut = el as HTMLElement;
      const style = getComputedStyle(cut);
      // One line with an ellipsis. Addresses clamped to two lines in a list are left to their design.
      const clamped = style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none';
      const oneLine = style.textOverflow === 'ellipsis' && style.webkitLineClamp === 'none';
      // The offer screen's short route is cut by design: it has the addresses in full below.
      const summary = el.closest('[data-testid="route-summary"]');
      if (oneLine && !summary && cut.scrollWidth > cut.clientWidth + 1) {
        problems.push(`"${node.data}" is cut short`);
      }
      const drawn = drawnBoxOf(el);
      // A scrolling box holds more than it shows, and so does a card around one.
      const scroller = scrollerOf(el);
      const scrolls = scroller && drawn?.contains(scroller);
      if (drawn && !scrolls && !/auto|scroll/.test(getComputedStyle(drawn).overflowY)) {
        const outer = drawn.getBoundingClientRect();
        const words = [...node.data.matchAll(/\S+/g)];
        if (
          !clamped &&
          !words.every((w) => linesOf(node, w.index, w[0].length).every((r) => inside(r, outer)))
        ) {
          problems.push(`"${node.data}" sticks out of its box`);
        }
      }
    }

    // What reads as one thing stays on one line: a price, the test plate, and a word
    // with the punctuation French puts a space before.
    const blocks = new Map<Element, Text[]>();
    for (const node of textNodes(document.body)) {
      let block: Element = node.parentElement!;
      while (/^inline/.test(getComputedStyle(block).display)) block = block.parentElement!;
      blocks.set(block, [...(blocks.get(block) ?? []), node]);
    }
    for (const nodes of blocks.values()) {
      const whole = nodes.map((node) => node.data).join('');
      for (const unit of whole.matchAll(/\d[\d.,]*\s+TND|123\s+TU\s+4567|\S+\s+[?!:;»]/g)) {
        let start = 0;
        const rects = nodes.flatMap((node) => {
          const from = Math.max(unit.index - start, 0);
          const to = Math.min(unit.index + unit[0].length - start, node.length);
          start += node.length;
          // Word by word: the space a line ends on has a box of its own.
          return from < to
            ? [...node.data.slice(from, to).matchAll(/\S+/g)].flatMap((word) =>
                rectsOf(node, from + word.index, from + word.index + word[0].length),
              )
            : [];
        });
        // On one line the parts' middles are level, whatever their sizes. (Their boxes
        // can't be compared: glyph boxes of neighbouring lines overlap.)
        const middles = rects.map((r) => r.top + r.height / 2);
        const tallest = Math.max(...rects.map((r) => r.height));
        if (Math.max(...middles) - Math.min(...middles) > tallest / 2) {
          problems.push(`"${unit[0]}" is split across lines`);
        }
      }
    }
    // A box that clips or scrolls cuts off what runs past its sides.
    for (const node of textNodes(document.body)) {
      if (node.parentElement!.closest('[data-testid="route-summary"]')) continue;
      const words = [...node.data.matchAll(/\S+/g)];
      for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowX === 'visible') continue;
        const box = up.getBoundingClientRect();
        const cutOff = words.some((w) =>
          linesOf(node, w.index, w[0].length).some(
            (r) => r.left < box.left - 1 || r.right > box.right + 1,
          ),
        );
        if (cutOff) {
          problems.push(`"${node.data}" is cut off at the side`);
          break;
        }
      }
    }
    for (const amount of document.querySelectorAll('[data-testid="fare-amount"]')) {
      if (!shown(amount)) continue;
      const figure = textNodes(amount).flatMap((node) => linesOf(node));
      for (const button of amount.parentElement!.querySelectorAll('[role="button"]')) {
        const box = button.getBoundingClientRect();
        const near = figure.some(
          (r) =>
            Math.max(box.left - r.right, r.left - box.right) < 6 &&
            Math.max(box.top - r.bottom, r.top - box.bottom) < 6,
        );
        if (near) problems.push(`"${button.getAttribute('aria-label')}" touches the fare`);
      }
    }

    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        '[role="button"], [role="radio"], [role="link"], [role="checkbox"]',
      ),
    ].filter(shown);
    for (const control of controls) {
      const name = control.textContent || control.getAttribute('aria-label');
      // Before scrolling to it, which would also pull sideways a control that runs off.
      const { left, right } = control.getBoundingClientRect();
      control.scrollIntoView({ block: 'center' });
      const box = control.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) {
        problems.push(`"${name}": ${box.width}x${box.height} is under 44px`);
      }
      if (left < -0.5 || right > window.innerWidth + 0.5) {
        problems.push(`"${name}": runs off the screen`);
      }
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!control.contains(hit)) problems.push(`"${name}": its centre is covered`);
      for (const node of textNodes(control)) {
        for (const word of node.data.matchAll(/\S+/g)) {
          const rects = rectsOf(node, word.index, word.index + word[0].length);
          if (unbreakable(word[0]) && rects.some((r) => Math.abs(r.top - rects[0]!.top) > 2)) {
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
        // Words in a control that shows its edges keep clear of them.
        const style = getComputedStyle(control);
        const edged =
          !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor) ||
          (parseFloat(style.borderTopWidth) > 0 && !/rgba\(.*, 0\)/.test(style.borderTopColor));
        if (
          edged &&
          words.some((w) =>
            linesOf(node, w.index, w[0].length).some(
              (r) => r.left - box.left < 4 || box.right - r.right < 4,
            ),
          )
        ) {
          problems.push(`"${name}": its text touches its sides`);
        }
        for (const word of words) {
          const rects = rectsOf(node, word.index, word.index + word[0].length);
          if (rects.some((r) => r.width > room + 1)) {
            problems.push(`"${name}": the word "${word[0]}" is wider than its room`);
          }
        }
      }
    }

    // The map's floating controls and status (not in the sheet) stay clear of the sheet.
    for (const panel of document.querySelectorAll('[data-testid="map-sheet-panel"]')) {
      if (!shown(panel)) continue;
      const sheet = panel.getBoundingClientRect();
      const screen = panel.closest('[data-testid="map-sheet"]')!.parentElement!;
      for (const node of textNodes(screen)) {
        if (panel.contains(node)) continue;
        const drawn = drawnBoxOf(node.parentElement!) ?? node.parentElement!;
        if (overlap(drawn.getBoundingClientRect(), sheet)) {
          problems.push(`"${node.data}" runs under the sheet`);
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
  }, mayBreak);
