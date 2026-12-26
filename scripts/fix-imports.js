import fs from "fs";
import path from "path";

const distDir = path.resolve(process.cwd(), "dist");
const KNOWN_EXT = /\.(?:[cm]?js|json|node)$/i;

const resolveSpecifier = (fileDir, specifier) => {
    if (!specifier.startsWith(".") || KNOWN_EXT.test(specifier)) {
        return specifier;
    }

    const fullPath = path.resolve(fileDir, specifier);

    if (fs.existsSync(`${fullPath}.js`)) {
        return `${specifier}.js`;
    }

    if (fs.existsSync(path.join(fullPath, "index.js"))) {
        return `${specifier.replace(/\/$/, "")}/index.js`;
    }

    return specifier;
};

const fixFile = (filePath) => {
    const fileDir = path.dirname(filePath);
    const original = fs.readFileSync(filePath, "utf8");

    const updated = original
        .replace(
            /((?:import|export)\s+[\s\S]*?\s+from\s+["'])(\.[^"']+)(["'])/g,
            (_, prefix, specifier, suffix) => `${prefix}${resolveSpecifier(fileDir, specifier)}${suffix}`,
        )
        .replace(
            /(import\s+["'])(\.[^"']+)(["'])/g,
            (_, prefix, specifier, suffix) => `${prefix}${resolveSpecifier(fileDir, specifier)}${suffix}`,
        )
        .replace(
            /(import\(\s*["'])(\.[^"']+)(["']\s*\))/g,
            (_, prefix, specifier, suffix) => `${prefix}${resolveSpecifier(fileDir, specifier)}${suffix}`,
        );

    if (updated !== original) {
        fs.writeFileSync(filePath, updated, "utf8");
    }
};

const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walk(fullPath);
        } else if (entry.isFile() && entry.name.endsWith(".js")) {
            fixFile(fullPath);
        }
    }
};

if (fs.existsSync(distDir)) {
    walk(distDir);
    console.log("Fixed ESM relative imports in dist/");
}
