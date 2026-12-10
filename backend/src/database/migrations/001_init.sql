-- Exploding Kittens – Party Edition: initial schema (idempotent)
CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code varchar(6) NOT NULL UNIQUE,
  room_name varchar(60) NOT NULL,
  host_player_id uuid,
  max_players integer NOT NULL DEFAULT 8,
  status varchar(20) NOT NULL DEFAULT 'waiting',
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  nickname varchar(24) NOT NULL,
  avatar varchar(16) NOT NULL,
  session_token_hash varchar(128) NOT NULL,
  is_host boolean NOT NULL DEFAULT false,
  is_ready boolean NOT NULL DEFAULT false,
  is_connected boolean NOT NULL DEFAULT true,
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS players_room_idx ON players(room_id);

CREATE TABLE IF NOT EXISTS games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  status varchar(20) NOT NULL DEFAULT 'active',
  current_turn_player_id uuid,
  deck_state jsonb NOT NULL DEFAULT '[]'::jsonb,
  discard_pile jsonb NOT NULL DEFAULT '[]'::jsonb,
  engine_state jsonb,
  game_started_at timestamptz NOT NULL DEFAULT now(),
  game_ended_at timestamptz,
  winner_player_id uuid
);
CREATE INDEX IF NOT EXISTS games_room_idx ON games(room_id);

CREATE TABLE IF NOT EXISTS game_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id uuid NOT NULL,
  hand_state jsonb NOT NULL DEFAULT '[]'::jsonb,
  player_status varchar(20) NOT NULL DEFAULT 'playing',
  elimination_order integer
);
CREATE UNIQUE INDEX IF NOT EXISTS game_players_game_player_uq ON game_players(game_id, player_id);

CREATE TABLE IF NOT EXISTS game_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  winner_player_id uuid,
  game_duration integer NOT NULL DEFAULT 0,
  result_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_history_created_idx ON game_history(created_at DESC);
