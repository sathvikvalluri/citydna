import type { Metadata } from "next";
import { Explorer } from "@/components/Explorer";

export const metadata: Metadata = {
  title: "Best cities for you | CityDNA",
  description: "Rank ten US cities by what matters to you, with limits, a map and the reasons behind each score.",
};

export default function Page() {
  return <Explorer />;
}
