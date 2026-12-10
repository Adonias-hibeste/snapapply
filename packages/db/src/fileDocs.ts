import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DocName, ProfileDocs } from "@applyvue/core/profile/docs";

export class FileDocs implements ProfileDocs {
  constructor(private readonly dir: string) {}

  async read(name: DocName): Promise<string> {
    try {
      return await readFile(join(this.dir, `${name}.md`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }

  async write(name: DocName, content: string): Promise<void> {
    await writeFile(join(this.dir, `${name}.md`), content);
  }
}
