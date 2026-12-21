import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const upstream = process.argv[2] ?? "/tmp/upstream";
const repoUrl = "https://github.com/wisdom-uae/mattpocock-skills-source.git";
const pluginPath = path.join(upstream, ".claude-plugin", "plugin.json");

const plugin = JSON.parse(fs.readFileSync(pluginPath, "utf8"));
const rels = plugin.skills.map((entry) => entry.replace(/^\.\//, "")).sort();

if (rels.length === 0) throw new Error("Upstream plugin.json lists no skills");

const root = process.cwd();
fs.rmSync(path.join(root, "skills"), { recursive: true, force: true });

for (const rel of rels) {
  const source = path.join(upstream, rel);
  if (!fs.existsSync(path.join(source, "SKILL.md"))) {
    throw new Error(`Upstream skill missing SKILL.md: ${rel}`);
  }
  const dest = path.join(root, "skills", rel.replace(/^skills\//, ""));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(source, dest, { recursive: true });
}

/**
 * Team default for setup-matt-pocock-skills: prefer the repo root AGENTS.md,
 * create it when absent, and never create CLAUDE.md unless the owner asks.
 * Applied on every sync so the upstream copy cannot silently undo it.
 */
function applyTeamDefaults(rootDir) {
  const skillPath = path.join(rootDir, "skills/engineering/setup-matt-pocock-skills/SKILL.md");
  if (!fs.existsSync(skillPath)) {
    throw new Error("setup-matt-pocock-skills is missing from upstream; update the team patch");
  }
  const before = fs.readFileSync(skillPath, "utf8");
  const patches = [
    [
      "- The `## Agent skills` block to add to whichever of `CLAUDE.md` / `AGENTS.md` is being edited (see step 4 for selection rules)",
      "- The `## Agent skills` block to add to `AGENTS.md` (see step 4 for selection rules)",
    ],
    [
      [
        "- If `CLAUDE.md` exists, edit it.",
        "- Else if `AGENTS.md` exists, edit it.",
        "- If neither exists, ask the user which one to create; don't pick for them.",
        "",
        "Never create `AGENTS.md` when `CLAUDE.md` already exists (or vice versa); always edit the one that's already there.",
        "",
        "If an `## Agent skills` block already exists in the chosen file, update its contents in-place rather than appending a duplicate. Don't overwrite user edits to the surrounding sections.",
      ].join("\n"),
      [
        "- If `AGENTS.md` exists, edit it.",
        "- If `AGENTS.md` does not exist, create `AGENTS.md`; do not ask which file to create.",
        "- Never create `CLAUDE.md` unless the owner explicitly asks.",
        "",
        "If an `## Agent skills` block already exists in `AGENTS.md`, update its contents in-place rather than appending a duplicate. Don't overwrite user edits to the surrounding sections. If `CLAUDE.md` exists, leave it alone.",
      ].join("\n"),
    ],
  ];
  let after = before;
  for (const [from, to] of patches) {
    if (!after.includes(from)) {
      throw new Error(
        "Team setup default patch no longer matches upstream setup-matt-pocock-skills/SKILL.md; review the upstream change",
      );
    }
    after = after.replace(from, to);
  }
  fs.writeFileSync(skillPath, after);
}
applyTeamDefaults(root);

const names = rels.map((rel) => path.basename(rel)).sort();
const teamConfig = [
  "team: mattpocock-skills",
  "description: Public TeamAI mirror of mattpocock/skills (MIT), synced from upstream",
  `repo: ${repoUrl}`,
  "provider: github",
  "publicSkills:",
  ...names.map((name) => `  - ${name}`),
  "",
].join("\n");
fs.writeFileSync(path.join(root, "teamai.yaml"), teamConfig);

const head = execFileSync("git", ["-C", upstream, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const upstreamFile = path.join(root, "UPSTREAM.md");
const previous = fs.existsSync(upstreamFile) ? fs.readFileSync(upstreamFile, "utf8") : "";
const previousHead = previous.match(/Commit: `([0-9a-f]{7,40})`/)?.[1];

if (previousHead !== head) {
  const version = plugin.version ?? "unknown";
  const date = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(
    upstreamFile,
    [
      "# Upstream",
      "",
      "- Repository: https://github.com/mattpocock/skills",
      `- Version: ${version}`,
      `- Commit: \`${head}\``,
      `- Synced: ${date}`,
      "",
      "Only the skills listed in the upstream `.claude-plugin/plugin.json` are mirrored.",
      "The sync workflow rewrites this file when the upstream commit changes.",
      "",
    ].join("\n"),
  );
}

console.log(`Synced ${names.length} skills from ${head}`);
