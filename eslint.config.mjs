// Linting modelled on the C style (.clang-tidy): snake_case for everything we name,
// PascalCase for types (TypeScript convention), braces always, at most 2 empty lines.

import stylistic from "@stylistic/eslint-plugin";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
    { ignores: ["build/", "node_modules/"] },
    {
        files: ["src/**/*.ts", "test/**/*.ts"],
        extends: [tseslint.configs.recommended],
        plugins: { "@stylistic": stylistic },
        rules: {
            "curly": ["error", "all"],
            "@stylistic/no-multiple-empty-lines": ["error", { max: 2 }],
            "@typescript-eslint/naming-convention": [
                "error",
                { selector: "default", format: ["snake_case"] },
                { selector: "typeLike", format: ["PascalCase"] },
                { selector: "enumMember", format: ["UPPER_CASE"] },
                // Names that Obsidian decides: members we override, keys of objects we pass
                // to its API (and to other libraries), and imported names.
                { selector: "memberLike", modifiers: ["override"], format: null },
                { selector: ["objectLiteralProperty", "objectLiteralMethod"], format: null },
                { selector: "import", format: null },
            ],
        },
    },
    {
        // Shapes of other plugins' APIs and the fake Obsidian module: their names are theirs.
        files: ["src/types.ts", "test/double/obsidian.ts"],
        rules: { "@typescript-eslint/naming-convention": "off" },
    },
);
