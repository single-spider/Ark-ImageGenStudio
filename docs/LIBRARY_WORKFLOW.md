# Reviewing and organizing images in V2

Hover over the right Library rail for 300 ms to browse. Click the rail or press **L** to pin the drawer. Drag its left edge to resize. Press **Ctrl+K** to search, **Esc** to close, or **G** for the full library.

A single click previews a photo in Extra. Double-click a drawer thumbnail to focus on the artwork and press Esc to return. With the drawer open, drag a photo to the floating inputs or use its plus button to attach a reference. Close the drawer to find the same references in Prompt Studio. Click a reference to inspect it, drag to reorder, or hover for mute, replace and remove. The full library grid retains in-place expansion and double-click to set Main.

Both views share filters and sorting per tab during a session. Recent contains up to 36 newest matching permanent images. Changing its display order preserves that set. All excludes Working and normally hides rejected images. Choose Rejected in the relevant tab to revisit them.

## Import and working files

Paste images or use Import. Choose a reference category to file a Source image in the Reference Vault. Source alone leaves it uncategorized. Others is for permanent miscellaneous files. Temporary is the default and goes into Working. Choosing Apply to all uses the same category, tags and optional original for the whole selection. When names and tags are blank, identical bytes can reuse a previous import with the same classification and parent. Older files without a stored digest are outside this check.

Working files survive a desktop restart. Select unused suggests temporary files for manual review based on known links and active workspace data. Check the selection before moving it to the bin. A working file can be copied to Source from the inspector.

In Mask & annotation, paint over the original and choose Save annotated image for a visible overlay or Save working mask for a black-and-white mask. The image is stored on disk. Editable strokes are saved separately in local browser storage when available. Open the working file's inspector and choose Edit strokes on original to continue. External annotations are flat images. Save version creates a permanent child in Generated for a generated parent and Others otherwise. Export PNG writes a separate copy.

## Review

Choose Review in the full library to review the current results or a selection. Arrow keys navigate. A rating advances to the next image. Ctrl+Z undoes the previous rating within this session. Esc exits.

| Key | Decision |
| --- | --- |
| U | Unreviewed |
| M | Maybe |
| K | Keeper |
| F | Favorite, included in Keepers and mirrored in Finals |
| X | Rejected, recoverable without using the bin |

Use a tag such as `project:summer` for project grouping. The first project tag determines the group. Batch grouping uses IDs stored on new generation runs. Older outputs with no recorded batch stay together under No batch recorded.

Run the sorting and classification checks from frontend with `node scripts/library-test.mjs`. Use synthetic data for backend testing. Preview mode keeps image changes in memory.
