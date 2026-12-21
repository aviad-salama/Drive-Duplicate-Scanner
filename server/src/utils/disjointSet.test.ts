import { describe, expect, it } from 'vitest';
import { DisjointSet } from './disjointSet.js';

describe('DisjointSet', () => {
  it('initializes each key as its own root', () => {
    const set = new DisjointSet(['a', 'b', 'c']);

    expect(set.find('a')).toBe('a');
    expect(set.find('b')).toBe('b');
    expect(set.find('c')).toBe('c');
  });

  it('adds and returns an unknown key when find is called on it', () => {
    const set = new DisjointSet(['a']);

    expect(set.find('unknown')).toBe('unknown');
    expect(set.find('unknown')).toBe('unknown');
  });

  it('merges two elements into the same set on union', () => {
    const set = new DisjointSet(['a', 'b', 'c']);

    set.union('a', 'b');

    expect(set.find('a')).toBe(set.find('b'));
    expect(set.find('c')).not.toBe(set.find('a'));
  });

  it('is a no-op when union is called on elements already in the same set', () => {
    const set = new DisjointSet(['a', 'b']);

    set.union('a', 'b');
    const rootBefore = set.find('a');

    set.union('a', 'b');

    expect(set.find('a')).toBe(rootBefore);
    expect(set.find('b')).toBe(rootBefore);
  });

  it('unions the smaller tree under the larger tree and compresses paths', () => {
    const set = new DisjointSet(['a', 'b', 'c', 'd']);

    set.union('a', 'b');
    set.union('c', 'd');
    set.union('a', 'c');

    const root = set.find('a');
    expect(set.find('b')).toBe(root);
    expect(set.find('c')).toBe(root);
    expect(set.find('d')).toBe(root);

    set.union('x', 'a');
    expect(set.find('x')).toBe(root);
  });
});