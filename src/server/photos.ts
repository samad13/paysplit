import { eq } from "drizzle-orm";
import { db } from "./db";
import { profilePhotos, profiles } from "./db/schema";
import { audit, UserError } from "./support";

/** The largest upload accepted, before resizing. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Stored photos are this many pixels square: enough for the largest avatar on a high-density screen. */
const PHOTO_SIZE = 256;

/**
 * Turns an uploaded file into the stored photo: decoded (so only real images
 * pass), turned upright, cropped to a centred square, resized, and re-encoded
 * as WebP. Re-encoding drops all metadata, including any GPS location.
 */
export async function normalizePhoto(input: Buffer): Promise<Buffer> {
  if (input.length === 0) throw new UserError("Choose a photo to upload.");
  if (input.length > MAX_PHOTO_BYTES) throw new UserError("That photo is too large. Choose one under 5 MB.");
  // Loaded here, not at the top, so serving a stored photo never depends on sharp.
  const { default: sharp } = await import("sharp");
  try {
    return await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new UserError("That file is not a photo we can read. Use a JPG, PNG or WebP image.");
  }
}

export async function saveProfilePhoto(userId: string, upload: Buffer) {
  const data = await normalizePhoto(upload);
  const now = new Date();
  await db().transaction(async (tx) => {
    await tx
      .insert(profilePhotos)
      .values({ userId, contentType: "image/webp", data, updatedAt: now })
      .onConflictDoUpdate({ target: profilePhotos.userId, set: { contentType: "image/webp", data, updatedAt: now } });
    await tx.update(profiles).set({ photoUpdatedAt: now }).where(eq(profiles.id, userId));
    await audit(tx, { userId, action: "profile.photo_changed" });
  });
}

export async function removeProfilePhoto(userId: string) {
  await db().transaction(async (tx) => {
    await tx.delete(profilePhotos).where(eq(profilePhotos.userId, userId));
    await tx.update(profiles).set({ photoUpdatedAt: null }).where(eq(profiles.id, userId));
    await audit(tx, { userId, action: "profile.photo_removed" });
  });
}

export async function getProfilePhoto(userId: string) {
  const [row] = await db().select().from(profilePhotos).where(eq(profilePhotos.userId, userId));
  return row ?? null;
}

/** The photo's URL, versioned so a new photo is never served from the browser cache; null without one. */
export function photoUrl(user: { id: string; photoUpdatedAt: Date | null }): string | null {
  return user.photoUpdatedAt ? `/api/photo/${user.id}?v=${user.photoUpdatedAt.getTime()}` : null;
}
