import * as robotsParser from "robots-parser";
import { consola } from "consola";

const USER_AGENT = "ZNECloner";

export interface robots_state {
    robots: ReturnType<typeof robotsParser> | null;
    crawl_delay: number;
}

export function robots_create(): robots_state {
    return { robots: null, crawl_delay: 0 };
}

/**
 * @param base - the base url to fetch robots.txt from
 */
export async function fetch_robots(base: URL): Promise<robots_state> {
    const state: robots_state = { robots: null, crawl_delay: 0 };
    const robots_url = new URL("/robots.txt", base);
    try {
        const resp = await fetch(robots_url.href);
        if (!resp.ok) return state;
        const text = await resp.text();
        state.robots = robotsParser.default(robots_url.href, text);
        const delay = state.robots.getCrawlDelay(USER_AGENT);
        if (typeof delay === "number" && delay > 0) {
            state.crawl_delay = delay * 1000;
        }
        consola.info(`robots.txt loaded — crawl delay: ${state.crawl_delay}ms`);
    } catch {
        consola.warn("Could not fetch robots.txt — assuming all allowed");
    }
    return state;
}

/**
 * @param state - the robots state
 * @param url - the url to check
 */
export function is_allowed(state: robots_state, url: string): boolean {
    if (!state.robots) return true;
    return state.robots.isAllowed(url, USER_AGENT) ?? true;
}

/**
 * @param state - the robots state
 */
export function get_crawl_delay(state: robots_state): number {
    return state.crawl_delay;
}

/**
 * @param state - the robots state
 */
export function get_sitemaps(state: robots_state): string[] {
    if (!state.robots) return [];
    return (state.robots as any)?.getSitemaps?.() ?? [];
}
