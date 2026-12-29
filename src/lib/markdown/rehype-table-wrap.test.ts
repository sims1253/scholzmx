import assert from 'node:assert/strict';
import test from 'node:test';
import type { Element, Root } from 'hast';
import rehypeTableWrap from './rehype-table-wrap.ts';

function table(): Element {
  return {
    type: 'element',
    tagName: 'table',
    properties: {},
    children: [
      {
        type: 'element',
        tagName: 'tbody',
        properties: {},
        children: [],
      },
    ],
  };
}

void test('wraps top-level and nested markdown tables in div.table-wrap', () => {
  const first = table();
  const nested = table();
  const tree: Root = {
    type: 'root',
    children: [first, { type: 'element', tagName: 'section', properties: {}, children: [nested] }],
  };

  rehypeTableWrap()(tree);

  const wrappedFirst = tree.children[0];
  assert.equal(wrappedFirst.type, 'element');
  assert.equal(wrappedFirst.tagName, 'div');
  assert.deepEqual(wrappedFirst.properties.className, ['table-wrap']);
  assert.equal(wrappedFirst.children[0], first);

  const section = tree.children[1];
  assert.equal(section.type, 'element');
  const wrappedNested = section.children[0];
  assert.equal(wrappedNested.type, 'element');
  assert.equal(wrappedNested.tagName, 'div');
  assert.deepEqual(wrappedNested.properties.className, ['table-wrap']);
  assert.equal(wrappedNested.children[0], nested);
});

void test('does not double-wrap a table already inside .table-wrap', () => {
  const inner = table();
  const tree: Root = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-wrap'] },
        children: [inner],
      },
    ],
  };

  rehypeTableWrap()(tree);

  const wrapper = tree.children[0];
  assert.equal(wrapper.type, 'element');
  assert.equal(wrapper.tagName, 'div');
  assert.equal(wrapper.children[0], inner);
});

void test('converts deprecated align attributes on table cells into CSS text-align', () => {
  const th: Element = {
    type: 'element',
    tagName: 'th',
    properties: { align: 'right' },
    children: [],
  };
  const td: Element = {
    type: 'element',
    tagName: 'td',
    properties: { align: 'left', style: 'white-space: nowrap' },
    children: [],
  };
  const tree: Root = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'table',
        properties: {},
        children: [
          {
            type: 'element',
            tagName: 'tr',
            properties: {},
            children: [th, td],
          },
        ],
      },
    ],
  };

  rehypeTableWrap()(tree);

  assert.equal(th.properties.align, undefined);
  assert.equal(th.properties.style, 'text-align: right');
  assert.equal(td.properties.align, undefined);
  assert.equal(td.properties.style, 'white-space: nowrap; text-align: left');
});
