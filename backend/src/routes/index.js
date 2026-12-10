'use strict';
const express = require('express');
const { publicRegistry } = require('../game/cards');
const repo = require('../database/repo');
const { rateLimit } = require('../middleware');
const { historyController } = require('../controllers/historyController');

function buildRouter(manager) {
  const r = express.Router();

  r.get('/registry', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json(publicRegistry());
  });

  r.get('/rooms/public', rateLimit, (req, res) => res.json({ rooms: manager.publicRooms() }));

  r.get('/rooms/:code', rateLimit, async (req, res, next) => {
    try {
      const info = await manager.roomInfo(req.params.code);
      if (!info) return res.status(404).json({ error: 'Room not found' });
      res.json(info);
    } catch (e) { next(e); }
  });

  r.get('/history', rateLimit, historyController(repo));
  r.get('/stats', (req, res) => res.json(manager.stats));
  return r;
}

module.exports = { buildRouter };
