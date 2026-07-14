import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PlannerOutput } from "@/domain/schemas";
import { safeResolve } from "./paths";
import { ensureAppBuilderDirs } from "./workspace";

/**
 * Scaffolder for the first supported template: a Next.js + TypeScript + Tailwind
 * app with SQLite-ready structure, Vitest unit tests and Playwright E2E config.
 *
 * The scaffolder only WRITES files (fast, deterministic, no network). Installing
 * dependencies and running the suite is the orchestrator's job via the real
 * test runner when a live provider is in use.
 */

interface TemplateFile {
  rel: string;
  content: string;
}

function generatedAppFiles(plan: PlannerOutput): TemplateFile[] {
  const name = plan.projectName.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "app";
  return [
    {
      rel: "package.json",
      content: JSON.stringify(
        {
          name,
          private: true,
          version: "0.1.0",
          type: "module",
          scripts: {
            dev: "next dev",
            build: "next build",
            start: "next start",
            lint: "next lint",
            typecheck: "tsc --noEmit",
            test: "vitest run",
            "test:e2e": "playwright test",
          },
          dependencies: {
            next: "^15.1.6",
            react: "^19.0.0",
            "react-dom": "^19.0.0",
          },
          devDependencies: {
            "@playwright/test": "^1.50.0",
            "@types/node": "^22.10.7",
            "@types/react": "^19.0.7",
            typescript: "^5.7.3",
            vitest: "^3.0.2",
          },
        },
        null,
        2,
      ),
    },
    {
      rel: "tsconfig.json",
      content: JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            lib: ["dom", "dom.iterable", "ES2022"],
            strict: true,
            noEmit: true,
            esModuleInterop: true,
            module: "esnext",
            moduleResolution: "bundler",
            jsx: "preserve",
            resolveJsonModule: true,
            isolatedModules: true,
            plugins: [{ name: "next" }],
          },
          include: ["**/*.ts", "**/*.tsx"],
          exclude: ["node_modules"],
        },
        null,
        2,
      ),
    },
    {
      rel: "next.config.mjs",
      content: "/** @type {import('next').NextConfig} */\nconst nextConfig = {};\nexport default nextConfig;\n",
    },
    {
      rel: "app/layout.tsx",
      content: `export const metadata = { title: ${JSON.stringify(plan.projectName)} };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
    },
    {
      rel: "app/page.tsx",
      content: `import { greeting } from "../lib/core";

export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1 data-testid="title">${plan.projectName}</h1>
      <p>${plan.summary.replace(/`/g, "'")}</p>
      <p data-testid="greeting">{greeting("world")}</p>
    </main>
  );
}
`,
    },
    {
      rel: "lib/core.ts",
      content: `/** Core domain logic for the generated app. */
export function greeting(name: string): string {
  return \`Hello, \${name}!\`;
}
`,
    },
    {
      rel: "lib/core.test.ts",
      content: `import { describe, it, expect } from "vitest";
import { greeting } from "./core";

describe("greeting", () => {
  it("greets by name", () => {
    expect(greeting("world")).toBe("Hello, world!");
  });
});
`,
    },
    {
      rel: "playwright.config.ts",
      content: `import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  webServer: { command: "npm run build && npm run start", url: "http://127.0.0.1:3000", reuseExistingServer: true, timeout: 120000 },
  use: { baseURL: "http://127.0.0.1:3000" },
});
`,
    },
    {
      rel: "e2e/home.spec.ts",
      content: `import { test, expect } from "@playwright/test";
test("home renders title", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("title")).toBeVisible();
});
`,
    },
    {
      rel: "README.md",
      content: `# ${plan.projectName}\n\n${plan.summary}\n\n## Commands\n\n\`\`\`bash\nnpm install\nnpm run dev\nnpm run typecheck\nnpm run test\nnpm run build\nnpm run test:e2e\n\`\`\`\n`,
    },
    {
      rel: ".gitignore",
      content: "node_modules\n.next\nout\n*.log\n",
    },
  ];
}

export interface ScaffoldResult {
  appDir: string;
  filesWritten: string[];
}

/** Create the workspace directory tree and write the generated app template. */
export function scaffoldWorkspace(workspaceRoot: string, plan: PlannerOutput): ScaffoldResult {
  mkdirSync(workspaceRoot, { recursive: true });
  ensureAppBuilderDirs(workspaceRoot);
  const appDir = safeResolve(workspaceRoot, "app");
  mkdirSync(appDir, { recursive: true });

  const files = generatedAppFiles(plan);
  const written: string[] = [];
  for (const f of files) {
    const abs = safeResolve(appDir, f.rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, f.content, "utf8");
    written.push(path.join("app", f.rel));
  }
  return { appDir, filesWritten: written };
}
