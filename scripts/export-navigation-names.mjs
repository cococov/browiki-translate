import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  client: { type: "string" }, tools: { type: "string" }, output: { type: "string" },
} });
if (!values.client || !values.tools || !values.output) {
  throw new Error("Usage: node scripts/export-navigation-names.mjs --client <Ragnarok> --tools <rolatools-web> --output <navigation.json>");
}

const moduleUrl = path => pathToFileURL(resolve(values.tools, "scripts", path)).href;
const { openGrf, closeGrf, extractFile, normalize } = await import(moduleUrl("build-reference-db.mjs"));
const { readLuaTables, clientText, luaArray } = await import(moduleUrl("client-assets/lua-tables.mjs"));
const { validClientName, resolveJobSymbols } = await import(moduleUrl("build-client-assets.mjs"));

const hashes = {};
function remember(path, bytes) {
  hashes[path] = createHash("sha256").update(bytes).digest("hex");
  return bytes;
}

const maps = {};
const quests = {};
const npcJournalNames = {};
const decisions = JSON.parse(await readFile(new URL("../data/game-term-decisions.json", import.meta.url), "utf8"));
for (const [locale, suffix] of Object.entries({ en: "enUS", es: "esES", pt: "ptBR" })) {
  const folder = { en: "english/", es: "spanish/", pt: "" }[locale];
  const questPath = "System/" + folder + "OngoingQuestInfoList_True.lub";
  const questTable = readLuaTables(remember(questPath, await readFile(resolve(values.client, questPath)))).get("QuestInfoList");
  for (const [id, row] of questTable) {
    const name = clientText(row.get("Title")).trim();
    if (validClientName(name)) (quests[id] ??= {})[locale] = name;
  }
  if (locale === "es") {
    for (const [id, conflict] of Object.entries(decisions.npcNavigationConflicts)) {
      if (!conflict.quest) continue;
      const field = questTable.get(conflict.quest)?.get(conflict.field);
      const parts = field instanceof Map ? [...field.values()] : [field];
      const witnessed = parts.some(part => part && clientText(part).normalize("NFC").includes(conflict.esActor));
      if (!witnessed) throw new Error(`Missing Spanish journal name for NPC ${id} in quest ${conflict.quest}`);
      npcJournalNames[id] = { name: conflict.esActor, quest: conflict.quest, field: conflict.field };
    }
  }
  const path = "System/mapInfo_" + suffix + ".lub";
  const bytes = remember(path, await readFile(resolve(values.client, path)));
  for (const [key, table] of readLuaTables(bytes).get("mapTbl_string")) {
    const name = clientText(table.get("displayName")).trim();
    if (validClientName(name)) (maps[key.replace(/\.rsw$/i, "")] ??= {})[locale] = name;
  }
}

const npcs = {};
const dialogue = {};
const interfaceMessages = {};
const statusIcons = {};
const clanKeys = new Set(Object.keys(decisions.clanDialogue));
const speakerKeys = new Set(Object.values(decisions.npcNavigationConflicts).map(row => row.dialogueKey).filter(Boolean));
const dialogueKeys = new Set([
  ...speakerKeys,
  ...clanKeys,
  ...Object.values(decisions.monsterDialogue).map(row => row.key),
  ...Object.values(decisions.entities).map(row => row.dialogueKey).filter(Boolean),
]);
let jobs;
const unreadableLocaleFiles = [];
const grf = openGrf(resolve(values.client, "data.grf"));
try {
  const files = new Map(grf.files.map(f => [normalize(f.filename), f]));
  function resource(path) {
    const entry = files.get(path);
    if (!entry) throw new Error("Missing " + path);
    return remember(path, extractFile(grf, entry));
  }
  const messages = resource("data/msgstringtable_ml.csv").toString("utf8");
  const uiKeys = new Set(["MSI_ADVENTURER_AGENCY", "MSI_MENU_ICON_ADVENTURER_AGENCY", "MSI_CANNOT_REGISTER_PARTY"]);
  for (const line of messages.split(/\r?\n/)) {
    const fields = line.split(",");
    const key = Buffer.from(fields[0], "base64").toString("utf8");
    if (!uiKeys.has(key)) continue;
    interfaceMessages[key] = Object.fromEntries(Object.entries({ en: 2, es: 9, pt: 7 }).map(([lang, i]) =>
      [lang, Buffer.from(fields[i], "base64").toString("utf8").trim()]));
  }
  for (const key of uiKeys) {
    if (!interfaceMessages[key]) throw new Error("Missing client interface message " + key);
  }
  const prefix = "data/luafiles514/lua files/";
  const statePath = prefix + "stateicon/";
  const globals = readLuaTables(resource(statePath + "efstids.lub"), new Map(), { stopAtGlobal: "EFST_IDs" });
  const statusIds = new Set([...Object.keys(decisions.nativeStatusCodes).map(Number),
    ...Object.values(decisions.statusEffects).map(effect => effect.statusId)]);
  for (const [locale, suffix] of Object.entries({ en: "enus", es: "eses", pt: "ptbr" })) {
    const table = readLuaTables(resource(statePath + "stateiconinfo_" + suffix + ".lub"), new Map(globals)).get("StateIconList_string");
    for (const id of statusIds) {
      const lines = luaArray(table.get(id)?.get("descript"));
      const name = lines[0] && clientText(lines[0].get(1)).trim();
      if (!name || name.includes("%s")) throw new Error(`Missing ${locale} icon name for status ${id}`);
      (statusIcons[id] ??= {})[locale] = name;
    }
  }
  const general = readLuaTables(resource(prefix + "datainfo/jobidentity.lub")).get("JTtbl");
  const player = readLuaTables(resource(prefix + "admin/pcidentity.lub")).get("pcJobTbl");
  const gender = readLuaTables(resource(prefix + "datainfo/pcjobnamegender_f.lub"), new Map(), { stopAtGlobal: "pcJobTbl2" }).get("pcJobTbl2");
  jobs = Object.fromEntries(resolveJobSymbols(general, player, gender));
  const index = resource("data/i18n/sc/sc.bson");
  // NPC names and dialogue share the indexed localization tables.
  const chunks = [...index.toString("latin1").matchAll(/\x02\d+\x00\x41\x00\x00\x00([0-9a-f]{64})\x00/g)];
  if (!chunks.length) throw new Error("No translation tables found in sc.bson");
  const nav = resource("data/luafiles514/lua files/navigation/navi_npc_br.lub");
  const records = readLuaTables(nav).get("Navi_Npc");
  const wanted = new Map();
  for (const row of records.values()) {
    const key = String(row.get(5)).replace(/^(?:\\x1c|\x1c)|(?:\\x1c|\x1c)$/gi, "");
    const point = { map: row.get(1), x: row.get(7), y: row.get(8), id: row.get(2) };
    if (!wanted.has(key)) wanted.set(key, []);
    wanted.get(key).push(point);
  }
  for (const [, hash] of chunks) {
    const path = "data/i18n/sc/" + hash + ".csv";
    let data;
    try {
      data = resource(path);
    } catch (error) {
      if (!["Z_BUF_ERROR", "Z_DATA_ERROR"].includes(error.code)) throw error;
      unreadableLocaleFiles.push(path);
      continue;
    }
    grf.extracted.clear();
    for (const line of data.toString("utf8").split(/\r?\n/)) {
      const fields = line.split(",");
      const points = wanted.get(fields[0]);
      const dialogueKey = dialogueKeys.has(fields[0]);
      if (!points && !dialogueKey) continue;
      const names = {};
      for (const [locale, pos] of Object.entries({ en: 2, es: 9, pt: 7 })) {
        if (!fields[pos]) continue;
        const text = Buffer.from(fields[pos], "base64").toString("utf8").trim();
        if (dialogueKey) {
          const label = speakerKeys.has(fields[0])
            ? text.match(/^\[([^\]\n]+)\]/u)?.[1]
            : (text.match(/\^3131FF([^\^]+)\^000000/i)?.[1] ?? text).trim();
          if (validClientName(label)) names[locale] = label;
        } else if (validClientName(text)) {
          names[locale] = text;
        }
      }
      if (!Object.keys(names).length) continue;
      if (dialogueKey) dialogue[fields[0]] = { path, names };
      if (!points) continue;
      for (const { map, x, y, id } of points) {
        const row = { map, x, y, names };
        if (npcs[id] && JSON.stringify(npcs[id]) !== JSON.stringify(row)) {
          throw new Error("Ambiguous NPC navigation ID " + id);
        }
        npcs[id] = row;
      }
    }
  }
} finally {
  closeGrf(grf);
}
if (!Object.keys(npcs).length) throw new Error("No NPC names joined to the translation tables");
await writeFile(values.output, JSON.stringify({ hashes, unreadableLocaleFiles, maps, npcs, quests, jobs, dialogue, interfaceMessages, npcJournalNames, statusIcons }) + "\n");
