// Install the Skills production dependencies, then run from the repository root:
// npm test -- skills/tests/tar-compatibility.mjs
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { create, extract, list, update } from "tar";

async function workspace(t) {
  const cwd = await mkdtemp(join(tmpdir(), "skills-tar-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

async function archiveEntries(file) {
  const entries = [];
  await list({
    file,
    strict: true,
    onReadEntry: ({ path, mtime }) => entries.push({ path, mtime }),
  });
  return entries;
}

test("round trips Skills files in a compressed archive", async (t) => {
  const cwd = await workspace(t);
  const file = join(cwd, "skill.tgz");
  const destination = join(cwd, "output");
  const folder = `references/${"a".repeat(92)}`;
  const files = new Map([
    ["SKILL.md", "# Example skill\n"],
    [`${folder}/notes.md`, ""],
  ]);
  await mkdir(join(cwd, folder), { recursive: true });
  await mkdir(destination);
  for (const [path, content] of files) await writeFile(join(cwd, path), content);

  await create({ cwd, file, gzip: true, strict: true }, [...files.keys()]);
  assert.deepEqual((await archiveEntries(file)).map((entry) => entry.path), [...files.keys()]);

  await extract({ cwd: destination, file, strict: true });
  for (const [path, content] of files) {
    assert.equal(await readFile(join(destination, path), "utf8"), content);
  }
});

test("floors a fractional modification time before the Unix epoch", async (t) => {
  const cwd = await workspace(t);
  const file = join(cwd, "skill.tar");
  await writeFile(join(cwd, "SKILL.md"), "# Example skill\n");

  // Disable the PAX extension so only the whole-second header timestamp is read.
  await create({ cwd, file, mtime: new Date(-250), noPax: true, strict: true }, ["SKILL.md"]);

  assert.deepEqual((await archiveEntries(file)).map((entry) => entry.mtime.getTime()), [-1000]);
});

test("update matches a ustar entry with a dot prefix when comparing timestamps", async (t) => {
  const cwd = await workspace(t);
  const file = join(cwd, "skill.tar");
  // A 100-byte basename fills the ustar name field and stores '.' in the prefix.
  const name = `${"a".repeat(97)}.md`;
  const source = join(cwd, name);
  const archivedTime = new Date("2024-01-02T00:00:00Z");
  await writeFile(source, "original");
  await utimes(source, archivedTime, archivedTime);
  await create({ cwd, file, strict: true }, [name]);
  assert.deepEqual(await archiveEntries(file), [{ path: `./${name}`, mtime: archivedTime }]);

  await writeFile(source, "older copy");
  const olderTime = new Date("2024-01-01T00:00:00Z");
  await utimes(source, olderTime, olderTime);
  await update({ cwd, file, strict: true }, [name]);
  assert.deepEqual((await archiveEntries(file)).map((entry) => entry.mtime), [archivedTime]);

  await writeFile(source, "newer copy");
  const newerTime = new Date("2024-01-03T00:00:00Z");
  await utimes(source, newerTime, newerTime);
  await update({ cwd, file, strict: true }, [name]);
  assert.deepEqual((await archiveEntries(file)).map((entry) => entry.mtime), [archivedTime, newerTime]);
});
