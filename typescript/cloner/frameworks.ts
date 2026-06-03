import type { resource_type } from "./types.ts";
import { url_resolve, classify_resource } from "./url.ts";

type addFn = (href: string | undefined, type: resource_type) => void;

const URL_KEYS = [
    "url",
    "image",
    "src",
    "href",
    "logo",
    "avatar",
    "thumbnail",
    "icon",
    "photo",
    "media",
    "banner",
    "poster",
    "cover",
    "picture",
    "background",
    "favicon",
    "og_image",
    "source",
];

interface framework_def {
    name: string;
    detect: RegExp;
    extract: (html: string, base: URL, add: addFn) => void;
    classify: (url: URL) => resource_type | null;
    proxy: (url: URL) => URL | null;
}

const frameworks: framework_def[] = [
    // ─── Meta-frameworks ───────────────────────────────────────────
    {
        name: "nextjs",
        detect: /__NEXT_DATA__/,
        extract: extract_nextjs,
        classify: classify_nextjs,
        proxy: proxy_nextjs,
    },
    {
        name: "nuxt",
        detect: /__NUXT__/,
        extract: extract_nuxt,
        classify: classify_nuxt,
        proxy: () => null,
    },
    {
        name: "gatsby",
        detect: /gatsby-chunk-mapping|__GATSBY/,
        extract: extract_gatsby,
        classify: classify_gatsby,
        proxy: () => null,
    },
    {
        name: "remix",
        detect: /__remixContext|__remixManifest/,
        extract: extract_remix,
        classify: classify_remix,
        proxy: () => null,
    },
    {
        name: "sveltekit",
        detect: /__sveltekit/,
        extract: extract_sveltekit,
        classify: classify_sveltekit,
        proxy: () => null,
    },
    {
        name: "astro",
        detect: /data-astro-transition|astro-island|_astro\//,
        extract: extract_astro,
        classify: classify_astro,
        proxy: () => null,
    },
    {
        name: "angular",
        detect: /ng-version|ng-app|angular[.-]/i,
        extract: extract_angular,
        classify: classify_angular,
        proxy: () => null,
    },
    {
        name: "vite",
        detect: /\/@vite\/client|\/@id\/|vite[.-]/i,
        extract: extract_vite,
        classify: classify_vite,
        proxy: () => null,
    },
    {
        name: "qwik",
        detect: /qwikloader|q:version|qwik[.-]/i,
        extract: extract_qwik,
        classify: classify_qwik,
        proxy: () => null,
    },
    {
        name: "htmx",
        detect: /hx-get|hx-post|hx-boost/,
        extract: extract_htmx,
        classify: () => null,
        proxy: () => null,
    },
    // ─── React-based ───────────────────────────────────────────────
    {
        name: "redwoodjs",
        detect: /__REDWOOD__|data-redwood/,
        extract: extract_redwoodjs,
        classify: classify_redwoodjs,
        proxy: () => null,
    },
    {
        name: "waku",
        detect: /__WAKU|waku[.-]/i,
        extract: extract_waku,
        classify: classify_waku,
        proxy: () => null,
    },
    {
        name: "docusaurus",
        detect: /docusaurus/i,
        extract: extract_docusaurus,
        classify: classify_docusaurus,
        proxy: () => null,
    },
    // ─── Vue-based ─────────────────────────────────────────────────
    {
        name: "gridsome",
        detect: /__GRIDSOME__/,
        extract: extract_gridsome,
        classify: classify_gridsome,
        proxy: () => null,
    },
    {
        name: "vitepress",
        detect: /VitePress|VPDoc|vp-doc/i,
        extract: extract_vitepress,
        classify: classify_vitepress,
        proxy: () => null,
    },
    {
        name: "nextra",
        detect: /nextra/i,
        extract: extract_nextra,
        classify: classify_nextra,
        proxy: () => null,
    },
    // ─── Solid-based ───────────────────────────────────────────────
    {
        name: "solidstart",
        detect: /solid-start|\/\*\s*@refresh\s*\*\//,
        extract: extract_solidstart,
        classify: classify_solidstart,
        proxy: () => null,
    },
    // ─── Deno-based ────────────────────────────────────────────────
    {
        name: "fresh",
        detect: /frsh_\/|data-fresh-island|_frsh\//,
        extract: extract_fresh,
        classify: classify_fresh,
        proxy: () => null,
    },
    // ─── Other JS frameworks ───────────────────────────────────────
    {
        name: "ember",
        detect: /ember-application|Ember\.Application|ember-view/i,
        extract: extract_ember,
        classify: classify_ember,
        proxy: () => null,
    },
    {
        name: "meteor",
        detect: /__meteor_runtime_config__/,
        extract: extract_meteor,
        classify: classify_meteor,
        proxy: () => null,
    },
    {
        name: "preact",
        detect: /__PREELEMENTS__|preact[.-]/i,
        extract: extract_preact,
        classify: classify_preact,
        proxy: () => null,
    },
    {
        name: "alpine",
        detect: /\sx-data\s*=|\sx-show\s*=|\sx-bind\s*=/,
        extract: extract_alpine,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "stimulus",
        detect: /data-controller\s*=|data-action\s*=|stimulus/i,
        extract: extract_stimulus,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "turbo",
        detect: /data-turbo|data-turbolinks|turbolinks/i,
        extract: extract_turbo,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "docsify",
        detect: /docsify/i,
        extract: extract_docsify,
        classify: () => null,
        proxy: () => null,
    },
    // ─── SSR / Backend frameworks ──────────────────────────────────
    {
        name: "phoenix",
        detect: /phx-|phx_click|Phoenix\.LiveView|data-phx/i,
        extract: extract_phoenix,
        classify: classify_phoenix,
        proxy: () => null,
    },
    {
        name: "django",
        detect: /csrfmiddlewaretoken|django/i,
        extract: extract_django,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "laravel",
        detect: /csrf-token.*laravel|laravel[.-]/i,
        extract: extract_laravel,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "symfony",
        detect: /Symfony|symfony[.-]|_profiler|sf-toolbar/i,
        extract: extract_symfony,
        classify: classify_symfony,
        proxy: () => null,
    },
    // ─── Static site generators ────────────────────────────────────
    {
        name: "hugo",
        detect: /hugo[.-]|Hugo/i,
        extract: extract_hugo,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "jekyll",
        detect: /jekyll/i,
        extract: extract_jekyll,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "eleventy",
        detect: /eleventy|11ty/i,
        extract: extract_eleventy,
        classify: () => null,
        proxy: () => null,
    },
    // ─── CMS platforms ─────────────────────────────────────────────
    {
        name: "wordpress",
        detect: /wp-content|wp-includes|wordpress/i,
        extract: extract_wordpress,
        classify: classify_wordpress,
        proxy: () => null,
    },
    {
        name: "drupal",
        detect: /Drupal\.settings|drupal[.-]/i,
        extract: extract_drupal,
        classify: classify_drupal,
        proxy: () => null,
    },
    // ─── Build tools (as frameworks) ───────────────────────────────
    {
        name: "parcel",
        detect: /parcel[.-]/i,
        extract: extract_parcel,
        classify: classify_parcel,
        proxy: () => null,
    },
    {
        name: "webpack",
        detect: /webpack|__webpack_require__/i,
        extract: extract_webpack,
        classify: classify_webpack,
        proxy: () => null,
    },
    // ─── Web components ────────────────────────────────────────────
    {
        name: "stencil",
        detect: /stencil[.-]|\/stencil\//i,
        extract: extract_stencil,
        classify: classify_stencil,
        proxy: () => null,
    },
    {
        name: "lit",
        detect: /lit-element|lit-html|shoelace/i,
        extract: extract_lit,
        classify: () => null,
        proxy: () => null,
    },
    {
        name: "marko",
        detect: /data-marko|marko[.-]/i,
        extract: extract_marko,
        classify: classify_marko,
        proxy: () => null,
    },
];

// ─── Public API ────────────────────────────────────────────────────────

export function extract_framework_data(
    html: string,
    base: URL,
    add: addFn,
): void {
    for (const fw of frameworks) {
        if (fw.detect.test(html)) {
            fw.extract(html, base, add);
        }
    }
}

export function classify_framework_url(url: URL): resource_type | null {
    for (const fw of frameworks) {
        const result = fw.classify(url);
        if (result !== null) return result;
    }
    return null;
}

export function resolve_framework_proxy(url: URL): URL | null {
    for (const fw of frameworks) {
        const resolved = fw.proxy(url);
        if (resolved !== null) return resolved;
    }
    return null;
}

export function crawl_json_urls(
    obj: unknown,
    base: URL,
    add: addFn,
    depth: number = 3,
): void {
    if (depth <= 0 || !obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
        for (const item of obj) crawl_json_urls(item, base, add, depth - 1);
        return;
    }
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof val === "string" && val.length > 0) {
            const lower = key.toLowerCase();
            for (const pattern of URL_KEYS) {
                if (lower.includes(pattern)) {
                    const resolved = url_resolve(base, val);
                    if (
                        resolved &&
                        (resolved.protocol === "http:" ||
                            resolved.protocol === "https:")
                    ) {
                        add(val, classify_resource(resolved));
                    }
                    break;
                }
            }
        }
        if (val && typeof val === "object") {
            crawl_json_urls(val, base, add, depth - 1);
        }
    }
}

// ─── Helpers ───────────────────────────────────────────────────────────

function extract_script_json(html: string, id: string): any | null {
    const m = html.match(
        new RegExp(
            `<script\\s+[^>]*id\\s*=\\s*["']${id}["'][^>]*>\\s*([\\s\\S]*?)\\s*</script>`,
        ),
    );
    if (!m) return null;
    try {
        return JSON.parse(m[1]);
    } catch {
        return null;
    }
}

function extract_inline_json(html: string, var_name: string): any | null {
    const m = html.match(
        new RegExp(
            `(?:var|let|const)\\s+${var_name}\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;?\\s*</script>`,
        ),
    );
    if (!m) return null;
    try {
        return JSON.parse(m[1]);
    } catch {
        return null;
    }
}

function extract_meta_generator(html: string): string | null {
    const m = html.match(
        /<meta\s+name\s*=\s*["']generator["']\s+content\s*=\s*["']([^"']+)["']/i,
    );
    if (m) return m[1];
    const m2 = html.match(
        /<meta\s+content\s*=\s*["']([^"']+)["']\s+name\s*=\s*["']generator["']/i,
    );
    return m2 ? m2[1] : null;
}

// ─── Next.js ────────────────────────────────────────────────────────────

function extract_nextjs(html: string, base: URL, add: addFn): void {
    const data = extract_script_json(html, "__NEXT_DATA__");
    if (!data) return;
    const buildId = data.buildId;
    if (typeof buildId === "string") {
        add(`/_next/static/${buildId}/_buildManifest.js`, "javascript");
        add(`/_next/static/${buildId}/_ssgManifest.js`, "javascript");
    }
    if (typeof data.page === "string") {
        const resolved = url_resolve(base, data.page);
        if (resolved) add(data.page, "html");
    }
    if (data.props?.pageProps) {
        crawl_json_urls(data.props.pageProps, base, add);
    }
}

function classify_nextjs(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/_next/data/")) return "document";
    if (p.startsWith("/_next/image")) return "image";
    if (p.startsWith("/_next/static/")) return "other";
    return null;
}

function proxy_nextjs(url: URL): URL | null {
    if (!url.pathname.startsWith("/_next/image")) return null;
    const source = url.searchParams.get("url");
    if (!source) return null;
    try {
        return new URL(source);
    } catch {
        return null;
    }
}

// ─── Nuxt ──────────────────────────────────────────────────────────────

function extract_nuxt(html: string, base: URL, add: addFn): void {
    const data = extract_script_json(html, "__NUXT_DATA__");
    if (data?.data) {
        crawl_json_urls(data.data, base, add);
    }
    const nuxt = extract_inline_json(html, "__NUXT__");
    if (nuxt?.data) {
        crawl_json_urls(nuxt.data, base, add);
    }
    const payload_match = html.match(
        /<link[^>]+href\s*=\s*["']([^"']*\/_payload\.json)["']/,
    );
    if (payload_match) add(payload_match[1], "document");
}

function classify_nuxt(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/_nuxt/")) return "other";
    if (p.startsWith("/api/_content/")) return "document";
    if (p.endsWith("/_payload.json")) return "document";
    return null;
}

// ─── Gatsby ─────────────────────────────────────────────────────────────

function extract_gatsby(html: string, base: URL, add: addFn): void {
    const chunk_map = extract_script_json(html, "gatsby-chunk-mapping");
    if (chunk_map && Array.isArray(chunk_map)) {
        for (const entry of chunk_map) {
            if (entry.componentChunkName && entry.scripts) {
                for (const script of entry.scripts) {
                    add(script, "javascript");
                }
            }
        }
    }
    const path_match = html.match(
        /<link[^>]+href\s*=\s*["']([^"']*\/page-data\/[^"']+)["']/,
    );
    if (path_match) add(path_match[1], "document");
    const gatsby_loader = html.match(/["']\/static\/[^"']+\.js["']/g);
    if (gatsby_loader) {
        for (const m of gatsby_loader) {
            const cleaned = m.replace(/["']/g, "");
            add(cleaned, "javascript");
        }
    }
}

function classify_gatsby(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/page-data/")) return "document";
    if (p.startsWith("/static/") && p.endsWith(".js")) return "javascript";
    return null;
}

// ─── Remix ──────────────────────────────────────────────────────────────

function extract_remix(html: string, base: URL, add: addFn): void {
    const ctx = extract_inline_json(html, "__remixContext");
    if (ctx?.manifest?.routes) {
        for (const [path, route] of Object.entries(
            ctx.manifest.routes as Record<string, any>,
        )) {
            if ((route as any)?.module)
                add((route as any).module, "javascript");
            if ((route as any)?.hasLoader) {
                const loader_path = path === "root" ? "/" : path;
                add(loader_path, "html");
            }
        }
    }
    const manifest = extract_inline_json(html, "__remixManifest");
    if (manifest?.routes) {
        for (const [, route] of Object.entries(
            manifest.routes as Record<string, any>,
        )) {
            if ((route as any)?.module)
                add((route as any).module, "javascript");
            if ((route as any)?.links) {
                for (const link of (route as any).links) {
                    if (link.href) add(link.href, "html");
                }
            }
        }
    }
}

function classify_remix(url: URL): resource_type | null {
    if (url.pathname.startsWith("/build/")) return "other";
    return null;
}

// ─── SvelteKit ─────────────────────────────────────────────────────────

function extract_sveltekit(html: string, base: URL, add: addFn): void {
    const m = html.match(/__sveltekit\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (!m) return;
    try {
        const data = JSON.parse(m[1]);
        if (data?.paths?.base) {
            const base_path = data.paths.base;
            add(`${base_path}/app.html`, "html");
        }
        if (data?.env?.PUBLIC_PREFIX) {
            crawl_json_urls(data, base, add);
        }
    } catch {
        /* */
    }
}

function classify_sveltekit(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/_app/")) return "other";
    if (p.startsWith("/_sveltekit/")) return "other";
    return null;
}

// ─── Astro ──────────────────────────────────────────────────────────────

function extract_astro(html: string, base: URL, add: addFn): void {
    const island_matches = html.matchAll(
        /<astro-island[^>]+(?:props|client:init-data)\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of island_matches) {
        try {
            const props = JSON.parse(decodeURIComponent(m[1]));
            crawl_json_urls(props, base, add);
        } catch {
            /* */
        }
    }
    const hoisted = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*(?:\/_astro\/|\/assets\/)[^"']+)["']/g,
    );
    for (const m of hoisted) add(m[1], "javascript");
}

function classify_astro(url: URL): resource_type | null {
    if (url.pathname.startsWith("/_astro/")) return "other";
    return null;
}

// ─── Angular ────────────────────────────────────────────────────────────

function extract_angular(html: string, base: URL, add: addFn): void {
    const config_match = html.match(
        /<link[^>]+href\s*=\s*["']([^"']*(?:\/(?:ngsw|assets|styles|scripts)\/)[^"']+)["']/g,
    );
    if (config_match) {
        for (const m of config_match) {
            const href = m.match(/href\s*=\s*["']([^"']+)["']/);
            if (href) add(href[1], "other");
        }
    }
    const scripts = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*(?:polyfills|main|runtime|vendor|styles)[^"']*)\.js["']/g,
    );
    for (const m of scripts) add(m[1], "javascript");
}

function classify_angular(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.endsWith(".worker.js")) return "javascript";
    if (p.includes("/ngsw")) return "other";
    return null;
}

// ─── Vite ───────────────────────────────────────────────────────────────

function extract_vite(html: string, base: URL, add: addFn): void {
    const modules = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*(?:\/assets\/|\/@id\/|\/@vite\/)[^"']+)["']/g,
    );
    for (const m of modules) add(m[1], "javascript");
    const css_links = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css_links) add(m[1], "css");
}

function classify_vite(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/@vite/")) return "other";
    if (p.startsWith("/@id/")) return "other";
    if (p.startsWith("/assets/") && !extname(p)) return "other";
    return null;
}

// ─── Qwik ───────────────────────────────────────────────────────────────

function extract_qwik(html: string, base: URL, add: addFn): void {
    const symbols = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/build\/[^"']+)["']/g,
    );
    for (const m of symbols) add(m[1], "javascript");
    const qwik_events = html.matchAll(
        /(?:href|action)\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of qwik_events) {
        if (!m[1].startsWith("#") && !m[1].startsWith("javascript:")) {
            add(m[1], "html");
        }
    }
}

function classify_qwik(url: URL): resource_type | null {
    if (url.pathname.startsWith("/build/")) return "other";
    return null;
}

// ─── htmx ───────────────────────────────────────────────────────────────

function extract_htmx(html: string, base: URL, add: addFn): void {
    const attrs = ["hx-get", "hx-post", "hx-put", "hx-delete", "hx-patch"];
    for (const attr of attrs) {
        const matches = html.matchAll(
            new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, "g"),
        );
        for (const m of matches) add(m[1], "html");
    }
    const boosted = html.matchAll(
        /hx-boost\s*=\s*["']true["'][^>]*>[\s\S]*?<a[^>]+href\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of boosted) add(m[1], "html");
    const indicators = html.matchAll(/hx-indicator\s*=\s*["']([^"']+)["']/g);
    for (const m of indicators) add(m[1], "other");
}

// ─── RedwoodJS ──────────────────────────────────────────────────────────

function extract_redwoodjs(html: string, base: URL, add: addFn): void {
    const data = extract_script_json(html, "__REDWOOD__");
    if (data) {
        crawl_json_urls(data, base, add);
    }
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
}

function classify_redwoodjs(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    if (url.pathname.startsWith("/.redwood/")) return "other";
    return null;
}

// ─── Waku ───────────────────────────────────────────────────────────────

function extract_waku(html: string, base: URL, add: addFn): void {
    const data = extract_inline_json(html, "__WAKU");
    if (data) {
        crawl_json_urls(data, base, add);
    }
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const rsc = html.matchAll(/<link[^>]+href\s*=\s*["']([^"']*\.rsc["'])/g);
    for (const m of rsc) add(m[1], "document");
}

function classify_waku(url: URL): resource_type | null {
    if (url.pathname.endsWith(".rsc")) return "document";
    if (url.pathname.startsWith("/assets/")) return "other";
    return null;
}

// ─── Docusaurus ──────────────────────────────────────────────────────────

function extract_docusaurus(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
    const docs = html.matchAll(
        /<a[^>]+href\s*=\s*["']([^"']*\/docs\/[^"']+)["']/g,
    );
    for (const m of docs) add(m[1], "html");
}

function classify_docusaurus(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    return null;
}

// ─── Gridsome ───────────────────────────────────────────────────────────

function extract_gridsome(html: string, base: URL, add: addFn): void {
    const data = extract_script_json(html, "__GRIDSOME__");
    if (data) {
        if (data.data) crawl_json_urls(data.data, base, add);
        if (data.chunks && Array.isArray(data.chunks)) {
            for (const chunk of data.chunks) {
                if (typeof chunk === "string") add(chunk, "javascript");
            }
        }
    }
    const page_data = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/page-data\/[^"']+)["']/g,
    );
    for (const m of page_data) add(m[1], "document");
}

function classify_gridsome(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    if (url.pathname.startsWith("/page-data/")) return "document";
    return null;
}

// ─── VitePress ──────────────────────────────────────────────────────────

function extract_vitepress(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
    const nav = html.matchAll(
        /<a[^>]+href\s*=\s*["']([^"']+(?:\/guide\/|\/config\/|\/api\/)[^"']+)["']/g,
    );
    for (const m of nav) add(m[1], "html");
}

function classify_vitepress(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    return null;
}

// ─── Nextra ──────────────────────────────────────────────────────────────

function extract_nextra(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/_next\/static\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const docs = html.matchAll(
        /<a[^>]+href\s*=\s*["']([^"']*\/docs\/[^"']+)["']/g,
    );
    for (const m of docs) add(m[1], "html");
}

function classify_nextra(url: URL): resource_type | null {
    if (url.pathname.startsWith("/_next/static/")) return "other";
    return null;
}

// ─── SolidStart ─────────────────────────────────────────────────────────

function extract_solidstart(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_solidstart(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    if (url.pathname.startsWith("/.solid/")) return "other";
    return null;
}

// ─── Fresh (Deno) ──────────────────────────────────────────────────────

function extract_fresh(html: string, base: URL, add: addFn): void {
    const islands = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*frsh_\/[^"']+)["']/g,
    );
    for (const m of islands) add(m[1], "javascript");
    const fresh_assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/_frsh\/[^"']+)["']/g,
    );
    for (const m of fresh_assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*frsh_[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_fresh(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/_frsh/")) return "other";
    if (p.includes("frsh_")) return "other";
    return null;
}

// ─── Ember.js ────────────────────────────────────────────────────────────

function extract_ember(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
    const ember_modules = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/ember[^"']+)["']/g,
    );
    for (const m of ember_modules) add(m[1], "javascript");
}

function classify_ember(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    return null;
}

// ─── Meteor ──────────────────────────────────────────────────────────────

function extract_meteor(html: string, base: URL, add: addFn): void {
    const config = extract_inline_json(html, "__meteor_runtime_config__");
    if (config) {
        crawl_json_urls(config, base, add);
    }
    const packages = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/packages\/[^"']+)["']/g,
    );
    for (const m of packages) add(m[1], "javascript");
    const merged = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/merged\/[^"']+)["']/g,
    );
    for (const m of merged) add(m[1], "javascript");
}

function classify_meteor(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/packages/")) return "other";
    if (p.startsWith("/merged/")) return "other";
    if (p.startsWith("/cordova/")) return "other";
    return null;
}

// ─── Preact ──────────────────────────────────────────────────────────────

function extract_preact(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const bundle = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/bundle\.[^"']+)["']/g,
    );
    for (const m of bundle) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_preact(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    if (url.pathname.startsWith("/bundle.")) return "other";
    return null;
}

// ─── Alpine.js ───────────────────────────────────────────────────────────

function extract_alpine(html: string, base: URL, add: addFn): void {
    const x_urls = html.matchAll(
        /(?:x-bind:href|x-show|x-text|x-html|x-attr)\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of x_urls) {
        if (!m[1].startsWith("{") && !m[1].startsWith("(")) {
            add(m[1], "html");
        }
    }
}

// ─── Stimulus ────────────────────────────────────────────────────────────

function extract_stimulus(html: string, base: URL, add: addFn): void {
    const controllers = html.matchAll(
        /data-controller\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of controllers) {
        const names = m[1].split(/\s+/);
        for (const name of names) {
            add(`/controllers/${name}_controller.js`, "javascript");
        }
    }
    const actions = html.matchAll(/data-action\s*=\s*["']([^"']+)["']/g);
    for (const m of actions) {
        const parts = m[1].split(/\s+/);
        for (const part of parts) {
            const controller = part.split("->")[0];
            if (controller) {
                add(`/controllers/${controller}_controller.js`, "javascript");
            }
        }
    }
}

// ─── Turbo / Turbolinks ─────────────────────────────────────────────────

function extract_turbo(html: string, base: URL, add: addFn): void {
    const turbo_frames = html.matchAll(
        /<turbo-frame[^>]+src\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of turbo_frames) add(m[1], "html");
    const turbo_prefetch = html.matchAll(
        /data-turbo-prefetch[^>]*>[\s\S]*?<a[^>]+href\s*=\s*["']([^"']+)["']/g,
    );
    for (const m of turbo_prefetch) add(m[1], "html");
}

// ─── Docsify ─────────────────────────────────────────────────────────────

function extract_docsify(html: string, base: URL, add: addFn): void {
    const config = html.match(
        /window\.\$docsify\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
    );
    if (config) {
        try {
            const data = JSON.parse(config[1]);
            if (data.loadSidebar) add(data.loadSidebar, "html");
            if (data.loadNavbar) add(data.loadNavbar, "html");
            if (data.homepage) add(data.homepage, "html");
            if (data.notFoundPage) add(data.notFoundPage, "html");
            if (data.name) add(`/_media/${data.name}.md`, "document");
        } catch {
            /* */
        }
    }
    const sidebar = html.match(
        /<link[^>]+href\s*=\s*["']([^"']*_sidebar\.md)["']/,
    );
    if (sidebar) add(sidebar[1], "document");
    const navbar = html.match(
        /<link[^>]+href\s*=\s*["']([^"']*_navbar\.md)["']/,
    );
    if (navbar) add(navbar[1], "document");
}

// ─── Phoenix / Phoenix LiveView ──────────────────────────────────────────

function extract_phoenix(html: string, base: URL, add: addFn): void {
    const live_view = html.matchAll(/data-phx-[a-z]+\s*=\s*["']([^"']+)["']/g);
    for (const m of live_view) {
        if (m[1].startsWith("/")) add(m[1], "html");
    }
    const csrf = html.match(
        /<input[^>]+name\s*=\s*["']_csrf_token["'][^>]+value\s*=\s*["']([^"']+)["']/,
    );
    if (csrf) {
        add("/live/socket", "html");
    }
    const js_assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/js\/[^"']+)["']/g,
    );
    for (const m of js_assets) add(m[1], "javascript");
    const css_assets = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/css\/[^"']+\.css)["']/g,
    );
    for (const m of css_assets) add(m[1], "css");
}

function classify_phoenix(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/js/")) return "javascript";
    if (p.startsWith("/css/")) return "css";
    if (p.startsWith("/phoenix/")) return "other";
    if (p.startsWith("/live/")) return "document";
    return null;
}

// ─── Django ──────────────────────────────────────────────────────────────

function extract_django(html: string, base: URL, add: addFn): void {
    const static_files = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/static\/[^"']+)["']/g,
    );
    for (const m of static_files) add(m[1], "other");
    const media_files = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/media\/[^"']+)["']/g,
    );
    for (const m of media_files) add(m[1], "other");
}

// ─── Laravel ─────────────────────────────────────────────────────────────

function extract_laravel(html: string, base: URL, add: addFn): void {
    const js_assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/js\/[^"']+)["']/g,
    );
    for (const m of js_assets) add(m[1], "javascript");
    const css_assets = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/css\/[^"']+\.css)["']/g,
    );
    for (const m of css_assets) add(m[1], "css");
    const mix = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/mix\.[^"']+)["']/g,
    );
    for (const m of mix) add(m[1], "other");
    const vite_laravel = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/build\/[^"']+)["']/g,
    );
    for (const m of vite_laravel) add(m[1], "other");
}

// ─── Symfony ─────────────────────────────────────────────────────────────

function extract_symfony(html: string, base: URL, add: addFn): void {
    const profiler = html.matchAll(
        /<a[^>]+href\s*=\s*["']([^"']*\/_profiler\/[^"']+)["']/g,
    );
    for (const m of profiler) add(m[1], "html");
    const toolbar = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/_sf_toolbar[^"']+)["']/g,
    );
    for (const m of toolbar) add(m[1], "css");
    const assets = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "other");
}

function classify_symfony(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/_profiler/")) return "document";
    if (p.startsWith("/_sf_toolbar")) return "other";
    if (p.startsWith("/assets/")) return "other";
    return null;
}

// ─── Hugo ────────────────────────────────────────────────────────────────

function extract_hugo(html: string, base: URL, add: addFn): void {
    const gen = extract_meta_generator(html);
    if (gen && /hugo/i.test(gen)) {
        const pages = html.matchAll(
            /<a[^>]+href\s*=\s*["']([^"']+(?:\/posts\/|\/blog\/|\/docs\/|\/categories\/|\/tags\/)[^"']*)["']/g,
        );
        for (const m of pages) add(m[1], "html");
    }
    const hugo_css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/css\/[^"']+\.css)["']/g,
    );
    for (const m of hugo_css) add(m[1], "css");
    const hugo_js = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/js\/[^"']+)["']/g,
    );
    for (const m of hugo_js) add(m[1], "javascript");
}

// ─── Jekyll ──────────────────────────────────────────────────────────────

function extract_jekyll(html: string, base: URL, add: addFn): void {
    const gen = extract_meta_generator(html);
    if (gen && /jekyll/i.test(gen)) {
        const pages = html.matchAll(
            /<a[^>]+href\s*=\s*["']([^"']+(?:\/posts\/|\/blog\/|\/docs\/|\/categories\/|\/tags\/)[^"']*)["']/g,
        );
        for (const m of pages) add(m[1], "html");
    }
    const assets = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "other");
}

// ─── Eleventy (11ty) ────────────────────────────────────────────────────

function extract_eleventy(html: string, base: URL, add: addFn): void {
    const gen = extract_meta_generator(html);
    if (gen && /eleventy|11ty/i.test(gen)) {
        const pages = html.matchAll(
            /<a[^>]+href\s*=\s*["']([^"']+(?:\/posts\/|\/blog\/|\/docs\/)[^"']*)["']/g,
        );
        for (const m of pages) add(m[1], "html");
    }
}

// ─── WordPress ───────────────────────────────────────────────────────────

function extract_wordpress(html: string, base: URL, add: addFn): void {
    const wp_content = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/wp-content\/[^"']+)["']/g,
    );
    for (const m of wp_content) add(m[1], "other");
    const wp_includes = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/wp-includes\/[^"']+)["']/g,
    );
    for (const m of wp_includes) add(m[1], "other");
    const wp_json = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/wp-json\/[^"']+)["']/g,
    );
    for (const m of wp_json) add(m[1], "document");
    const rest_api = html.match(
        /<link[^>]+rel\s*=\s*["']https:\/\/api\.w\.org\/["'][^>]+href\s*=\s*["']([^"']+)["']/,
    );
    if (rest_api) add(rest_api[1], "document");
}

function classify_wordpress(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/wp-content/")) return "other";
    if (p.startsWith("/wp-includes/")) return "other";
    if (p.startsWith("/wp-json/")) return "document";
    if (p.startsWith("/wp-admin/")) return "other";
    return null;
}

// ─── Drupal ──────────────────────────────────────────────────────────────

function extract_drupal(html: string, base: URL, add: addFn): void {
    const modules = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/modules\/[^"']+)["']/g,
    );
    for (const m of modules) add(m[1], "other");
    const themes = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/themes\/[^"']+)["']/g,
    );
    for (const m of themes) add(m[1], "other");
    const sites = html.matchAll(
        /(?:src|href)\s*=\s*["']([^"']*\/sites\/[^"']+)["']/g,
    );
    for (const m of sites) add(m[1], "other");
    const settings = extract_inline_json(html, "drupalSettings");
    if (settings) {
        crawl_json_urls(settings, base, add);
    }
}

function classify_drupal(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/modules/")) return "other";
    if (p.startsWith("/themes/")) return "other";
    if (p.startsWith("/sites/")) return "other";
    if (p.startsWith("/core/")) return "other";
    return null;
}

// ─── Parcel ──────────────────────────────────────────────────────────────

function extract_parcel(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/dist\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/dist\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_parcel(url: URL): resource_type | null {
    if (url.pathname.startsWith("/dist/")) return "other";
    return null;
}

// ─── Webpack ─────────────────────────────────────────────────────────────

function extract_webpack(html: string, base: URL, add: addFn): void {
    const chunks = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*(?:chunk|bundle|vendor|main|app|runtime)[^"']*\.js)["']/g,
    );
    for (const m of chunks) add(m[1], "javascript");
    const css_chunks = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*(?:chunk|bundle|vendor|main|app)[^"']*\.css)["']/g,
    );
    for (const m of css_chunks) add(m[1], "css");
}

function classify_webpack(url: URL): resource_type | null {
    const p = url.pathname;
    if (p.startsWith("/static/js/")) return "javascript";
    if (p.startsWith("/static/css/")) return "css";
    if (p.startsWith("/static/")) return "other";
    return null;
}

// ─── Stencil ─────────────────────────────────────────────────────────────

function extract_stencil(html: string, base: URL, add: addFn): void {
    const build = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/build\/[^"']+)["']/g,
    );
    for (const m of build) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/build\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_stencil(url: URL): resource_type | null {
    if (url.pathname.startsWith("/build/")) return "other";
    return null;
}

// ─── Lit ─────────────────────────────────────────────────────────────────

function extract_lit(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
    const shoelace = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/shoelace\/[^"']+)["']/g,
    );
    for (const m of shoelace) add(m[1], "javascript");
}

// ─── Marko ───────────────────────────────────────────────────────────────

function extract_marko(html: string, base: URL, add: addFn): void {
    const assets = html.matchAll(
        /<script[^>]+src\s*=\s*["']([^"']*\/assets\/[^"']+)["']/g,
    );
    for (const m of assets) add(m[1], "javascript");
    const css = html.matchAll(
        /<link[^>]+href\s*=\s*["']([^"']*\/assets\/[^"']+\.css)["']/g,
    );
    for (const m of css) add(m[1], "css");
}

function classify_marko(url: URL): resource_type | null {
    if (url.pathname.startsWith("/assets/")) return "other";
    if (url.pathname.startsWith("/.marko/")) return "other";
    return null;
}

import { extname } from "@std/path";
