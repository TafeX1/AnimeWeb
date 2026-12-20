/**
 * Deterministic Achievements & Level XP Calculator
 * Computed purely from real Supabase profile, user_anime_lists, and comments data.
 * No extra DB tables required — keeps supabase/schema.sql 100% intact.
 */

export function calculateLevelProgress({ totalEpisodes = 0, completed = 0, commentsCount = 0 }) {
  const totalXp = totalEpisodes * 10 + completed * 45 + commentsCount * 15;
  const level = Math.max(1, Math.floor(Math.sqrt(totalXp / 25)) + 1);
  const currentLevelFloorXp = Math.pow(level - 1, 2) * 25;
  const nextLevelXp = Math.pow(level, 2) * 25;
  const xpIntoLevel = Math.max(0, totalXp - currentLevelFloorXp);
  const xpNeeded = Math.max(25, nextLevelXp - currentLevelFloorXp);
  const percent = Math.min(100, Math.round((xpIntoLevel / xpNeeded) * 100));

  return {
    level,
    totalXp,
    xpIntoLevel,
    xpNeeded,
    percent,
  };
}

export function computeProfileBadges({
  inLibrary = 0,
  completed = 0,
  totalEpisodes = 0,
  commentsCount = 0,
  level = 1,
  hasCustomMedia = false,
}) {
  const definitions = [
    {
      id: 'first_anime',
      tier: 'common',
      icon: '★',
      titleEn: 'First Entry',
      titleAr: 'أول أنمي',
      descEn: 'Add your first anime to your library',
      descAr: 'أضف أول أنمي إلى قائمتك',
      current: inLibrary,
      target: 1,
    },
    {
      id: 'collector_25',
      tier: 'rare',
      icon: '◈',
      titleEn: 'Collector',
      titleAr: 'جامع الأنمي',
      descEn: 'Track 25 anime in your library',
      descAr: 'تابع 25 أنمي في قائمتك',
      current: inLibrary,
      target: 25,
    },
    {
      id: 'archivist_100',
      tier: 'epic',
      icon: '♛',
      titleEn: 'Grand Archivist',
      titleAr: 'الأرشيفي الكبير',
      descEn: 'Track 100 anime in your library',
      descAr: 'تابع 100 أنمي في قائمتك',
      current: inLibrary,
      target: 100,
    },
    {
      id: 'ep_10',
      tier: 'common',
      icon: '▶',
      titleEn: 'Warming Up',
      titleAr: 'بداية المشوار',
      descEn: 'Watch 10 episodes total',
      descAr: 'شاهد 10 حلقات إجمالاً',
      current: totalEpisodes,
      target: 10,
    },
    {
      id: 'ep_100',
      tier: 'rare',
      icon: '⚡',
      titleEn: 'Episode Hunter',
      titleAr: 'صائد الحلقات',
      descEn: 'Watch 100 episodes total',
      descAr: 'شاهد 100 حلقة إجمالاً',
      current: totalEpisodes,
      target: 100,
    },
    {
      id: 'ep_500',
      tier: 'epic',
      icon: '✦',
      titleEn: 'Marathon Legend',
      titleAr: 'أسطورة الماراثون',
      descEn: 'Watch 500 episodes total',
      descAr: 'شاهد 500 حلقة إجمالاً',
      current: totalEpisodes,
      target: 500,
    },
    {
      id: 'finisher_5',
      tier: 'common',
      icon: '✓',
      titleEn: 'Finisher',
      titleAr: 'مُنهي المواسم',
      descEn: 'Complete 5 anime series',
      descAr: 'أكمل 5 مسلسلات أنمي',
      current: completed,
      target: 5,
    },
    {
      id: 'finisher_25',
      tier: 'epic',
      icon: '❖',
      titleEn: 'Completionist',
      titleAr: 'المُكمل المحترف',
      descEn: 'Complete 25 anime series',
      descAr: 'أكمل 25 مسلسل أنمي',
      current: completed,
      target: 25,
    },
    {
      id: 'critic_1',
      tier: 'common',
      icon: '✎',
      titleEn: 'First Voice',
      titleAr: 'أول مشاركة',
      descEn: 'Post your first discussion comment',
      descAr: 'اكتب أول تعليق في النقاشات',
      current: commentsCount,
      target: 1,
    },
    {
      id: 'critic_15',
      tier: 'rare',
      icon: '❝',
      titleEn: 'Community Critic',
      titleAr: 'ناقد المجتمع',
      descEn: 'Post 15 comments or reviews',
      descAr: 'اكتب 15 تعليقاً أو مراجعة',
      current: commentsCount,
      target: 15,
    },
    {
      id: 'customizer',
      tier: 'common',
      icon: '✺',
      titleEn: 'Signature Style',
      titleAr: 'لمسة خاصة',
      descEn: 'Upload a custom avatar or banner',
      descAr: 'ارفع صورة شخصية أو غلافاً مخصصاً',
      current: hasCustomMedia ? 1 : 0,
      target: 1,
    },
    {
      id: 'level_10',
      tier: 'epic',
      icon: '✧',
      titleEn: 'Veteran Otaku',
      titleAr: 'أوتاكو مخضرم',
      descEn: 'Reach community Level 10',
      descAr: 'وصل للمستوى 10 في المجتمع',
      current: level,
      target: 10,
    },
  ];

  return definitions.map((badge) => {
    const earned = badge.current >= badge.target;
    const progress = Math.min(100, Math.round((badge.current / badge.target) * 100));
    return { ...badge, earned, progress };
  });
}
