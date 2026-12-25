import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  expenseCategories,
  favouriteCategories,
  noteCategories,
  photoAlbums,
  profiles,
  users,
  userSettings,
} from './schema.ts';

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Food', type: 'expense', color: '#B86F7D' },
  { name: 'Shopping', type: 'expense', color: '#7C6A9A' },
  { name: 'Travel', type: 'expense', color: '#5C7D6C' },
  { name: 'Education', type: 'expense', color: '#6E7FA0' },
  { name: 'Entertainment', type: 'expense', color: '#B28A5B' },
  { name: 'Health', type: 'expense', color: '#7B9B8C' },
  { name: 'Personal', type: 'expense', color: '#9D7B96' },
  { name: 'Bills', type: 'expense', color: '#8A807D' },
  { name: 'Allowance', type: 'income', color: '#5C7D6C' },
  { name: 'Salary', type: 'income', color: '#746194' },
  { name: 'Gift', type: 'income', color: '#B86F7D' },
];

const DEFAULT_FAVOURITE_CATEGORIES = [
  'Songs',
  'Movies',
  'Web Series',
  'Books',
  'Places',
  'Food',
  'Websites',
  'Pictures',
  'People',
  'Memories',
];

const DEFAULT_NOTE_CATEGORIES = [
  { name: 'General', folder: 'Personal' },
  { name: 'Ideas', folder: 'Creative' },
  { name: 'Study Notes', folder: 'Education' },
  { name: 'Plans & Lists', folder: 'Planning' },
  { name: 'Reflections', folder: 'Personal' },
];

const DEFAULT_ALBUMS = [
  { name: 'Childhood Memories', description: 'Early photographs and cherished family moments.' },
  { name: 'Family', description: 'Celebrations, dinners, and everyday warmth.' },
  { name: 'Friends', description: 'Laughter, trips, and favorite people.' },
  { name: 'Travel', description: 'Places that stayed with me long after leaving.' },
  { name: 'Special Occasions', description: 'Birthdays, festivals, and milestones.' },
  { name: 'Favourite Moments', description: 'Quiet corners and soft mornings worth keeping.' },
  { name: 'Personal Collection', description: 'Visual inspirations and personal keepsakes.' },
];

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const [user] = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    // Ensure profile & settings exist atomically
    await db
      .insert(profiles)
      .values({
        userId: user.id,
        fullName: displayName?.trim() || 'Sanjana',
      })
      .onConflictDoNothing({ target: profiles.userId });

    await db
      .insert(userSettings)
      .values({ userId: user.id })
      .onConflictDoNothing({ target: userSettings.userId });

    // Seed default structural categories only if none exist yet for this user
    const existingExpCats = await db
      .select({ id: expenseCategories.id })
      .from(expenseCategories)
      .where(eq(expenseCategories.userId, user.id))
      .limit(1);

    if (existingExpCats.length === 0) {
      await db
        .insert(expenseCategories)
        .values(
          DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
            userId: user.id,
            name: c.name,
            type: c.type,
            color: c.color,
            isDefault: true,
          }))
        )
        .onConflictDoNothing();

      await db
        .insert(favouriteCategories)
        .values(
          DEFAULT_FAVOURITE_CATEGORIES.map((name) => ({
            userId: user.id,
            name,
            isDefault: true,
          }))
        )
        .onConflictDoNothing();

      await db
        .insert(noteCategories)
        .values(
          DEFAULT_NOTE_CATEGORIES.map((c) => ({
            userId: user.id,
            name: c.name,
            folder: c.folder,
          }))
        )
        .onConflictDoNothing();

      await db
        .insert(photoAlbums)
        .values(
          DEFAULT_ALBUMS.map((a) => ({
            userId: user.id,
            name: a.name,
            description: a.description,
          }))
        )
        .onConflictDoNothing();
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to initialize user account. Please try again.', { cause: error });
  }
}
