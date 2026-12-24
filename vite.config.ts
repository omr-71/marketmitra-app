// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.

import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";

// Load all env vars (including non-VITE_* server secrets) into process.env for
// server-side code only. These are NOT exposed to the client bundle.
const serverEnv = loadEnv(process.env["NODE_ENV"] ?? "development", process.cwd(), "");
Object.assign(process.env, serverEnv);

// These are public browser connection values (not secrets).
const managedSupabaseUrl = "https://bulpboucdnkvepxabyuy.supabase.co";

// Lovable Cloud provides the canonical backend bindings as SUPABASE_*.
// The generated browser client intentionally reads VITE_SUPABASE_* instead,
// so make the URL and publishable (public) key available at bundle time even
// when a deployment only injects the canonical names.
const browserSupabaseUrl =
  process.env["VITE_SUPABASE_URL"] ?? process.env["SUPABASE_URL"] ?? managedSupabaseUrl;

const browserSupabasePublishableKey =
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? process.env["SUPABASE_PUBLISHABLE_KEY"];

if (!browserSupabasePublishableKey) {
  throw new Error(
    "Missing VITE_SUPABASE_PUBLISHABLE_KEY or SUPABASE_PUBLISHABLE_KEY for the browser Supabase client.",
  );
}

const isMobileBuild = process.env["MOBILE_BUILD"] === "true";

// Scan public/assets/equipment/*.webp at config/build time so the client never
// fires 404 requests for studio cutouts that haven't been dropped in yet.
function readAvailableEquipmentAssetSlugs(): string[] {
  const equipmentDir = path.resolve(import.meta.dirname, "public/assets/equipment");
  if (!fs.existsSync(equipmentDir)) return [];
  try {
    return fs
      .readdirSync(equipmentDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".webp"))
      .map((entry) => entry.name.slice(0, -".webp".length).toLowerCase());
  } catch {
    return [];
  }
}

const availableEquipmentAssetSlugs = readAvailableEquipmentAssetSlugs();

// Scan public/assets/diagnose/*.webp at config/build time so the client never
// fires 404 requests for diagnose studio cutouts that haven't been dropped in yet.
function readAvailableDiagnoseAssetSlugs(): string[] {
  const diagnoseDir = path.resolve(import.meta.dirname, "public/assets/diagnose");
  if (!fs.existsSync(diagnoseDir)) return [];
  try {
    return fs
      .readdirSync(diagnoseDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".webp"))
      .map((entry) => entry.name.slice(0, -".webp".length).toLowerCase());
  } catch {
    return [];
  }
}

const availableDiagnoseAssetSlugs = readAvailableDiagnoseAssetSlugs();

export default defineConfig({
  // Vercel supplies server environment variables to the Node runtime. The
  // default Cloudflare output cannot read them through process.env.
  nitro: {
    preset: "vercel",
  },

  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    ...(isMobileBuild
      ? {
          spa: {
            enabled: true,
            prerender: {
              enabled: true,
              outputPath: "/index.html",
              crawlLinks: false,
            },
          },
        }
      : {}),
  },

  vite: {
    optimizeDeps: {
      exclude: ["maplibre-gl"],
    },

    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(browserSupabaseUrl),

      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        browserSupabasePublishableKey,
      ),

      __MM_AVAILABLE_EQUIPMENT_ASSETS__: JSON.stringify(availableEquipmentAssetSlugs),

      __MM_AVAILABLE_DIAGNOSE_ASSETS__: JSON.stringify(availableDiagnoseAssetSlugs),
    },

    resolve: {
      alias: {
        // `entities` v4 has no ./escape or ./decode subpaths (parse5 v8 expects v6),
        // so point those bare subpaths at the real ESM files.
        "entities/lib/decode.js": path.resolve(
          import.meta.dirname,
          "node_modules/entities/lib/decode.js",
        ),

        "entities/lib/encode.js": path.resolve(
          import.meta.dirname,
          "node_modules/entities/lib/encode.js",
        ),

        "entities/escape": path.resolve(
          import.meta.dirname,
          "node_modules/entities/lib/esm/escape.js",
        ),

        "entities/decode": path.resolve(
          import.meta.dirname,
          "node_modules/entities/lib/esm/decode.js",
        ),

        entities: path.resolve(import.meta.dirname, "node_modules/entities"),
      },
    },

    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: "vendor-react",
                    test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                    priority: 30,
                  },
                  {
                    name: "vendor-tanstack",
                    test: /node_modules[\\/]@tanstack[\\/]/,
                    priority: 25,
                  },
                  {
                    name: "vendor-motion",
                    test: /node_modules[\\/](motion|framer-motion)[\\/]/,
                    priority: 20,
                  },
                  {
                    name: "vendor-icons",
                    test: /node_modules[\\/]lucide-react[\\/]/,
                    priority: 18,
                  },
                  {
                    name: "vendor-charts",
                    test: /node_modules[\\/](recharts|d3-.*)[\\/]/,
                    priority: 18,
                  },
                  {
                    name: "vendor-maplibre",
                    test: /node_modules[\\/]maplibre-gl[\\/]/,
                    priority: 22,
                  },
                  {
                    name: "vendor-supabase",
                    test: /node_modules[\\/]@supabase[\\/]/,
                    priority: 15,
                  },
                ],
              },
            },
          },
        },
      },
    },
  },
});
