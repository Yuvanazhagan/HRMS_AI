import { redirect } from "next/navigation";

export default function LegacyPersonalInfoPage() {
  redirect("/candidate/profile");
}
