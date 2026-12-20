// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.

/**
 * The characters that separate the words of a text for the search: whitespace and
 * punctuation, and the zero-width non-joiner that Persian uses to join the parts of a
 * word, e.g. می‌شود.
 */
export const separator = /[\s\-.()\u200C]+/

/**
 * Splits a text into its words. The search index and the queries for it both use these
 * words, so that every word of a query is looked up as it was indexed.
 */
export function words(text: string): string[] {
  return text.split(separator).filter(Boolean)
}

/**
 * A run of the letters of Chinese, Japanese and Korean: Han, Hiragana, Katakana and
 * Hangul, the prolonged sound mark of Japanese, e.g. in インストール, and the voiced
 * sound marks.
 */
const cjkRun = '[\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Hangul}\\u3099-\\u309C\\u30FC\\uFF70\\uFF9E\\uFF9F]+'
const cjkWord = new RegExp(`^${cjkRun}$`, 'u')
const cjkRuns = new RegExp(`(${cjkRun})`, 'u')

/**
 * Removes the characters other than letters, digits, combining marks and underscores
 * around a word.
 */
export function trim(word: string): string {
  return word.replace(/^[^\p{L}\p{N}\p{M}_]+/u, '').replace(/[^\p{L}\p{N}\p{M}_]+$/u, '')
}

/**
 * Whether the word is a run of CJK letters.
 */
export function isCjk(word: string): boolean {
  return cjkWord.test(word)
}

/**
 * Splits a word into its runs of CJK letters and the parts between them, e.g. `docfxの設定`
 * into `docfx` and `の設定`. Chinese and Japanese are written without spaces, so that a run
 * of CJK letters is often a whole sentence. The parts between the runs are trimmed.
 * Returns the word itself if it has no CJK letters.
 */
export function splitCjk(word: string): string[] {
  if (!cjkRuns.test(word)) {
    return [word]
  }
  return word.split(cjkRuns).map(part => isCjk(part) ? part : trim(part)).filter(Boolean)
}

/**
 * The overlapping pairs of letters of a run of CJK letters, and its last letter: `番組表`
 * gives `番組`, `組表` and `表`. A word in the run is found by its pairs wherever it
 * appears, e.g. `番組` in `番組表`, and a single letter by the pairs that start with it
 * or by the last letter.
 */
export function bigrams(run: string): string[] {
  const letters = Array.from(run)
  if (letters.length < 2) {
    return letters
  }
  return letters.slice(1).map((letter, i) => letters[i] + letter).concat(letters[letters.length - 1])
}

/**
 * The query for the search index in which every word of the text must be found.
 *
 * A word that the index splits up, such as `برنامه‌نویسی` or `Console.WriteLine`, is
 * searched for by all of its parts. Empty words are dropped: lunr rejects a "+" that
 * is not followed by a word. The index cleans every word like the indexed words, e.g.
 * it removes the punctuation around a word.
 *
 * A run of CJK letters is searched for by all of its pairs of letters, like the index
 * splits it up, and a single CJK letter by the pairs that start with it.
 */
export function lunrQuery(text: string): string {
  return words(text)
    .flatMap(splitCjk)
    .flatMap(word => !isCjk(word) ? [word] : Array.from(word).length === 1 ? [word + '*'] : bigrams(word).slice(0, -1))
    .map(word => '+' + word)
    .join(' ')
}
