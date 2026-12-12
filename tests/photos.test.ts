import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db";
import { auditLogs, profilePhotos, profiles } from "@/server/db/schema";
import { getProfilePhoto, normalizePhoto, photoUrl, removeProfilePhoto, saveProfilePhoto } from "@/server/photos";
import { UserError } from "@/server/support";
import { createTestDb, seedUser, useFakeProvider } from "./helpers";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
  useFakeProvider();
});

/** A landscape JPEG carrying EXIF metadata, like a phone photo. */
function phonePhoto() {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: "#3366cc" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Make: "TestPhone", Copyright: "private" } } })
    .toBuffer();
}

describe("profile photos", () => {
  it("stores a square, metadata-free WebP however the photo arrives", async () => {
    const out = await normalizePhoto(await phonePhoto());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([256, 256]);
    expect(meta.exif).toBeUndefined();
  });

  it("rejects files that are not images, and empty ones", async () => {
    await expect(normalizePhoto(Buffer.from("<script>alert(1)</script>"))).rejects.toBeInstanceOf(UserError);
    await expect(normalizePhoto(Buffer.alloc(0))).rejects.toBeInstanceOf(UserError);
  });

  it("saves, replaces and removes a user's photo, versioning its URL and auditing each change", async () => {
    const userId = await seedUser(db);
    await saveProfilePhoto(userId, await phonePhoto());
    const [first] = await db.select().from(profiles).where(eq(profiles.id, userId));
    expect(first.photoUpdatedAt).not.toBeNull();
    expect(photoUrl(first)).toBe(`/api/photo/${userId}?v=${first.photoUpdatedAt!.getTime()}`);
    expect((await getProfilePhoto(userId))?.contentType).toBe("image/webp");

    await new Promise((r) => setTimeout(r, 5));
    await saveProfilePhoto(userId, await phonePhoto());
    const [second] = await db.select().from(profiles).where(eq(profiles.id, userId));
    expect(photoUrl(second)).not.toBe(photoUrl(first));
    expect(await db.select().from(profilePhotos).where(eq(profilePhotos.userId, userId))).toHaveLength(1);

    await removeProfilePhoto(userId);
    const [third] = await db.select().from(profiles).where(eq(profiles.id, userId));
    expect(photoUrl(third)).toBeNull();
    expect(await getProfilePhoto(userId)).toBeNull();

    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.userId, userId))).map((a) => a.action);
    expect(actions.filter((a) => a === "profile.photo_changed")).toHaveLength(2);
    expect(actions).toContain("profile.photo_removed");
  });
});
