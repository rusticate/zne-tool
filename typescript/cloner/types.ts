export type resource_type =
    | "html"
    | "css"
    | "javascript"
    | "image"
    | "font"
    | "video"
    | "audio"
    | "document"
    | "other";

export type renderer_mode = "static" | "browser";

export interface cloner_options {
    url: string;
    output: string;
    depth: number;
    concurrency: number;
    delay: number;
    respect_robots: boolean;
    filter_patterns: string[];
    verbose: boolean;
    user_agent: string;
    renderer: renderer_mode;
    browser_wait: number;
}

export interface cloner_result {
    pages: number;
    assets: number;
    errors: cloner_error[];
    duration: number;
    output_path: string;
}

export interface cloner_error {
    url: string;
    message: string;
    code?: string;
}

export interface resource {
    url: URL;
    type: resource_type;
    depth: number;
    parent_url?: string;
}
