import { expect, test } from 'vitest';
// @ts-expect-error a script without types
import { sheetHtml } from '../../tools/lab-mcp/sheet.mjs';

test('a sheet fills its width and shows labels as they are written', () => {
  const html = sheetHtml([[{ data: Buffer.from('a'), label: '<before>' }, { data: Buffer.from('b') }]], 1006) as string;
  expect(html.match(/width:500px/gu)).toHaveLength(2);
  expect(html).not.toContain('<before>');
  expect(html).toContain('&#60;before&#62;');
});
