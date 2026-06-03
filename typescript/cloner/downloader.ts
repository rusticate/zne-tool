import PQueue from "p-queue";
import pRetry from "p-retry";
import ky, { type KyInstance } from "ky";
import { delay as async_delay } from "@std/async/delay";
import { consola } from "consola";

const USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:137.0) Gecko/20100101 Firefox/137.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:137.0) Gecko/20100101 Firefox/137.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:137.0) Gecko/20100101 Firefox/137.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 Edg/147.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15",
    "Mozilla/5.0 (Linux; Android 14; M2101K7BNY) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; RMX3085) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; V2318) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; 22081212UG) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; CPH2375) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; M2004J19C) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; Infinix X6832) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; TECNO KG5k) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; itel L6502) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 12; Nokia G11 Plus) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; moto g23) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; RMX3624) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36",
];

function random_ua(): string {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

export interface downloader_state {
    queue: PQueue;
    client: KyInstance;
    delay_ms: number;
}

export function downloader_create(
    concurrency: number,
    delay_ms: number,
): downloader_state {
    const queue = new PQueue({ concurrency });
    const client = ky.create({
        headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Sec-Ch-Ua":
                '"Chromium";v="148", "Not=A?Brand";v="99", "Google Chrome";v="148"',
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"Windows"',
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "same-origin",
            "Sec-Fetch-User": "?1",
            "Upgrade-Insecure-Requests": "1",
        },
        hooks: {
            beforeRequest: [
                (request: Request) => {
                    request.headers.set("User-Agent", random_ua());
                    try {
                        const url = new URL(request.url);
                        request.headers.set("Referer", `${url.origin}/`);
                    } catch {}
                },
            ],
        },
        followRedirects: true,
        timeout: 30_000,
        throwHttpErrors: false,
        retry: { limit: 0 },
    });
    return { queue, client, delay_ms };
}

export async function fetch_text(
    dl: downloader_state,
    url: URL,
): Promise<string | null> {
    return dl.queue
        .add(() =>
            pRetry(
                async () => {
                    await async_delay(dl.delay_ms);
                    const resp = await dl.client.get(url.href);
                    if (resp.status === 404) return null;
                    if (resp.status === 403)
                        consola.warn(`Blocked 403: ${url.href}`);
                    if (resp.status === 429)
                        consola.warn(`Rate limited 429: ${url.href}`);
                    if (resp.status >= 400)
                        throw new Error(`HTTP ${resp.status}`);
                    return await resp.text();
                },
                {
                    retries: 2,
                    onFailedAttempt: (e) => {
                        consola.warn(
                            `Fetch failed ${url.href}: ${e.message} (attempt ${e.attemptNumber}/${e.retriesLeft + e.attemptNumber})`,
                        );
                    },
                },
            ),
        )
        .catch((err: Error) => {
            consola.error(`Failed to fetch ${url.href}: ${err.message}`);
            return null;
        });
}

export async function fetch_buffer(
    dl: downloader_state,
    url: URL,
): Promise<Uint8Array | null> {
    return dl.queue
        .add(() =>
            pRetry(
                async () => {
                    await async_delay(dl.delay_ms);
                    const resp = await dl.client.get(url.href);
                    if (resp.status === 403)
                        consola.warn(`Blocked 403: ${url.href}`);
                    if (resp.status === 429)
                        consola.warn(`Rate limited 429: ${url.href}`);
                    if (resp.status >= 400)
                        throw new Error(`HTTP ${resp.status}`);
                    return new Uint8Array(await resp.arrayBuffer());
                },
                {
                    retries: 2,
                    onFailedAttempt: (e) => {
                        consola.warn(
                            `Fetch failed ${url.href}: ${e.message} (attempt ${e.attemptNumber}/${e.retriesLeft + e.attemptNumber})`,
                        );
                    },
                },
            ),
        )
        .catch((err: Error) => {
            consola.error(`Failed to fetch ${url.href}: ${err.message}`);
            return null;
        });
}

export async function downloader_on_idle(dl: downloader_state): Promise<void> {
    await dl.queue.onIdle();
}
