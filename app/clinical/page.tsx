import type { Metadata } from "next";
import Link from "next/link";
import ClinicalDashboard from "../components/ClinicalDashboard";
import HeaderLogo from "../components/HeaderLogo";

export const metadata: Metadata = {
  title: "Radvac CDC Clinical Data Surveillance Dashboard",
  description:
    "US hospital admissions, emergency department visits, test positivity and archived COVID-19 cases from CDC, alongside wastewater trends.",
};

export default async function ClinicalPage({ searchParams }: {
  searchParams: Promise<{
    pathogen?: string; metric?: string; state?: string; map?: string; range?: string; overlay?: string;
  }>;
}) {
  const initial = await searchParams;
  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>Radvac CDC Clinical Data Surveillance Dashboard</h1>
        <nav>
          <Link href="/">Wastewater data</Link>
          <Link href="/sources">Sources</Link>
        </nav>
      </header>
      <ClinicalDashboard initial={initial} />
    </>
  );
}
