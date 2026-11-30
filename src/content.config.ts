import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Blog posts: one Markdown file each in src/content/blog/. The `slug` field sets the address /blog/<slug>/.
// A post is published only when draft is false AND its publishDate is today or earlier (India time) on the day
// the site is built, so posts can be committed early and appear with the first build on or after their date.
const blog = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string().max(65),
    description: z.string().max(160),
    heading: z.string(),
    slug: z.string(),
    publishDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    /** ISO date Pandit Ji read and approved the post. Leave empty until he has; then the byline says "Reviewed by". */
    reviewedDate: z.coerce.date().optional(),
    draft: z.boolean().default(true),
  }),
});

export const collections = { blog };
