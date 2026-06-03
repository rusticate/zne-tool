import {
    parse as parse_css,
    generate as generate_css,
    walk,
    type CssNode,
} from "css-tree";
import postcss from "postcss";
import { consola } from "consola";
import type { url_state } from "./url.ts";
import { url_resolve, is_internal, get_local_path } from "./url.ts";

/**
 * @param css - the css string to rewrite
 * @param base - the base url for resolving relative urls
 * @param url_state - the url state for path mapping
 */
export function rewrite_css(
    css: string,
    base: URL,
    url_state: url_state,
): string {
    let result = rewrite_css_tree(css, base, url_state);
    result = rewrite_imports(result, base, url_state);
    return result;
}

function rewrite_css_tree(
    css: string,
    base: URL,
    url_state: url_state,
): string {
    try {
        const ast = parse_css(css, {
            parseAtrulePrelude: true,
            parseRulePrelude: true,
            parseValue: true,
        });

        walk(ast, {
            visit: "Url",
            enter(node: CssNode) {
                if (node.type !== "Url") return;
                const vn = node.value;
                const raw =
                    vn.type === "String"
                        ? vn.value
                        : vn.type === "Raw"
                          ? vn.value
                          : null;
                if (!raw) return;
                if (
                    raw.startsWith("data:") ||
                    raw.startsWith("blob:") ||
                    raw.startsWith("#")
                )
                    return;
                const resolved = url_resolve(base, raw);
                if (!resolved || !is_internal(url_state, resolved)) return;
                (node as any).value = {
                    type: "String",
                    value: get_local_path(url_state, resolved),
                };
            },
        });

        return generate_css(ast);
    } catch (err) {
        consola.debug(
            `css-tree parse failed, falling back to regex: ${(err as Error).message}`,
        );
        return rewrite_css_regex(css, base, url_state);
    }
}

/**
 * @param css - the css string to rewrite
 * @param base - the base url for resolving relative urls
 * @param url_state - the url state for path mapping
 */
export async function rewrite_css_postcss(
    css: string,
    base: URL,
    url_state: url_state,
): Promise<string> {
    const result = await postcss([
        {
            postcssPlugin: "zne-url-rewrite",
            Declaration(decl) {
                decl.value = rewrite_urls_in_value(decl.value, base, url_state);
            },
            AtRule(atRule) {
                if (atRule.params) {
                    atRule.params = rewrite_urls_in_value(
                        atRule.params,
                        base,
                        url_state,
                    );
                }
            },
        },
    ]).process(css, { from: undefined });
    return result.css;
}

function rewrite_css_regex(
    css: string,
    base: URL,
    url_state: url_state,
): string {
    return css.replace(
        /url\(\s*['"]?(.*?)['"]?\s*\)/gi,
        (match, url_path: string) => {
            const resolved = url_resolve(base, url_path);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return `url('${get_local_path(url_state, resolved)}')`;
        },
    );
}

function rewrite_imports(css: string, base: URL, url_state: url_state): string {
    return css.replace(
        /@import\s+(?:url\(\s*['"]?(.*?)['"]?\s*\)|['"](.*?)['"])/gi,
        (match, p1?: string, p2?: string) => {
            const url_path = p1 ?? p2;
            if (!url_path) return match;
            const resolved = url_resolve(base, url_path);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return `@import url('${get_local_path(url_state, resolved)}')`;
        },
    );
}

function rewrite_urls_in_value(
    value: string,
    base: URL,
    url_state: url_state,
): string {
    return value.replace(
        /url\(\s*['"]?(.*?)['"]?\s*\)/gi,
        (match, url_path: string) => {
            const resolved = url_resolve(base, url_path);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return `url('${get_local_path(url_state, resolved)}')`;
        },
    );
}
