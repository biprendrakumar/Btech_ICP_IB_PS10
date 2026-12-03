'use strict';

const express = require('express');
const authMiddleware = require('../../middleware/auth');
const matchingController = require('./matching.controller');

const requireAuth =
  authMiddleware.requireAuth ||
  authMiddleware.authenticateHttp ||
  authMiddleware.protect ||
  authMiddleware;

const router = express.Router();

/**
 * Mounted at /api/v1/events by Member 2 in server/src/app.js
 * Exposes: GET /api/v1/events/:id/deck
 */
router.get('/:id/deck', requireAuth, matchingController.getDeck);

module.exports = router;
