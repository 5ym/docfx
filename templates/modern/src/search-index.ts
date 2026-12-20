// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.

import lunr from 'lunr'
import { multiLanguage } from './search-languages'
import { bigrams, isCjk, separator, splitCjk, trim } from './search-words'

export type SearchHit = {
  href: string
  title: string
  summary: string
  keywords: string
}

/**
 * lunr's trimmer keeps `[A-Za-z0-9_]` only: it trims a token that consists of other
 * letters, such as a Persian or Cyrillic word, to an empty string, so that the word is
 * never indexed. Keep every letter, digit, combining mark and underscore instead.
 */
export function trimmer(token: lunr.Token): lunr.Token {
  return token.update(trim)
}

/**
 * Splits a token into its runs of CJK letters and the parts between them, so that the
 * parts are stemmed and filtered like the other words.
 */
export function cjkSplitter(token: lunr.Token): lunr.Token | lunr.Token[] {
  const parts = splitCjk(token.toString())
  return parts.length === 1 && parts[0] === token.toString() ? token : parts.map(part => token.clone(() => part))
}

/**
 * Indexes a run of CJK letters by its overlapping pairs of letters and its last letter.
 * lunr finds whole tokens only, and Chinese and Japanese are written without spaces: a
 * word is found wherever it appears in a run, e.g. `番組` in `番組表`.
 */
export function cjkBigrams(token: lunr.Token): lunr.Token | lunr.Token[] {
  const word = token.toString()
  return isCjk(word) ? bigrams(word).map(pair => token.clone(() => pair)) : token
}

/**
 * Searches for a run of CJK letters by its pairs of letters. lunr requires every term
 * that the search pipeline returns for a required word, so the last letter is left out:
 * it is the last letter of an indexed run only if the word ends the run.
 */
export function cjkQueryBigrams(token: lunr.Token): lunr.Token | lunr.Token[] {
  const word = token.toString()
  const pairs = isCjk(word) ? bigrams(word).slice(0, -1) : []
  return pairs.length > 0 ? pairs.map(pair => token.clone(() => pair)) : token
}

lunr.Pipeline.registerFunction(trimmer, 'docfx-trimmer')
lunr.Pipeline.registerFunction(cjkSplitter, 'docfx-cjk-splitter')
lunr.Pipeline.registerFunction(cjkBigrams, 'docfx-cjk-bigrams')
lunr.Pipeline.registerFunction(cjkQueryBigrams, 'docfx-cjk-query-bigrams')

/**
 * Replaces the pipelines of the index. lunr's own trimmers keep the characters of English
 * or of the configured languages only, and drop the words of every other language.
 *
 * The search pipeline cleans the words of a query like the indexed words: a word typed
 * with punctuation around it, such as `«سلام»` or `word,`, is found. lunr doesn't run the
 * pipeline on a term with a wildcard.
 *
 * A run of CJK letters is split into pairs before it is stemmed, so that the pairs of a
 * query are stemmed like the indexed pairs. Stop words are removed before, so that a pair
 * of a query is never a removed stop word.
 */
function usePipelines(builder: lunr.Builder, stopWordFilters: lunr.PipelineFunction[], stemmers: lunr.PipelineFunction[]) {
  builder.pipeline.reset()
  builder.pipeline.add(trimmer, cjkSplitter, ...stopWordFilters, cjkBigrams, ...stemmers)
  builder.searchPipeline.reset()
  builder.searchPipeline.add(trimmer, cjkSplitter, cjkQueryBigrams, ...stemmers)
}

/**
 * The functions that a plugin adds to the pipelines of an index.
 */
function pluginFunctions(plugin: lunr.Builder.Plugin) {
  const functions = { pipeline: [] as lunr.PipelineFunction[], searchPipeline: [] as lunr.PipelineFunction[] }
  plugin.call({
    pipeline: {
      reset: () => { functions.pipeline.length = 0 },
      add: (...added: lunr.PipelineFunction[]) => { functions.pipeline.push(...added) }
    },
    searchPipeline: {
      reset: () => { functions.searchPipeline.length = 0 },
      add: (...added: lunr.PipelineFunction[]) => { functions.searchPipeline.push(...added) }
    }
  } as unknown as lunr.Builder)
  return functions
}

/**
 * Builds the search index of the documents. Their words are analyzed for the given
 * languages, which needs their lunr language packs, or for English by default. Words in
 * other languages are indexed as they are written.
 */
export function createIndex(data: { [key: string]: SearchHit }, languages: string[] = []): lunr.Index {
  lunr.tokenizer.separator = separator

  return lunr(function() {
    this.ref('href')
    this.field('title', { boost: 50 })
    this.field('keywords', { boost: 40 })
    this.field('summary', { boost: 20 })

    // English alone is the default pipeline. Its trimmer also keeps the words of
    // languages without a language pack, which the multi-language trimmer doesn't.
    if (languages.length > 1 || (languages.length === 1 && languages[0] !== 'en')) {
      const functions = pluginFunctions(multiLanguage(lunr, languages))

      // The multi-language trimmer is the first function of the pipeline. It keeps the
      // characters of the configured languages only. The stemmers are the functions of
      // the search pipeline, the stop word filters are the others.
      const stopWordFilters = functions.pipeline.slice(1).filter(fn => !functions.searchPipeline.includes(fn))
      usePipelines(this, stopWordFilters, functions.searchPipeline)
    } else {
      usePipelines(this, [lunr.stopWordFilter], [lunr.stemmer])
    }

    for (const key in data) {
      this.add(data[key])
    }
  })
}
