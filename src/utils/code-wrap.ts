/** Longer names than this get break points in table cells; shorter ones stay on one line. */
const MAX_UNBROKEN_CODE = 20;
const MIN_CODE_CHUNK = 8;

/** Splits a long identifier where a reader expects it: after `.`, `(`, `<`, `,`, `_`, `/` or before a capital. */
export function splitCodeForWrapping(code: string, max = MAX_UNBROKEN_CODE): string[] {
  const chunks: string[] = [];
  for (const word of code.split(/(?<= )/)) {
    if (word.trimEnd().length <= max) {
      chunks.push(word);
      continue;
    }
    let chunk = '';
    let left = word.length;
    for (const part of word.split(/(?<=[.(<,_/])|(?<=[a-z0-9])(?=[A-Z])/)) {
      if (chunk.length >= MIN_CODE_CHUNK && left >= MIN_CODE_CHUNK) {
        chunks.push(chunk);
        chunk = '';
      }
      chunk += part;
      left -= part.length;
    }
    chunks.push(chunk);
  }
  return chunks;
}
