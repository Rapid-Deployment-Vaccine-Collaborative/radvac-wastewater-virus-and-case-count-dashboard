import type { Metadata } from "next";
import Link from "next/link";
import ClinicalDashboard from "../components/ClinicalDashboard";
import HeaderLogo from "../components/HeaderLogo";

export const metadata: Metadata = {
  title: "Clinical Surveillance (CDC data) — Global Wastewater Viral Surveillance",
  description:
    "US hospital admissions, emergency department visits, test positivity and archived COVID-19 cases from CDC, alongside wastewater trends.",
};

export default async function ClinicalPage({ searchParams }: {
  searchParams: Promise<{ pathogen?: string; metric?: string; state?: string }>;
}) {
  const initial = await searchParams;
  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>Clinical Surveillance — CDC data</h1>
        <nav>
          <Link href="/">Wastewater</Link>
          <Link href="/coverage">Coverage</Link>
        </nav>
      </header>
      <ClinicalDashboard initial={initial} />
    </>
  );
}
