# notes for `acdh-oeaw/cms`

Found while migrating this website from Keystatic to `@acdh-oeaw/cms@0.8.0` (Astro 7.5, prerendered
pages with a node server, `repo` media storage, 747 entries of which 490 are media). Tested with
filesystem storage and the development login. GitHub storage and GitHub login are not tested yet,
points about these come from reading the docs and the source.

## Status

| issue                                               | topic                                                                                                                                                                                               |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#143](https://github.com/acdh-oeaw/cms/issues/143) | links with partly formatted text are split                                                                                                                                                          |
| [#144](https://github.com/acdh-oeaw/cms/issues/144) | admin pages in the sitemap                                                                                                                                                                          |
| [#145](https://github.com/acdh-oeaw/cms/issues/145) | detect duplicate uploads                                                                                                                                                                            |
| [#146](https://github.com/acdh-oeaw/cms/issues/146) | search, filters, and sorting in the media library                                                                                                                                                   |
| [#147](https://github.com/acdh-oeaw/cms/issues/147) | smaller issues: deleting used files, "used in", upload limit, whitespace, tight lists, table alignment, import, aliases                                                                             |
| [#151](https://github.com/acdh-oeaw/cms/issues/151) | toolbar of rich text fields always wraps                                                                                                                                                            |
| existing issues                                     | #109 default values, #132 base path, #133 heading ids and custom components, #135 typographic quotes, #138 types of `fields.blocks()`, #139 cache warning, #140 media in the build, #141 link field |
| not reported                                        | separate commits for uploads (decided in #108), publishing needs `maintain` (documented, by design)                                                                                                 |

## Bugs

1. **Adjacent text nodes split links.** `RichText` renders the marks of each text node separately,
   so a link with one bold word becomes several adjacent `<a>`, which screen readers announce as
   separate links. The same happens with `<em>`, and others. Expected: one element per run of nodes
   with the same mark. _Workaround:_ `groupLinks` in `src/lib/rich-text.ts`.
2. **`validation: [v.minLength(1)]` does not type-check on `fields.blocks()`** (it is inferred as
   `BlocksValue<never>`). It works on `fields.array()`. _Workaround:_ `minItems` in
   `src/cms/config.ts`.
3. **`/admin` ends up in the sitemap** with `@astrojs/sitemap`: `/admin`, `/admin/login`, and
   `/admin/media`. _Workaround:_ `filter` in `astro.config.ts`. Could be mentioned in the docs at
   least.
4. **Warning without a cache provider.** Builds, and the server, log "`cache.set()` was called but
   caching is not enabled", although a cache provider is optional.

## Sharp edges

1. **Stray spaces with `compressHTML: true`.** The Astro components have newlines inside of inline
   elements. This is fine with `"jsx"`, the default in Astro 7, but sites which keep the previous
   behaviour get `<strong> A </strong>RIADNE`, i.e. spaces in words, and before punctuation. Either
   write these components without whitespace, or document the requirement. This site now uses the
   default.
2. **Uploading the same file twice creates two entries,** without a hint. This is how our assets had
   been duplicated before: 823 files, of which only 490 were different, 1.28 of 1.92 GB. Comparing a
   hash on upload, and offering the existing file, would help a lot.
3. **The media library page has no search, filter, sorting, or pagination.** It renders all 490
   files. The image picker does have a search.
4. **Deleting a file which is in use** opens the normal dialog ("Delete this entry?"), which does
   not mention the usages, while unused entries do say "No other entries use it.". According to the
   docs, such files cannot be deleted, so the action should be disabled, or explain why.
5. **"Used in" comes before the form** on the page of a media entry. For an image with many usages,
   the fields are far down the page.
6. **The upload area does not mention the size limit** (20 MB by default). We have files of up to 37
   MB.
7. **Prerendered sites have no build-time image variants when there is also a server.** `<CmsImage>`
   only creates them with `static: true`. Otherwise every variant is created on request, and the
   original is fetched from GitHub. _Workaround:_ `src/components/media-image.astro` uses
   `astro:assets`.
8. **`write` access is not enough to publish** with `createGitHubRepositoryAuthorizer`, this needs
   `maintain` or `admin`. Reasonable, but different from Keystatic, where the same people could
   publish.
9. **Each upload is a commit on the default branch,** separate from the entry which uses it, and
   triggers a deployment. _Workaround:_ `[skip ci]` in the commit message.
10. **The config module cannot use import aliases,** because the CLI loads it directly.

## Missing features

1. **Custom components for built-in nodes, and marks, in `RichText`.** We need our own link
   (`download`, `aria-current`, trailing slashes) and headings. Without it, we have to transform the
   document first, see `src/lib/rich-text.ts`.
2. **Ids for headings.** Links to headings are supported, but `RichText` does not render the ids.
3. **Tight lists.** The text of list items is always wrapped in `<p>`.
4. **A field with alternatives,** like `conditional` in Keystatic, e.g. for a link to either a page,
   a file, or a URL. _Workaround:_ a `blocks` field which must have exactly one item.
5. **A field for files which are not images.** We use a `reference` to the `media` collection, which
   has no upload.
6. **`resolveLinks()` for links in fields,** and in blocks. It only handles link marks in rich text.
7. **An import for existing files,** since media entries need the dimensions, size, type, and key.
   We wrote a script for this, which was removed after the migration.
8. **`base` path.** The routes of the CMS are always at the root. This site has an (unused)
   `PUBLIC_APP_BASE_PATH`.
9. **Smaller ones:** "today" as default of date fields, typographic quotes, alignment of table
   cells.

## What worked well

- Saving an entry does not rewrite content which was not edited, we compared the files of six
  entries which have all kinds of nodes and blocks.
- `check-content --strict` found real mistakes in the converted content.
- "Used in" for media, drafts and previews for prerendered sites, and development without any
  credentials.
