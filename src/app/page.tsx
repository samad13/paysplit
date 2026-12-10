import { redirect } from "next/navigation";
import { Landing } from "@/components/landing";
import { currentUser } from "@/server/session";

export default async function Home() {
  if (await currentUser()) redirect("/dashboard");
  return <Landing />;
}
