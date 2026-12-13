import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join, resolve, sep, dirname } from "node:path";
import { randomUUID } from "node:crypto";
export function fileBucket(dataDir) {
  const root = resolve(dataDir, "files");
  function path(key) {
    if (
      typeof key !== "string" ||
      !/^[A-Za-z0-9_/-]+$/.test(key) ||
      key.split("/").some((x) => !x || x === ".." || x === ".")
    )
      throw new Error("invalid_storage_key");
    const result = resolve(root, key);
    if (!result.startsWith(root + sep)) throw new Error("invalid_storage_key");
    return result;
  }
  return {
    async put(key, bytes) {
      if (bytes.byteLength > 3 * 1024 * 1024) throw new Error("file_limit");
      const target = path(key);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      const temp = target + "." + randomUUID() + ".tmp";
      await writeFile(temp, bytes, { mode: 0o600, flag: "wx" });
      await rename(temp, target);
    },
    async get(key) {
      try {
        return { body: await readFile(path(key)) };
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      try {
        await unlink(path(key));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    },
  };
}
