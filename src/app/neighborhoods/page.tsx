import type { Metadata } from "next";
import { Neighborhoods } from "@/components/Neighborhoods";

export const metadata: Metadata = {
  title: "Neighborhoods near your work | CityDNA",
  description: "See which neighborhoods fit your rent and commute in ten US cities, with nearby food stores, restaurants, parks and transit.",
};

export default function Page() {
  return <Neighborhoods />;
}
