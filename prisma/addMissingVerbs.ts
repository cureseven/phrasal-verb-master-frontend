import '../src/server/lib/loadEnv';
import { createPrismaClient } from '../src/server/lib/prismaClient';
import { phrasalVerbsData } from './phrasalVerbsData';
import { phrasalVerbsZhData } from './phrasalVerbsZhData';

const prisma = createPrismaClient(process.env.DATABASE_URL);

const zhByKey = new Map(phrasalVerbsZhData.map((d) => [`${d.verb} ${d.particle}`, d]));

// データファイルにあってDBに無い句動詞（verb+particleで判定）だけを、例文と日本語・中国語の訳つきで追加する。
// 既存の句動詞の変更や削除は行わない（管理画面から追加・編集したものもそのまま残る）。何度実行しても結果は同じになる。
async function main() {
  console.log(`Checking ${phrasalVerbsData.length} phrasal verbs in the data file...`);
  let added = 0;
  let skippedExisting = 0;
  const missingZh: string[] = [];

  for (const item of phrasalVerbsData) {
    const key = `${item.verb} ${item.particle}`;
    const exists = await prisma.phrasalVerb.findFirst({
      where: { verb: item.verb, particle: item.particle },
      select: { id: true },
    });
    if (exists) {
      skippedExisting++;
      continue;
    }

    const zh = zhByKey.get(key);
    if (!zh) {
      missingZh.push(key);
    }

    await prisma.phrasalVerb.create({
      data: {
        verb: item.verb,
        particle: item.particle,
        meaningJa: item.meaningJa,
        translations: {
          create: [
            { locale: 'ja', meaning: item.meaningJa },
            ...(zh ? [{ locale: 'zh', meaning: zh.meaning }] : []),
          ],
        },
        examples: {
          create: item.examples.map((ex, i) => ({
            sentenceEn: ex.en,
            sentenceJa: ex.ja,
            order: i + 1,
            translations: {
              create: [
                { locale: 'ja', sentence: ex.ja },
                ...(zh?.examples[i] ? [{ locale: 'zh', sentence: zh.examples[i] }] : []),
              ],
            },
          })),
        },
      },
    });
    console.log(`  added: ${key}`);
    added++;
  }

  console.log(`Done. added=${added}, skippedExisting=${skippedExisting}`);
  if (missingZh.length > 0) {
    console.warn(`No Chinese translation in the data file for: ${missingZh.join(', ')}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
