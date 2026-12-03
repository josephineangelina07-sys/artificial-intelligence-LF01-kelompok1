import type { PrismaClient } from "../generated/prisma/client.js";

export const CANONICAL_TOPIC_SLUGS = [
  "nasional",
  "ekonomi",
  "teknologi",
  "internasional",
  "olahraga",
  "hiburan",
  "gaya-hidup",
  "otomotif",
] as const;

export type CanonicalTopicSlug = (typeof CANONICAL_TOPIC_SLUGS)[number];

export interface CanonicalTopicInput {
  readonly slug: CanonicalTopicSlug;
  readonly name: string;
}

export const CANONICAL_TOPICS: readonly CanonicalTopicInput[] = [
  { slug: "nasional", name: "Nasional" },
  { slug: "ekonomi", name: "Ekonomi" },
  { slug: "teknologi", name: "Teknologi" },
  { slug: "internasional", name: "Internasional" },
  { slug: "olahraga", name: "Olahraga" },
  { slug: "hiburan", name: "Hiburan" },
  { slug: "gaya-hidup", name: "Gaya Hidup" },
  { slug: "otomotif", name: "Otomotif" },
] as const;

export async function seedCanonicalTopics(prisma: PrismaClient): Promise<void> {
  for (const topic of CANONICAL_TOPICS) {
    await prisma.topic.upsert({
      where: { slug: topic.slug },
      update: { name: topic.name, isCustom: false },
      create: { slug: topic.slug, name: topic.name, isCustom: false },
    });
  }
}
