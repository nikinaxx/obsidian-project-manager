// Fake "obsidian" module. The real package has types only, so scripts/test.mjs bundles
// this file in its place. Just enough for src/tasks.ts, src/order.ts and src/settings.ts.

export class TAbstractFile {
    constructor(public path: string)
    {}
}

export class TFolder extends TAbstractFile {
    get name(): string
    {
        return this.path.slice(this.path.lastIndexOf("/") + 1);
    }
}

export class TFile extends TAbstractFile {
    get basename(): string
    {
        return this.path.slice(this.path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    }

    get parent(): TFolder
    {
        return new TFolder(this.path.slice(0, this.path.lastIndexOf("/")));
    }
}

/** Tags of the frontmatter only, with "#" like Obsidian's. */
export function getAllTags(cache: { frontmatter?: { tags?: string[]; }; }): string[]
{
    return (cache.frontmatter?.tags ?? []).map((tag) => "#" + tag);
}

/** Base classes used by src/settings.ts; the tests never construct them. */
export class PluginSettingTab {}
export class Setting {}
