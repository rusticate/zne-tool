import { parse as parse_acorn } from "acorn";
import { simple as walk_simple, base as walk_base } from "acorn-walk";
import {
    init as init_esm_lexer,
    parse as parse_esm_lexer,
} from "es-module-lexer";
import { consola } from "consola";
import type { url_state } from "./url.ts";
import { url_resolve, is_internal, get_local_path } from "./url.ts";

let esm_ready = false;

/**
 * @param js - the javascript source to rewrite
 * @param base - the base url for resolving import specifiers
 * @param url_state - the url state for path mapping
 */
export async function rewrite_js(
    js: string,
    base: URL,
    url_state: url_state,
): Promise<string> {
    let result = await rewrite_esm_lexer(js, base, url_state);
    result = rewrite_acorn(result, base, url_state);
    return result;
}

/**
 * @param js - the javascript source to rewrite
 * @param base - the base url for resolving import specifiers
 * @param url_state - the url state for path mapping
 */
export function rewrite_js_sync(
    js: string,
    base: URL,
    url_state: url_state,
): string {
    return rewrite_acorn(js, base, url_state);
}

async function rewrite_esm_lexer(
    js: string,
    base: URL,
    url_state: url_state,
): Promise<string> {
    try {
        if (!esm_ready) {
            await init_esm_lexer;
            esm_ready = true;
        }
        const [imports] = parse_esm_lexer(js);
        const replacements: { s: number; e: number; local: string }[] = [];
        for (const imp of imports) {
            const spec = js.slice(imp.s, imp.e);
            if (
                spec.startsWith("data:") ||
                spec.startsWith("blob:") ||
                spec.startsWith("node:")
            )
                continue;
            const resolved = url_resolve(base, spec);
            if (!resolved || !is_internal(url_state, resolved)) continue;
            replacements.push({
                s: imp.s,
                e: imp.e,
                local: get_local_path(url_state, resolved),
            });
        }
        let result = js;
        for (const rep of replacements.sort((a, b) => b.s - a.s)) {
            result = result.slice(0, rep.s) + rep.local + result.slice(rep.e);
        }
        return result;
    } catch (err) {
        consola.debug(`es-module-lexer failed: ${(err as Error).message}`);
        return js;
    }
}

function rewrite_acorn(js: string, base: URL, url_state: url_state): string {
    let ast: any;
    try {
        ast = parse_acorn(js, {
            ecmaVersion: "latest",
            sourceType: "module",
            locations: true,
        });
    } catch (err) {
        consola.debug(
            `acorn parse failed, falling back to regex: ${(err as Error).message}`,
        );
        return rewrite_js_regex(js, base, url_state);
    }

    const replacements: { start: number; end: number; replacement: string }[] =
        [];

    walk_simple(
        ast,
        {
            ImportDeclaration(node: any) {
                if (
                    node.source?.type === "Literal" &&
                    typeof node.source.value === "string"
                ) {
                    push_replacement(
                        replacements,
                        base,
                        url_state,
                        node.source,
                        node.source.value,
                    );
                }
            },
            CallExpression(node: any) {
                if (
                    node.callee.type === "Import" &&
                    node.arguments[0]?.type === "Literal" &&
                    typeof node.arguments[0].value === "string"
                ) {
                    push_replacement(
                        replacements,
                        base,
                        url_state,
                        node.arguments[0],
                        node.arguments[0].value,
                    );
                }
            },
            ExportAllDeclaration(node: any) {
                if (
                    node.source?.type === "Literal" &&
                    typeof node.source.value === "string"
                ) {
                    push_replacement(
                        replacements,
                        base,
                        url_state,
                        node.source,
                        node.source.value,
                    );
                }
            },
            ExportNamedDeclaration(node: any) {
                if (
                    node.source?.type === "Literal" &&
                    typeof node.source.value === "string"
                ) {
                    push_replacement(
                        replacements,
                        base,
                        url_state,
                        node.source,
                        node.source.value,
                    );
                }
            },
        },
        walk_base,
    );

    let result = js;
    for (const rep of replacements.sort((a, b) => b.start - a.start)) {
        result =
            result.slice(0, rep.start) +
            rep.replacement +
            result.slice(rep.end);
    }
    return result;
}

function push_replacement(
    replacements: { start: number; end: number; replacement: string }[],
    base: URL,
    url_state: url_state,
    source_node: any,
    specifier: string,
): void {
    const resolved = url_resolve(base, specifier);
    if (!resolved || !is_internal(url_state, resolved)) return;
    replacements.push({
        start: source_node.start + 1,
        end: source_node.end - 1,
        replacement: get_local_path(url_state, resolved),
    });
}

function rewrite_js_regex(js: string, base: URL, url_state: url_state): string {
    let result = js.replace(
        /(import\s+.*?\s+from\s+['"])(.*?)(['"])/g,
        (match, prefix: string, spec: string, suffix: string) => {
            const resolved = url_resolve(base, spec);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return prefix + get_local_path(url_state, resolved) + suffix;
        },
    );
    result = result.replace(
        /(export\s+.*?\s+from\s+['"])(.*?)(['"])/g,
        (match, prefix: string, spec: string, suffix: string) => {
            const resolved = url_resolve(base, spec);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return prefix + get_local_path(url_state, resolved) + suffix;
        },
    );
    result = result.replace(
        /import\(\s*['"](.*?)['"]\s*\)/g,
        (match, spec: string) => {
            const resolved = url_resolve(base, spec);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return `import('${get_local_path(url_state, resolved)}')`;
        },
    );
    return result;
}
