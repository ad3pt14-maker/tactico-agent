// Letters that don't split into a base letter plus an accent.
const SPECIAL_LETTERS = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };

/** A name without capitals, accents or punctuation, so spellings can be compared. */
export function normalise(text) {
    return String(text)
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[øłđðıßæœþ]/g, c => SPECIAL_LETTERS[c])
        .replace(/['’.]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}
