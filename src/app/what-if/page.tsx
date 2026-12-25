import type { Metadata } from "next";
import { WhatIfLab } from "@/components/WhatIfLab";

export const metadata: Metadata = {
  title: "What if | CityDNA",
  description: "See how roommates, a raise, remote work or a move would change your budget.",
};

export default function Page() {
  return <WhatIfLab />;
}
