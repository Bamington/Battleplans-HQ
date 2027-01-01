# BattleBench — Claude Instructions

These rules apply to every command in this project.

## Deploying to Production

Before every production deploy, bump the version in `package.json`:
- **Patch** (bug fixes, copy tweaks): `2.0.0` → `2.0.1`
- **Minor** (new features, new pages): `2.0.0` → `2.1.0`
- **Major** (breaking changes, full redesigns): `2.0.0` → `3.0.0`

The build date and version shown in the app are injected automatically at build time from `package.json` — no other files need updating.

**After bumping the version, ask whether they want an update note** — a News & Updates entry published through Manage Updates. Ask; never write one unprompted, and never skip asking. If the change is something users must understand before carrying on, ask whether it warrants a welcome flow too. See the root `CLAUDE.md` for both.

## UI Components

- **Always use existing components first.** Before writing any UI, check `packages/ui/src/components/` and then `src/components/`, and use what's already there. Do not recreate something that exists.
- **Never create a new UI component without permission.** If a task requires a component that doesn't exist yet, stop and ask before building it.
- **Build new components from existing ones.** When a new component is approved, compose it from existing components wherever possible (e.g. use `<Button>` inside a new modal, use `<Badge>` inside a new card, etc.). Avoid reinventing primitives.
- **Always add new components to the gallery.** After any new UI component is created, add a demo section for it showing every meaningful variant and state, plus a matching entry in that file's nav array:
  - A component in `src/components/` → this app's `src/pages/ComponentGallery.tsx` (a page in `LOCAL_PAGES`). The gallery is split into sub-routes (`/gallery/<page>`); a section on no page is not shown at all.
  - A component in `packages/ui/src/components/` → `packages/ui/src/gallery/SharedSections.tsx` (a page in `SHARED_GALLERY_PAGES`), which every app's gallery renders.
- **Decide where a component lives before building it.** If two apps would both use it, it belongs in `packages/ui`, not in one app's `src/components/`.

## Importing a collection

Bulk Import (`ImportModal`, a Sheet over Home at `/app/import`) takes a pasted list, a spreadsheet, a text file, or photos, and turns it into models and boxes.

- **Three pieces.** `lib/readListFile.ts` turns any file into plain lines. The `collection-import` Edge Function has Claude read lines into items. `lib/collectionImport.ts` works out the questions and the rows to add.
- **Guess, and say so.** Every game and collection carries a basis: `stated`, `guessed`, `confirmed` or `unknown`. A guess is filled in, marked "Guess", and confirmed as a group. Painted status and dates are never guessed.
- **A squad is one model row per squad.** Claude gives `squads` and the size of each, and the function makes that many items. A size the list doesn't give is the squad's usual one, marked as a guess.
- **Acronyms are Claude's job**, worked out first from context; don't build a list of them. One it isn't `sure` of is asked about, the rest aren't.
- **Questions are derived, never stored** (`buildQuestions`). Anything that changes the draft changes what's left to ask. What's stored is `settled`: what was skipped or already answered.
- **Ask about groups, not items.** Unticking some splits the group. A new question kind needs its wording in `ImportQuestionCard` and a demo in the gallery.
- **Nothing is added until Check is confirmed**, then all at once by `add_collection_import`. `import_id` on `models` and `boxes` is what `undo_collection_import` deletes by. Models suggested for an imported box take the box's `import_id`, so they go too.
- **A count of models on screen is miniatures, not rows**: a squad of ten is ten.
- **The function streams** a JSON object per line: `{line}` as Claude reaches each one, which drives the progress bar, then the items or `{error}`.
- **Every step can be cancelled** from the modal's heading, and a new step registers how with `setCancel`. Cancel throws the import away; closing it once it's saved keeps it under Earlier Imports.
- **Photos are lines.** An import of photos has `lines` of "Photo 1", "Photo 2"… and `photos` with each one's key in `model-images`, so questions, Check, drafts and undo are shared with lists. An import is one or the other.
- **One photo per call** (`read-photo`), shrunk on the device first (`lib/photoFile.ts`, which also drops where it was taken). One Claude can't read costs nothing but itself.
- **Boxes over models, and say so.** Miniatures are easy to mistake, so a name Claude isn't sure of carries `nameGuessed` and is marked "Guess". The copy steers people to one box per photo.
- **A photo of one thing is its cover; a photo of several isn't**, unless they turn it on in Check. Covers are added by `add_collection_import` with the rows.
- **The same name in two photos is asked about** (`repeat`): two of it, or its front and back.
- **Photos an import never used are deleted** by exact key (`removePhotos`): cancelling, or deleting a draft. Once added, they follow the usual rule and stay in the bucket.
- **The limits live in two places**: `MAX_LINES`, `MAX_CHARS` and `MAX_PART` in the function and in `lib/collectionImport.ts`.
