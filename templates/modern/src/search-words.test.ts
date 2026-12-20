// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.

import test from 'node:test'
import assert from 'node:assert'
import { bigrams, lunrQuery, separator, splitCjk, words } from './search-words'

test('words are separated by whitespace and punctuation', () => {
  assert.deepStrictEqual(words('Add(int left)'), ['Add', 'int', 'left'])
  assert.deepStrictEqual(words('docfx --version'), ['docfx', 'version'])
  assert.deepStrictEqual(words('  '), [])
})

test('the parts of a Persian word are separate words', () => {
  // Persian joins the parts of a word with a zero-width non-joiner
  assert.deepStrictEqual(words('برنامه‌نویسی می‌شود'), ['برنامه', 'نویسی', 'می', 'شود'])
  assert.ok('\u200C'.match(separator))
})

test('the query requires every word of the text', () => {
  assert.strictEqual(lunrQuery('شروع به کار'), '+شروع +به +کار')

  // A word that the index splits up is searched for by all of its parts
  assert.strictEqual(lunrQuery('برنامه‌نویسی'), '+برنامه +نویسی')
  assert.strictEqual(lunrQuery('Console.WriteLine'), '+Console +WriteLine')

  // Empty words are dropped: lunr rejects a "+" that is not followed by a word
  assert.strictEqual(lunrQuery(' Introduction '), '+Introduction')
  assert.strictEqual(lunrQuery('  '), '')
  assert.strictEqual(lunrQuery('- ().'), '')
})

test('runs of CJK letters are split from the other parts of a word', () => {
  assert.deepStrictEqual(splitCjk('docfxの設定'), ['docfx', 'の設定'])
  assert.deepStrictEqual(splitCjk('PX-S1UDを使う。'), ['PX-S1UD', 'を使う'])
  assert.deepStrictEqual(splitCjk('「インストール」'), ['インストール'])
  assert.deepStrictEqual(splitCjk('검색을'), ['검색을'])

  // Words without CJK letters are left as they are
  assert.deepStrictEqual(splitCjk('Console.WriteLine'), ['Console.WriteLine'])
  assert.deepStrictEqual(splitCjk('برنامه'), ['برنامه'])
})

test('a run of CJK letters is indexed by its pairs of letters and its last letter', () => {
  assert.deepStrictEqual(bigrams('番組表'), ['番組', '組表', '表'])
  assert.deepStrictEqual(bigrams('録画'), ['録画', '画'])
  assert.deepStrictEqual(bigrams('表'), ['表'])

  // Letters outside the Basic Multilingual Plane are single letters
  assert.deepStrictEqual(bigrams('𠮷野'), ['𠮷野', '野'])
})

test('the query requires every pair of letters of a CJK word', () => {
  assert.strictEqual(lunrQuery('番組表'), '+番組 +組表')
  assert.strictEqual(lunrQuery('録画'), '+録画')
  assert.strictEqual(lunrQuery('B-CAS カード'), '+B +CAS +カー +ード')
  assert.strictEqual(lunrQuery('docfxの設定'), '+docfx +の設 +設定')

  // A single letter is searched for by the pairs that start with it
  assert.strictEqual(lunrQuery('表'), '+表*')

  // Punctuation between CJK letters is dropped
  assert.strictEqual(lunrQuery('「録画」。'), '+録画')
})
