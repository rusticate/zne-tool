import { ensureDir } from "@std/fs/ensure-dir";
import { dirname, join, extname, basename } from "@std/path";
import { contentType as get_media_type } from "@std/media-types";
import { extension as mime_extension } from "mime-types";
import { consola } from "consola";
import * as fileType from "file-type";
import xxhash_init from "xxhash-wasm";

export interface store_state {
    output_dir: string;
    saved_paths: Set<string>;
    hasher: any | null;
}

/**
 * @param output_dir - the directory to save files into
 */
export function store_create(output_dir: string): store_state {
    return { output_dir, saved_paths: new Set(), hasher: null };
}

/**
 * @param store - the store state
 */
export async function store_init(store: store_state): Promise<void> {
    await ensureDir(store.output_dir);
    try {
        store.hasher = await xxhash_init();
    } catch {
        consola.debug("xxhash-wasm init failed, content hashing disabled");
    }
}

/**
 * @param store - the store state
 * @param local_path - the relative path within the output dir
 * @param content - the file content to save
 */
export async function save_to_path(
    store: store_state,
    local_path: string,
    content: string | Uint8Array,
): Promise<void> {
    const full = join(store.output_dir, local_path);
    await ensureDir(dirname(full));
    try {
        if (typeof content === "string")
            await Deno.writeTextFile(full, content);
        else await Deno.writeFile(full, content);
    } catch (err) {
        if (err.message.includes("Is a directory")) {
            const parent = dirname(full);
            const base = basename(full);
            const new_path = join(parent, `${base}.html`);
            if (typeof content === "string")
                await Deno.writeTextFile(new_path, content);
            else await Deno.writeFile(new_path, content);
        } else {
            throw err;
        }
    }
    store.saved_paths.add(local_path);
}

/**
 * @param store - the store state
 * @param url - the url to derive the local path from
 * @param content - the file content to save
 * @param mime - optional mime type for extension guessing
 */
export async function save_url(
    store: store_state,
    url: URL,
    content: string | Uint8Array,
    mime?: string,
): Promise<string> {
    let pathname = url.pathname;
    if (pathname === "/" || pathname === "") pathname = "/index.html";
    if (!extname(pathname)) {
        if (mime) {
            const ext = mime_extension(mime) ?? get_media_type(mime);
            pathname = ext ? `${pathname}.${ext}` : `${pathname}/index.html`;
        } else {
            pathname += "/index.html";
        }
    }
    const local_path = pathname.startsWith("/") ? pathname.slice(1) : pathname;
    await save_to_path(store, local_path, content);
    return local_path;
}

/**
 * @param store - the store state
 * @param data - the buffer to hash
 */
export async function hash_content(
    store: store_state,
    data: Uint8Array,
): Promise<string | null> {
    if (!store.hasher) return null;
    try {
        return store.hasher.h32(data).toString(16).padStart(8, "0");
    } catch {
        return null;
    }
}

/**
 * @param data - the buffer to detect the mime type of
 */
export async function detect_mime(data: Uint8Array): Promise<string | null> {
    try {
        const ft = await fileType.default.fileTypeFromBuffer(data);
        return ft?.mime ?? null;
    } catch {
        return null;
    }
}

/**
 * @param store - the store state
 * @param local_path - the path to check
 */
export function store_has(store: store_state, local_path: string): boolean {
    return store.saved_paths.has(local_path);
}
