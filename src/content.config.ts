import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The public build sees only posts San has reviewed. `npm run sync` copies them here.
const review = process.env.REVIEW === '1';

const posts = defineCollection({
  loader: glob({
    base: review ? './.private/posts' : './src/content/posts',
    pattern: '[0-9]*.md',
    generateId: ({ data, entry }) => String(data['slug'] ?? entry),
  }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    summary: z.string(),
    topic: z.string(),
    reviewed: z.boolean().default(false),
    published: z.coerce.date().optional(),
  }),
});

export const collections = { posts };
