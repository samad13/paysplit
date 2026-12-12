import { NextResponse, type NextRequest } from "next/server";
import { getProfilePhoto } from "@/server/photos";
import { currentUser } from "@/server/session";

/**
 * A user's profile photo. Only that user and admins can load it. The URL
 * carries a version (see photoUrl), so the browser may cache it for good.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await currentUser();
  if (!viewer) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  if (viewer.id !== id && viewer.role !== "admin") return new NextResponse(null, { status: 404 });

  const photo = await getProfilePhoto(id);
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
