'use strict';

const matchingService = require('./matching.service');
const matchingScoring = require('./matching.scoring');
const { matchingCache, MatchingDeckCache, buildDeckCacheKey } = require('./matching.cache');

module.exports = {
  get matchingRouter() {
    return require('./matching.routes');
  },
  matchingService,
  matchingScoring,
  matchingCache,
  MatchingDeckCache,
  buildDeckCacheKey,
};
