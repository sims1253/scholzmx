/**
 * Wraps markdown `<table>` elements in a scrollable `.table-wrap` container so wide data
 * tables scroll horizontally inside the prose column without overflowing the viewport or
 * losing native `<table>` display and accessibility semantics. Also moves deprecated HTML4
 * `align` attributes emitted by GFM tables onto CSS `text-align` so alignment works with
 * `base.css` and satisfies WCAG 2 AA (H49).
 */
import type { Element, Root } from 'hast';

const VALID_ALIGN = new Set(['left', 'center', 'right', 'justify']);

export default function rehypeTableWrap() {
  return (tree: Root) => {
    wrapTables(tree);
  };
}

function wrapTables(parent: Root | Element): void {
  const isAlreadyWrapped =
    parent.type === 'element' && parent.tagName === 'div' && hasClass(parent, 'table-wrap');

  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.type !== 'element') continue;
    if (child.tagName === 'table') {
      normalizeCellAlign(child);
      if (!isAlreadyWrapped) {
        parent.children[i] = {
          type: 'element',
          tagName: 'div',
          properties: { className: ['table-wrap'] },
          children: [child],
        };
      }
      continue;
    }
    if (child.children.length > 0) wrapTables(child);
  }
}

function normalizeCellAlign(node: Element): void {
  for (const child of node.children) {
    if (child.type !== 'element') continue;
    if (child.tagName === 'th' || child.tagName === 'td') {
      const align = child.properties?.align;
      if (align !== undefined) {
        const value = String(align).toLowerCase();
        delete child.properties.align;
        if (VALID_ALIGN.has(value)) {
          const existing = child.properties.style ? String(child.properties.style).trim() : '';
          const sep = existing && !existing.endsWith(';') ? '; ' : existing ? ' ' : '';
          child.properties.style = `${existing}${sep}text-align: ${value}`;
        }
      }
    }
    if (child.children.length > 0) normalizeCellAlign(child);
  }
}

function hasClass(element: Element, name: string): boolean {
  const className = element.properties?.className;
  if (Array.isArray(className)) return className.includes(name);
  return String(className ?? '')
    .split(/\s+/)
    .includes(name);
}
