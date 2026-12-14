// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Fast local search engine for ZAU Console.
 * Supports exact, prefix, word-boundary, partial, multi-token, fuzzy subsequence,
 * keyword, alias (English + Persian), category filtering, and favorite/recent ranking.
 */
'use strict';

const { normalizeText, expandPersianQuery, expandOptionalSuggestions } = require('./persianAliases');
const { evaluateCommandAvailability, MASK_STATE } = require('../core/contextDetector.js');

/**
 * Computes fuzzy subsequence score between query and target (0 if no match).
 */
function fuzzySubsequenceScore(query, target) {
  if (!query || !target || query.length > target.length) return 0;
  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let firstMatchIdx = -1;
  let wordStarts = 0;

  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      if (firstMatchIdx === -1) firstMatchIdx = ti;
      if (ti === 0 || target[ti - 1] === ' ' || target[ti - 1] === '-' || target[ti - 1] === '/') {
        wordStarts++;
      }
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
      qi++;
    } else {
      consecutive = 0;
    }
  }

  if (qi < query.length) return 0;

  const tightness = query.length / target.length;
  return 20 + maxConsecutive * 4 + wordStarts * 5 + Math.round(tightness * 15) - Math.min(firstMatchIdx, 15);
}

/**
 * Computes a gentle context-aware ranking boost without hiding any command (Phase 07).
 * Returns 0 when no context is supplied so calls without context remain 100% deterministic.
 */
function computeContextBoost(cmd, context) {
  if (!cmd || !context || typeof context !== 'object') return 0;

  let boost = 0;

  if (!context.hasDocument) {
    if (cmd.id === 'doc.new' || cmd.id === 'doc.open') boost += 12;
    else if (cmd.requiresDocument) boost -= 6;
    return boost;
  }

  if (context.hasSelection) {
    if (cmd.requiresSelection || cmd.id === 'selection.deselect' || cmd.id === 'doc.cropToSelection') {
      boost += 12;
    } else if (cmd.id === 'layer.createMask') {
      boost += 6;
    }
  }

  if (context.layerMaskState === MASK_STATE.PRESENT || (context.hasLayerMask && context.layerMaskState !== MASK_STATE.UNKNOWN)) {
    if (cmd.requiresLayerMask) boost += 14;
  }

  if (context.isGroupLayer) {
    if (cmd.requiresGroupLayer || cmd.id === 'layer.ungroup') boost += 14;
  }

  if (typeof context.selectedLayerCount === 'number' && context.selectedLayerCount >= 2) {
    if (cmd.requiresMultipleLayers || cmd.id === 'layer.group') boost += 12;
  }

  if (context.isSmartObject || context.isTextLayer) {
    if (cmd.id === 'layer.rasterize') boost += 8;
  } else if (context.isPixelLayer && cmd.id === 'layer.convertToSmartObject') {
    boost += 4;
  }

  return boost;
}

class SearchEngine {
  constructor(commands = []) {
    this._index = [];
    this.setCommands(commands);
  }

  setCommands(commands) {
    this._index = (commands || []).map((cmd) => {
      const nameNorm = normalizeText(cmd.name);
      const categoryNorm = normalizeText(cmd.category);
      const subNorm = normalizeText(cmd.subcategory || '');
      const descNorm = normalizeText(cmd.description || '');
      const keywordsNorm = (cmd.keywords || []).map(normalizeText);
      const aliasesNorm = (cmd.aliases || []).map(normalizeText);
      const acronym = nameNorm
        .split(' ')
        .filter(Boolean)
        .map((w) => w[0])
        .join('');
      const allTokensText = [nameNorm, categoryNorm, subNorm, ...keywordsNorm, ...aliasesNorm, descNorm].join(' ');
      return {
        command: cmd,
        nameNorm,
        categoryNorm,
        subNorm,
        descNorm,
        keywordsNorm,
        aliasesNorm,
        acronym,
        allTokensText,
      };
    });
  }

  _scoreItem(entry, queryNorm, extraTerms) {
    let best = 0;

    // 1. Direct name matching
    if (entry.nameNorm === queryNorm) {
      best = Math.max(best, 140);
    } else if (entry.nameNorm.startsWith(queryNorm)) {
      best = Math.max(best, 115);
    } else if (entry.nameNorm.includes(` ${queryNorm}`)) {
      best = Math.max(best, 100);
    } else if (entry.nameNorm.includes(queryNorm)) {
      best = Math.max(best, 88);
    }

    // 2. Alias matching
    for (const alias of entry.aliasesNorm) {
      if (!alias) continue;
      if (alias === queryNorm) {
        best = Math.max(best, 120);
      } else if (alias.startsWith(queryNorm)) {
        best = Math.max(best, 95);
      } else if (alias.includes(queryNorm)) {
        best = Math.max(best, 80);
      }
    }

    // 3. Keyword matching
    for (const kw of entry.keywordsNorm) {
      if (!kw) continue;
      if (kw === queryNorm) {
        best = Math.max(best, 98);
      } else if (kw.startsWith(queryNorm)) {
        best = Math.max(best, 84);
      } else if (kw.includes(queryNorm)) {
        best = Math.max(best, 70);
      }
    }

    // 4. Category / subcategory / description
    if (entry.categoryNorm.startsWith(queryNorm) || entry.subNorm.startsWith(queryNorm)) {
      best = Math.max(best, 62);
    } else if (entry.descNorm.includes(queryNorm)) {
      best = Math.max(best, 50);
    }

    // 5. Multi-word token matching (all meaningful words must appear somewhere;
    // treat connector words "and" / "&" / "/" equivalently so "black and white" matches "Black & White")
    const rawTokens = queryNorm.split(' ').filter(Boolean);
    const tokens = rawTokens.filter((t) => t !== 'and' && t !== '&' && t !== '/');
    const effectiveTokens = tokens.length > 0 ? tokens : rawTokens;
    if (rawTokens.length > 1 && effectiveTokens.length > 0) {
      let matchedTokens = 0;
      let tokenScore = 0;
      for (const tok of effectiveTokens) {
        if (entry.nameNorm.includes(tok)) {
          matchedTokens++;
          tokenScore += 32;
        } else if (entry.allTokensText.includes(tok)) {
          matchedTokens++;
          tokenScore += 20;
        } else {
          const fz = fuzzySubsequenceScore(tok, entry.nameNorm);
          if (fz > 0) {
            matchedTokens++;
            tokenScore += Math.round(fz * 0.5);
          }
        }
      }
      if (matchedTokens === effectiveTokens.length) {
        best = Math.max(best, 60 + Math.min(tokenScore, 60));
      }
    }

    // 5b. Acronym intelligence (e.g. "gb" -> Gaussian Blur, "fch" -> Flip Canvas Horizontal)
    if (queryNorm.length >= 2 && !queryNorm.includes(' ') && entry.acronym) {
      if (entry.acronym === queryNorm) {
        best = Math.max(best, 92);
      } else if (entry.acronym.startsWith(queryNorm)) {
        best = Math.max(best, 76);
      }
    }

    // 6. Fuzzy subsequence on name
    if (best === 0 && queryNorm.length >= 2) {
      const fz = fuzzySubsequenceScore(queryNorm, entry.nameNorm);
      if (fz > 0) {
        best = Math.max(best, fz);
      }
    }

    // 7. Persian alias expansion terms
    if (extraTerms && extraTerms.length > 0) {
      for (const term of extraTerms) {
        const subScore = this._scoreItem(entry, term, null);
        if (subScore > 0) {
          best = Math.max(best, subScore - 4);
        }
      }
    }

    return best;
  }

  /**
   * Search commands with filtering and ranking.
   * @param {string} query
   * @param {object} options
   * @returns {Array<{ command, score, isFavorite, isRecent }>}
   */
  search(query, options = {}) {
    const {
      category = 'All',
      favorites = [],
      recentCommands = [],
      disabledCategories = [],
      context = null,
      limit = 50,
    } = options;

    const favSet = new Set(favorites);
    const favOrder = new Map(favorites.map((id, i) => [id, i]));
    const recentOrder = new Map(recentCommands.map((id, i) => [id, i]));
    const disabledSet = new Set(disabledCategories);

    const queryNorm = normalizeText(query);
    const extraTerms = expandPersianQuery(queryNorm);
    const optionalTerms = expandOptionalSuggestions(queryNorm);

    const results = [];

    for (const entry of this._index) {
      const cmd = entry.command;
      if (disabledSet.has(cmd.category)) continue;

      if (category === 'Favorites') {
        if (!favSet.has(cmd.id)) continue;
      } else if (category === 'Recent') {
        if (!recentOrder.has(cmd.id)) continue;
      } else if (category && category !== 'All' && cmd.category !== category) {
        continue;
      }

      const isFavorite = favSet.has(cmd.id);
      const isRecent = recentOrder.has(cmd.id);

      if (!queryNorm) {
        // Empty query: show Favorites first (in saved order), then Recents, then default registry order
        let score = 10;
        if (isFavorite) {
          score += 1000 - (favOrder.get(cmd.id) || 0);
        }
        if (isRecent) {
          score += 500 - (recentOrder.get(cmd.id) || 0) * 5;
        }
        results.push({ command: cmd, score, isFavorite, isRecent });
        continue;
      }

      let baseScore = this._scoreItem(entry, queryNorm, extraTerms);
      let isOptionalSuggestion = false;
      if (baseScore <= 0 && optionalTerms.length > 0) {
        // Lower-ranked optional suggestion from Finglish / wrong keyboard layout (never auto-executed)
        for (const optTerm of optionalTerms) {
          const optScore = this._scoreItem(entry, optTerm, null);
          if (optScore > 0) {
            baseScore = Math.max(baseScore, Math.min(45, Math.round(optScore * 0.45)));
            isOptionalSuggestion = true;
          }
        }
      }
      if (baseScore <= 0) continue;

      // Protect exact name/alias matches (>= 120) from being displaced by context boosts
      const isExactMatch = baseScore >= 120;
      let finalScore = baseScore + (isExactMatch ? 0 : computeContextBoost(cmd, context));
      if (isFavorite) finalScore += isExactMatch ? 4 : 14;
      if (isRecent) {
        const recIdx = recentOrder.get(cmd.id);
        finalScore += isExactMatch ? 2 : Math.max(2, 10 - recIdx);
      }

      results.push({ command: cmd, score: finalScore, isFavorite, isRecent, isOptionalSuggestion });
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.command.name.localeCompare(b.command.name);
    });

    return limit > 0 ? results.slice(0, limit) : results;
  }

  /**
   * Milestone D: Returns up to 3 relevant, currently available suggestions for an empty query
   * based on actual Photoshop context, favorites, and recent use.
   * Handles UNKNOWN mask state independently from ABSENT (never suggests mask ops on UNKNOWN).
   */
  getSmartSuggestions(context, options = {}) {
    const maxCount = typeof options.limit === 'number' && options.limit > 0 ? Math.min(options.limit, 3) : 3;
    const favorites = new Set(options.favorites || []);
    const recentOrder = new Map((options.recentCommands || []).map((id, i) => [id, i]));
    const disabledSet = new Set(options.disabledCategories || []);

    const candidates = [];
    for (const entry of this._index) {
      const cmd = entry.command;
      if (disabledSet.has(cmd.category)) continue;
      if (cmd.destructive) continue; // Never surface destructive commands as unprompted suggestions
      const avail = evaluateCommandAvailability(cmd, context);
      if (!avail.allowed) continue;

      const ctxBoost = computeContextBoost(cmd, context);
      const isFav = favorites.has(cmd.id);
      const isRec = recentOrder.has(cmd.id);
      let score = ctxBoost;
      if (isFav) score += 8;
      if (isRec) score += Math.max(2, 8 - recentOrder.get(cmd.id));

      if (score > 0) {
        candidates.push({ command: cmd, score, isFavorite: isFav, isRecent: isRec });
      }
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.command.name.localeCompare(b.command.name);
    });

    return candidates.slice(0, maxCount);
  }
}

module.exports = {
  SearchEngine,
  fuzzySubsequenceScore,
  computeContextBoost,
};
