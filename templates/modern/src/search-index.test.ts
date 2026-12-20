// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.

import test from 'node:test'
import assert from 'node:assert'
import lunr from 'lunr'
import { createIndex, SearchHit, trimmer } from './search-index'
import { lunrQuery, separator } from './search-words'

const trim = (word: string) => trimmer(new lunr.Token(word, {})).toString()

const hit = (href: string, title: string, summary = ''): SearchHit => ({ href, title, summary, keywords: '' })

const docs = {
  'fa.html': hit('fa.html', 'شروع به کار', 'برای نصب docfx دستور زیر را اجرا کنید. برنامه‌نویسی'),
  'en.html': hit('en.html', 'Introduction', 'This process runs the installer, Console.WriteLine(logs)'),
  'ru.html': hit('ru.html', 'Привет', 'Здравствуйте'),
  'ja.html': hit('ja.html', 'はじめてのガイド', 'docfx のインストール'),
  'ja-tv.html': hit('ja-tv.html', '番組表', '録画中の番組は、B-CASカードで視聴します。'),
  'ja-rec.html': hit('ja-rec.html', '録画の設定', 'サーバーでencodingsします。'),
  'zh.html': hit('zh.html', '搜索功能', '在文档中搜索关键字'),
  'ko.html': hit('ko.html', '검색 기능', '문서를 검색합니다'),
}

const refs = (index: lunr.Index, query: string) => index.search(query).map(result => result.ref).sort()

test('the trimmer keeps the letters and digits of every script', () => {
  assert.strictEqual(trim('سلام'), 'سلام')
  assert.strictEqual(trim('Привет'), 'Привет')
  assert.strictEqual(trim('站台'), '站台')

  // Combining marks stay attached to the word, e.g. vowel signs and diacritics
  assert.strictEqual(trim('ที่'), 'ที่')
  assert.strictEqual(trim('كِتَابٌ'), 'كِتَابٌ')

  // Punctuation around a word is removed, underscores like in `__init__` are kept
  assert.strictEqual(trim('"hello,"'), 'hello')
  assert.strictEqual(trim('...(docfx)'), 'docfx')
  assert.strictEqual(trim('__init__'), '__init__')
  assert.strictEqual(trim('---'), '')
})

test('words are separated by punctuation and by the zero-width non-joiner', () => {
  lunr.tokenizer.separator = separator
  assert.deepStrictEqual(
    lunr.tokenizer('برنامه‌نویسی می‌شود docfx --version').map(String),
    ['برنامه', 'نویسی', 'می', 'شود', 'docfx', 'version'])
})

test('a word that the index splits up is found by the query for the whole word', () => {
  const index = createIndex(docs)

  // The query is built from the words of the index, as the search box builds it
  assert.deepStrictEqual(refs(index, lunrQuery('برنامه‌نویسی')), ['fa.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('برنامه نویسی')), ['fa.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('نویسی')), ['fa.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('Console.WriteLine')), ['en.html'])
  assert.deepStrictEqual(refs(index, lunrQuery(' Console.WriteLine ')), ['en.html'])

  // A text without words, such as punctuation only, finds nothing
  assert.deepStrictEqual(refs(index, lunrQuery('!!!')), [])
})

test('the words of a query are cleaned like the indexed words', () => {
  const index = createIndex(docs)

  // The punctuation around a word is removed
  assert.deepStrictEqual(refs(index, lunrQuery('«نصب»')), ['fa.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('installer,')), ['en.html'])

  // A term with a wildcard is left to lunr: `int*` finds the indexed word `introduction`
  assert.deepStrictEqual(refs(index, lunrQuery('int*')), ['en.html'])
})

test('the default pipeline indexes the words of languages without a language pack', () => {
  const index = createIndex(docs)

  assert.deepStrictEqual(refs(index, '+شروع'), ['fa.html'])
  assert.deepStrictEqual(refs(index, '+نصب'), ['fa.html'])
  assert.deepStrictEqual(refs(index, '+Привет'), ['ru.html'])

  // Text that is not separated by spaces is found by its parts
  assert.deepStrictEqual(refs(index, lunrQuery('インストール')), ['ja.html'])

  // The words of a Persian text that are joined by a zero-width non-joiner are found by their parts
  assert.deepStrictEqual(refs(index, '+نویسی'), ['fa.html'])
})

test('the default pipeline still removes English stop words and stems English words', () => {
  const index = createIndex(docs)

  assert.deepStrictEqual(refs(index, '+running'), ['en.html'])
  assert.deepStrictEqual(refs(index, '+installers'), ['en.html'])
  assert.deepStrictEqual(refs(index, '+the'), [])
})

test('English alone keeps the default pipeline', () => {
  const index = createIndex(docs, ['en'])

  assert.deepStrictEqual(refs(index, '+running'), ['en.html'])
  assert.deepStrictEqual(refs(index, '+شروع'), ['fa.html'])
})

test('an index can be saved and loaded again', () => {
  const index = createIndex(docs)
  const loaded = lunr.Index.load(JSON.parse(JSON.stringify(index.toJSON())))

  assert.deepStrictEqual(refs(loaded, '+شروع'), ['fa.html'])
  assert.deepStrictEqual(refs(loaded, '+installers'), ['en.html'])

  // The words of a query are cleaned like the indexed words
  assert.deepStrictEqual(refs(loaded, lunrQuery('برنامه‌نویسی')), ['fa.html'])
  assert.deepStrictEqual(refs(loaded, lunrQuery('installer,')), ['en.html'])
})

test('a CJK word is found wherever it appears in a text without spaces', () => {
  const index = createIndex(docs)

  assert.deepStrictEqual(refs(index, lunrQuery('録画')), ['ja-rec.html', 'ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('番組')), ['ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('番組表')), ['ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('カード')), ['ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('B-CAS')), ['ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('関键字')), [])
  assert.deepStrictEqual(refs(index, lunrQuery('关键字')), ['zh.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('搜索')), ['zh.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('검색')), ['ko.html'])

  // Every pair of letters of the query must be found, in any order
  assert.deepStrictEqual(refs(index, lunrQuery('録画設定')), [])
  assert.deepStrictEqual(refs(index, lunrQuery('録画 設定')), ['ja-rec.html'])

  // A single letter is found wherever it appears in a run, also as its last letter
  assert.deepStrictEqual(refs(index, lunrQuery('表')), ['ja-tv.html'])
  assert.deepStrictEqual(refs(index, lunrQuery('定')), ['ja-rec.html'])

  // English words next to CJK letters are stemmed like the other English words
  assert.deepStrictEqual(refs(index, lunrQuery('encoding')), ['ja-rec.html'])
})

test('the pairs of letters of a CJK word are found in a saved index', () => {
  const index = createIndex(docs)
  const loaded = lunr.Index.load(JSON.parse(JSON.stringify(index.toJSON())))

  assert.deepStrictEqual(refs(loaded, lunrQuery('番組表')), ['ja-tv.html'])

  // The search pipeline splits a CJK word of a query that is not built by lunrQuery
  assert.deepStrictEqual(refs(loaded, '+視聴'), ['ja-tv.html'])
})
