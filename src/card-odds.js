'use strict';
// Card-odds label for a lead: the group (A to D) our own piece on this story
// would land in, with the current card rate. A label, never a sort key: the
// three biggest cards of early Dec were group D (FW Discover session, 11 Dec).
// Rule ported from the FW Discover session's grp() (pred_test2.py); rates
// live in data/card-odds.json and are re-cut by that session.
const fs = require('fs');
const path = require('path');

const RATES_FILE = path.join(__dirname, '..', 'data', 'card-odds.json');
let rates = { as_of: '', rates: {} }, ratesAt = 0;
function loadRates() {
  const t = Date.now();
  if (t - ratesAt > 60e3) { try { rates = JSON.parse(fs.readFileSync(RATES_FILE, 'utf8')); } catch { /* keep last */ } ratesAt = t; }
  return rates;
}

const { FW_VERTICALS } = require('./classifier');

const norm = t => `-${String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-`;
const tok = alts => new RegExp(String.raw`-(?:${alts})s?-`); // optional plural/possessive: ritchsons, gokus

const RECAP = tok('recap|review|reviews|ending-explained|explained');
const GUIDE = tok(String.raw`guide|how-to|where-to-watch|release-schedule|locations|how-to-get|how-to-find|how-to-beat|tier-list`);
const LIST = tok(String.raw`ranked|ranking`);
const RET = tok('return|returns|returning|returned|reunion|reunite|reunites|rejoin|rejoins|comeback|back|revival|revives|revived|welcomes');
const NEWMED = tok('figure|figures|figuarts|statue|funko|lego|nendoroid|toys|tcg|card-game|collab|dlc|crossover|exhibition|concert|musical|anniversary|re-release|rerelease|theatrical|novel|volume|artwork|key-visual|design|sketch|cover|art|comic|book');
const HOOK = tok(String.raw`2027|\d+-years?-later|finally`);
// The 13 anime franchises whose news tested at 18% cards (FW Discover session, 11 Dec); any other
// anime name sets the lane only (69 pieces, 2 cards) until it is tested at a re-cut.
const BIG_ANIME = tok('solo-leveling|jinwoo|dragon-ball|goku|vegeta|gohan|saiyan|frieza|toriyama|broly|naruto|boruto|hokage|kakashi|uchiha|sasuke|one-piece|luffy|straw-hat|zoro|oda|gundam|gunpla|fullmetal-alchemist|elric|attack-on-titan|eren|hunter-x-hunter|killua|togashi|my-hero-academia|deku|all-might|jujutsu-kaisen|jjk|gojo|sukuna|demon-slayer|tanjiro|infinity-castle|black-clover|asta|bleach|ichigo');
const ANY_ANIME = tok('anime|manga|manhwa|crunchyroll|shonen|isekai|sword-art-online|chainsaw-man|frieren|dandadan|spy-x-family|sakamoto-days|kagurabachi|blue-lock|pokemon|studio-ghibli|ghibli|jojo|berserk|evangelion|yu-yu-hakusho|yusuke|hiei|kurama|cowboy-bebop|sailor-moon|mushoku-tensei|overlord|kaiju-no');
const GTA = tok('gta|gta-6|grand-theft-auto');
// Screen franchises: a name alone does not make a lead TV (needs a platform or series word from the
// tool's tv vertical); without one it is film. The name still counts as "known franchise" on the tv rule.
const NAMED_SCREEN = tok('star-wars|mandalorian|andor|harry-potter|hogwarts|wizarding-world|lord-of-the-rings|rings-of-power|tolkien|game-of-thrones|house-of-the-dragon|seven-kingdoms|westeros|yellowstone|sheridan|tulsa-king|landman|mayor-of-kingstown|stephen-king|welcome-to-derry|reacher|ritchson|dexter|gilded-age|mobland|tom-hardy|dune|villeneuve|hunger-games|james-bond|bond|star-trek|picard|stranger-things|the-boys|squid-game|walking-dead|severance|silo|the-witcher|fallout|last-of-us|wednesday|bridgerton|outer-banks|euphoria|white-lotus|peaky-blinders|sopranos|breaking-bad|better-call-saul|the-office|simpsons|south-park|rick-and-morty|invincible|avatar|jurassic|mission-impossible|john-wick|godzilla|transformers|toy-story|shrek|wicked|oscar|box-office');

// Tool verticals (classifier.js FW_VERTICALS) to the rule's lanes.
const LANE = { anime: 'anime', gaming: 'gaming', tv: 'tv', movies: 'film', marvel: 'marvel-dc', dc: 'marvel-dc', horror: 'film', 'star-wars': 'film', wwe: 'other', celebrity: 'other' };
// Earliest NAME in the title decides the lane ("Alan Ritchson's ... Resident Evil Rival" is TV, not
// gaming). Platform and genre words (netflix, season, trailer, actor) only decide when no name matched,
// so "Netflix Officially Confirms Major One Piece Release" stays anime.
const NAME_VERTICALS = new Set(['marvel', 'dc', 'anime', 'star-wars', 'gaming', 'horror', 'wwe']);
const tvWords = FW_VERTICALS.find(([v]) => v === 'tv')[1];
const filmWords = FW_VERTICALS.find(([v]) => v === 'movies')[1];
function laneOf(t, lower) {
  let best = null;
  const put = (pos, lane) => { if (pos >= 0 && (best === null || pos < best[0])) best = [pos, lane]; };
  for (const [v, keys] of FW_VERTICALS) if (NAME_VERTICALS.has(v)) for (const k of keys) put(lower.indexOf(k), LANE[v]);
  for (const [rx, lane] of [[BIG_ANIME, 'anime'], [ANY_ANIME, 'anime'], [NAMED_SCREEN, 'screen']]) {
    const m = rx.exec(t); if (m) put(m.index, lane);
  }
  const tv = tvWords.some(k => lower.includes(k));
  if (best && best[1] !== 'screen') return best[1];
  // a screen name, or no name at all: TV needs a platform or series word, else film, else other
  if (tv) return 'tv';
  if (best || filmWords.some(k => lower.includes(k))) return 'film';
  return 'other';
}

// Returns { group, rate, as_of } or null when the lead gets no label.
function cardGroup(title, vertical) {
  const t = norm(title);
  if (!t || t === '--') return null;
  if (RECAP.test(t)) return null;                    // US team's lane, earns outside Discover
  const lane = laneOf(t, ` ${String(title || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()} `);
  if (lane === 'marvel-dc') return null;             // Doomsday campaign has its own aims
  const guide = GUIDE.test(t);                       // format order: recap, guide, list, then shape
  const list = !guide && LIST.test(t);
  if (list && GTA.test(t)) return null;              // GTA 6 hub has its own aims
  const ret = !guide && !list && (RET.test(t) || NEWMED.test(t)); // "return shape": return or new medium
  const named = NAMED_SCREEN.test(t);
  let g;
  if (lane === 'anime') g = ret ? (HOOK.test(t) ? 'A' : 'B') : list ? 'B' : BIG_ANIME.test(t) ? 'B' : 'D';
  else if (lane === 'film') g = ret ? 'C' : 'D';
  else if (lane === 'gaming') g = ret ? 'B' : list ? 'D' : 'C';
  else if (lane === 'tv') g = (ret || named) ? 'B' : 'D';
  else g = (ret || named) ? 'C' : 'D';
  const r = loadRates();
  return { group: g, lane, rate: r.rates[g] ?? null, as_of: r.as_of };
}

module.exports = { cardGroup };

if (require.main === module) {
  // ponytail: one self-check, the smallest thing that fails if the rule breaks
  const assert = require('assert');
  const g = (t, v) => (cardGroup(t, v) || {}).group;
  assert.strictEqual(g('Solo Leveling Season 3 Finally Returns in 2027 With New Arc', 'anime'), 'A');
  assert.strictEqual(g('Naruto Creator Reunites With Boruto Team for New Chapter', 'anime'), 'B');
  assert.strictEqual(g('10 Best Shonen Anime of 2026, Ranked', 'anime'), 'B');
  assert.strictEqual(g('New Anime Film Breaks Japan Box Office Record', 'anime'), 'D');
  assert.strictEqual(g('Dune Part Three Final Trailer Out', 'movies'), 'D');
  assert.strictEqual(g('Stranger Things Finale Recap: What Happened', 'tv'), undefined);
  assert.strictEqual(g('Avengers Doomsday Officially Adds Iman Vellani', 'marvel'), undefined);
  assert.strictEqual(g('GTA 6: Every Trailer Moment, Ranked', 'gaming'), undefined);
  assert.strictEqual(g('Elden Ring DLC Brings Back Radahn', 'gaming'), 'B');
  assert.strictEqual(g('Black Doves Renewed for Season 3 at Netflix', 'tv'), 'D');
  assert.strictEqual(g('A Knight of the Seven Kingdoms Season 2 Sets Premiere', 'tv'), 'B');
  assert.strictEqual(g('Colin Farrell Leads New Crime Drama at Prime Video', 'tv'), 'D');
  assert.strictEqual(g('Fortnite Infinite: How to Get Thor’s Hammer', 'gaming'), 'C');
  assert.strictEqual(g('Alan Ritchson’s 98-Minute Resident Evil Rival Officially Takes Over Hulu as #1 Movie', 'gaming'), 'B');
  assert.strictEqual(g('Frieren Creator Announces Long Break', 'anime'), 'D');
  assert.strictEqual(g('Dragon Ball: Broly’s Super Saiyan Form Officially Returns 7 Years Later', 'anime'), 'A');
  assert.strictEqual(g('Don McLean Dies at 81', 'celebrity'), 'D');
  assert.strictEqual(cardGroup('Dragon Ball Returns', 'anime').rate, require('../data/card-odds.json').rates.B); // ponytail: rate comes from the file, never a literal, so re-cuts do not break the check
  console.log('card-odds self-check ok');
}
