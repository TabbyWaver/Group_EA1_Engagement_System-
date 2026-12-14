import { readFileSync } from 'node:fs';
import { cutDoor, floorsToJson, jsonToFloors, parsePath, segments, serializePath } from './path-utils';
import { SAMPLE_LAYOUT } from './sample-layout';

describe('SVG room paths', () => {
  it.each([
    'M 0 0 L',
    'M 0 0 C Z',
    'M 0 0 H V 5',
    'M 0 @ 0',
    'M 1,,2',
    'M 0 0 L 1 2,',
    'M 1e999 0',
    'M 1e308 0 h 1e308',
  ])('rejects malformed geometry: %s', path => {
    expect(() => parsePath(path)).toThrow();
  });

  it('supports implicit lines, repeated arguments, signs, decimals and exponents', () => {
    expect(serializePath(parsePath('m.5-1.5 2,3 1e1,0 h-2 v4 c1 0 2 0 3 0z'))).toBe(
      'M 0.5 -1.5 L 2.5 1.5 L 12.5 1.5 L 10.5 1.5 L 10.5 5.5 C 11.5 5.5 12.5 5.5 13.5 5.5 Z'
    );
  });

  it('keeps an existing gap and the next subpath intact when adding another door', () => {
    const path = 'M 0 0 L 100 0 M 150 0 L 250 0 L 250 100 Z';
    const commands = parsePath(path);
    expect(serializePath(cutDoor(commands, segments(commands)[0], [50, 0], 20))).toBe(
      'M 0 0 L 40 0 M 60 0 L 100 0 M 150 0 L 250 0 L 250 100 Z'
    );
    expect(serializePath(commands)).toBe(path);
  });

  it('does not add a duplicate wall when a curve already returns to the origin', () => {
    const commands = parsePath('M 0 0 L 100 0 C 100 80 0 80 0 0 Z');
    const cut = cutDoor(commands, segments(commands)[0], [50, 0], 20);
    expect(serializePath(cut)).toBe('M 0 0 L 40 0 M 60 0 L 100 0 C 100 80 0 80 0 0');
  });

  it('round-trips the editor sample and the local seed room shapes without running SQL', () => {
    const sql = readFileSync('../../db/seed.sql', 'utf8');
    const rooms = Array.from(sql.matchAll(/\(\d+,\s*'([^']+)',\s*\d+,\s*'(M [^']+)'\)/g), match => ({
      name: match[1], svgpath: match[2],
    }));
    expect(rooms.length).toBeGreaterThanOrEqual(32);
    for (const layout of [SAMPLE_LAYOUT, { seed: rooms }]) {
      const { floors, errors } = jsonToFloors(layout);
      expect(errors).toEqual([]);
      expect(floorsToJson(floors)).toEqual(layout);
    }
  });
});
