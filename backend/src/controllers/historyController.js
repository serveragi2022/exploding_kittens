'use strict';
/** GET /api/history – recent finished games (no private information is stored in results). */
function historyController(repo) {
  return async (req, res, next) => {
    try {
      const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 30));
      const rows = await repo.listHistory(limit);
      res.json({
        games: rows.map((r) => ({
          id: r.id,
          gameId: r.game_id,
          winnerPlayerId: r.winner_player_id,
          winnerName: r.result_data.winnerName || null,
          durationMs: r.game_duration,
          roomName: r.result_data.roomName || null,
          roomCode: r.result_data.roomCode || null,
          players: (r.result_data.players || []).map((p) => ({ name: p.name, avatar: p.avatar, alive: p.alive })),
          eliminationOrder: (r.result_data.eliminationOrder || []).map((e) => ({ name: e.name, order: e.order, cause: e.cause })),
          cardsPlayed: r.result_data.cardsPlayed || {},
          totalCardsPlayed: Object.values(r.result_data.cardsPlayed || {}).reduce((a, b) => a + b, 0),
          createdAt: r.created_at,
        })),
      });
    } catch (e) { next(e); }
  };
}
module.exports = { historyController };
