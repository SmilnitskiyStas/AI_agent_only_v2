#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const file = join(dirname(fileURLToPath(import.meta.url)), "todos.json");
const todos = JSON.parse(readFileSync(file, "utf8"));
for (const t of todos) console.log(`${t.id}. [${t.status === "done" ? "x" : " "}] ${t.title}`);
