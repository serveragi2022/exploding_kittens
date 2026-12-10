// Drizzle mirror of backend/src/database/migrations/001_init.sql.
// The backend creates/updates these tables itself on boot (idempotent SQL migrations);
// this file only exists so `drizzle-kit push` in the sandbox keeps the same tables.
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const rooms = pgTable("rooms", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  roomCode: varchar("room_code", { length: 6 }).notNull().unique(),
  roomName: varchar("room_name", { length: 60 }).notNull(),
  hostPlayerId: uuid("host_player_id"),
  maxPlayers: integer("max_players").notNull().default(8),
  status: varchar("status", { length: 20 }).notNull().default("waiting"),
  settings: jsonb("settings").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "cascade" }),
    nickname: varchar("nickname", { length: 24 }).notNull(),
    avatar: varchar("avatar", { length: 16 }).notNull(),
    sessionTokenHash: varchar("session_token_hash", { length: 128 }).notNull(),
    isHost: boolean("is_host").notNull().default(false),
    isReady: boolean("is_ready").notNull().default(false),
    isConnected: boolean("is_connected").notNull().default(true),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("players_room_idx").on(t.roomId)],
);

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    currentTurnPlayerId: uuid("current_turn_player_id"),
    deckState: jsonb("deck_state").notNull().default(sql`'[]'::jsonb`),
    discardPile: jsonb("discard_pile").notNull().default(sql`'[]'::jsonb`),
    engineState: jsonb("engine_state"),
    gameStartedAt: timestamp("game_started_at", { withTimezone: true }).notNull().defaultNow(),
    gameEndedAt: timestamp("game_ended_at", { withTimezone: true }),
    winnerPlayerId: uuid("winner_player_id"),
  },
  (t) => [index("games_room_idx").on(t.roomId)],
);

export const gamePlayers = pgTable(
  "game_players",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").notNull(),
    handState: jsonb("hand_state").notNull().default(sql`'[]'::jsonb`),
    playerStatus: varchar("player_status", { length: 20 }).notNull().default("playing"),
    eliminationOrder: integer("elimination_order"),
  },
  (t) => [uniqueIndex("game_players_game_player_uq").on(t.gameId, t.playerId)],
);

export const gameHistory = pgTable(
  "game_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    winnerPlayerId: uuid("winner_player_id"),
    gameDuration: integer("game_duration").notNull().default(0),
    resultData: jsonb("result_data").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("game_history_created_idx").on(t.createdAt)],
);
