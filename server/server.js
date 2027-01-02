// Leaderboards for Backa Lastbil 3D. No dependencies beyond Node.
// A finished level arrives as a recording of the controls. The server drives it again with the
// game's own rules and works out the time itself, so a made-up time is never accepted.
import { createServer } from "node:http";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LEVELS } from "../src/levels.ts";
import { MAX_SECONDS, RANKED_RIGS, Run, penalties, usePreset } from "../src/run.ts";

const KEEP = 100;
const SHOW = 5;
const MAX_BODY = 1000 * 1024; // the reverse proxy stops at 1 MB
const PER_MINUTE = 10; // entries from one address

const round = (seconds) => Math.round(seconds * 1000) / 1000;

export function cleanName(name) {
  if (typeof name !== "string") return "";
  const plain = name.slice(0, 200).normalize("NFC").replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
  return [...plain].slice(0, 20).join("").trim();
}

class Refused extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

export function createApp({ dataDir, rules, levels = LEVELS }) {
  const file = join(dataDir, "scores.json");
  const boards = levels.flatMap((level) => RANKED_RIGS.map((rig) => `${level.id}-${rig.id}`));
  const empty = () => Object.fromEntries(boards.map((board) => [board, []]));

  // The time follows from what was driven, so changed penalties apply to saved entries as well.
  // The first entries were saved without `driven`, with 3 seconds per collision in the time.
  function timed(entry) {
    const driven = entry.driven ?? round(entry.time - entry.collisions * 3);
    return { ...entry, driven, time: round(driven + penalties(entry)) };
  }

  // Read on every request, so removing an entry by hand takes effect at once.
  function load() {
    try {
      const scores = { ...empty(), ...JSON.parse(readFileSync(file, "utf8")) };
      for (const board of boards) scores[board] = scores[board].map(timed).sort((a, b) => a.time - b.time);
      return scores;
    } catch (error) {
      if (error.code === "ENOENT") return empty();
      throw error; // a damaged file must not be silently replaced by an empty one
    }
  }
  function save(scores) {
    writeFileSync(`${file}.tmp`, JSON.stringify(scores, null, 1));
    renameSync(`${file}.tmp`, file);
  }
  const top = (scores) =>
    Object.fromEntries(
      boards.map((board) => [
        board,
        scores[board].slice(0, SHOW).map(({ name, time, omtag, collisions, stars }) => ({ name, time, omtag, collisions, stars })),
      ]),
    );

  let recent = new Map();
  let windowStart = 0;
  function limit(address) {
    if (Date.now() - windowStart > 60000) {
      recent = new Map();
      windowStart = Date.now();
    }
    const count = (recent.get(address) ?? 0) + 1;
    recent.set(address, count);
    if (count > PER_MINUTE) throw new Refused(429, "busy");
  }

  function submit(entry) {
    const level = levels.find((item) => item.id === entry.level);
    const rigType = typeof entry.rig === "string" ? usePreset(entry.rig) : null;
    if (!level || !rigType) throw new Refused(400, "board");
    const name = cleanName(entry.name);
    if (!name) throw new Refused(400, "name");
    if (entry.rules !== rules) throw new Refused(409, "version");
    const { steer, reverse, frames } = entry.recording ?? {};
    if (!Number.isInteger(steer) || typeof reverse !== "boolean" || typeof frames !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(frames) || frames.length % 4) {
      throw new Refused(400, "recording");
    }
    const run = Run.replay(level, rigType, { steer, reverse, frames });
    if (!run.finished) throw new Refused(422, "unfinished");

    const { omtag, collisions } = run.score;
    const driven = round(run.driven);
    const time = round(driven + penalties(run.score));
    if (driven > MAX_SECONDS) throw new Refused(400, "long");
    const board = `${level.id}-${entry.rig}`;
    const scores = load();
    const key = name.toLowerCase();
    const old = scores[board].find((item) => item.name.toLowerCase() === key);
    const improved = !old || time < old.time;
    if (improved) {
      // Best time per name; on equal times the earlier one stays ahead.
      scores[board] = [...scores[board].filter((item) => item !== old), { name, time, driven, omtag, collisions, stars: run.stars, date: new Date().toISOString() }]
        .sort((a, b) => a.time - b.time)
        .slice(0, KEEP);
      save(scores);
    }
    const rank = scores[board].findIndex((item) => item.name.toLowerCase() === key) + 1;
    return { time, best: improved ? time : old.time, improved, rank: rank || null, boards: top(scores) };
  }

  async function body(request) {
    const parts = [];
    let size = 0;
    for await (const part of request) {
      if ((size += part.length) > MAX_BODY) throw new Refused(413, "long");
      parts.push(part);
    }
    let parsed;
    try {
      parsed = JSON.parse(Buffer.concat(parts).toString());
    } catch {
      throw new Refused(400, "json");
    }
    if (typeof parsed !== "object" || parsed === null) throw new Refused(400, "json");
    return parsed;
  }

  return createServer(async (request, response) => {
    const json = (status, data) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      response.end(JSON.stringify(data));
    };
    try {
      if (request.url.split("?")[0] !== "/api/scores") return json(404, { error: "not found" });
      if (request.method === "GET" || request.method === "HEAD") return json(200, { boards: top(load()) });
      if (request.method !== "POST") return json(405, { error: "method" });
      limit(request.headers["x-real-ip"] ?? request.socket.remoteAddress); // set by the reverse proxy
      json(200, submit(await body(request)));
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error);
      if (error.status === 413) response.setHeader("connection", "close");
      json(error.status ?? 500, { error: error instanceof Refused ? error.message : "server" });
    }
  });
}

if (import.meta.main) {
  const app = createApp({ dataDir: process.env.DATA_DIR ?? "data", rules: __RULES__ });
  app.listen(process.env.PORT ?? 3121, process.env.HOST ?? "127.0.0.1", () => console.log("listening", app.address(), "rules", __RULES__));
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      app.close(() => process.exit(0));
      app.closeAllConnections();
    });
  }
}
