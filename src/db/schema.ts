export const SCHEMA_VERSION = 1;

/**
 * One row per table, per seated player, per settled round, per seat in that
 * round, and per decision. Card lists are JSON arrays of codes like "AS" and
 * "10H". Booleans are 0/1.
 */
export const SCHEMA_SQL = `
CREATE TABLE tables (
  id           TEXT PRIMARY KEY,
  num_decks    INTEGER NOT NULL,
  minimum_bet  INTEGER NOT NULL,
  maximum_bet  INTEGER NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE players (
  id           TEXT PRIMARY KEY,
  table_id     TEXT NOT NULL REFERENCES tables (id),
  player_type  TEXT NOT NULL,
  seat         INTEGER NOT NULL
);

CREATE TABLE hands (
  id             INTEGER PRIMARY KEY,
  table_id       TEXT NOT NULL REFERENCES tables (id),
  round          INTEGER NOT NULL,
  dealer_rule    TEXT NOT NULL,
  shuffle_epoch  INTEGER NOT NULL,
  true_count     REAL NOT NULL,
  dealer_cards   TEXT NOT NULL,
  dealer_total   INTEGER NOT NULL,
  dealer_natural INTEGER NOT NULL,
  dealer_bust    INTEGER NOT NULL,
  UNIQUE (table_id, round)
);

CREATE TABLE hand_players (
  hand_id      INTEGER NOT NULL REFERENCES hands (id) ON DELETE CASCADE,
  player_id    TEXT NOT NULL REFERENCES players (id),
  seat         INTEGER NOT NULL,
  cards        TEXT NOT NULL,
  total        INTEGER NOT NULL,
  is_soft      INTEGER NOT NULL,
  result       TEXT NOT NULL,
  bet          INTEGER NOT NULL,
  reward       INTEGER NOT NULL,
  money_after  INTEGER NOT NULL,
  PRIMARY KEY (hand_id, player_id)
);

CREATE TABLE decisions (
  hand_id        INTEGER NOT NULL REFERENCES hands (id) ON DELETE CASCADE,
  step           INTEGER NOT NULL,
  player_id      TEXT NOT NULL REFERENCES players (id),
  player_total   INTEGER NOT NULL,
  is_soft        INTEGER NOT NULL,
  dealer_upcard  INTEGER NOT NULL,
  can_double     INTEGER NOT NULL,
  money          INTEGER NOT NULL,
  true_count     REAL NOT NULL,
  requested      TEXT NOT NULL,
  applied        TEXT NOT NULL,
  PRIMARY KEY (hand_id, step)
);

CREATE INDEX hand_players_player ON hand_players (player_id);
CREATE INDEX decisions_player ON decisions (player_id);

CREATE VIEW player_type_summary AS
SELECT
  p.player_type                                                         AS player_type,
  COUNT(*)                                                              AS hands,
  SUM(hp.result IN ('player_win', 'player_blackjack', 'dealer_bust'))   AS wins,
  SUM(hp.result = 'push')                                               AS pushes,
  SUM(hp.result IN ('dealer_win', 'player_bust'))                       AS losses,
  ROUND(1.0 * SUM(hp.result IN ('player_win', 'player_blackjack', 'dealer_bust')) / COUNT(*), 4)
                                                                        AS win_rate,
  SUM(hp.reward)                                                        AS total_reward,
  SUM(hp.bet)                                                           AS total_bet,
  ROUND(1.0 * SUM(hp.reward) / SUM(hp.bet), 4)                          AS return_per_unit
FROM hand_players hp
JOIN players p ON p.id = hp.player_id
GROUP BY p.player_type;
`;
