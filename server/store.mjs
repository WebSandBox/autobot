import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export class JsonTaskStore {
  constructor(directory) {
    if (!directory) throw new Error("Persistent store directory is required.");
    this.filePath = join(directory, "tasks.json");
  }

  load() {
    try {
      const value = JSON.parse(readFileSync(this.filePath, "utf8"));
      if (!Array.isArray(value)) throw new Error("Task store format is invalid.");
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  save(entries) {
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temporary = this.filePath + ".tmp";
    writeFileSync(temporary, JSON.stringify(entries), { encoding: "utf8", mode: 0o600 });
    renameSync(temporary, this.filePath);
  }
}
