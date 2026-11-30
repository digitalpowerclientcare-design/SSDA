import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

/** Today in India, as YYYY-MM-DD. Posts dated after this stay hidden. */
export const todayIST = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/** Published posts, newest first. Drafts and future-dated posts are left out of pages, links and the sitemap. */
export async function publishedPosts(): Promise<Post[]> {
  const today = todayIST();
  const posts = await getCollection('blog', ({ data }) => !data.draft && isoDate(data.publishDate) <= today);
  return posts.sort((a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf());
}

export const postPath = (p: Post): string => `/blog/${p.data.slug}/`;
