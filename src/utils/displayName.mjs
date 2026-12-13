// Use for verified person and item name fields, not generic labels or IDs.
export function formatDisplayName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/\S+/gu, token => (
    token.includes('@') ? token : token.replace(/[^\p{Pd}]+/gu, part => (
      /\p{Lu}|\p{Lt}/u.test(part) ? part : part.replace(/^\p{Ll}/u, letter => letter.toUpperCase())
    ))
  ));
}
